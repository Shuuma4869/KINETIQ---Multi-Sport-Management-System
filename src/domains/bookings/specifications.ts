import { computeEffectiveSessionCapacity } from '../scheduling/conflicts';
import { KinetiqBusinessError } from '../shared/errors';
import { intervalsOverlap, parseMs } from '../shared/time';
import {
  BusinessErrorCode,
  ClassSession,
  CreditBucket,
  KinetiqDatabaseState,
  Member,
  Membership,
} from '../shared/types';

export interface EligibilityEvaluation {
  eligible: boolean;
  reasons: Array<{ code: BusinessErrorCode; messageVi: string; messageEn: string }>;
  selectedMembership?: Membership;
  selectedBucket?: CreditBucket;
  eligiblePairs: Array<{ membership: Membership; bucket: CreditBucket }>;
  requiresCreditReservation: boolean;
  effectiveCapacity: number;
  remainingSpots: number;
  canJoinWaitlist: boolean;
  activeOfferId?: string;
}

export function evaluateBookingEligibility(
  state: KinetiqDatabaseState,
  memberId: string,
  sessionId: string,
  preferredMembershipId?: string,
): EligibilityEvaluation {
  const reasons: EligibilityEvaluation['reasons'] = [];
  const member: Member | undefined = state.members.find((m) => m.id === memberId);
  const session: ClassSession | undefined = state.sessions.find((s) => s.id === sessionId);

  if (!member || !session) {
    throw new KinetiqBusinessError('NOT_FOUND');
  }

  if (member.status !== 'ACTIVE') {
    reasons.push({
      code: 'PERMISSION_DENIED',
      messageVi: 'Tài khoản hội viên hiện không ở trạng thái hoạt động.',
      messageEn: 'Member account is not active.',
    });
  }

  if (session.status !== 'PUBLISHED') {
    reasons.push({
      code: 'RESOURCE_UNAVAILABLE',
      messageVi: 'Lớp học chưa được mở đặt chỗ hoặc đã bị hủy.',
      messageEn: 'Session is not open for booking.',
    });
  }

  // Booking window validation (cannot book past sessions)
  const nowMs = parseMs(state.demoClockIso);
  const sessionStartMs = parseMs(session.startTime);
  if (sessionStartMs <= nowMs) {
    reasons.push({
      code: 'VALIDATION_ERROR',
      messageVi: 'Buổi tập đã bắt đầu hoặc đã kết thúc.',
      messageEn: 'Session has already started or completed.',
    });
  }

  // Duplicate booking check
  const duplicate = state.bookings.find(
    (b) =>
      b.memberId === memberId &&
      b.sessionId === sessionId &&
      (b.status === 'CONFIRMED' || b.status === 'ATTENDED'),
  );
  if (duplicate) {
    reasons.push({
      code: 'DUPLICATE_BOOKING',
      messageVi: 'Bạn đã đặt chỗ cho buổi tập này.',
      messageEn: 'You already have a confirmed booking for this session.',
    });
  }

  // Member schedule conflict check
  const conflictingBooking = state.bookings.find((b) => {
    if (b.memberId !== memberId || b.sessionId === sessionId) return false;
    if (b.status !== 'CONFIRMED') return false;
    const otherSession = state.sessions.find((s) => s.id === b.sessionId);
    if (!otherSession || otherSession.status === 'CANCELLED') return false;
    return intervalsOverlap(
      session.startTime,
      session.endTime,
      otherSession.startTime,
      otherSession.endTime,
    );
  });
  if (conflictingBooking) {
    reasons.push({
      code: 'MEMBER_SCHEDULE_CONFLICT',
      messageVi: 'Lịch tập trùng thời gian với một buổi tập khác bạn đã đặt.',
      messageEn: 'Overlaps another confirmed booking in your schedule.',
    });
  }

  // Membership & entitlement evaluation at session time
  const memberMemberships = state.memberships.filter((m) => m.memberId === memberId);
  const activeOrScheduled = memberMemberships.filter(
    (m) => m.status === 'ACTIVE' || m.status === 'SCHEDULED',
  );
  const frozenCover = memberMemberships.filter((m) => m.status === 'FROZEN');
  const expiredCover = memberMemberships.filter((m) => m.status === 'EXPIRED');

  // Find valid memberships covering sessionStartMs
  const validAtSessionTime = activeOrScheduled.filter(
    (m) => parseMs(m.startsAt) <= sessionStartMs && sessionStartMs <= parseMs(m.endsAt),
  );

  let selectedMembership: Membership | undefined;
  let selectedBucket: CreditBucket | undefined;
  const eligiblePairs: Array<{ membership: Membership; bucket: CreditBucket }> = [];

  if (validAtSessionTime.length === 0) {
    if (frozenCover.length > 0) {
      reasons.push({
        code: 'MEMBERSHIP_FROZEN',
        messageVi: 'Gói hội viên đang được bảo lưu. Cần mở khóa trước khi đặt lịch.',
        messageEn: 'Membership is frozen. Resume it before booking.',
      });
    } else if (expiredCover.length > 0 || activeOrScheduled.length > 0) {
      reasons.push({
        code: 'MEMBERSHIP_EXPIRED',
        messageVi: 'Không có gói hội viên còn hiệu lực tại thời điểm buổi tập diễn ra.',
        messageEn: 'No membership is valid at the session start time.',
      });
    } else {
      reasons.push({
        code: 'MEMBERSHIP_EXPIRED',
        messageVi: 'Bạn chưa sở hữu gói hội viên hợp lệ.',
        messageEn: 'You do not have an active membership.',
      });
    }
  } else {
    // Check discipline & deliveryMode coverage across valid memberships
    let matchedDisciplineNoCredit = false;

    for (const ms of validAtSessionTime) {
      const buckets = state.creditBuckets.filter((b) => b.membershipId === ms.id);
      for (const b of buckets) {
        const supportsDisc = b.disciplineIds.includes(session.disciplineId);
        const supportsMode = b.deliveryModes.includes(session.deliveryMode);
        if (!supportsDisc || !supportsMode) continue;

        if (b.model === 'UNLIMITED') {
          eligiblePairs.push({ membership: ms, bucket: b });
        } else if ((b.availableCredits ?? 0) >= 1) {
          eligiblePairs.push({ membership: ms, bucket: b });
        } else {
          matchedDisciplineNoCredit = true;
        }
      }
    }

    if (eligiblePairs.length === 0) {
      if (matchedDisciplineNoCredit) {
        reasons.push({
          code: 'INSUFFICIENT_CREDITS',
          messageVi: 'Gói hội viên phù hợp đã hết lượt tập khả dụng.',
          messageEn: 'Matching membership has 0 available credits.',
        });
      } else {
        reasons.push({
          code: 'DISCIPLINE_NOT_ALLOWED',
          messageVi: 'Các gói hội viên hiện tại không bao gồm bộ môn hoặc hình thức tập này.',
          messageEn: 'None of your active memberships cover this discipline or service mode.',
        });
      }
    } else {
      // Prefer finite buckets expiring soonest, or unlimited if available
      eligiblePairs.sort((a, b) => {
        if (a.bucket.model === 'UNLIMITED' && b.bucket.model !== 'UNLIMITED') return -1;
        if (b.bucket.model === 'UNLIMITED' && a.bucket.model !== 'UNLIMITED') return 1;
        return parseMs(a.membership.endsAt) - parseMs(b.membership.endsAt);
      });
      const preferredPair = preferredMembershipId
        ? eligiblePairs.find((p) => p.membership.id === preferredMembershipId)
        : undefined;
      selectedMembership = preferredPair?.membership ?? eligiblePairs[0].membership;
      selectedBucket = preferredPair?.bucket ?? eligiblePairs[0].bucket;

      const advanceLimitMs =
        nowMs + (selectedMembership.policySnapshot.bookingAdvanceDays ?? 14) * 86_400_000;
      if (sessionStartMs > advanceLimitMs) {
        reasons.push({
          code: 'VALIDATION_ERROR',
          messageVi: `Chỉ được đặt lịch trước tối đa ${selectedMembership.policySnapshot.bookingAdvanceDays} ngày theo chính sách gói.`,
          messageEn: `Bookings can only be made up to ${selectedMembership.policySnapshot.bookingAdvanceDays} days in advance.`,
        });
      }
    }
  }

  // Active Waitlist offer check for this member & session
  const activeOffer = state.waitlistOffers.find(
    (o) =>
      o.sessionId === sessionId &&
      o.memberId === memberId &&
      o.status === 'PENDING' &&
      parseMs(o.expiresAt) > nowMs,
  );

  // Capacity check (note: if member holds an active WaitlistOffer, a hold already reserves their seat!)
  const capacity = computeEffectiveSessionCapacity(state, session);
  const canUseCapacity = capacity.remainingSpots > 0 || Boolean(activeOffer);

  if (!canUseCapacity) {
    reasons.push({
      code: 'SESSION_FULL',
      messageVi: `Lớp học đã đủ ${capacity.effectiveCapacity}/${capacity.effectiveCapacity} chỗ khả dụng.`,
      messageEn: `Session is full (${capacity.effectiveCapacity}/${capacity.effectiveCapacity} spots).`,
    });
  }

  const alreadyOnWaitlist = state.waitlistEntries.some(
    (w) =>
      w.sessionId === sessionId &&
      w.memberId === memberId &&
      (w.status === 'WAITING' || w.status === 'OFFERED'),
  );

  const canJoinWaitlist =
    !canUseCapacity &&
    !alreadyOnWaitlist &&
    !duplicate &&
    Boolean(selectedMembership && selectedBucket);

  return {
    eligible: reasons.length === 0 && Boolean(selectedMembership && selectedBucket),
    reasons,
    selectedMembership,
    selectedBucket,
    eligiblePairs,
    requiresCreditReservation: selectedBucket ? selectedBucket.model !== 'UNLIMITED' : false,
    effectiveCapacity: capacity.effectiveCapacity,
    remainingSpots: capacity.remainingSpots,
    canJoinWaitlist,
    activeOfferId: activeOffer?.id,
  };
}
