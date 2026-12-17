import { evaluateBookingEligibility } from '../../domains/bookings/specifications';
import {
  forfeitReservedCredit,
  releaseReservedCredit,
  reserveEntitlementCredit,
} from '../../domains/entitlements/ledger';
import { assertCapability, assertMemberReadScope } from '../../domains/identity/rbac';
import {
  assertNoScheduleConflicts,
  computeEffectiveSessionCapacity,
  getOperationalEquipmentForSession,
} from '../../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { addHoursIso, addMinutesIso, parseMs } from '../../domains/shared/time';
import {
  Booking,
  BookingHold,
  ClassSession,
  KinetiqDatabaseState,
  UserAccount,
  WaitlistEntry,
  WaitlistOffer,
} from '../../domains/shared/types';
import {
  assertOrReplayIdempotency,
  recordCommandIdempotency,
} from '../shared/idempotency';
import {
  addAudit,
  addNotification,
  cloneState,
  findMemberAccountId,
  MutationContext,
  uid,
} from '../shared/transactionBoundary';

export function evaluateWaitlistQueueInDraft(
  draft: KinetiqDatabaseState,
  sessionId: string,
): WaitlistOffer | undefined {
  const session = draft.sessions.find((s) => s.id === sessionId);
  if (!session || session.status !== 'PUBLISHED') return undefined;
  if (parseMs(session.startTime) <= parseMs(draft.demoClockIso)) return undefined;

  const srv = draft.services.find((s) => s.id === session.serviceId);
  const disc = draft.disciplines.find((d) => d.id === session.disciplineId);
  const reqEqType = srv?.requiresEquipmentType ?? disc?.requiresSpecificEquipmentType;

  let firstCreated: WaitlistOffer | undefined;
  const offerMinutes = draft.settings.waitlistOfferDurationMinutes;

  while (computeEffectiveSessionCapacity(draft, session).remainingSpots > 0) {
    const waitingList = draft.waitlistEntries
      .filter((w) => w.sessionId === sessionId && w.status === 'WAITING')
      .sort((a, b) => a.position - b.position);
    if (waitingList.length === 0) break;

    let allocatedUnitId: string | undefined;
    if (reqEqType) {
      const operationalList = getOperationalEquipmentForSession(draft, session);
      const usedEq = new Set<string>();
      draft.bookings
        .filter(
          (b) =>
            b.sessionId === session.id &&
            (b.status === 'CONFIRMED' || b.status === 'ATTENDED') &&
            b.allocatedEquipmentId,
        )
        .forEach((b) => usedEq.add(b.allocatedEquipmentId!));
      draft.bookingHolds
        .filter((h) => h.sessionId === session.id && h.status === 'ACTIVE' && h.allocatedEquipmentId)
        .forEach((h) => usedEq.add(h.allocatedEquipmentId!));
      (draft.trialAppointments ?? [])
        .filter(
          (t) =>
            t.sessionId === session.id &&
            (t.status === 'SCHEDULED' || t.status === 'ARRIVED') &&
            t.allocatedEquipmentId,
        )
        .forEach((t) => usedEq.add(t.allocatedEquipmentId!));
      const spare = operationalList.find((e) => !usedEq.has(e.id));
      if (!spare) break;
      allocatedUnitId = spare.id;
    }

    let promotedThisRound = false;
    for (const candidate of waitingList) {
      const check = evaluateBookingEligibility(draft, candidate.memberId, sessionId);
      const otherFailures = check.reasons.filter((r) => r.code !== 'SESSION_FULL');
      if (otherFailures.length > 0 || !check.selectedMembership || !check.selectedBucket) {
        continue;
      }

      const hold: BookingHold = {
        id: uid('hold'),
        sessionId,
        memberId: candidate.memberId,
        allocatedEquipmentId: allocatedUnitId,
        expiresAt: addMinutesIso(draft.demoClockIso, offerMinutes),
        status: 'ACTIVE',
      };
      draft.bookingHolds.push(hold);

      const offer: WaitlistOffer = {
        id: uid('off'),
        waitlistEntryId: candidate.id,
        sessionId,
        memberId: candidate.memberId,
        holdId: hold.id,
        offeredAt: draft.demoClockIso,
        expiresAt: hold.expiresAt,
        status: 'PENDING',
      };
      draft.waitlistOffers.push(offer);
      candidate.status = 'OFFERED';

      addNotification(draft, {
        recipientActorId: findMemberAccountId(draft, candidate.memberId),
        category: 'WAITLIST',
        titleVi: `Có chỗ trống lớp ${session.titleVi}!`,
        titleEn: `Waitlist Spot Offered: ${session.titleEn}`,
        bodyVi: `Bạn có ${offerMinutes} phút để xác nhận giữ chỗ từ danh sách chờ.`,
        bodyEn: `You have ${offerMinutes} minutes to accept your waitlist spot.`,
        linkTo: '/member/waitlist',
      });
      if (!firstCreated) firstCreated = offer;
      promotedThisRound = true;
      break;
    }
    if (!promotedThisRound) break;
  }

  return firstCreated;
}

export function expireSingleOfferInDraft(draft: KinetiqDatabaseState, offer: WaitlistOffer): void {
  offer.status = 'EXPIRED';
  const wl = draft.waitlistEntries.find((w) => w.id === offer.waitlistEntryId);
  if (wl && wl.status === 'OFFERED') wl.status = 'EXPIRED';
  const hold = draft.bookingHolds.find((h) => h.id === offer.holdId);
  if (hold && hold.status === 'ACTIVE') hold.status = 'EXPIRED';

  addNotification(draft, {
    recipientActorId: findMemberAccountId(draft, offer.memberId),
    category: 'WAITLIST',
    titleVi: 'Đề nghị giữ chỗ danh sách chờ đã hết hạn',
    titleEn: 'Waitlist Offer Expired',
    bodyVi: `Quá thời hạn ${draft.settings.waitlistOfferDurationMinutes} phút xác nhận. Chỗ trống đã được chuyển sang học viên tiếp theo.`,
    bodyEn: `The ${draft.settings.waitlistOfferDurationMinutes}-minute offer window elapsed and capacity moved to the next member.`,
    linkTo: '/member/waitlist',
  });
  evaluateWaitlistQueueInDraft(draft, offer.sessionId);
}

function collectUsedEquipmentIds(
  draft: KinetiqDatabaseState,
  sessionId: string,
  excludeHoldId?: string,
  excludeMemberId?: string,
): Set<string> {
  const used = new Set<string>();
  draft.bookings
    .filter(
      (b) =>
        b.sessionId === sessionId &&
        (b.status === 'CONFIRMED' || b.status === 'ATTENDED') &&
        b.allocatedEquipmentId,
    )
    .forEach((b) => used.add(b.allocatedEquipmentId!));
  draft.bookingHolds
    .filter(
      (h) =>
        h.sessionId === sessionId &&
        h.status === 'ACTIVE' &&
        h.id !== excludeHoldId &&
        (!excludeMemberId || h.memberId !== excludeMemberId) &&
        h.allocatedEquipmentId,
    )
    .forEach((h) => used.add(h.allocatedEquipmentId!));
  (draft.trialAppointments ?? [])
    .filter(
      (t) =>
        t.sessionId === sessionId &&
        (t.status === 'SCHEDULED' || t.status === 'ARRIVED') &&
        t.allocatedEquipmentId,
    )
    .forEach((t) => used.add(t.allocatedEquipmentId!));
  return used;
}

export function checkBookingEligibilityQuery(
  state: KinetiqDatabaseState,
  actor: UserAccount | null,
  memberId: string,
  sessionId: string,
  preferredMembershipId?: string,
) {
  assertMemberReadScope(actor, memberId);
  return evaluateBookingEligibility(state, memberId, sessionId, preferredMembershipId);
}

export function createBookingCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    memberId: string;
    sessionId: string;
    preferredMembershipId?: string;
    idempotencyKey?: string;
  },
): Booking {
  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, input.memberId);
  } else {
    assertCapability(actor, 'BOOK_FOR_MEMBER');
  }

  const state = ctx.getState();
  const canonicalPayload = {
    memberId: input.memberId,
    sessionId: input.sessionId,
    preferredMembershipId: input.preferredMembershipId ?? null,
  };
  const idemRecord = assertOrReplayIdempotency(
    state,
    actor,
    'CREATE_BOOKING',
    input.idempotencyKey,
    canonicalPayload,
  );
  if (idemRecord?.status === 'SUCCEEDED' && idemRecord.resultSummary?.entityId) {
    const existing = state.bookings.find((b) => b.id === idemRecord.resultSummary?.entityId);
    if (existing) return existing;
  }
  if (idemRecord?.status === 'FAILED') {
    throw new KinetiqBusinessError(idemRecord.resultSummary?.errorCode ?? 'VALIDATION_ERROR');
  }

  if (input.idempotencyKey) {
    const existingBk = state.bookings.find((b) => b.idempotencyKey === input.idempotencyKey);
    if (existingBk) {
      if (
        existingBk.memberId !== input.memberId ||
        existingBk.sessionId !== input.sessionId ||
        (input.preferredMembershipId && existingBk.membershipId !== input.preferredMembershipId)
      ) {
        throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
          overrideVi: 'Idempotency key đã được sử dụng cho đặt chỗ khác.',
          overrideEn: 'Idempotency key conflict with a different booking payload.',
        });
      }
      return existingBk;
    }
  }

  const draft = cloneState(state);
  const evalResult = evaluateBookingEligibility(
    draft,
    input.memberId,
    input.sessionId,
    input.preferredMembershipId,
  );

  if (!evalResult.eligible || !evalResult.selectedMembership || !evalResult.selectedBucket) {
    const first = evalResult.reasons[0];
    throw new KinetiqBusinessError(first?.code ?? 'VALIDATION_ERROR', first?.messageVi, {
      overrideVi: first?.messageVi,
      overrideEn: first?.messageEn,
      allReasons: evalResult.reasons,
    });
  }

  const session = draft.sessions.find((s) => s.id === input.sessionId)!;
  let allocatedEquipmentId: string | undefined;
  const srv = draft.services.find((s) => s.id === session.serviceId);
  const disc = draft.disciplines.find((d) => d.id === session.disciplineId);
  const reqEqType = srv?.requiresEquipmentType ?? disc?.requiresSpecificEquipmentType;

  if (reqEqType) {
    const operationalList = getOperationalEquipmentForSession(draft, session);
    const alreadyUsedEqIds = collectUsedEquipmentIds(
      draft,
      session.id,
      evalResult.activeOfferId,
      input.memberId,
    );
    const heldUnitId = evalResult.activeOfferId
      ? draft.waitlistOffers.find((o) => o.id === evalResult.activeOfferId)?.holdId
      : undefined;
    const heldEqId = heldUnitId
      ? draft.bookingHolds.find((h) => h.id === heldUnitId)?.allocatedEquipmentId
      : undefined;
    const preferredHoldEq = heldEqId
      ? operationalList.find((e) => e.id === heldEqId)
      : undefined;
    const freeEq = preferredHoldEq ?? operationalList.find((e) => !alreadyUsedEqIds.has(e.id));
    if (!freeEq) {
      throw new KinetiqBusinessError('SESSION_FULL');
    }
    allocatedEquipmentId = freeEq.id;
  }

  const bookingId = uid('bkg');
  const reservation = reserveEntitlementCredit({
    bucket: evalResult.selectedBucket,
    bookingId,
    actorId: actor?.id ?? input.memberId,
    nowIso: draft.demoClockIso,
    reservations: draft.creditReservations,
    transactions: draft.entitlementTransactions,
  });

  if (evalResult.activeOfferId) {
    const offer = draft.waitlistOffers.find((o) => o.id === evalResult.activeOfferId);
    if (offer) {
      offer.status = 'ACCEPTED';
      const wl = draft.waitlistEntries.find((w) => w.id === offer.waitlistEntryId);
      if (wl) wl.status = 'ACCEPTED';
      const hold = draft.bookingHolds.find((h) => h.id === offer.holdId);
      if (hold) hold.status = 'CONVERTED';
    }
  }

  const booking: Booking = {
    id: bookingId,
    memberId: input.memberId,
    sessionId: session.id,
    membershipId: evalResult.selectedMembership.id,
    bucketId: evalResult.selectedBucket.id,
    creditReservationId: reservation?.id,
    allocatedEquipmentId,
    status: 'CONFIRMED',
    bookedByActorId: actor?.id ?? input.memberId,
    bookedAt: draft.demoClockIso,
    attendanceStatus: 'PENDING',
    idempotencyKey: input.idempotencyKey,
    version: 1,
  };
  draft.bookings.unshift(booking);

  recordCommandIdempotency(draft, {
    key: input.idempotencyKey,
    command: 'CREATE_BOOKING',
    actor,
    canonicalPayload,
    status: 'SUCCEEDED',
    entityId: booking.id,
  });

  addNotification(draft, {
    recipientActorId: findMemberAccountId(draft, input.memberId),
    category: 'BOOKING',
    titleVi: `Xác nhận đặt chỗ: ${session.titleVi}`,
    titleEn: `Booking Confirmed: ${session.titleEn}`,
    bodyVi: allocatedEquipmentId
      ? `Đã giữ chỗ & thiết bị ${allocatedEquipmentId.replace('eq_', '').toUpperCase()} (${evalResult.selectedMembership.planNameSnapshotVi}).`
      : `Đã giữ chỗ thành công với gói ${evalResult.selectedMembership.planNameSnapshotVi}.`,
    bodyEn: `Seat reserved under ${evalResult.selectedMembership.planNameSnapshotEn}.`,
    linkTo: '/member/bookings',
  });
  addAudit(draft, actor, 'BOOKING_CREATED', 'Booking', booking.id, undefined, 'CONFIRMED', session.id);
  ctx.commit(draft);
  return booking;
}

export function bookPersonalTrainingAppointmentCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    memberId: string;
    serviceId: string;
    trainerId: string;
    startTime: string;
    preferredMembershipId?: string;
    idempotencyKey?: string;
  },
): { session: ClassSession; booking: Booking } {
  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, input.memberId);
  } else {
    assertCapability(actor, 'BOOK_FOR_MEMBER');
  }

  const state = ctx.getState();
  const canonicalPayload = {
    memberId: input.memberId,
    serviceId: input.serviceId,
    trainerId: input.trainerId,
    startTimeMs: parseMs(input.startTime),
    preferredMembershipId: input.preferredMembershipId ?? null,
  };
  const idemRecord = assertOrReplayIdempotency(
    state,
    actor,
    'BOOK_PT_APPOINTMENT',
    input.idempotencyKey,
    canonicalPayload,
  );
  if (idemRecord?.status === 'SUCCEEDED' && idemRecord.resultSummary?.entityId) {
    const existingBk = state.bookings.find((b) => b.id === idemRecord.resultSummary?.entityId);
    const existingSes = existingBk ? state.sessions.find((s) => s.id === existingBk.sessionId) : undefined;
    if (existingBk && existingSes) {
      return { session: existingSes, booking: existingBk };
    }
  }

  if (input.idempotencyKey) {
    const existingBk = state.bookings.find((b) => b.idempotencyKey === input.idempotencyKey);
    if (existingBk) {
      const existingSes = state.sessions.find((s) => s.id === existingBk.sessionId);
      if (
        existingBk.memberId !== input.memberId ||
        !existingSes ||
        existingSes.serviceId !== input.serviceId ||
        existingSes.trainerId !== input.trainerId ||
        parseMs(existingSes.startTime) !== parseMs(input.startTime) ||
        (input.preferredMembershipId && existingBk.membershipId !== input.preferredMembershipId)
      ) {
        throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
          overrideVi: 'Idempotency key đã được sử dụng cho lịch hẹn PT khác.',
          overrideEn: 'Idempotency key conflict with a different PT appointment payload.',
        });
      }
      return { session: existingSes, booking: existingBk };
    }
  }

  const draft = cloneState(state);
  const srv = draft.services.find((s) => s.id === input.serviceId && s.deliveryMode === 'APPOINTMENT');
  const member = draft.members.find((m) => m.id === input.memberId);
  const trainer = draft.trainers.find((t) => t.id === input.trainerId);
  if (!srv || !member || !trainer) throw new KinetiqBusinessError('NOT_FOUND');
  const disc = draft.disciplines.find((d) => d.id === srv.disciplineId);
  if (!srv.isActive || !disc?.isActive) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Dịch vụ huấn luyện cá nhân hoặc bộ môn đang tạm ngừng hoạt động.',
      overrideEn: 'Personal training service or discipline is currently inactive.',
    });
  }

  const areaId = srv.requiresEquipmentType === 'PILATES_REFORMER' ? 'area_pilates' : 'area_pt';
  const endTime = addMinutesIso(input.startTime, srv.durationMinutes);
  const conflict = assertNoScheduleConflicts(draft, {
    disciplineId: srv.disciplineId,
    areaId,
    trainerId: trainer.id,
    startTime: input.startTime,
    endTime,
    cleaningBufferMinutes: srv.cleaningBufferMinutes,
    configuredCapacity: 1,
    requiredEquipmentType: srv.requiresEquipmentType,
  });

  const session: ClassSession = {
    id: uid('ses_pt'),
    serviceId: srv.id,
    disciplineId: srv.disciplineId,
    deliveryMode: 'APPOINTMENT',
    areaId,
    trainerId: trainer.id,
    titleVi: `${srv.nameVi}: ${member.fullName} × ${trainer.fullName}`,
    titleEn: `${srv.nameEn}: ${member.fullName} × ${trainer.fullName}`,
    startTime: input.startTime,
    endTime,
    cleaningBufferMinutes: srv.cleaningBufferMinutes,
    configuredCapacity: 1,
    allocatedEquipmentIds: conflict.eligibleEquipmentIds,
    status: 'PUBLISHED',
    isTrialEligible: false,
    version: 1,
  };
  draft.sessions.push(session);

  const evalResult = evaluateBookingEligibility(
    draft,
    input.memberId,
    session.id,
    input.preferredMembershipId,
  );
  if (!evalResult.eligible || !evalResult.selectedMembership || !evalResult.selectedBucket) {
    const first = evalResult.reasons[0];
    throw new KinetiqBusinessError(first?.code ?? 'VALIDATION_ERROR', first?.messageVi, {
      overrideVi: first?.messageVi,
      overrideEn: first?.messageEn,
    });
  }

  const bookingId = uid('bkg');
  const reservation = reserveEntitlementCredit({
    bucket: evalResult.selectedBucket,
    bookingId,
    actorId: actor?.id ?? input.memberId,
    nowIso: draft.demoClockIso,
    reservations: draft.creditReservations,
    transactions: draft.entitlementTransactions,
  });

  const booking: Booking = {
    id: bookingId,
    memberId: input.memberId,
    sessionId: session.id,
    membershipId: evalResult.selectedMembership.id,
    bucketId: evalResult.selectedBucket.id,
    creditReservationId: reservation?.id,
    allocatedEquipmentId: conflict.eligibleEquipmentIds[0],
    status: 'CONFIRMED',
    bookedByActorId: actor?.id ?? input.memberId,
    bookedAt: draft.demoClockIso,
    attendanceStatus: 'PENDING',
    idempotencyKey: input.idempotencyKey,
    version: 1,
  };
  draft.bookings.unshift(booking);

  recordCommandIdempotency(draft, {
    key: input.idempotencyKey,
    command: 'BOOK_PT_APPOINTMENT',
    actor,
    canonicalPayload,
    status: 'SUCCEEDED',
    entityId: booking.id,
    secondaryId: session.id,
  });

  addAudit(draft, actor, 'PT_APPOINTMENT_BOOKED', 'Booking', booking.id, undefined, 'CONFIRMED');
  ctx.commit(draft);
  return { session, booking };
}

export function cancelBookingCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  bookingId: string,
  reason?: string,
  idempotencyKey?: string,
): { booking: Booking; policyApplied: 'TIMELY_RESTORED' | 'LATE_FORFEITED'; offerCreated?: WaitlistOffer } {
  const canonicalPayload = {
    bookingId,
    reason: reason?.trim() ?? null,
  };
  const idem = assertOrReplayIdempotency(
    ctx.getState(),
    actor,
    'CANCEL_BOOKING',
    idempotencyKey,
    canonicalPayload,
  );
  if (idem?.status === 'SUCCEEDED' && idem.resultSummary?.entityId) {
    const existing = ctx.getState().bookings.find((b) => b.id === idem.resultSummary?.entityId);
    if (existing) {
      return {
        booking: existing,
        policyApplied: existing.status === 'CANCELLED_TIMELY' ? 'TIMELY_RESTORED' : 'LATE_FORFEITED',
      };
    }
  }

  const draft = cloneState(ctx.getState());
  const booking = draft.bookings.find((b) => b.id === bookingId);
  if (!booking) throw new KinetiqBusinessError('NOT_FOUND');

  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, booking.memberId);
  } else {
    assertCapability(actor, 'BOOK_FOR_MEMBER');
  }

  if (booking.status !== 'CONFIRMED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chỉ có thể hủy đặt chỗ đang ở trạng thái CONFIRMED.',
      overrideEn: 'Only CONFIRMED bookings can be cancelled.',
    });
  }

  const session = draft.sessions.find((s) => s.id === booking.sessionId)!;
  const ms = draft.memberships.find((m) => m.id === booking.membershipId);
  const deadlineHours = ms?.policySnapshot.cancellationDeadlineHours ?? draft.settings.cancellationDeadlineHours;
  const cutoffIso = addHoursIso(session.startTime, -deadlineHours);
  const isTimely = parseMs(draft.demoClockIso) <= parseMs(cutoffIso);

  const bucket = draft.creditBuckets.find((b) => b.id === booking.bucketId);
  const res = draft.creditReservations.find((r) => r.id === booking.creditReservationId);

  if (isTimely) {
    booking.status = 'CANCELLED_TIMELY';
    if (bucket) {
      releaseReservedCredit({
        bucket,
        reservation: res,
        bookingId: booking.id,
        actorId: actor?.id ?? booking.memberId,
        reason: reason ?? 'Timely cancellation before cutoff',
        nowIso: draft.demoClockIso,
        transactions: draft.entitlementTransactions,
      });
    }
  } else {
    booking.status = 'CANCELLED_LATE';
    if (bucket && (ms?.policySnapshot.lateCancelForfeitsCredit ?? true)) {
      forfeitReservedCredit({
        bucket,
        reservation: res,
        bookingId: booking.id,
        actorId: actor?.id ?? booking.memberId,
        reason: reason ?? `Late cancellation within ${deadlineHours}h window`,
        nowIso: draft.demoClockIso,
        transactions: draft.entitlementTransactions,
      });
    } else if (bucket) {
      releaseReservedCredit({
        bucket,
        reservation: res,
        bookingId: booking.id,
        actorId: actor?.id ?? booking.memberId,
        reason: reason ?? 'Late cancellation policy allowed restore',
        nowIso: draft.demoClockIso,
        transactions: draft.entitlementTransactions,
      });
    }
  }

  booking.cancelledAt = draft.demoClockIso;
  booking.cancellationReason = reason;
  booking.version += 1;

  if (session.deliveryMode === 'APPOINTMENT') {
    session.status = 'CANCELLED';
    session.notes = reason ?? 'PT appointment cancelled';
    session.version += 1;
    draft.resourceAllocations
      .filter((a) => a.sessionId === session.id && a.status !== 'RELEASED')
      .forEach((a) => {
        a.status = 'RELEASED';
      });
  }

  const offerCreated = evaluateWaitlistQueueInDraft(draft, session.id);

  addNotification(draft, {
    recipientActorId: findMemberAccountId(draft, booking.memberId),
    category: 'BOOKING',
    titleVi: isTimely ? 'Hủy lịch đúng hạn — Đã hoàn lượt tập' : 'Hủy lịch trễ hạn — Khấu trừ lượt',
    titleEn: isTimely ? 'Timely Cancellation — Credit Restored' : 'Late Cancellation — Credit Forfeited',
    bodyVi: isTimely
      ? `Đặt chỗ lớp ${session.titleVi} đã được hủy đúng hạn và hoàn lại lượt tập.`
      : `Hủy lớp ${session.titleVi} dưới ${deadlineHours} giờ trước giờ tập nên lượt đặt trước bị khấu trừ theo chính sách.`,
    bodyEn: isTimely
      ? `Booking for ${session.titleEn} cancelled in time; credit restored.`
      : `Cancelled within ${deadlineHours}h of start; credit forfeited per policy.`,
    linkTo: '/member/bookings',
  });

  recordCommandIdempotency(draft, {
    key: idempotencyKey,
    command: 'CANCEL_BOOKING',
    actor,
    canonicalPayload,
    status: 'SUCCEEDED',
    entityId: booking.id,
  });
  addAudit(
    draft,
    actor,
    isTimely ? 'BOOKING_CANCELLED_TIMELY' : 'BOOKING_CANCELLED_LATE',
    'Booking',
    booking.id,
    'CONFIRMED',
    booking.status,
    reason,
  );
  ctx.commit(draft);
  return {
    booking,
    policyApplied: isTimely ? 'TIMELY_RESTORED' : 'LATE_FORFEITED',
    offerCreated,
  };
}

export function rescheduleBookingCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    bookingId: string;
    targetSessionId: string;
    preferredMembershipId?: string;
    reason?: string;
    idempotencyKey?: string;
  },
): { cancelledBooking: Booking; newBooking: Booking } {
  const state = ctx.getState();
  const canonicalPayload = {
    bookingId: input.bookingId,
    targetSessionId: input.targetSessionId,
    preferredMembershipId: input.preferredMembershipId ?? null,
    reason: input.reason?.trim() ?? null,
  };
  const idemRecord = assertOrReplayIdempotency(
    state,
    actor,
    'RESCHEDULE_BOOKING',
    input.idempotencyKey,
    canonicalPayload,
  );
  if (idemRecord?.status === 'SUCCEEDED' && idemRecord.resultSummary?.entityId) {
    const newBk = state.bookings.find((b) => b.id === idemRecord.resultSummary?.entityId);
    const oldBk = state.bookings.find((b) => b.id === idemRecord.resultSummary?.secondaryId);
    if (newBk && oldBk) return { cancelledBooking: oldBk, newBooking: newBk };
  }

  const draft = cloneState(state);
  const oldBooking = draft.bookings.find((b) => b.id === input.bookingId);
  if (!oldBooking) throw new KinetiqBusinessError('NOT_FOUND');

  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, oldBooking.memberId);
  } else {
    assertCapability(actor, 'BOOK_FOR_MEMBER');
  }

  if (oldBooking.status !== 'CONFIRMED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chỉ có thể đổi lịch cho đặt chỗ đang ở trạng thái CONFIRMED.',
      overrideEn: 'Only CONFIRMED bookings can be rescheduled.',
    });
  }

  if (oldBooking.sessionId === input.targetSessionId) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Buổi tập đích phải khác buổi tập hiện tại.',
      overrideEn: 'Target session must differ from the current session.',
    });
  }

  const oldSession = draft.sessions.find((s) => s.id === oldBooking.sessionId);
  const targetSession = draft.sessions.find((s) => s.id === input.targetSessionId);
  if (!oldSession || !targetSession) throw new KinetiqBusinessError('NOT_FOUND');

  const ms = draft.memberships.find((m) => m.id === oldBooking.membershipId);
  const deadlineHours =
    ms?.policySnapshot.cancellationDeadlineHours ?? draft.settings.cancellationDeadlineHours;
  const cutoffIso = addHoursIso(oldSession.startTime, -deadlineHours);
  if (parseMs(draft.demoClockIso) > parseMs(cutoffIso)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Đã quá hạn chót đổi lịch miễn phí (${deadlineHours} giờ trước giờ tập).`,
      overrideEn: `Rescheduling cutoff (${deadlineHours}h prior) has passed.`,
    });
  }

  oldBooking.status = 'CANCELLED_TIMELY';
  oldBooking.cancelledAt = draft.demoClockIso;
  oldBooking.cancellationReason = input.reason ?? `Rescheduled to ${input.targetSessionId}`;
  oldBooking.version += 1;
  if (oldSession.deliveryMode === 'APPOINTMENT') {
    oldSession.status = 'CANCELLED';
    oldSession.version += 1;
  }
  const oldBucket = draft.creditBuckets.find((b) => b.id === oldBooking.bucketId);
  const oldRes = draft.creditReservations.find((r) => r.id === oldBooking.creditReservationId);
  if (oldBucket) {
    releaseReservedCredit({
      bucket: oldBucket,
      reservation: oldRes,
      bookingId: oldBooking.id,
      actorId: actor?.id ?? oldBooking.memberId,
      reason: `Rescheduled to ${input.targetSessionId}`,
      nowIso: draft.demoClockIso,
      transactions: draft.entitlementTransactions,
    });
  }

  const evalResult = evaluateBookingEligibility(
    draft,
    oldBooking.memberId,
    input.targetSessionId,
    input.preferredMembershipId ?? oldBooking.membershipId,
  );
  if (!evalResult.eligible || !evalResult.selectedMembership || !evalResult.selectedBucket) {
    const first = evalResult.reasons[0];
    throw new KinetiqBusinessError(first?.code ?? 'VALIDATION_ERROR', first?.messageVi, {
      overrideVi: first?.messageVi,
      overrideEn: first?.messageEn,
      allReasons: evalResult.reasons,
    });
  }

  let allocatedEquipmentId: string | undefined;
  const srv = draft.services.find((s) => s.id === targetSession.serviceId);
  const disc = draft.disciplines.find((d) => d.id === targetSession.disciplineId);
  const reqEqType = srv?.requiresEquipmentType ?? disc?.requiresSpecificEquipmentType;

  const matchedActiveOffer = evalResult.activeOfferId
    ? draft.waitlistOffers.find((o) => o.id === evalResult.activeOfferId)
    : undefined;
  const matchedActiveHold = matchedActiveOffer
    ? draft.bookingHolds.find((h) => h.id === matchedActiveOffer.holdId)
    : undefined;

  if (reqEqType) {
    const operationalList = getOperationalEquipmentForSession(draft, targetSession);
    const alreadyUsedEqIds = collectUsedEquipmentIds(
      draft,
      targetSession.id,
      matchedActiveHold?.id,
    );
    const holdPreferredEq = matchedActiveHold?.allocatedEquipmentId
      ? operationalList.find((e) => e.id === matchedActiveHold.allocatedEquipmentId && !alreadyUsedEqIds.has(e.id))
      : undefined;
    const freeEq = holdPreferredEq ?? operationalList.find((e) => !alreadyUsedEqIds.has(e.id));
    if (!freeEq) {
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE');
    }
    allocatedEquipmentId = freeEq.id;
  }

  const newBookingId = uid('bkg');
  const reservation = reserveEntitlementCredit({
    bucket: evalResult.selectedBucket,
    bookingId: newBookingId,
    actorId: actor?.id ?? oldBooking.memberId,
    nowIso: draft.demoClockIso,
    reservations: draft.creditReservations,
    transactions: draft.entitlementTransactions,
  });

  if (matchedActiveOffer) {
    matchedActiveOffer.status = 'ACCEPTED';
    const wl = draft.waitlistEntries.find((w) => w.id === matchedActiveOffer.waitlistEntryId);
    if (wl) wl.status = 'ACCEPTED';
    if (matchedActiveHold) matchedActiveHold.status = 'CONVERTED';
  }

  const newBooking: Booking = {
    id: newBookingId,
    memberId: oldBooking.memberId,
    sessionId: targetSession.id,
    membershipId: evalResult.selectedMembership.id,
    bucketId: evalResult.selectedBucket.id,
    creditReservationId: reservation?.id,
    allocatedEquipmentId,
    status: 'CONFIRMED',
    bookedByActorId: actor?.id ?? oldBooking.memberId,
    bookedAt: draft.demoClockIso,
    attendanceStatus: 'PENDING',
    idempotencyKey: input.idempotencyKey,
    version: 1,
  };
  draft.bookings.unshift(newBooking);

  evaluateWaitlistQueueInDraft(draft, oldSession.id);
  recordCommandIdempotency(draft, {
    key: input.idempotencyKey,
    command: 'RESCHEDULE_BOOKING',
    actor,
    canonicalPayload,
    status: 'SUCCEEDED',
    entityId: newBooking.id,
    secondaryId: oldBooking.id,
  });
  addNotification(draft, {
    recipientActorId: findMemberAccountId(draft, oldBooking.memberId),
    category: 'BOOKING',
    titleVi: 'Đổi lịch tập thành công',
    titleEn: 'Booking Rescheduled',
    bodyVi: `Đã chuyển từ ${oldSession.titleVi} sang ${targetSession.titleVi}.`,
    bodyEn: `Moved booking from ${oldSession.titleEn} to ${targetSession.titleEn}.`,
    linkTo: '/member/bookings',
  });
  addAudit(draft, actor, 'BOOKING_RESCHEDULED', 'Booking', newBooking.id, oldBooking.id, 'CONFIRMED', targetSession.id);
  ctx.commit(draft);
  return { cancelledBooking: oldBooking, newBooking };
}

export function joinWaitlistCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  memberId: string,
  sessionId: string,
): WaitlistEntry {
  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, memberId);
  } else {
    assertCapability(actor, 'BOOK_FOR_MEMBER');
  }

  const draft = cloneState(ctx.getState());
  const evalResult = evaluateBookingEligibility(draft, memberId, sessionId);
  if (!evalResult.canJoinWaitlist || !evalResult.selectedMembership) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể tham gia danh sách chờ (lớp còn chỗ, đã đặt trước hoặc gói không hợp lệ).',
      overrideEn: 'Cannot join waitlist (spots open, duplicate entry, or invalid membership).',
    });
  }

  const activeQueue = draft.waitlistEntries.filter(
    (w) => w.sessionId === sessionId && (w.status === 'WAITING' || w.status === 'OFFERED'),
  );
  const entry: WaitlistEntry = {
    id: uid('wl'),
    sessionId,
    memberId,
    membershipId: evalResult.selectedMembership.id,
    joinedAt: draft.demoClockIso,
    position: activeQueue.length + 1,
    status: 'WAITING',
  };
  draft.waitlistEntries.push(entry);
  addAudit(draft, actor, 'WAITLIST_JOINED', 'WaitlistEntry', entry.id, undefined, 'WAITING');
  ctx.commit(draft);
  return entry;
}

export function leaveWaitlistCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  waitlistEntryId: string,
): WaitlistEntry {
  const draft = cloneState(ctx.getState());
  const entry = draft.waitlistEntries.find((w) => w.id === waitlistEntryId);
  if (!entry) throw new KinetiqBusinessError('NOT_FOUND');

  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, entry.memberId);
  } else {
    assertCapability(actor, 'BOOK_FOR_MEMBER');
  }

  const prev = entry.status;
  entry.status = 'LEFT';

  const pendingOffer = draft.waitlistOffers.find(
    (o) => o.waitlistEntryId === entry.id && o.status === 'PENDING',
  );
  if (pendingOffer) {
    pendingOffer.status = 'CANCELLED';
    const hold = draft.bookingHolds.find((h) => h.id === pendingOffer.holdId);
    if (hold) hold.status = 'RELEASED';
    evaluateWaitlistQueueInDraft(draft, entry.sessionId);
  }

  addAudit(draft, actor, 'WAITLIST_LEFT', 'WaitlistEntry', entry.id, prev, 'LEFT');
  ctx.commit(draft);
  return entry;
}

export function acceptWaitlistOfferCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  offerId: string,
): Booking {
  const draft = cloneState(ctx.getState());
  const offer = draft.waitlistOffers.find((o) => o.id === offerId);
  if (!offer) throw new KinetiqBusinessError('NOT_FOUND');

  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, offer.memberId);
  } else {
    assertCapability(actor, 'BOOK_FOR_MEMBER');
  }

  if (offer.status !== 'PENDING' || parseMs(offer.expiresAt) <= parseMs(draft.demoClockIso)) {
    if (offer.status === 'PENDING') {
      expireSingleOfferInDraft(draft, offer);
      ctx.commit(draft);
    }
    throw new KinetiqBusinessError('OFFER_EXPIRED');
  }

  const evalResult = evaluateBookingEligibility(draft, offer.memberId, offer.sessionId);
  if (!evalResult.eligible || !evalResult.selectedMembership || !evalResult.selectedBucket) {
    const first = evalResult.reasons[0];
    offer.status = 'CANCELLED';
    const wl = draft.waitlistEntries.find((w) => w.id === offer.waitlistEntryId);
    if (wl && wl.status === 'OFFERED') wl.status = 'CANCELLED';
    const hold = draft.bookingHolds.find((h) => h.id === offer.holdId);
    if (hold && hold.status === 'ACTIVE') hold.status = 'RELEASED';
    evaluateWaitlistQueueInDraft(draft, offer.sessionId);
    addAudit(
      draft,
      actor,
      'WAITLIST_OFFER_INVALIDATED',
      'WaitlistOffer',
      offer.id,
      'PENDING',
      'CANCELLED',
      first?.code,
    );
    ctx.commit(draft);
    throw new KinetiqBusinessError(first?.code ?? 'VALIDATION_ERROR', first?.messageVi, {
      overrideVi: first?.messageVi,
      overrideEn: first?.messageEn,
    });
  }

  const session = draft.sessions.find((s) => s.id === offer.sessionId)!;
  const hold = draft.bookingHolds.find((h) => h.id === offer.holdId);
  const wl = draft.waitlistEntries.find((w) => w.id === offer.waitlistEntryId);

  let allocatedEquipmentId: string | undefined;
  const srv = draft.services.find((s) => s.id === session.serviceId);
  const disc = draft.disciplines.find((d) => d.id === session.disciplineId);
  const reqEqType = srv?.requiresEquipmentType ?? disc?.requiresSpecificEquipmentType;

  if (reqEqType) {
    const operationalList = getOperationalEquipmentForSession(draft, session);
    const usedEqIds = collectUsedEquipmentIds(draft, session.id, hold?.id);
    const heldUnit = hold?.allocatedEquipmentId
      ? operationalList.find((e) => e.id === hold.allocatedEquipmentId && !usedEqIds.has(e.id))
      : undefined;
    const freeEq = heldUnit ?? operationalList.find((e) => !usedEqIds.has(e.id));
    if (!freeEq) {
      offer.status = 'CANCELLED';
      if (wl && wl.status === 'OFFERED') wl.status = 'CANCELLED';
      if (hold && hold.status === 'ACTIVE') hold.status = 'RELEASED';
      addAudit(
        draft,
        actor,
        'WAITLIST_OFFER_INVALIDATED',
        'WaitlistOffer',
        offer.id,
        'PENDING',
        'CANCELLED',
        'RESOURCE_UNAVAILABLE',
      );
      ctx.commit(draft);
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
        overrideVi: 'Thiết bị được giữ cho đề nghị waitlist không còn khả dụng để xác nhận.',
        overrideEn: 'Required equipment for this waitlist offer is no longer available.',
      });
    }
    allocatedEquipmentId = freeEq.id;
  }

  const bookingId = uid('bkg');
  const reservation = reserveEntitlementCredit({
    bucket: evalResult.selectedBucket,
    bookingId,
    actorId: actor?.id ?? offer.memberId,
    nowIso: draft.demoClockIso,
    reservations: draft.creditReservations,
    transactions: draft.entitlementTransactions,
  });

  offer.status = 'ACCEPTED';
  if (wl) wl.status = 'ACCEPTED';
  if (hold) hold.status = 'CONVERTED';

  const booking: Booking = {
    id: bookingId,
    memberId: offer.memberId,
    sessionId: session.id,
    membershipId: evalResult.selectedMembership.id,
    bucketId: evalResult.selectedBucket.id,
    creditReservationId: reservation?.id,
    allocatedEquipmentId,
    status: 'CONFIRMED',
    bookedByActorId: actor?.id ?? offer.memberId,
    bookedAt: draft.demoClockIso,
    attendanceStatus: 'PENDING',
    version: 1,
  };
  draft.bookings.unshift(booking);

  addAudit(draft, actor, 'WAITLIST_OFFER_ACCEPTED', 'WaitlistOffer', offer.id, 'PENDING', 'ACCEPTED');
  ctx.commit(draft);
  return booking;
}

export function rejectWaitlistOfferCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  offerId: string,
): { offer: WaitlistOffer; promotedOffer?: WaitlistOffer } {
  const draft = cloneState(ctx.getState());
  const offer = draft.waitlistOffers.find((o) => o.id === offerId);
  if (!offer) throw new KinetiqBusinessError('NOT_FOUND');

  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, offer.memberId);
  } else {
    assertCapability(actor, 'BOOK_FOR_MEMBER');
  }

  if (offer.status !== 'PENDING' || parseMs(offer.expiresAt) <= parseMs(draft.demoClockIso)) {
    if (offer.status === 'PENDING') {
      expireSingleOfferInDraft(draft, offer);
      ctx.commit(draft);
    }
    throw new KinetiqBusinessError('OFFER_EXPIRED');
  }

  offer.status = 'DECLINED';
  const wl = draft.waitlistEntries.find((w) => w.id === offer.waitlistEntryId);
  if (wl && wl.status === 'OFFERED') wl.status = 'LEFT';
  const hold = draft.bookingHolds.find((h) => h.id === offer.holdId);
  if (hold && hold.status === 'ACTIVE') hold.status = 'RELEASED';

  const promotedOffer = evaluateWaitlistQueueInDraft(draft, offer.sessionId);
  addAudit(draft, actor, 'WAITLIST_OFFER_DECLINED', 'WaitlistOffer', offer.id, 'PENDING', 'DECLINED');
  ctx.commit(draft);
  return { offer, promotedOffer };
}
