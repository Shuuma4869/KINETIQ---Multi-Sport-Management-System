import {
  evaluateBookingEligibility,
  evaluateClassArrivalEligibility,
  evaluateFacilityAccessEligibility,
} from '../../domains/bookings/specifications';
import {
  adjustBucketCredits,
  consumeReservedCredit,
  forfeitReservedCredit,
  releaseReservedCredit,
} from '../../domains/entitlements/ledger';
import { assertCapability, assertTrainerSessionScope } from '../../domains/identity/rbac';
import {
  assertNoScheduleConflicts,
  checkScheduleConflicts,
  computeEffectiveSessionCapacity,
  getOperationalEquipmentForSession,
} from '../../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  addDaysIso,
  addMinutesIso,
  buildVnIso,
  getVnDateKey,
  getVnDayOfWeek,
  parseMs,
} from '../../domains/shared/time';
import {
  AttendanceStatus,
  Booking,
  ClassSession,
  EquipmentTechnicalStatus,
  FacilityVisit,
  KinetiqDatabaseState,
  MaintenanceImpactCase,
  MaintenanceWorkOrder,
  ScheduleSeries,
  UserAccount,
  ZoneAccess,
} from '../../domains/shared/types';
import {
  addAudit,
  addNotification,
  cloneState,
  findMemberAccountId,
  MutationContext,
  uid,
} from '../shared/transactionBoundary';
import { evaluateWaitlistQueueInDraft } from './bookingHandlers';

export function createSessionCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    serviceId: string;
    areaId: string;
    trainerId: string;
    startTime: string;
    configuredCapacity?: number;
    publishImmediately: boolean;
    titleVi?: string;
    titleEn?: string;
    notes?: string;
  },
): ClassSession {
  const auth = assertCapability(actor, 'MANAGE_SCHEDULE');
  const draft = cloneState(ctx.getState());
  const srv = draft.services.find((s) => s.id === input.serviceId);
  if (!srv) throw new KinetiqBusinessError('NOT_FOUND');
  const disc = draft.disciplines.find((d) => d.id === srv.disciplineId);
  if (!srv.isActive || !disc?.isActive) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Bộ môn hoặc dịch vụ của buổi tập đang tạm ngừng hoạt động.',
      overrideEn: 'Discipline or service offering for this session is currently inactive.',
    });
  }

  const endTime = addMinutesIso(input.startTime, srv.durationMinutes);
  const conflictCheck = assertNoScheduleConflicts(draft, {
    disciplineId: srv.disciplineId,
    areaId: input.areaId,
    trainerId: input.trainerId,
    startTime: input.startTime,
    endTime,
    cleaningBufferMinutes: srv.cleaningBufferMinutes,
    configuredCapacity: input.configuredCapacity ?? srv.defaultCapacity,
    requiredEquipmentType: srv.requiresEquipmentType,
  });

  const session: ClassSession = {
    id: uid('ses'),
    serviceId: srv.id,
    disciplineId: srv.disciplineId,
    deliveryMode: srv.deliveryMode,
    areaId: input.areaId,
    trainerId: input.trainerId,
    titleVi: input.titleVi?.trim() || srv.nameVi,
    titleEn: input.titleEn?.trim() || srv.nameEn,
    startTime: input.startTime,
    endTime,
    cleaningBufferMinutes: srv.cleaningBufferMinutes,
    configuredCapacity: input.configuredCapacity ?? srv.defaultCapacity,
    allocatedEquipmentIds: conflictCheck.eligibleEquipmentIds,
    status: input.publishImmediately ? 'PUBLISHED' : 'DRAFT',
    isTrialEligible: srv.deliveryMode === 'GROUP_CLASS',
    notes: input.notes,
    version: 1,
  };

  draft.sessions.push(session);
  addAudit(draft, auth, 'SESSION_CREATED', 'ClassSession', session.id, undefined, session.status);
  ctx.commit(draft);
  return session;
}

export function createRecurringSeriesCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    serviceId: string;
    areaId: string;
    trainerId: string;
    weekdays: number[];
    startTimeLocal: string;
    effectiveFromDate: string;
    weeksCount: number;
    configuredCapacity?: number;
    skipConflicts?: boolean;
  },
): { series: ScheduleSeries; createdSessions: ClassSession[]; skippedDates: string[] } {
  const auth = assertCapability(actor, 'MANAGE_SCHEDULE');
  const draft = cloneState(ctx.getState());
  const srv = draft.services.find((s) => s.id === input.serviceId);
  if (!srv) throw new KinetiqBusinessError('NOT_FOUND');
  const disc = draft.disciplines.find((d) => d.id === srv.disciplineId);
  if (!srv.isActive || !disc?.isActive) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Bộ môn hoặc dịch vụ của buổi tập đang tạm ngừng hoạt động.',
      overrideEn: 'Discipline or service offering for this session is currently inactive.',
    });
  }

  const series: ScheduleSeries = {
    id: uid('ser'),
    serviceId: srv.id,
    disciplineId: srv.disciplineId,
    areaId: input.areaId,
    trainerId: input.trainerId,
    weekdays: input.weekdays,
    startTimeLocal: input.startTimeLocal,
    durationMinutes: srv.durationMinutes,
    effectiveFrom: buildVnIso(input.effectiveFromDate, input.startTimeLocal),
    effectiveUntil: addDaysIso(buildVnIso(input.effectiveFromDate, input.startTimeLocal), input.weeksCount * 7),
    configuredCapacity: input.configuredCapacity ?? srv.defaultCapacity,
    status: 'ACTIVE',
  };

  const createdSessions: ClassSession[] = [];
  const skippedDates: string[] = [];
  const totalDays = input.weeksCount * 7;

  for (let d = 0; d < totalDays; d++) {
    const candidateIso = addDaysIso(buildVnIso(input.effectiveFromDate, input.startTimeLocal), d);
    if (!input.weekdays.includes(getVnDayOfWeek(candidateIso))) continue;
    const endTime = addMinutesIso(candidateIso, srv.durationMinutes);
    const conflict = checkScheduleConflicts(draft, {
      disciplineId: srv.disciplineId,
      areaId: input.areaId,
      trainerId: input.trainerId,
      startTime: candidateIso,
      endTime,
      cleaningBufferMinutes: srv.cleaningBufferMinutes,
      configuredCapacity: series.configuredCapacity,
      requiredEquipmentType: srv.requiresEquipmentType,
    });
    if (conflict.hasConflict) {
      if (input.skipConflicts) {
        skippedDates.push(getVnDateKey(candidateIso));
        continue;
      }
      throw new KinetiqBusinessError(conflict.conflicts[0].code, conflict.conflicts[0].messageVi, {
        overrideVi: `Xung đột lịch định kỳ ngày ${getVnDateKey(candidateIso)}: ${conflict.conflicts[0].messageVi}`,
        overrideEn: `Recurring conflict on ${getVnDateKey(candidateIso)}: ${conflict.conflicts[0].messageEn}`,
      });
    }
    const ses: ClassSession = {
      id: uid('ses'),
      seriesId: series.id,
      serviceId: srv.id,
      disciplineId: srv.disciplineId,
      deliveryMode: srv.deliveryMode,
      areaId: input.areaId,
      trainerId: input.trainerId,
      titleVi: srv.nameVi,
      titleEn: srv.nameEn,
      startTime: candidateIso,
      endTime,
      cleaningBufferMinutes: srv.cleaningBufferMinutes,
      configuredCapacity: series.configuredCapacity,
      allocatedEquipmentIds: conflict.eligibleEquipmentIds,
      status: 'PUBLISHED',
      isTrialEligible: true,
      version: 1,
    };
    draft.sessions.push(ses);
    createdSessions.push(ses);
  }

  draft.scheduleSeries.push(series);
  addAudit(
    draft,
    auth,
    'RECURRING_SERIES_CREATED',
    'ScheduleSeries',
    series.id,
    undefined,
    `${createdSessions.length} sessions`,
  );
  ctx.commit(draft);
  return { series, createdSessions, skippedDates };
}

export function updateSessionWithScopeCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  sessionId: string,
  patch: {
    trainerId?: string;
    areaId?: string;
    startTime?: string;
    applyToFutureInSeries?: boolean;
    confirmAffectedMembers?: boolean;
  },
): ClassSession {
  const auth = assertCapability(actor, 'MANAGE_SCHEDULE');
  const draft = cloneState(ctx.getState());
  const session = draft.sessions.find((s) => s.id === sessionId);
  if (!session) throw new KinetiqBusinessError('NOT_FOUND');

  const srv = draft.services.find((s) => s.id === session.serviceId)!;
  const targets =
    patch.applyToFutureInSeries && session.seriesId
      ? draft.sessions.filter(
          (s) =>
            s.seriesId === session.seriesId &&
            parseMs(s.startTime) >= parseMs(session.startTime) &&
            s.status !== 'CANCELLED',
        )
      : [session];

  for (const tgt of targets) {
    const nextTrainerId = patch.trainerId ?? tgt.trainerId;
    const nextAreaId = patch.areaId ?? tgt.areaId;
    const nextStart = tgt.id === session.id && patch.startTime ? patch.startTime : tgt.startTime;
    const nextEnd = addMinutesIso(nextStart, srv.durationMinutes);

    assertNoScheduleConflicts(draft, {
      excludeSessionId: tgt.id,
      disciplineId: tgt.disciplineId,
      areaId: nextAreaId,
      trainerId: nextTrainerId,
      startTime: nextStart,
      endTime: nextEnd,
      cleaningBufferMinutes: tgt.cleaningBufferMinutes,
      configuredCapacity: tgt.configuredCapacity,
      requiredEquipmentType: srv.requiresEquipmentType,
    });

    const activeBookings = draft.bookings.filter(
      (b) => b.sessionId === tgt.id && b.status === 'CONFIRMED',
    );
    if (activeBookings.length > 0 && !patch.confirmAffectedMembers) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: `Lớp có ${activeBookings.length} học viên đã đặt chỗ. Vui lòng xác nhận thông báo cho học viên trước khi cập nhật.`,
        overrideEn: `Session has ${activeBookings.length} confirmed bookings. Explicit confirmation required.`,
      });
    }

    const prevTrainer = tgt.trainerId;
    tgt.trainerId = nextTrainerId;
    tgt.areaId = nextAreaId;
    tgt.startTime = nextStart;
    tgt.endTime = nextEnd;
    tgt.version += 1;

    if (prevTrainer !== nextTrainerId) {
      for (const bk of activeBookings) {
        addNotification(draft, {
          recipientActorId: findMemberAccountId(draft, bk.memberId),
          category: 'SCHEDULE',
          titleVi: 'Thay đổi huấn luyện viên lớp học',
          titleEn: 'Trainer Substitution Notice',
          bodyVi: `Lớp ${tgt.titleVi} có sự điều chỉnh huấn luyện viên phụ trách.`,
          bodyEn: `Trainer assignment updated for ${tgt.titleEn}.`,
          linkTo: '/member/bookings',
        });
      }
    }

    for (const bk of activeBookings) {
      const evalAfter = evaluateBookingEligibility(draft, bk.memberId, tgt.id, bk.membershipId);
      const invalidReasons = evalAfter.reasons.filter(
        (r) => r.code !== 'DUPLICATE_BOOKING' && r.code !== 'SESSION_FULL',
      );
      if (invalidReasons.length > 0) {
        throw new KinetiqBusinessError(invalidReasons[0].code, invalidReasons[0].messageVi, {
          overrideVi: `Cập nhật lịch làm ảnh hưởng đặt chỗ ${bk.id}: ${invalidReasons[0].messageVi}`,
          overrideEn: `Schedule change invalidates booking ${bk.id}: ${invalidReasons[0].messageEn}`,
        });
      }
    }
  }

  addAudit(draft, auth, 'SESSION_UPDATED', 'ClassSession', session.id);
  ctx.commit(draft);
  return session;
}

export function previewSessionModificationImpactQuery(
  state: KinetiqDatabaseState,
  sessionId: string,
  patch: { trainerId?: string; areaId?: string; startTime?: string; applyToFutureInSeries?: boolean },
) {
  const draft = cloneState(state);
  const session = draft.sessions.find((s) => s.id === sessionId);
  if (!session) throw new KinetiqBusinessError('NOT_FOUND');
  const srv = draft.services.find((s) => s.id === session.serviceId)!;
  const targets =
    patch.applyToFutureInSeries && session.seriesId
      ? draft.sessions.filter(
          (s) =>
            s.seriesId === session.seriesId &&
            parseMs(s.startTime) >= parseMs(session.startTime) &&
            s.status !== 'CANCELLED',
        )
      : [session];

  const conflicts: string[] = [];
  let affectedBookingsCount = 0;
  let affectedHoldsCount = 0;
  for (const tgt of targets) {
    const nextTrainerId = patch.trainerId ?? tgt.trainerId;
    const nextAreaId = patch.areaId ?? tgt.areaId;
    const nextStart = tgt.id === session.id && patch.startTime ? patch.startTime : tgt.startTime;
    const nextEnd = addMinutesIso(nextStart, srv.durationMinutes);
    const chk = checkScheduleConflicts(draft, {
      excludeSessionId: tgt.id,
      disciplineId: tgt.disciplineId,
      areaId: nextAreaId,
      trainerId: nextTrainerId,
      startTime: nextStart,
      endTime: nextEnd,
      cleaningBufferMinutes: tgt.cleaningBufferMinutes,
      configuredCapacity: tgt.configuredCapacity,
      requiredEquipmentType: srv.requiresEquipmentType,
    });
    if (chk.hasConflict) {
      conflicts.push(...chk.conflicts.map((c) => c.messageVi));
    }
    affectedBookingsCount += draft.bookings.filter(
      (b) => b.sessionId === tgt.id && b.status === 'CONFIRMED',
    ).length;
    affectedHoldsCount += draft.bookingHolds.filter(
      (h) => h.sessionId === tgt.id && h.status === 'ACTIVE',
    ).length;
  }

  return {
    targetSessionsCount: targets.length,
    affectedBookingsCount,
    affectedHoldsCount,
    conflicts,
    requiresConfirmation: affectedBookingsCount > 0 || affectedHoldsCount > 0,
  };
}

export function cancelSessionInDraft(
  draft: KinetiqDatabaseState,
  auth: UserAccount,
  session: ClassSession,
  reason: string,
): void {
  const prevStatus = session.status;
  session.status = 'CANCELLED';
  session.notes = reason;
  session.version += 1;

  const affected = draft.bookings.filter(
    (b) => b.sessionId === session.id && b.status === 'CONFIRMED',
  );
  for (const bk of affected) {
    bk.status = 'CANCELLED_BY_CENTER';
    bk.cancelledAt = draft.demoClockIso;
    bk.cancellationReason = reason;
    const bucket = draft.creditBuckets.find((b) => b.id === bk.bucketId);
    const res = draft.creditReservations.find((r) => r.id === bk.creditReservationId);
    if (bucket) {
      releaseReservedCredit({
        bucket,
        reservation: res,
        bookingId: bk.id,
        actorId: auth.id,
        reason: `Center cancelled session: ${reason}`,
        nowIso: draft.demoClockIso,
        transactions: draft.entitlementTransactions,
      });
    }
    addNotification(draft, {
      recipientActorId: findMemberAccountId(draft, bk.memberId),
      category: 'SCHEDULE',
      titleVi: 'Thông báo hủy lớp từ trung tâm',
      titleEn: 'Session Cancelled by Center',
      bodyVi: `Lớp ${session.titleVi} đã bị hủy (${reason}). Lượt tập của bạn đã được hoàn lại đầy đủ.`,
      bodyEn: `${session.titleEn} was cancelled (${reason}). Your credit has been restored.`,
      linkTo: '/member/bookings',
    });
  }

  (draft.trialAppointments ?? [])
    .filter((t) => t.sessionId === session.id && (t.status === 'SCHEDULED' || t.status === 'ARRIVED'))
    .forEach((t) => {
      t.status = 'CANCELLED';
      if (t.allocatedEquipmentId && !t.historicalEquipmentId) {
        t.historicalEquipmentId = t.allocatedEquipmentId;
      }
      t.cancellationReason = reason;
      t.allocatedEquipmentId = undefined;
      t.updatedAt = draft.demoClockIso;
      const lead = draft.leads.find((l) => l.id === t.leadId);
      if (lead && lead.status === 'TRIAL_SCHEDULED') {
        lead.status = 'CONTACTED';
        lead.trialSessionId = undefined;
        lead.trialScheduledAt = undefined;
        lead.updatedAt = draft.demoClockIso;
      }
    });

  (draft.guestPasses ?? [])
    .filter((gp) => gp.sessionId === session.id && (gp.status === 'RESERVED' || gp.status === 'ARRIVED'))
    .forEach((gp) => {
      gp.status = 'CANCELLED';
      if (gp.allocatedEquipmentId && !gp.historicalEquipmentId) {
        gp.historicalEquipmentId = gp.allocatedEquipmentId;
      }
      gp.allocatedEquipmentId = undefined;
      gp.cancelledAt = draft.demoClockIso;
      gp.cancelledReason = reason;
      gp.updatedAt = draft.demoClockIso;
      addNotification(draft, {
        recipientActorId: findMemberAccountId(draft, gp.sponsorMemberId),
        category: 'MEMBERSHIP',
        titleVi: `Hủy đặt chỗ Guest Pass ${gp.passCode}`,
        titleEn: `Guest Pass Reservation Cancelled (${gp.passCode})`,
        bodyVi: `Buổi tập ${session.titleVi} bị hủy (${reason}); hạn mức Guest Pass tháng của bạn đã được hoàn lại.`,
        bodyEn: `${session.titleEn} was cancelled (${reason}); your monthly Guest Pass allowance has been restored.`,
        linkTo: '/member/collection',
      });
    });

  draft.waitlistEntries
    .filter((w) => w.sessionId === session.id && (w.status === 'WAITING' || w.status === 'OFFERED'))
    .forEach((w) => {
      w.status = 'CANCELLED';
    });
  draft.waitlistOffers
    .filter((o) => o.sessionId === session.id && o.status === 'PENDING')
    .forEach((o) => {
      o.status = 'CANCELLED';
    });
  draft.bookingHolds
    .filter((h) => h.sessionId === session.id && h.status === 'ACTIVE')
    .forEach((h) => {
      h.status = 'RELEASED';
    });

  addAudit(draft, auth, 'SESSION_CANCELLED_BY_CENTER', 'ClassSession', session.id, prevStatus, 'CANCELLED', reason);
}

export function cancelSessionByCenterCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  sessionId: string,
  reason: string,
): ClassSession {
  const auth = assertCapability(actor, 'MANAGE_SCHEDULE');
  const draft = cloneState(ctx.getState());
  const session = draft.sessions.find((s) => s.id === sessionId);
  if (!session) throw new KinetiqBusinessError('NOT_FOUND');

  cancelSessionInDraft(draft, auth, session, reason);
  ctx.commit(draft);
  return session;
}

export function checkInMemberCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: { memberIdOrQr: string; method: FacilityVisit['method']; bookingIdToArrive?: string },
): FacilityVisit & {
  classArrivalResult?: { status: 'ARRIVED' | 'REJECTED'; messageVi: string; messageEn: string };
} {
  const auth = assertCapability(actor, 'CHECK_IN_FACILITY');
  const draft = cloneState(ctx.getState());
  const key = input.memberIdOrQr.trim().toLowerCase();
  const matchedCard = (draft.membershipCards ?? []).find(
    (c) => c.cardNumber.toLowerCase() === key,
  );
  if (matchedCard) {
    if (matchedCard.status === 'REPLACED' || matchedCard.status === 'REVOKED' || matchedCard.status === 'SUSPENDED') {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: `Thẻ định danh ${matchedCard.cardNumber} hiện không hợp lệ (${matchedCard.status}). Vui lòng xuất trình thẻ mới hoặc kiểm tra tại quầy.`,
        overrideEn: `Membership card ${matchedCard.cardNumber} is ${matchedCard.status} and cannot be used for entry.`,
      });
    }
  }

  const member = draft.members.find(
    (m) =>
      m.id === matchedCard?.memberId ||
      m.id.toLowerCase() === key ||
      m.memberCode.toLowerCase() === key ||
      m.qrToken.toLowerCase() === key ||
      m.phone === input.memberIdOrQr.trim(),
  );
  if (!member) throw new KinetiqBusinessError('NOT_FOUND');

  // Block QR/card gate scan if the member's primary active card has been suspended or revoked
  const primaryCard = (draft.membershipCards ?? []).find(
    (c) => c.memberId === member.id && c.status !== 'REPLACED',
  );
  if (
    input.method === 'QR_SCAN' &&
    primaryCard &&
    (primaryCard.status === 'SUSPENDED' || primaryCard.status === 'REVOKED')
  ) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: `Thẻ hội viên ${primaryCard.cardNumber} đang ở trạng thái ${primaryCard.status}, tạm ngưng quét QR vào cổng.`,
      overrideEn: `Primary card ${primaryCard.cardNumber} is ${primaryCard.status}; QR gate access denied.`,
    });
  }

  const activeVisit = draft.visits.find(
    (v) => v.memberId === member.id && v.status === 'IN_FACILITY',
  );
  if (activeVisit) {
    throw new KinetiqBusinessError('DUPLICATE_CHECK_IN');
  }

  // Enforces member status, operating hours, global closure, and active membership
  const openAccessEval = evaluateFacilityAccessEligibility(draft, member.id);
  let arrivalEval = evaluateClassArrivalEligibility(draft, {
    memberId: member.id,
    bookingId: input.bookingIdToArrive,
  });

  // If caller passed a specific bookingId whose arrival window hasn't opened yet, still allow building entry
  // whenever Open-Access eligibility passes, while reporting explicit REJECTED classArrivalResult.
  const canEnterBuilding = openAccessEval.allowed && Boolean(openAccessEval.selectedMembership);
  if (!canEnterBuilding) {
    if (input.bookingIdToArrive && arrivalEval.allowed && arrivalEval.membershipIdUsed) {
      // Class-only member arriving within uniform arrival window is admitted to the building cleanly
    } else {
      const first = (input.bookingIdToArrive && !arrivalEval.allowed ? arrivalEval.reasons[0] : undefined) ?? openAccessEval.reasons[0];
      throw new KinetiqBusinessError(first?.code ?? 'MEMBERSHIP_EXPIRED', first?.messageVi, {
        overrideVi: first?.messageVi,
        overrideEn: first?.messageEn,
      });
    }
  }

  const membershipIdUsed =
    openAccessEval.selectedMembership?.id ?? arrivalEval.membershipIdUsed!;

  const visit: FacilityVisit = {
    id: uid('vis'),
    memberId: member.id,
    checkedInAt: draft.demoClockIso,
    checkedInByStaffId: auth.staffId ?? auth.id,
    method: input.method,
    membershipIdUsed,
    status: 'IN_FACILITY',
  };
  draft.visits.unshift(visit);

  let classArrivalResult:
    | { status: 'ARRIVED' | 'REJECTED'; messageVi: string; messageEn: string }
    | undefined;

  if (input.bookingIdToArrive) {
    arrivalEval = evaluateClassArrivalEligibility(draft, {
      memberId: member.id,
      bookingId: input.bookingIdToArrive,
    });
    if (arrivalEval.allowed && arrivalEval.matchedBooking && arrivalEval.matchedSession) {
      arrivalEval.matchedBooking.attendanceStatus = 'ARRIVED';
      classArrivalResult = {
        status: 'ARRIVED',
        messageVi: `Đã xác nhận check-in cổng & đến lớp ${arrivalEval.matchedSession.titleVi} (0 trừ lượt).`,
        messageEn: `Confirmed facility entry & class arrival for ${arrivalEval.matchedSession.titleEn} (0 credits deducted).`,
      };
    } else {
      const firstErr = arrivalEval.reasons[0];
      classArrivalResult = {
        status: 'REJECTED',
        messageVi: firstErr?.messageVi ?? 'Vào cổng thành công nhưng ngoài khung giờ xác nhận đến lớp.',
        messageEn: firstErr?.messageEn ?? 'Facility check-in succeeded, but class arrival is outside valid window.',
      };
    }
  }

  addAudit(draft, auth, 'FACILITY_CHECK_IN', 'FacilityVisit', visit.id, undefined, 'IN_FACILITY', member.memberCode);
  ctx.commit(draft);
  return Object.assign(visit, { classArrivalResult });
}

export function enterZoneCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: { visitId: string; areaId: string; bookingId?: string },
): ZoneAccess {
  const auth = assertCapability(actor, 'CHECK_IN_FACILITY');
  const draft = cloneState(ctx.getState());
  const visit = draft.visits.find((v) => v.id === input.visitId && v.status === 'IN_FACILITY');
  if (!visit) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Hội viên chưa check-in vào trung tâm hoặc phiên thăm đã kết thúc.',
      overrideEn: 'No active facility visit found for this zone entry.',
    });
  }
  const area = draft.areas.find((a) => a.id === input.areaId);
  if (!area) throw new KinetiqBusinessError('NOT_FOUND');

  const alreadyInZone = draft.zoneAccesses.find(
    (z) => z.visitId === visit.id && z.areaId === area.id && z.status !== 'EXITED',
  );
  if (alreadyInZone) {
    throw new KinetiqBusinessError('DUPLICATE_CHECK_IN', undefined, {
      overrideVi: `Hội viên hiện đang ở bên trong phân khu ${area.nameVi}.`,
      overrideEn: `Member is already inside zone ${area.nameEn}.`,
    });
  }

  const currentZoneOccupancy = draft.zoneAccesses.filter(
    (z) => z.areaId === area.id && z.status !== 'EXITED',
  ).length;
  if (currentZoneOccupancy >= area.capacity) {
    throw new KinetiqBusinessError('SESSION_FULL', undefined, {
      overrideVi: `Phân khu ${area.nameVi} đã đạt sức chứa tối đa (${area.capacity} người).`,
      overrideEn: `Zone ${area.nameEn} is at capacity (${area.capacity}).`,
    });
  }

  const arrivalEval = evaluateClassArrivalEligibility(draft, {
    memberId: visit.memberId,
    areaId: area.id,
    bookingId: input.bookingId,
  });

  if (!arrivalEval.allowed || !arrivalEval.membershipIdUsed) {
    const first = arrivalEval.reasons[0];
    throw new KinetiqBusinessError(first?.code ?? 'DISCIPLINE_NOT_ALLOWED', first?.messageVi, {
      overrideVi: first?.messageVi,
      overrideEn: first?.messageEn,
    });
  }

  draft.zoneAccesses
    .filter((z) => z.visitId === visit.id && z.areaId !== area.id && z.status !== 'EXITED')
    .forEach((prevZone) => {
      prevZone.status = 'EXITED';
      prevZone.exitedAt = draft.demoClockIso;
      addAudit(
        draft,
        auth,
        'ZONE_AUTO_EXITED_ON_SWITCH',
        'ZoneAccess',
        prevZone.id,
        'IN_ZONE',
        'EXITED',
        `Moved to ${area.code}`,
      );
    });

  const za: ZoneAccess = {
    id: uid('zna'),
    visitId: visit.id,
    memberId: visit.memberId,
    areaId: area.id,
    disciplineId: area.supportedDisciplineIds[0],
    membershipIdUsed: arrivalEval.membershipIdUsed,
    bookingId: input.bookingId ?? arrivalEval.matchedBooking?.id,
    enteredAt: draft.demoClockIso,
    status: 'IN_ZONE',
  };
  draft.zoneAccesses.unshift(za);
  addAudit(draft, auth, 'ZONE_ENTERED', 'ZoneAccess', za.id, undefined, area.code, visit.memberId);
  ctx.commit(draft);
  return za;
}

export function exitZoneCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  zoneAccessId: string,
): ZoneAccess {
  const auth = assertCapability(actor, 'CHECK_IN_FACILITY');
  const draft = cloneState(ctx.getState());
  const za = draft.zoneAccesses.find((z) => z.id === zoneAccessId);
  if (!za) throw new KinetiqBusinessError('NOT_FOUND');
  if (za.status === 'EXITED') return za;
  za.status = 'EXITED';
  za.exitedAt = draft.demoClockIso;
  addAudit(draft, auth, 'ZONE_EXITED', 'ZoneAccess', za.id, 'IN_ZONE', 'EXITED');
  ctx.commit(draft);
  return za;
}

export function checkOutMemberCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  visitId: string,
): FacilityVisit {
  // Always permitted during facility closures so checked-in members can exit cleanly
  const auth = assertCapability(actor, 'CHECK_IN_FACILITY');
  const draft = cloneState(ctx.getState());
  const visit = draft.visits.find((v) => v.id === visitId);
  if (!visit) throw new KinetiqBusinessError('NOT_FOUND');
  if (visit.status !== 'IN_FACILITY') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Phiên ra vào này đã được check-out trước đó.',
      overrideEn: 'Facility visit is already checked out.',
    });
  }
  visit.status = 'CHECKED_OUT';
  visit.checkedOutAt = draft.demoClockIso;
  draft.zoneAccesses
    .filter((z) => z.visitId === visit.id && z.status !== 'EXITED')
    .forEach((z) => {
      z.status = 'EXITED';
      z.exitedAt = draft.demoClockIso;
    });
  addAudit(draft, auth, 'FACILITY_CHECK_OUT', 'FacilityVisit', visit.id, 'IN_FACILITY', 'CHECKED_OUT');
  ctx.commit(draft);
  return visit;
}

export function settleBookingAttendanceInDraft(
  draft: KinetiqDatabaseState,
  booking: Booking,
  session: ClassSession,
  status: Extract<AttendanceStatus, 'PRESENT' | 'ABSENT' | 'EXCUSED_ABSENCE' | 'NO_SHOW'>,
  actor: UserAccount,
  note?: string,
): void {
  const bucket = draft.creditBuckets.find((b) => b.id === booking.bucketId);
  const res = draft.creditReservations.find((r) => r.id === booking.creditReservationId);
  const ms = draft.memberships.find((m) => m.id === booking.membershipId);
  const prevStatus = booking.status;

  booking.attendanceStatus = status;
  booking.attendanceMarkedAt = draft.demoClockIso;
  booking.attendanceMarkedByStaffId = actor.staffId ?? actor.id;
  booking.version += 1;

  if (status === 'PRESENT') {
    booking.status = 'ATTENDED';
    if (bucket) {
      consumeReservedCredit({
        bucket,
        reservation: res,
        bookingId: booking.id,
        actorId: actor.id,
        reason: `Attendance confirmed (${session.titleEn})`,
        nowIso: draft.demoClockIso,
        transactions: draft.entitlementTransactions,
      });
    }
  } else if (status === 'NO_SHOW' || status === 'ABSENT') {
    booking.status = 'NO_SHOW';
    booking.attendanceStatus = 'NO_SHOW';
    if (bucket) {
      const shouldForfeit = ms?.policySnapshot.noShowForfeitsCredit ?? true;
      if (shouldForfeit) {
        forfeitReservedCredit({
          bucket,
          reservation: res,
          bookingId: booking.id,
          actorId: actor.id,
          reason: `No-show forfeiture (${session.titleEn})`,
          nowIso: draft.demoClockIso,
          transactions: draft.entitlementTransactions,
        });
      } else {
        releaseReservedCredit({
          bucket,
          reservation: res,
          bookingId: booking.id,
          actorId: actor.id,
          reason: `No-show without forfeiture credit release (${session.titleEn})`,
          nowIso: draft.demoClockIso,
          transactions: draft.entitlementTransactions,
        });
      }
    }
  } else if (status === 'EXCUSED_ABSENCE') {
    booking.status = 'EXCUSED_ABSENCE';
    if (bucket) {
      releaseReservedCredit({
        bucket,
        reservation: res,
        bookingId: booking.id,
        actorId: actor.id,
        reason: `Excused absence credit release (${note ?? 'justified'})`,
        nowIso: draft.demoClockIso,
        transactions: draft.entitlementTransactions,
      });
    }
  }

  draft.attendanceRecords.unshift({
    id: uid('att'),
    bookingId: booking.id,
    sessionId: session.id,
    memberId: booking.memberId,
    trainerStaffId: actor.staffId ?? actor.id,
    status: booking.attendanceStatus,
    markedAt: draft.demoClockIso,
    note,
  });
  addAudit(draft, actor, 'ATTENDANCE_MARKED', 'Booking', booking.id, prevStatus, booking.status, note);
}

export function markBookingAttendanceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  bookingId: string,
  status: Extract<AttendanceStatus, 'PRESENT' | 'ABSENT' | 'EXCUSED_ABSENCE' | 'NO_SHOW'>,
  note?: string,
): Booking {
  const auth = assertCapability(actor, 'MARK_ATTENDANCE');
  const draft = cloneState(ctx.getState());
  const booking = draft.bookings.find((b) => b.id === bookingId);
  if (!booking) throw new KinetiqBusinessError('NOT_FOUND');

  const session = draft.sessions.find((s) => s.id === booking.sessionId);
  if (!session) throw new KinetiqBusinessError('NOT_FOUND');

  const scope = assertTrainerSessionScope(auth, session, {
    state: draft,
    overrideReason: note,
    requireManagerOverrideReason: true,
  });

  if (session.status === 'CANCELLED' || session.status === 'DRAFT') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể điểm danh buổi tập đã hủy hoặc đang ở trạng thái nháp.',
      overrideEn: 'Cannot mark attendance on a cancelled or draft session.',
    });
  }

  if (
    booking.status === 'CANCELLED_TIMELY' ||
    booking.status === 'CANCELLED_LATE' ||
    booking.status === 'CANCELLED_BY_CENTER'
  ) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể điểm danh cho đặt chỗ đã hủy.',
      overrideEn: 'Cannot mark attendance on a cancelled booking.',
    });
  }

  const sameOutcomeAlreadySettled =
    (booking.status === 'ATTENDED' && status === 'PRESENT') ||
    (booking.status === 'NO_SHOW' && (status === 'NO_SHOW' || status === 'ABSENT')) ||
    (booking.status === 'EXCUSED_ABSENCE' && status === 'EXCUSED_ABSENCE');
  if (sameOutcomeAlreadySettled) {
    return booking;
  }

  if (booking.status !== 'CONFIRMED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Kết quả điểm danh của đặt chỗ này đã được chốt trước đó.',
      overrideEn: 'Attendance has already been finalized for this booking.',
    });
  }

  const nowMs = parseMs(draft.demoClockIso);
  const openMs = parseMs(addMinutesIso(session.startTime, -draft.settings.attendanceOpenBeforeMinutes));
  if (nowMs < openMs) {
    throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
      overrideVi: `Chỉ được điểm danh từ ${draft.settings.attendanceOpenBeforeMinutes} phút trước giờ bắt đầu lớp.`,
      overrideEn: `Attendance opens ${draft.settings.attendanceOpenBeforeMinutes} minutes before session start.`,
    });
  }
  const closeAfterMin = draft.settings.attendanceCloseAfterMinutes ?? 120;
  const closeMs = parseMs(addMinutesIso(session.endTime, closeAfterMin));
  if (!scope.isManagerOverride && nowMs > closeMs) {
    throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
      overrideVi: `Cửa sổ điểm danh của HLV đã đóng sau ${closeAfterMin} phút kể từ khi lớp kết thúc. Liên hệ Quản lý để đính chính có lý do.`,
      overrideEn: `Trainer attendance window closed ${closeAfterMin} minutes after session end. Contact Manager for audited correction.`,
    });
  }

  const noShowEligibleMs = parseMs(addMinutesIso(session.startTime, draft.settings.noShowFinalizeAfterMinutes));
  if ((status === 'NO_SHOW' || status === 'ABSENT') && nowMs < noShowEligibleMs) {
    throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
      overrideVi: `Chỉ có thể chốt Vắng mặt (No-show) sau khi lớp bắt đầu ${draft.settings.noShowFinalizeAfterMinutes} phút.`,
      overrideEn: `No-show can be finalized ${draft.settings.noShowFinalizeAfterMinutes} minutes after session start.`,
    });
  }

  settleBookingAttendanceInDraft(draft, booking, session, status, auth, note);
  ctx.commit(draft);
  return booking;
}

export function correctBookingAttendanceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  bookingId: string,
  targetStatus: 'PRESENT' | 'EXCUSED_ABSENCE',
  reason: string,
): Booking {
  const auth = assertCapability(actor, 'ADJUST_CREDITS');
  if (!reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do đính chính kết quả điểm danh.',
      overrideEn: 'Mandatory reason required for attendance correction.',
    });
  }
  const draft = cloneState(ctx.getState());
  const booking = draft.bookings.find((b) => b.id === bookingId);
  if (!booking) throw new KinetiqBusinessError('NOT_FOUND');
  const session = draft.sessions.find((s) => s.id === booking.sessionId);
  if (!session) throw new KinetiqBusinessError('NOT_FOUND');

  if (booking.status !== 'NO_SHOW' && booking.status !== 'ATTENDED' && booking.status !== 'EXCUSED_ABSENCE') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chỉ áp dụng đính chính cho đặt chỗ đã chốt điểm danh.',
      overrideEn: 'Correction only applies to settled attendance bookings.',
    });
  }

  const prevStatus = booking.status;
  const bucket = draft.creditBuckets.find((b) => b.id === booking.bucketId);
  const res = draft.creditReservations.find((r) => r.id === booking.creditReservationId);
  const prevWasDeducted = prevStatus === 'ATTENDED' || (prevStatus === 'NO_SHOW' && res?.status === 'FORFEITED');
  const targetIsDeducted = targetStatus === 'PRESENT';

  if (bucket && bucket.model !== 'UNLIMITED' && prevWasDeducted !== targetIsDeducted) {
    const delta = targetIsDeducted ? -1 : 1;
    adjustBucketCredits({
      bucket,
      delta,
      actorId: auth.id,
      reason: `Attendance correction (${prevStatus} -> ${targetStatus}): ${reason.trim()}`,
      nowIso: draft.demoClockIso,
      transactions: draft.entitlementTransactions,
    });
  }

  booking.status = targetStatus === 'PRESENT' ? 'ATTENDED' : 'EXCUSED_ABSENCE';
  booking.attendanceStatus = targetStatus;
  booking.attendanceMarkedAt = draft.demoClockIso;
  booking.attendanceMarkedByStaffId = auth.staffId ?? auth.id;
  booking.version += 1;

  draft.attendanceRecords.unshift({
    id: uid('att'),
    bookingId: booking.id,
    sessionId: session.id,
    memberId: booking.memberId,
    trainerStaffId: auth.staffId ?? auth.id,
    status: targetStatus,
    markedAt: draft.demoClockIso,
    note: `Corrected from ${prevStatus}: ${reason.trim()}`,
  });
  addAudit(draft, auth, 'ATTENDANCE_CORRECTED', 'Booking', booking.id, prevStatus, booking.status, reason);
  ctx.commit(draft);
  return booking;
}

export function setEquipmentMaintenanceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  equipmentId: string,
  targetStatus: EquipmentTechnicalStatus,
  titleVi: string,
  description: string,
): { workOrder?: MaintenanceWorkOrder; impactCases: MaintenanceImpactCase[] } {
  const auth = assertCapability(
    actor,
    targetStatus === 'OPERATIONAL' ? 'MANAGE_MAINTENANCE' : 'REPORT_EQUIPMENT_ISSUE',
  );
  const draft = cloneState(ctx.getState());
  const eq = draft.equipment.find((e) => e.id === equipmentId);
  if (!eq) throw new KinetiqBusinessError('NOT_FOUND');

  const futureSessions = draft.sessions.filter(
    (s) =>
      s.status === 'PUBLISHED' &&
      s.areaId === eq.areaId &&
      parseMs(s.endTime) > parseMs(draft.demoClockIso),
  );
  const prevCaps = new Map<string, number>();
  futureSessions.forEach((s) => {
    prevCaps.set(s.id, computeEffectiveSessionCapacity(draft, s).effectiveCapacity);
  });

  const prevTech = eq.technicalStatus;
  eq.technicalStatus = targetStatus;

  if (targetStatus === 'OPERATIONAL') {
    draft.maintenanceOrders
      .filter((m) => m.equipmentId === eq.id && m.status !== 'RESOLVED')
      .forEach((m) => {
        m.status = 'RESOLVED';
        m.resolvedAt = draft.demoClockIso;
      });
    futureSessions
      .filter((s) => {
        const srv = draft.services.find((sv) => sv.id === s.serviceId);
        return srv?.requiresEquipmentType === eq.equipmentType;
      })
      .forEach((ses) => {
        if (!ses.allocatedEquipmentIds.includes(eq.id)) {
          ses.allocatedEquipmentIds.push(eq.id);
        }
        evaluateWaitlistQueueInDraft(draft, ses.id);
      });
    addAudit(draft, auth, 'EQUIPMENT_RESTORED', 'EquipmentItem', eq.id, prevTech, 'OPERATIONAL', description);
    ctx.commit(draft);
    return { impactCases: [] };
  }

  const workOrder: MaintenanceWorkOrder = {
    id: uid('mwo'),
    equipmentId: eq.id,
    reportedByStaffId: auth.staffId ?? auth.id,
    titleVi,
    titleEn: titleVi,
    description,
    status: 'OPEN',
    createdAt: draft.demoClockIso,
  };
  draft.maintenanceOrders.unshift(workOrder);

  const impactCases: MaintenanceImpactCase[] = [];

  for (const ses of futureSessions) {
    const prevCap = prevCaps.get(ses.id) ?? computeEffectiveSessionCapacity(draft, ses).effectiveCapacity;
    ses.allocatedEquipmentIds = ses.allocatedEquipmentIds.filter((id) => id !== eq.id);
    const newCap = computeEffectiveSessionCapacity(draft, ses).effectiveCapacity;

    const confirmedBookings = draft.bookings.filter(
      (b) => b.sessionId === ses.id && b.status === 'CONFIRMED',
    );
    const impactedOnThisUnit = confirmedBookings.filter((b) => b.allocatedEquipmentId === eq.id);
    const operationalAlternatives = getOperationalEquipmentForSession(draft, ses);
    const usedAfterRemoval = new Set(
      confirmedBookings
        .filter((b) => b.allocatedEquipmentId && b.allocatedEquipmentId !== eq.id)
        .map((b) => b.allocatedEquipmentId!),
    );
    (draft.trialAppointments ?? [])
      .filter((t) => t.sessionId === ses.id && (t.status === 'SCHEDULED' || t.status === 'ARRIVED') && t.allocatedEquipmentId && t.allocatedEquipmentId !== eq.id)
      .forEach((t) => usedAfterRemoval.add(t.allocatedEquipmentId!));
    (draft.guestPasses ?? [])
      .filter((gp) => gp.sessionId === ses.id && (gp.status === 'RESERVED' || gp.status === 'ARRIVED') && gp.allocatedEquipmentId && gp.allocatedEquipmentId !== eq.id)
      .forEach((gp) => usedAfterRemoval.add(gp.allocatedEquipmentId!));

    const freeSpareUnits = operationalAlternatives.filter((e) => !usedAfterRemoval.has(e.id));

    const holdsOnUnit = draft.bookingHolds.filter(
      (h) => h.sessionId === ses.id && h.status === 'ACTIVE' && h.allocatedEquipmentId === eq.id,
    );
    for (const h of holdsOnUnit) {
      const currentUsed = new Set([
        ...usedAfterRemoval,
        ...draft.bookingHolds
          .filter((x) => x.sessionId === ses.id && x.status === 'ACTIVE' && x.id !== h.id && x.allocatedEquipmentId)
          .map((x) => x.allocatedEquipmentId!),
      ]);
      const holdSpare = operationalAlternatives.find((e) => !currentUsed.has(e.id));
      if (holdSpare && confirmedBookings.length < newCap) {
        h.allocatedEquipmentId = holdSpare.id;
      } else {
        h.status = 'RELEASED';
        const linkedOffer = draft.waitlistOffers.find((o) => o.holdId === h.id && o.status === 'PENDING');
        if (linkedOffer) {
          linkedOffer.status = 'CANCELLED';
          const wl = draft.waitlistEntries.find((w) => w.id === linkedOffer.waitlistEntryId);
          if (wl && wl.status === 'OFFERED') wl.status = 'WAITING';
          addNotification(draft, {
            recipientActorId: findMemberAccountId(draft, h.memberId),
            category: 'WAITLIST',
            titleVi: `Tạm thu hồi giữ chỗ lớp ${ses.titleVi} do bảo trì thiết bị`,
            titleEn: `Waitlist Hold Released Due to Equipment Maintenance`,
            bodyVi: `Thiết bị ${eq.code} tạm dừng để bảo trì; bạn được giữ vị trí ưu tiên trên danh sách chờ.`,
            bodyEn: `Equipment ${eq.code} entered maintenance; your FIFO waitlist position has been preserved.`,
            linkTo: '/member/waitlist',
          });
        }
      }
    }

    const activeHoldsLeft = draft.bookingHolds.filter(
      (h) => h.sessionId === ses.id && h.status === 'ACTIVE',
    );
    let excessSlots = Math.max(0, confirmedBookings.length + activeHoldsLeft.length - newCap);
    for (const h of activeHoldsLeft) {
      if (excessSlots <= 0) break;
      h.status = 'RELEASED';
      excessSlots -= 1;
      const linkedOffer = draft.waitlistOffers.find((o) => o.holdId === h.id && o.status === 'PENDING');
      if (linkedOffer) {
        linkedOffer.status = 'CANCELLED';
        const wl = draft.waitlistEntries.find((w) => w.id === linkedOffer.waitlistEntryId);
        if (wl && wl.status === 'OFFERED') wl.status = 'WAITING';
        addNotification(draft, {
          recipientActorId: findMemberAccountId(draft, h.memberId),
          category: 'WAITLIST',
          titleVi: `Tạm thu hồi giữ chỗ lớp ${ses.titleVi} do bảo trì thiết bị`,
          titleEn: `Waitlist Hold Released Due to Equipment Maintenance`,
          bodyVi: `Công suất lớp giảm xuống ${newCap} sau bảo trì ${eq.code}; bạn được giữ vị trí ưu tiên trên danh sách chờ.`,
          bodyEn: `Session capacity dropped to ${newCap} after ${eq.code} maintenance; your waitlist position has been preserved.`,
          linkTo: '/member/waitlist',
        });
      }
    }

    let reassigned = 0;
    const unresolvedBookingIds: string[] = [];

    for (const bk of impactedOnThisUnit) {
      const holdUsed = new Set(
        draft.bookingHolds
          .filter((x) => x.sessionId === ses.id && x.status === 'ACTIVE' && x.allocatedEquipmentId)
          .map((x) => x.allocatedEquipmentId!),
      );
      const spareIdx = freeSpareUnits.findIndex((e) => !holdUsed.has(e.id));
      const spare = spareIdx >= 0 ? freeSpareUnits.splice(spareIdx, 1)[0] : undefined;
      if (spare) {
        bk.allocatedEquipmentId = spare.id;
        reassigned += 1;
      } else {
        bk.allocatedEquipmentId = undefined;
        unresolvedBookingIds.push(bk.id);
      }
    }

    // Reassign trial & guest pass equipment allocated to broken equipment if spare exists; track impacted rows (R7-01, R7-03)
    const impactedTrialIds: string[] = [];
    (draft.trialAppointments ?? [])
      .filter((t) => t.sessionId === ses.id && (t.status === 'SCHEDULED' || t.status === 'ARRIVED') && t.allocatedEquipmentId === eq.id)
      .forEach((t) => {
        const spareTrial = freeSpareUnits.shift();
        if (spareTrial) {
          t.allocatedEquipmentId = spareTrial.id;
        } else {
          if (!t.historicalEquipmentId) t.historicalEquipmentId = t.allocatedEquipmentId;
          t.allocatedEquipmentId = undefined;
          impactedTrialIds.push(t.id);
        }
      });

    const impactedGuestPassIds: string[] = [];
    (draft.guestPasses ?? [])
      .filter((gp) => gp.sessionId === ses.id && (gp.status === 'RESERVED' || gp.status === 'ARRIVED') && gp.allocatedEquipmentId === eq.id)
      .forEach((gp) => {
        const spareGp = freeSpareUnits.shift();
        if (spareGp) {
          gp.allocatedEquipmentId = spareGp.id;
        } else {
          if (!gp.historicalEquipmentId) gp.historicalEquipmentId = gp.allocatedEquipmentId;
          gp.allocatedEquipmentId = undefined;
          impactedGuestPassIds.push(gp.id);
        }
      });

    const activeTrialsCount = (draft.trialAppointments ?? []).filter(
      (t) => t.sessionId === ses.id && (t.status === 'SCHEDULED' || t.status === 'ARRIVED'),
    ).length;
    const activeGuestsCount = (draft.guestPasses ?? []).filter(
      (gp) => gp.sessionId === ses.id && (gp.status === 'RESERVED' || gp.status === 'ARRIVED'),
    ).length;
    const activeNonImpactedExtra =
      Math.max(0, activeTrialsCount - impactedTrialIds.length) +
      Math.max(0, activeGuestsCount - impactedGuestPassIds.length);

    if (
      impactedOnThisUnit.length > 0 ||
      impactedTrialIds.length > 0 ||
      impactedGuestPassIds.length > 0 ||
      confirmedBookings.length + activeTrialsCount + activeGuestsCount > newCap
    ) {
      const impactCase: MaintenanceImpactCase = {
        id: uid('mic'),
        workOrderId: workOrder.id,
        equipmentId: eq.id,
        sessionId: ses.id,
        impactedBookingIds:
          unresolvedBookingIds.length > 0
            ? unresolvedBookingIds
            : confirmedBookings.slice(Math.max(0, newCap - activeNonImpactedExtra)).map((b) => b.id),
        impactedTrialIds,
        impactedGuestPassIds,
        previousEffectiveCapacity: prevCap,
        newEffectiveCapacity: newCap,
        autoReassignedCount: reassigned,
        resolutionStatus:
          unresolvedBookingIds.length === 0 &&
          impactedTrialIds.length === 0 &&
          impactedGuestPassIds.length === 0 &&
          confirmedBookings.length + activeTrialsCount + activeGuestsCount <= newCap
            ? 'REASSIGNED'
            : 'PENDING_MANAGER_DECISION',
        createdAt: draft.demoClockIso,
      };
      draft.maintenanceImpactCases.unshift(impactCase);
      impactCases.push(impactCase);
    }
  }

  addNotification(draft, {
    recipientActorId: 'acc_manager',
    category: 'MAINTENANCE',
    titleVi: `Thiết bị ${eq.code} chuyển sang ${targetStatus}`,
    titleEn: `Equipment ${eq.code} marked ${targetStatus}`,
    bodyVi: `Phát hiện ${impactCases.length} buổi tập tương lai cần rà soát phân bổ máy.`,
    bodyEn: `${impactCases.length} future session(s) evaluated for equipment reassignment.`,
    linkTo: '/management/maintenance',
  });

  addAudit(draft, auth, 'EQUIPMENT_MAINTENANCE_OPENED', 'EquipmentItem', eq.id, prevTech, targetStatus, titleVi);
  ctx.commit(draft);
  return { workOrder, impactCases };
}

export function resolveMaintenanceImpactCaseCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  caseId: string,
  action: 'CANCEL_EXCESS_BOOKINGS' | 'MARK_RESOLVED',
  notes: string,
): MaintenanceImpactCase {
  const auth = assertCapability(actor, 'MANAGE_MAINTENANCE');
  const draft = cloneState(ctx.getState());
  const c = draft.maintenanceImpactCases.find((m) => m.id === caseId);
  if (!c) throw new KinetiqBusinessError('NOT_FOUND');

  if (c.resolutionStatus !== 'PENDING_MANAGER_DECISION' && c.resolutionStatus !== 'REASSIGNED') {
    return c;
  }

  const ses = draft.sessions.find((s) => s.id === c.sessionId);

  if (action === 'CANCEL_EXCESS_BOOKINGS') {
    for (const bId of c.impactedBookingIds) {
      const bk = draft.bookings.find((b) => b.id === bId && b.status === 'CONFIRMED');
      if (!bk) continue;
      bk.status = 'CANCELLED_BY_CENTER';
      bk.cancelledAt = draft.demoClockIso;
      bk.cancellationReason = `Equipment maintenance (${notes})`;
      const bucket = draft.creditBuckets.find((b) => b.id === bk.bucketId);
      const res = draft.creditReservations.find((r) => r.id === bk.creditReservationId);
      if (bucket) {
        releaseReservedCredit({
          bucket,
          reservation: res,
          bookingId: bk.id,
          actorId: auth.id,
          reason: 'Equipment maintenance cancellation restore',
          nowIso: draft.demoClockIso,
          transactions: draft.entitlementTransactions,
        });
      }
      addNotification(draft, {
        recipientActorId: findMemberAccountId(draft, bk.memberId),
        category: 'MAINTENANCE',
        titleVi: 'Hủy đặt chỗ do bảo trì thiết bị',
        titleEn: 'Booking Cancelled Due to Equipment Maintenance',
        bodyVi: `Đặt chỗ đã được hủy và hoàn lại lượt tập do thiết bị đang bảo trì (${notes}).`,
        bodyEn: `Booking cancelled and credit restored due to equipment maintenance (${notes}).`,
        linkTo: '/member/bookings',
      });
    }
    for (const tId of c.impactedTrialIds ?? []) {
      const tr = (draft.trialAppointments ?? []).find(
        (t) => t.id === tId && (t.status === 'SCHEDULED' || t.status === 'ARRIVED'),
      );
      if (!tr) continue;
      tr.status = 'CANCELLED';
      if (tr.allocatedEquipmentId && !tr.historicalEquipmentId) {
        tr.historicalEquipmentId = tr.allocatedEquipmentId;
      }
      tr.allocatedEquipmentId = undefined;
      tr.cancellationReason = `Equipment maintenance (${notes})`;
      tr.updatedAt = draft.demoClockIso;
      const lead = draft.leads.find((l) => l.id === tr.leadId);
      if (lead && lead.status === 'TRIAL_SCHEDULED') {
        lead.status = 'CONTACTED';
        lead.trialSessionId = undefined;
        lead.trialScheduledAt = undefined;
        lead.updatedAt = draft.demoClockIso;
      }
    }
    for (const gpId of c.impactedGuestPassIds ?? []) {
      const gp = (draft.guestPasses ?? []).find(
        (g) => g.id === gpId && (g.status === 'RESERVED' || g.status === 'ARRIVED'),
      );
      if (!gp) continue;
      gp.status = 'CANCELLED';
      if (gp.allocatedEquipmentId && !gp.historicalEquipmentId) {
        gp.historicalEquipmentId = gp.allocatedEquipmentId;
      }
      gp.allocatedEquipmentId = undefined;
      gp.cancelledAt = draft.demoClockIso;
      gp.cancelledReason = `Equipment maintenance (${notes})`;
      gp.updatedAt = draft.demoClockIso;
      addNotification(draft, {
        recipientActorId: findMemberAccountId(draft, gp.sponsorMemberId),
        category: 'MAINTENANCE',
        titleVi: `Hủy đặt chỗ Guest Pass ${gp.passCode}`,
        titleEn: `Guest Pass Cancelled (${gp.passCode})`,
        bodyVi: `Khách mời ${gp.guestFullName} đã được hủy giữ chỗ do bảo trì thiết bị (${notes}); lượt Guest Pass tháng đã hoàn lại.`,
        bodyEn: `Guest pass reservation for ${gp.guestFullName} cancelled due to maintenance (${notes}); monthly allowance restored.`,
        linkTo: '/member/collection',
      });
    }
    c.resolutionStatus = 'PARTIAL_CANCELLED';
  } else {
    if (ses) {
      const cap = computeEffectiveSessionCapacity(draft, ses);
      const invalidAssigned = draft.bookings.some(
        (b) =>
          b.sessionId === ses.id &&
          b.status === 'CONFIRMED' &&
          b.allocatedEquipmentId &&
          draft.equipment.find((e) => e.id === b.allocatedEquipmentId)?.technicalStatus !== 'OPERATIONAL',
      );
      const totalOccupied = cap.confirmedBookings + cap.trialAppointmentsCount + cap.guestPassesCount;
      if (totalOccupied > cap.effectiveCapacity || invalidAssigned) {
        throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
          overrideVi: `Chưa thể đánh dấu hoàn tất: còn ${totalOccupied}/${cap.effectiveCapacity} suất đặt (học viên, tập thử & khách mời) hoặc thiết bị hỏng chưa được xử lý.`,
          overrideEn: `Cannot mark resolved: ${totalOccupied}/${cap.effectiveCapacity} occupied slots exceed effective capacity or reference non-operational equipment.`,
        });
      }
    }
    c.resolutionStatus = 'RESOLVED';
  }

  c.resolutionNotes = notes;
  c.resolvedByStaffId = auth.staffId ?? auth.id;
  c.resolvedAt = draft.demoClockIso;

  addAudit(draft, auth, 'MAINTENANCE_IMPACT_RESOLVED', 'MaintenanceImpactCase', c.id, 'PENDING_MANAGER_DECISION', c.resolutionStatus, notes);
  ctx.commit(draft);
  return c;
}
