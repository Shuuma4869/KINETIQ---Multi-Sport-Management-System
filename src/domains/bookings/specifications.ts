import { evaluateMemberIdentity } from '../membership/tierDomain';
import { findClosureCoveringPoint } from '../scheduling/allocation';
import { computeEffectiveSessionCapacity } from '../scheduling/conflicts';
import { KinetiqBusinessError } from '../shared/errors';
import {
  addMinutesIso,
  formatVnIso,
  intervalsOverlap,
  isWithinAccessWindow,
  parseMs,
} from '../shared/time';
import {
  Booking,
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

export interface FacilityAccessEvaluation {
  allowed: boolean;
  reasons: Array<{ code: BusinessErrorCode; messageVi: string; messageEn: string }>;
  selectedMembership?: Membership;
  selectedBucket?: CreditBucket;
}

export interface UnifiedArrivalEvaluation {
  allowed: boolean;
  arrivalWindowMinutes: number;
  matchedBooking?: Booking;
  matchedSession?: ClassSession;
  membershipIdUsed?: string;
  reasons: Array<{ code: BusinessErrorCode; messageVi: string; messageEn: string }>;
}

/**
 * Independent class arrival window policy from CenterSettings (R6-B01),
 * shared across explicit booking arrival and auto-matched zone entry.
 */
export function getClassArrivalWindowMinutes(state: KinetiqDatabaseState): number {
  const explicit = state.settings.classArrivalOpenBeforeMinutes;
  if (Number.isInteger(explicit) && explicit >= 0) {
    return explicit;
  }
  return 45;
}

/**
 * Evaluates facility/zone OPEN_ACCESS eligibility at check-in or zone entry time,
 * respecting member/account status, opening hours, BOTH global & zone closures,
 * accessWindow (e.g. Off-Peak), and discipline.
 */
export function evaluateFacilityAccessEligibility(
  state: KinetiqDatabaseState,
  memberId: string,
  options?: { areaId?: string; atIso?: string },
): FacilityAccessEvaluation {
  const reasons: FacilityAccessEvaluation['reasons'] = [];
  const member = state.members.find((m) => m.id === memberId);
  if (!member) {
    throw new KinetiqBusinessError('NOT_FOUND');
  }
  const linkedAccount = state.accounts.find((a) => a.memberId === member.id);
  if (member.status !== 'ACTIVE' || (linkedAccount && linkedAccount.status !== 'ACTIVE')) {
    reasons.push({
      code: 'PERMISSION_DENIED',
      messageVi: 'Tài khoản hội viên đang bị khóa hoặc tạm ngưng.',
      messageEn: 'Member account is suspended or inactive.',
    });
  }

  const atIso = options?.atIso ?? state.demoClockIso;
  const atMs = parseMs(atIso);
  const accessEndIso = formatVnIso(atMs + 1000);
  const openingWindow = {
    allowedStartHm: state.settings.openHour,
    allowedEndHm: state.settings.closeHour,
  };
  if (!isWithinAccessWindow(atIso, accessEndIso, openingWindow)) {
    reasons.push({
      code: 'RESOURCE_UNAVAILABLE',
      messageVi: `Trung tâm chỉ mở cửa từ ${state.settings.openHour} đến ${state.settings.closeHour}.`,
      messageEn: `Facility operating hours are ${state.settings.openHour}–${state.settings.closeHour}.`,
    });
  }

  const area = options?.areaId ? state.areas.find((a) => a.id === options.areaId) : undefined;
  const globalClosure = findClosureCoveringPoint(state, atIso);
  if (globalClosure) {
    reasons.push({
      code: 'RESOURCE_UNAVAILABLE',
      messageVi: `Toàn trung tâm hiện đang đóng cửa: ${globalClosure.titleVi}.`,
      messageEn: `Facility is currently closed: ${globalClosure.titleEn}.`,
    });
  }

  if (area) {
    const zoneClosure = state.closures.find(
      (c) => c.areaId === area.id && findClosureCoveringPoint(state, atIso, area.id)?.id === c.id,
    );
    if (zoneClosure) {
      reasons.push({
        code: 'RESOURCE_UNAVAILABLE',
        messageVi: `Khu vực ${area.nameVi} hiện đang đóng cửa: ${zoneClosure.titleVi}.`,
        messageEn: `Area ${area.nameEn} is currently closed: ${zoneClosure.titleEn}.`,
      });
    }
  }

  const memberMemberships = state.memberships.filter((m) => m.memberId === memberId);
  const activeNow = memberMemberships.filter(
    (m) => m.status === 'ACTIVE' && parseMs(m.startsAt) <= atMs && atMs <= parseMs(m.endsAt),
  );
  if (activeNow.length === 0) {
    const frozen = memberMemberships.some((m) => m.status === 'FROZEN');
    reasons.push({
      code: frozen ? 'MEMBERSHIP_FROZEN' : 'MEMBERSHIP_EXPIRED',
      messageVi: frozen
        ? 'Gói hội viên đang được bảo lưu, không thể vào cửa.'
        : 'Không có gói hội viên còn hiệu lực ở thời điểm hiện tại.',
      messageEn: frozen ? 'Membership is frozen.' : 'No active membership valid at current time.',
    });
    return { allowed: false, reasons };
  }

  let matchedAccessWindowBlock: { start: string; end: string } | null = null;
  let matchedDisciplineMismatch = false;
  let selectedMembership: Membership | undefined;
  let selectedBucket: CreditBucket | undefined;

  for (const ms of activeNow) {
    const buckets = state.creditBuckets.filter((b) => b.membershipId === ms.id);
    for (const b of buckets) {
      if (area) {
        const coversAreaDisc = b.disciplineIds.some((d) => area.supportedDisciplineIds.includes(d));
        const coversMode =
          b.deliveryModes.includes('OPEN_ACCESS') ||
          (!area.exclusiveForGroupClass && (b.model === 'UNLIMITED' || (b.availableCredits ?? 0) > 0));
        if (!coversAreaDisc || !coversMode) {
          matchedDisciplineMismatch = true;
          continue;
        }
      }
      if (!isWithinAccessWindow(atIso, accessEndIso, b.accessWindow)) {
        matchedAccessWindowBlock = b.accessWindow
          ? { start: b.accessWindow.allowedStartHm, end: b.accessWindow.allowedEndHm }
          : null;
        continue;
      }
      selectedMembership = ms;
      selectedBucket = b;
      break;
    }
    if (selectedMembership) break;
  }

  if (!selectedMembership) {
    if (matchedAccessWindowBlock) {
      reasons.push({
        code: 'DISCIPLINE_NOT_ALLOWED',
        messageVi: `Gói hội viên chỉ cho phép vào khung giờ ${matchedAccessWindowBlock.start}–${matchedAccessWindowBlock.end}.`,
        messageEn: `Membership access is restricted to ${matchedAccessWindowBlock.start}–${matchedAccessWindowBlock.end}.`,
      });
    } else if (area && matchedDisciplineMismatch) {
      reasons.push({
        code: 'DISCIPLINE_NOT_ALLOWED',
        messageVi: `Gói hội viên hiện tại không bao gồm quyền vào khu vực ${area.nameVi}.`,
        messageEn: `Current memberships do not include access to ${area.nameEn}.`,
      });
    } else if (area) {
      reasons.push({
        code: 'DISCIPLINE_NOT_ALLOWED',
        messageVi: `Hội viên không có gói Open Access hoặc lịch đặt hợp lệ cho khu vực ${area.nameVi}.`,
        messageEn: `No eligible open-access membership or booking for ${area.nameEn}.`,
      });
    }
  }

  return {
    allowed: reasons.length === 0 && Boolean(selectedMembership),
    reasons,
    selectedMembership,
    selectedBucket,
  };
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

  const linkedAccount = state.accounts.find((a) => a.memberId === member.id);
  if (member.status !== 'ACTIVE' || (linkedAccount && linkedAccount.status !== 'ACTIVE')) {
    reasons.push({
      code: 'PERMISSION_DENIED',
      messageVi: 'Tài khoản hội viên hiện không ở trạng thái hoạt động.',
      messageEn: 'Member account is suspended or inactive.',
    });
  }

  if (session.status !== 'PUBLISHED') {
    reasons.push({
      code: 'RESOURCE_UNAVAILABLE',
      messageVi: 'Lớp học chưa được mở đặt chỗ hoặc đã bị hủy.',
      messageEn: 'Session is not open for booking.',
    });
  }

  // Booking window & facility closure validation
  const nowMs = parseMs(state.demoClockIso);
  const sessionStartMs = parseMs(session.startTime);
  if (sessionStartMs <= nowMs) {
    reasons.push({
      code: 'VALIDATION_ERROR',
      messageVi: 'Buổi tập đã bắt đầu hoặc đã kết thúc.',
      messageEn: 'Session has already started or completed.',
    });
  }

  const overlappingClosure = state.closures.find(
    (c) =>
      (!c.areaId || c.areaId === session.areaId) &&
      intervalsOverlap(session.startTime, session.endTime, c.startTime, c.endTime),
  );
  if (overlappingClosure) {
    reasons.push({
      code: 'RESOURCE_UNAVAILABLE',
      messageVi: `Trung tâm hoặc khu vực đóng cửa trong khung giờ lớp: ${overlappingClosure.titleVi}.`,
      messageEn: `Facility or zone is closed during this session: ${overlappingClosure.titleEn}.`,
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
    // Evaluate all valid memberships and enforce access windows & booking advance windows per entitlement
    let matchedDisciplineNoCredit = false;
    let blockedByAccessWindow: { start: string; end: string } | null = null;
    let blockedByAdvanceDays: number | null = null;

    const tierAdvanceDays = evaluateMemberIdentity(state, memberId).bookingAdvanceDays;

    for (const ms of validAtSessionTime) {
      const buckets = state.creditBuckets.filter((b) => b.membershipId === ms.id);
      for (const b of buckets) {
        const supportsDisc = b.disciplineIds.includes(session.disciplineId);
        const supportsMode = b.deliveryModes.includes(session.deliveryMode);
        if (!supportsDisc || !supportsMode) continue;

        if (!isWithinAccessWindow(session.startTime, session.endTime, b.accessWindow)) {
          blockedByAccessWindow = b.accessWindow
            ? { start: b.accessWindow.allowedStartHm, end: b.accessWindow.allowedEndHm }
            : null;
          continue;
        }

        const effectiveAdvanceDays = Math.max(
          ms.policySnapshot.bookingAdvanceDays ?? 7,
          tierAdvanceDays,
        );
        const advanceLimitMs = nowMs + effectiveAdvanceDays * 86_400_000;
        if (sessionStartMs > advanceLimitMs) {
          blockedByAdvanceDays = effectiveAdvanceDays;
          continue;
        }

        if (b.model === 'UNLIMITED' || (b.availableCredits ?? 0) >= 1) {
          eligiblePairs.push({ membership: ms, bucket: b });
        } else {
          matchedDisciplineNoCredit = true;
        }
      }
    }

    // Sort candidate pairs: finite buckets expiring soonest or unlimited access
    eligiblePairs.sort((a, b) => {
      if (a.bucket.model === 'UNLIMITED' && b.bucket.model !== 'UNLIMITED') return -1;
      if (b.bucket.model === 'UNLIMITED' && a.bucket.model !== 'UNLIMITED') return 1;
      return parseMs(a.membership.endsAt) - parseMs(b.membership.endsAt);
    });

    if (preferredMembershipId) {
      // AUD-06: Explicit user selection must NOT silently switch to another membership when invalid
      const preferredEligible = eligiblePairs.find((p) => p.membership.id === preferredMembershipId);
      if (preferredEligible) {
        selectedMembership = preferredEligible.membership;
        selectedBucket = preferredEligible.bucket;
      } else {
        const explicitMs = memberMemberships.find((m) => m.id === preferredMembershipId);
        if (!explicitMs) {
          reasons.push({
            code: 'NOT_FOUND',
            messageVi: 'Không tìm thấy gói hội viên được chỉ định.',
            messageEn: 'Explicitly selected membership was not found.',
          });
        } else if (explicitMs.status === 'FROZEN') {
          reasons.push({
            code: 'MEMBERSHIP_FROZEN',
            messageVi: `Gói được chọn (${explicitMs.planNameSnapshotVi}) đang ở trạng thái bảo lưu.`,
            messageEn: `Selected membership (${explicitMs.planNameSnapshotEn}) is frozen.`,
          });
        } else if (
          (explicitMs.status !== 'ACTIVE' && explicitMs.status !== 'SCHEDULED') ||
          parseMs(explicitMs.startsAt) > sessionStartMs ||
          sessionStartMs > parseMs(explicitMs.endsAt)
        ) {
          reasons.push({
            code: 'MEMBERSHIP_EXPIRED',
            messageVi: `Gói được chọn (${explicitMs.planNameSnapshotVi}) không còn hiệu lực tại thời điểm buổi tập.`,
            messageEn: `Selected membership (${explicitMs.planNameSnapshotEn}) is not valid at session time.`,
          });
        } else {
          const msBuckets = state.creditBuckets.filter((b) => b.membershipId === explicitMs.id);
          const discMatched = msBuckets.filter(
            (b) => b.disciplineIds.includes(session.disciplineId) && b.deliveryModes.includes(session.deliveryMode),
          );
          if (discMatched.length === 0) {
            reasons.push({
              code: 'DISCIPLINE_NOT_ALLOWED',
              messageVi: `Gói được chọn (${explicitMs.planNameSnapshotVi}) không bao gồm bộ môn/hình thức của lớp này.`,
              messageEn: `Selected membership (${explicitMs.planNameSnapshotEn}) does not cover this discipline/mode.`,
            });
          } else {
            const winMatched = discMatched.filter((b) =>
              isWithinAccessWindow(session.startTime, session.endTime, b.accessWindow),
            );
            if (winMatched.length === 0) {
              const w = discMatched[0].accessWindow;
              reasons.push({
                code: 'DISCIPLINE_NOT_ALLOWED',
                messageVi: w
                  ? `Gói được chọn chỉ áp dụng cho khung giờ ${w.allowedStartHm}–${w.allowedEndHm}.`
                  : 'Gói được chọn không hợp lệ cho khung giờ này.',
                messageEn: w
                  ? `Selected membership is restricted to ${w.allowedStartHm}–${w.allowedEndHm}.`
                  : 'Selected membership is outside permitted hours.',
              });
            } else {
              const advDays = Math.max(
                explicitMs.policySnapshot.bookingAdvanceDays ?? 7,
                tierAdvanceDays,
              );
              if (sessionStartMs > nowMs + advDays * 86_400_000) {
                reasons.push({
                  code: 'VALIDATION_ERROR',
                  messageVi: `Gói được chọn chỉ cho phép đặt trước tối đa ${advDays} ngày.`,
                  messageEn: `Selected membership allows booking up to ${advDays} days in advance.`,
                });
              } else {
                reasons.push({
                  code: 'INSUFFICIENT_CREDITS',
                  messageVi: `Gói được chọn (${explicitMs.planNameSnapshotVi}) đã hết lượt khả dụng.`,
                  messageEn: `Selected membership (${explicitMs.planNameSnapshotEn}) has 0 available credits.`,
                });
              }
            }
          }
        }
      }
    } else if (eligiblePairs.length === 0) {
      if (matchedDisciplineNoCredit) {
        reasons.push({
          code: 'INSUFFICIENT_CREDITS',
          messageVi: 'Gói hội viên phù hợp đã hết lượt tập khả dụng.',
          messageEn: 'Matching membership has 0 available credits.',
        });
      } else if (blockedByAccessWindow) {
        reasons.push({
          code: 'DISCIPLINE_NOT_ALLOWED',
          messageVi: `Gói hội viên chỉ áp dụng cho buổi tập hoàn toàn trong khung giờ ${blockedByAccessWindow.start}–${blockedByAccessWindow.end}.`,
          messageEn: `Membership entitlement restricts sessions to ${blockedByAccessWindow.start}–${blockedByAccessWindow.end}.`,
        });
      } else if (blockedByAdvanceDays !== null) {
        reasons.push({
          code: 'VALIDATION_ERROR',
          messageVi: `Chỉ được đặt lịch trước tối đa ${blockedByAdvanceDays} ngày theo chính sách gói.`,
          messageEn: `Bookings can only be made up to ${blockedByAdvanceDays} days in advance.`,
        });
      } else {
        reasons.push({
          code: 'DISCIPLINE_NOT_ALLOWED',
          messageVi: 'Các gói hội viên hiện tại không bao gồm bộ môn hoặc hình thức tập này.',
          messageEn: 'None of your active memberships cover this discipline or service mode.',
        });
      }
    } else {
      selectedMembership = eligiblePairs[0].membership;
      selectedBucket = eligiblePairs[0].bucket;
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

  // AUD-08: Only allow waitlist join when the ONLY non-capacity failures are absent (cannot waitlist with schedule conflict, expired/wrong-hour plan, or past start)
  const blockingReasonsOtherThanFull = reasons.filter((r) => r.code !== 'SESSION_FULL');
  const canJoinWaitlist =
    !canUseCapacity &&
    !alreadyOnWaitlist &&
    blockingReasonsOtherThanFull.length === 0 &&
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

/**
 * Unified Access & Arrival Eligibility Engine shared by checkInMember and enterZone.
 * Prevents bookingId bypass of closures/hours/member suspension and enforces one uniform
 * class arrival window across both explicit bookingId and auto-matched zone entry.
 */
export function evaluateClassArrivalEligibility(
  state: KinetiqDatabaseState,
  input: { memberId: string; areaId?: string; bookingId?: string; atIso?: string },
): UnifiedArrivalEvaluation {
  const arrivalWindowMinutes = getClassArrivalWindowMinutes(state);
  const atIso = input.atIso ?? state.demoClockIso;
  const nowMs = parseMs(atIso);
  const reasons: UnifiedArrivalEvaluation['reasons'] = [];

  const member = state.members.find((m) => m.id === input.memberId);
  const linkedAccount = member ? state.accounts.find((a) => a.memberId === member.id) : undefined;
  if (!member || member.status !== 'ACTIVE' || (linkedAccount && linkedAccount.status !== 'ACTIVE')) {
    reasons.push({
      code: 'PERMISSION_DENIED',
      messageVi: 'Tài khoản hội viên đang bị khóa hoặc tạm ngưng.',
      messageEn: 'Member account is inactive or suspended.',
    });
    return { allowed: false, arrivalWindowMinutes, reasons };
  }

  const accessEndIso = formatVnIso(nowMs + 1000);
  if (
    !isWithinAccessWindow(atIso, accessEndIso, {
      allowedStartHm: state.settings.openHour,
      allowedEndHm: state.settings.closeHour,
    })
  ) {
    reasons.push({
      code: 'RESOURCE_UNAVAILABLE',
      messageVi: `Trung tâm chỉ mở cửa từ ${state.settings.openHour} đến ${state.settings.closeHour}.`,
      messageEn: `Facility operating hours are ${state.settings.openHour}–${state.settings.closeHour}.`,
    });
    return { allowed: false, arrivalWindowMinutes, reasons };
  }

  const closure = findClosureCoveringPoint(state, atIso, input.areaId);
  if (closure) {
    reasons.push({
      code: 'RESOURCE_UNAVAILABLE',
      messageVi: `Khu vực hoặc toàn trung tâm đang đóng cửa: ${closure.titleVi}.`,
      messageEn: `Facility or zone is currently closed: ${closure.titleEn}.`,
    });
    return { allowed: false, arrivalWindowMinutes, reasons };
  }

  const area = input.areaId ? state.areas.find((a) => a.id === input.areaId) : undefined;
  const openAccessEval = evaluateFacilityAccessEligibility(state, member.id, {
    areaId: input.areaId,
    atIso,
  });

  if (input.bookingId) {
    const bk = state.bookings.find(
      (b) => b.id === input.bookingId && b.memberId === member.id && b.status === 'CONFIRMED',
    );
    const ses = bk
      ? state.sessions.find((s) => s.id === bk.sessionId && (!input.areaId || s.areaId === input.areaId))
      : undefined;
    if (!bk || !ses || ses.status !== 'PUBLISHED') {
      reasons.push({
        code: 'DISCIPLINE_NOT_ALLOWED',
        messageVi: area
          ? `Đặt chỗ không hợp lệ cho phân khu ${area.nameVi}.`
          : 'Đặt chỗ lớp học không hợp lệ hoặc không còn ở trạng thái xác nhận.',
        messageEn: area
          ? `Booking is not valid for zone ${area.nameEn}.`
          : 'Class booking is invalid or no longer confirmed.',
      });
      return { allowed: false, arrivalWindowMinutes, reasons };
    }
    const sesClosure = findClosureCoveringPoint(state, atIso, ses.areaId);
    if (sesClosure) {
      reasons.push({
        code: 'RESOURCE_UNAVAILABLE',
        messageVi: `Khu vực lớp ${ses.titleVi} hiện đang đóng cửa: ${sesClosure.titleVi}.`,
        messageEn: `Class zone is closed: ${sesClosure.titleEn}.`,
      });
      return { allowed: false, arrivalWindowMinutes, reasons };
    }
    const bkMs = state.memberships.find((m) => m.id === bk.membershipId);
    if (!bkMs || bkMs.status !== 'ACTIVE' || parseMs(bkMs.startsAt) > nowMs || nowMs > parseMs(bkMs.endsAt)) {
      reasons.push({
        code: bkMs?.status === 'FROZEN' ? 'MEMBERSHIP_FROZEN' : 'MEMBERSHIP_EXPIRED',
        messageVi: 'Gói hội viên gắn với đặt chỗ không còn hiệu lực để check-in.',
        messageEn: 'Membership attached to this booking is not active at arrival time.',
      });
      return { allowed: false, arrivalWindowMinutes, reasons };
    }
    if (nowMs < parseMs(addMinutesIso(ses.startTime, -arrivalWindowMinutes)) || nowMs > parseMs(ses.endTime)) {
      reasons.push({
        code: 'VALIDATION_ERROR',
        messageVi: `Đặt chỗ lớp ${ses.titleVi} chỉ mở xác nhận đến lớp trong ${arrivalWindowMinutes} phút trước giờ tập.`,
        messageEn: `Class ${ses.titleEn} arrival window opens ${arrivalWindowMinutes} minutes before start.`,
      });
      return { allowed: false, arrivalWindowMinutes, reasons };
    }
    return {
      allowed: true,
      arrivalWindowMinutes,
      matchedBooking: bk,
      matchedSession: ses,
      membershipIdUsed: bk.membershipId,
      reasons: [],
    };
  }

  if (openAccessEval.allowed && openAccessEval.selectedMembership) {
    return {
      allowed: true,
      arrivalWindowMinutes,
      membershipIdUsed: openAccessEval.selectedMembership.id,
      reasons: [],
    };
  }

  const autoMatchedBk = state.bookings.find((b) => {
    if (b.memberId !== member.id || b.status !== 'CONFIRMED') return false;
    const ses = state.sessions.find((s) => s.id === b.sessionId && (!input.areaId || s.areaId === input.areaId));
    if (!ses || ses.status !== 'PUBLISHED') return false;
    const ms = state.memberships.find((m) => m.id === b.membershipId);
    if (!ms || ms.status !== 'ACTIVE' || parseMs(ms.startsAt) > nowMs || nowMs > parseMs(ms.endsAt)) return false;
    return nowMs >= parseMs(addMinutesIso(ses.startTime, -arrivalWindowMinutes)) && nowMs <= parseMs(ses.endTime);
  });

  if (autoMatchedBk) {
    const matchedSession = state.sessions.find((s) => s.id === autoMatchedBk.sessionId)!;
    return {
      allowed: true,
      arrivalWindowMinutes,
      matchedBooking: autoMatchedBk,
      matchedSession,
      membershipIdUsed: autoMatchedBk.membershipId,
      reasons: [],
    };
  }

  return {
    allowed: false,
    arrivalWindowMinutes,
    reasons: openAccessEval.reasons,
  };
}
