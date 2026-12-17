import { expireBucketCredits, releaseReservedCredit } from '../../domains/entitlements/ledger';
import { assertCapability } from '../../domains/identity/rbac';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  addMinutesIso,
  getVnTimeHm,
  intervalsOverlap,
  isValidIso,
  parseMs,
} from '../../domains/shared/time';
import {
  CenterSettings,
  Discipline,
  FacilityClosure,
  KinetiqDatabaseState,
  RefundTransaction,
  ServiceOffering,
  UserAccount,
} from '../../domains/shared/types';
import {
  evaluateWaitlistQueueInDraft,
  expireSingleOfferInDraft,
} from '../operations/bookingHandlers';
import {
  cancelSessionInDraft,
  settleBookingAttendanceInDraft,
} from '../operations/schedulingHandlers';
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

export function processRefundCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: { paymentId: string; amountVnd: number; reason: string; idempotencyKey?: string },
): RefundTransaction {
  const auth = assertCapability(actor, 'PROCESS_REFUND');
  assertCapability(actor, 'APPROVE_REFUND');

  const state = ctx.getState();
  const canonicalPayload = {
    paymentId: input.paymentId,
    amountVnd: input.amountVnd,
    reason: input.reason.trim(),
  };
  const idemRecord = assertOrReplayIdempotency(
    state,
    auth,
    'PROCESS_REFUND',
    input.idempotencyKey,
    canonicalPayload,
  );
  if (idemRecord?.status === 'SUCCEEDED' && idemRecord.resultSummary?.entityId) {
    const existingRef = state.refunds.find((r) => r.id === idemRecord.resultSummary?.entityId);
    if (existingRef) return existingRef;
  }

  if (input.idempotencyKey) {
    const existingRef = state.refunds.find((r) => r.idempotencyKey === input.idempotencyKey);
    if (existingRef) {
      if (
        existingRef.paymentId !== input.paymentId ||
        existingRef.amountVnd !== input.amountVnd ||
        existingRef.reason !== input.reason.trim()
      ) {
        throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
          overrideVi: 'Idempotency key hoàn tiền xung đột với giao dịch khác.',
          overrideEn: 'Refund idempotency key conflict.',
        });
      }
      return existingRef;
    }
  }

  if (!input.reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do hoàn tiền.',
      overrideEn: 'Refund reason is required.',
    });
  }

  if (!Number.isSafeInteger(input.amountVnd) || input.amountVnd <= 0) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Số tiền hoàn phải là số nguyên dương (VND).',
      overrideEn: 'Refund amount must be a positive safe integer in VND.',
    });
  }

  const draft = cloneState(state);
  const payment = draft.payments.find((p) => p.id === input.paymentId);
  if (!payment) throw new KinetiqBusinessError('NOT_FOUND');

  const invoice = draft.invoices.find((i) => i.id === payment.invoiceId);
  if (!invoice) throw new KinetiqBusinessError('NOT_FOUND');

  if (payment.status !== 'SUCCEEDED' && payment.status !== 'PARTIALLY_REFUNDED') {
    throw new KinetiqBusinessError('REFUND_NOT_ALLOWED');
  }

  const existingRefunded = draft.refunds
    .filter((r) => r.paymentId === payment.id)
    .reduce((sum, r) => sum + r.amountVnd, 0);
  const remainingRefundable = payment.amountVnd - existingRefunded;

  if (input.amountVnd <= 0 || input.amountVnd > remainingRefundable) {
    throw new KinetiqBusinessError('REFUND_NOT_ALLOWED', undefined, {
      overrideVi: `Số tiền hoàn vượt quá hạn mức thực thu còn lại (${remainingRefundable.toLocaleString('vi-VN')} VND).`,
      overrideEn: `Refund exceeds remaining collected amount (${remainingRefundable.toLocaleString()} VND).`,
    });
  }

  const refundId = uid('ref');
  const approvalId = uid('rapp');
  draft.refundApprovals.unshift({
    id: approvalId,
    refundId,
    approvedByStaffId: auth.staffId ?? auth.id,
    reason: input.reason.trim(),
    approvedAt: draft.demoClockIso,
  });

  const refund: RefundTransaction = {
    id: refundId,
    paymentId: payment.id,
    invoiceId: invoice.id,
    memberId: payment.memberId,
    amountVnd: input.amountVnd,
    reason: input.reason.trim(),
    requestedByActorId: auth.id,
    approvalId,
    idempotencyKey: input.idempotencyKey,
    createdAt: draft.demoClockIso,
  };
  draft.refunds.unshift(refund);

  invoice.refundedAmountVnd += input.amountVnd;
  const totalRefundedOnPay = existingRefunded + input.amountVnd;
  if (totalRefundedOnPay >= payment.amountVnd) {
    payment.status = 'REFUNDED';
    invoice.status = 'REFUNDED';
    const ms = draft.memberships.find((m) => m.orderId === payment.orderId);
    if (ms && ms.status !== 'TERMINATED' && ms.status !== 'CANCELLED') {
      const futureBks = draft.bookings.filter(
        (b) =>
          b.membershipId === ms.id &&
          b.status === 'CONFIRMED' &&
          draft.sessions.some((s) => s.id === b.sessionId && parseMs(s.startTime) > parseMs(draft.demoClockIso)),
      );
      for (const bk of futureBks) {
        bk.status = 'CANCELLED_BY_CENTER';
        bk.cancelledAt = draft.demoClockIso;
        bk.cancellationReason = `Full refund processed (${refund.id})`;
        const bkt = draft.creditBuckets.find((b) => b.id === bk.bucketId);
        const cres = draft.creditReservations.find((r) => r.id === bk.creditReservationId);
        if (bkt) {
          releaseReservedCredit({
            bucket: bkt,
            reservation: cres,
            bookingId: bk.id,
            actorId: auth.id,
            reason: 'Released due to full membership refund',
            nowIso: draft.demoClockIso,
            transactions: draft.entitlementTransactions,
          });
        }
        evaluateWaitlistQueueInDraft(draft, bk.sessionId);
      }
      draft.creditBuckets
        .filter((b) => b.membershipId === ms.id)
        .forEach((b) =>
          expireBucketCredits({
            bucket: b,
            actorId: auth.id,
            nowIso: draft.demoClockIso,
            transactions: draft.entitlementTransactions,
          }),
        );
      ms.status = 'TERMINATED';
      ms.version += 1;
    }
  } else {
    payment.status = 'PARTIALLY_REFUNDED';
    invoice.status = 'PARTIALLY_REFUNDED';
  }

  recordCommandIdempotency(draft, {
    key: input.idempotencyKey,
    command: 'PROCESS_REFUND',
    actor: auth,
    canonicalPayload,
    status: 'SUCCEEDED',
    entityId: refund.id,
  });

  addNotification(draft, {
    recipientActorId: findMemberAccountId(draft, payment.memberId),
    category: 'BILLING',
    titleVi: 'Xác nhận hoàn tiền giao dịch',
    titleEn: 'Refund Processed',
    bodyVi: `Giao dịch hoàn ${input.amountVnd.toLocaleString('vi-VN')} VND cho hóa đơn ${invoice.invoiceNumber} đã được xử lý.`,
    bodyEn: `Refund of ${input.amountVnd.toLocaleString()} VND for invoice ${invoice.invoiceNumber} has been processed.`,
    linkTo: '/member/payments',
  });
  addAudit(draft, auth, 'REFUND_PROCESSED', 'RefundTransaction', refund.id, undefined, `${input.amountVnd}`, input.reason);
  ctx.commit(draft);
  return refund;
}

export function markNotificationReadCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  notificationId: string,
): void {
  const auth = actor && actor.status === 'ACTIVE' ? actor : null;
  if (!auth) throw new KinetiqBusinessError('PERMISSION_DENIED');
  const draft = cloneState(ctx.getState());
  const n = draft.notifications.find((item) => item.id === notificationId);
  if (!n) throw new KinetiqBusinessError('NOT_FOUND');

  const roleRecipient =
    auth.role === 'MANAGER'
      ? 'acc_manager'
      : auth.role === 'RECEPTIONIST'
        ? 'acc_reception'
        : auth.role === 'ACCOUNTANT'
          ? 'acc_finance'
          : auth.role === 'SYSTEM_ADMIN'
            ? 'acc_admin'
            : auth.id;
  if (
    n.recipientActorId !== auth.id &&
    n.recipientActorId !== roleRecipient &&
    n.recipientActorId !== 'ALL'
  ) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Không thể thay đổi trạng thái thông báo của người dùng khác.',
      overrideEn: 'Cannot mutate notifications owned by another user.',
    });
  }
  n.isRead = true;
  ctx.commit(draft);
}

export function markAllNotificationsReadCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
): void {
  const auth = actor && actor.status === 'ACTIVE' ? actor : null;
  if (!auth) throw new KinetiqBusinessError('PERMISSION_DENIED');
  const roleRecipient =
    auth.role === 'MANAGER'
      ? 'acc_manager'
      : auth.role === 'RECEPTIONIST'
        ? 'acc_reception'
        : auth.role === 'ACCOUNTANT'
          ? 'acc_finance'
          : auth.role === 'SYSTEM_ADMIN'
            ? 'acc_admin'
            : auth.id;
  const draft = cloneState(ctx.getState());
  draft.notifications
    .filter(
      (n) =>
        n.recipientActorId === auth.id ||
        n.recipientActorId === roleRecipient ||
        n.recipientActorId === 'ALL',
    )
    .forEach((n) => {
      n.isRead = true;
    });
  ctx.commit(draft);
}

export function updateDisciplineCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  disciplineId: string,
  patch: Partial<Pick<Discipline, 'nameVi' | 'nameEn' | 'isActive'>>,
): Discipline {
  const auth = assertCapability(actor, 'EDIT_PLANS');
  const draft = cloneState(ctx.getState());
  const d = draft.disciplines.find((item) => item.id === disciplineId);
  if (!d) throw new KinetiqBusinessError('NOT_FOUND');
  const prev = String(d.isActive);
  Object.assign(d, patch);
  addAudit(draft, auth, 'DISCIPLINE_UPDATED', 'Discipline', d.id, prev, String(d.isActive));
  ctx.commit(draft);
  return d;
}

export function updateServiceOfferingCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  serviceId: string,
  patch: Partial<Pick<ServiceOffering, 'durationMinutes' | 'cleaningBufferMinutes' | 'defaultCapacity' | 'isActive'>>,
): ServiceOffering {
  const auth = assertCapability(actor, 'EDIT_PLANS');
  if (patch.durationMinutes !== undefined && (!Number.isInteger(patch.durationMinutes) || patch.durationMinutes <= 0)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR');
  }
  if (patch.defaultCapacity !== undefined && (!Number.isInteger(patch.defaultCapacity) || patch.defaultCapacity <= 0)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR');
  }
  const draft = cloneState(ctx.getState());
  const srv = draft.services.find((s) => s.id === serviceId);
  if (!srv) throw new KinetiqBusinessError('NOT_FOUND');
  Object.assign(srv, patch);
  addAudit(draft, auth, 'SERVICE_UPDATED', 'ServiceOffering', srv.id);
  ctx.commit(draft);
  return srv;
}

export function previewCenterSettingsImpactQuery(
  state: KinetiqDatabaseState,
  patch: Partial<Pick<CenterSettings, 'openHour' | 'closeHour'>>,
) {
  const nextOpen = patch.openHour ?? state.settings.openHour;
  const nextClose = patch.closeHour ?? state.settings.closeHour;
  const nowMs = parseMs(state.demoClockIso);

  const impactedSessions = state.sessions.filter((s) => {
    if (s.status === 'CANCELLED' || parseMs(s.endTime) < nowMs) return false;
    const startHm = getVnTimeHm(s.startTime);
    const endHm = getVnTimeHm(s.endTime);
    return startHm < nextOpen || endHm > nextClose;
  });

  const impactedBookingCount = impactedSessions.reduce(
    (sum, s) =>
      sum +
      state.bookings.filter((b) => b.sessionId === s.id && b.status === 'CONFIRMED').length,
    0,
  );
  const impactedHoldsCount = impactedSessions.reduce(
    (sum, s) =>
      sum +
      state.bookingHolds.filter((h) => h.sessionId === s.id && h.status === 'ACTIVE').length,
    0,
  );
  const impactedTrials = (state.trialAppointments ?? []).filter((t) => {
    if ((t.status !== 'SCHEDULED' && t.status !== 'ARRIVED') || parseMs(t.endTime) < nowMs) return false;
    const startHm = getVnTimeHm(t.startTime);
    const endHm = getVnTimeHm(t.endTime);
    return startHm < nextOpen || endHm > nextClose;
  });

  return {
    impactedSessionsCount: impactedSessions.length,
    impactedBookingCount,
    impactedHoldsCount,
    impactedTrialsCount: impactedTrials.length,
    impactedSessions: impactedSessions.map((s) => ({
      id: s.id,
      titleVi: s.titleVi,
      titleEn: s.titleEn,
      startTime: s.startTime,
      endTime: s.endTime,
      deliveryMode: s.deliveryMode,
      confirmedBookings: state.bookings.filter((b) => b.sessionId === s.id && b.status === 'CONFIRMED').length,
    })),
    impactedTrials: impactedTrials.map((t) => ({
      id: t.id,
      leadId: t.leadId,
      startTime: t.startTime,
      endTime: t.endTime,
    })),
    sampleSessionIds: impactedSessions.slice(0, 5).map((s) => s.id),
  };
}

export function updateCenterSettingsCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  patch: Partial<Omit<CenterSettings, 'timezone'>>,
  resolutionStrategy: 'BLOCK_IF_CONFLICT' | 'CANCEL_AND_RESTORE_IMPACTED' = 'BLOCK_IF_CONFLICT',
): CenterSettings {
  const auth = assertCapability(actor, 'MANAGE_CENTER_SETTINGS');
  const currentState = ctx.getState();
  const nextSettings: CenterSettings = {
    ...currentState.settings,
    ...patch,
    timezone: 'Asia/Ho_Chi_Minh',
  };
  const hmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!hmRegex.test(nextSettings.openHour) || !hmRegex.test(nextSettings.closeHour)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Giờ mở/đóng cửa phải đúng định dạng HH:mm (24h).',
      overrideEn: 'Opening and closing hours must follow HH:mm (24h) format.',
    });
  }
  if (nextSettings.openHour >= nextSettings.closeHour) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Giờ đóng cửa phải lớn hơn giờ mở cửa.',
      overrideEn: 'Closing hour must be strictly after opening hour.',
    });
  }
  const intFields: Array<[keyof CenterSettings, string]> = [
    ['cancellationDeadlineHours', 'Hạn chót hủy lịch'],
    ['waitlistOfferDurationMinutes', 'Thời hạn Offer danh sách chờ'],
    ['attendanceOpenBeforeMinutes', 'Cửa sổ mở điểm danh'],
    ['noShowFinalizeAfterMinutes', 'Mốc chốt vắng mặt'],
    ['cleaningBufferDefaultMinutes', 'Thời gian vệ sinh mặc định'],
  ];
  for (const [key, label] of intFields) {
    const val = nextSettings[key] as number;
    if (!Number.isInteger(val) || val < 0 || val > 1440) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: `${label} phải là số nguyên từ 0 đến 1440.`,
        overrideEn: `${String(key)} must be an integer between 0 and 1440.`,
      });
    }
  }
  if (!nextSettings.centerName.trim() || !nextSettings.addressVi.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Tên trung tâm và địa chỉ không được để trống.',
      overrideEn: 'Center name and address are required.',
    });
  }

  const impact = previewCenterSettingsImpactQuery(currentState, {
    openHour: nextSettings.openHour,
    closeHour: nextSettings.closeHour,
  });

  if (
    (impact.impactedSessionsCount > 0 || impact.impactedTrialsCount > 0) &&
    resolutionStrategy === 'BLOCK_IF_CONFLICT'
  ) {
    throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
      overrideVi: `Khung giờ ${nextSettings.openHour}–${nextSettings.closeHour} xung đột với ${impact.impactedSessionsCount} buổi tập & ${impact.impactedTrialsCount} lịch tập thử hiện hữu. Vui lòng chọn hủy & hoàn lượt hoặc điều chỉnh lịch trước.`,
      overrideEn: `Operating hours ${nextSettings.openHour}–${nextSettings.closeHour} conflict with ${impact.impactedSessionsCount} session(s) and ${impact.impactedTrialsCount} trial(s). Choose resolution before committing.`,
    });
  }

  const draft = cloneState(currentState);
  const prevSummary = `${draft.settings.openHour}-${draft.settings.closeHour} | cancel=${draft.settings.cancellationDeadlineHours}h | waitlist=${draft.settings.waitlistOfferDurationMinutes}m | att=${draft.settings.attendanceOpenBeforeMinutes}m`;

  if (impact.impactedSessionsCount > 0 || impact.impactedTrialsCount > 0) {
    const impactedIds = new Set(impact.impactedSessions.map((s) => s.id));
    draft.sessions
      .filter((s) => impactedIds.has(s.id))
      .forEach((ses) => {
        cancelSessionInDraft(
          draft,
          auth,
          ses,
          `Adjusted operating hours to ${nextSettings.openHour}–${nextSettings.closeHour}`,
        );
      });
    const trialIds = new Set(impact.impactedTrials.map((t) => t.id));
    (draft.trialAppointments ?? [])
      .filter((t) => trialIds.has(t.id) && t.status === 'SCHEDULED')
      .forEach((t) => {
        t.status = 'CANCELLED';
        t.allocatedEquipmentId = undefined;
        t.cancellationReason = `Operating hours adjusted to ${nextSettings.openHour}–${nextSettings.closeHour}`;
        t.updatedAt = draft.demoClockIso;
      });
  }

  draft.settings = nextSettings;
  const nextSummary = `${nextSettings.openHour}-${nextSettings.closeHour} | cancel=${nextSettings.cancellationDeadlineHours}h | waitlist=${nextSettings.waitlistOfferDurationMinutes}m | att=${nextSettings.attendanceOpenBeforeMinutes}m`;
  addAudit(draft, auth, 'CENTER_SETTINGS_UPDATED', 'CenterSettings', 'settings', prevSummary, nextSummary);
  ctx.commit(draft);
  return nextSettings;
}

export function previewFacilityClosureImpactQuery(
  state: KinetiqDatabaseState,
  input: { areaId?: string; startTime: string; endTime: string },
) {
  if (!isValidIso(input.startTime) || !isValidIso(input.endTime)) {
    return {
      affectedSessions: [],
      affectedBookingsCount: 0,
      affectedHoldsCount: 0,
      affectedTrialsCount: 0,
      affectedTrials: [],
    };
  }
  const affectedSessions = state.sessions.filter(
    (s) =>
      s.status !== 'CANCELLED' &&
      s.status !== 'COMPLETED' &&
      (!input.areaId || s.areaId === input.areaId) &&
      intervalsOverlap(s.startTime, addMinutesIso(s.endTime, s.cleaningBufferMinutes), input.startTime, input.endTime),
  );
  const sessionIdSet = new Set(affectedSessions.map((s) => s.id));
  const affectedBookingsCount = state.bookings.filter(
    (b) => sessionIdSet.has(b.sessionId) && b.status === 'CONFIRMED',
  ).length;
  const affectedHoldsCount = state.bookingHolds.filter(
    (h) => sessionIdSet.has(h.sessionId) && h.status === 'ACTIVE',
  ).length;
  const affectedTrials = (state.trialAppointments ?? []).filter(
    (t) =>
      (t.status === 'SCHEDULED' || t.status === 'ARRIVED') &&
      (!input.areaId || t.areaId === input.areaId) &&
      intervalsOverlap(t.startTime, t.endTime, input.startTime, input.endTime),
  );
  return {
    affectedSessions,
    affectedBookingsCount,
    affectedHoldsCount,
    affectedTrialsCount: affectedTrials.length,
    affectedTrials,
  };
}

export function createFacilityClosureCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: Omit<FacilityClosure, 'id'> & {
    handleAffectedSessions?: 'CANCEL_AND_RESTORE' | 'BLOCK_IF_CONFLICT';
  },
): FacilityClosure & { cancelledSessionIds: string[] } {
  const auth = assertCapability(actor, 'MANAGE_SCHEDULE');
  if (!input.titleVi.trim() || !isValidIso(input.startTime) || !isValidIso(input.endTime)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập tiêu đề và mốc thời gian đóng cửa hợp lệ.',
      overrideEn: 'Valid closure title, startTime, and endTime are required.',
    });
  }
  if (parseMs(input.endTime) <= parseMs(input.startTime)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thời điểm kết thúc đóng cửa phải sau thời điểm bắt đầu.',
      overrideEn: 'Closure endTime must be after startTime.',
    });
  }

  const draft = cloneState(ctx.getState());
  const policy = input.handleAffectedSessions ?? 'BLOCK_IF_CONFLICT';

  const affectedSessions = draft.sessions.filter(
    (s) =>
      s.status !== 'CANCELLED' &&
      s.status !== 'COMPLETED' &&
      (!input.areaId || s.areaId === input.areaId) &&
      intervalsOverlap(s.startTime, addMinutesIso(s.endTime, s.cleaningBufferMinutes), input.startTime, input.endTime),
  );
  const affectedTrials = (draft.trialAppointments ?? []).filter(
    (t) =>
      (t.status === 'SCHEDULED' || t.status === 'ARRIVED') &&
      (!input.areaId || t.areaId === input.areaId) &&
      intervalsOverlap(t.startTime, t.endTime, input.startTime, input.endTime),
  );

  if (policy === 'BLOCK_IF_CONFLICT' && (affectedSessions.length > 0 || affectedTrials.length > 0)) {
    throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
      overrideVi: `Có ${affectedSessions.length} buổi tập & ${affectedTrials.length} lịch thử chồng lấn lịch đóng cửa. Chọn 'Hủy buổi ảnh hưởng & Hoàn lượt' để xử lý nguyên tử.`,
      overrideEn: `${affectedSessions.length} session(s) and ${affectedTrials.length} trial(s) overlap with the closure window.`,
    });
  }

  const cancelledSessionIds: string[] = [];
  if (policy === 'CANCEL_AND_RESTORE') {
    for (const ses of affectedSessions) {
      cancelSessionInDraft(draft, auth, ses, `Facility closure: ${input.titleVi}`);
      cancelledSessionIds.push(ses.id);
    }
    for (const t of affectedTrials) {
      if (t.status === 'CANCELLED') continue;
      t.status = 'CANCELLED';
      t.allocatedEquipmentId = undefined;
      t.cancellationReason = `Facility closure: ${input.titleVi}`;
      t.updatedAt = draft.demoClockIso;
      const lead = draft.leads.find((l) => l.id === t.leadId);
      if (lead && lead.status === 'TRIAL_SCHEDULED') {
        lead.status = 'CONTACTED';
        lead.trialSessionId = undefined;
        lead.trialScheduledAt = undefined;
        lead.updatedAt = draft.demoClockIso;
      }
    }
  }

  const closure: FacilityClosure = {
    id: uid('cls'),
    areaId: input.areaId || undefined,
    titleVi: input.titleVi.trim(),
    titleEn: input.titleEn.trim() || input.titleVi.trim(),
    startTime: input.startTime,
    endTime: input.endTime,
    reason: input.reason.trim(),
  };
  draft.closures.unshift(closure);
  addAudit(
    draft,
    auth,
    'FACILITY_CLOSURE_CREATED',
    'FacilityClosure',
    closure.id,
    undefined,
    `${closure.titleEn} (cancelledSessions=${cancelledSessionIds.length})`,
  );
  ctx.commit(draft);
  return Object.assign(closure, { cancelledSessionIds });
}

export function deleteFacilityClosureCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  closureId: string,
): void {
  // Removing an active/future closure restores access permission only and never auto-resurrects previously cancelled bookings.
  const auth = assertCapability(actor, 'MANAGE_SCHEDULE');
  const draft = cloneState(ctx.getState());
  const idx = draft.closures.findIndex((c) => c.id === closureId);
  if (idx < 0) throw new KinetiqBusinessError('NOT_FOUND');
  const [removed] = draft.closures.splice(idx, 1);
  addAudit(draft, auth, 'FACILITY_CLOSURE_REMOVED', 'FacilityClosure', removed.id, removed.titleEn, 'REMOVED');
  ctx.commit(draft);
}

export function advanceDemoClockCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  minutesDelta: number,
): KinetiqDatabaseState {
  const auth = assertCapability(actor, 'CONTROL_DEMO_CLOCK');
  if (minutesDelta < 0) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không hỗ trợ tua lùi đồng hồ trực tiếp. Hãy dùng Khôi phục Dữ liệu hoặc nạp Kịch bản.',
      overrideEn: 'Backwards clock shifts are disallowed directly; use Reset Demo Data or Scenario Loader.',
    });
  }

  const draft = cloneState(ctx.getState());
  draft.demoClockIso = addMinutesIso(draft.demoClockIso, minutesDelta);
  const nowMs = parseMs(draft.demoClockIso);

  const pendingOffers = draft.waitlistOffers.filter(
    (o) => o.status === 'PENDING' && parseMs(o.expiresAt) <= nowMs,
  );
  for (const offer of pendingOffers) {
    expireSingleOfferInDraft(draft, offer);
  }

  for (const ses of draft.sessions) {
    if (ses.status === 'PUBLISHED' && parseMs(ses.endTime) + 120 * 60_000 < nowMs) {
      ses.status = 'COMPLETED';
      const noShowCutoff = parseMs(
        addMinutesIso(ses.startTime, draft.settings.noShowFinalizeAfterMinutes),
      );
      if (nowMs >= noShowCutoff) {
        const unresolved = draft.bookings.filter(
          (b) =>
            b.sessionId === ses.id &&
            b.status === 'CONFIRMED' &&
            (b.attendanceStatus === 'PENDING' || b.attendanceStatus === 'ARRIVED'),
        );
        for (const bk of unresolved) {
          settleBookingAttendanceInDraft(
            draft,
            bk,
            ses,
            'NO_SHOW',
            auth,
            bk.attendanceStatus === 'ARRIVED'
              ? 'Auto-finalized NO_SHOW (arrival recorded without trainer PRESENT confirmation)'
              : 'Auto-finalized NO_SHOW on session completion',
          );
        }
      }
    }
  }

  for (const ms of draft.memberships) {
    if (ms.status === 'SCHEDULED' && parseMs(ms.startsAt) <= nowMs && nowMs <= parseMs(ms.endsAt)) {
      ms.status = 'ACTIVE';
      addAudit(draft, auth, 'MEMBERSHIP_AUTO_ACTIVATED', 'Membership', ms.id, 'SCHEDULED', 'ACTIVE');
    }
    if ((ms.status === 'ACTIVE' || ms.status === 'SCHEDULED') && parseMs(ms.endsAt) < nowMs) {
      const prevMsStatus = ms.status;
      const remainingConfirmed = draft.bookings.filter(
        (b) => b.membershipId === ms.id && b.status === 'CONFIRMED',
      );
      for (const bk of remainingConfirmed) {
        bk.status = 'CANCELLED_BY_CENTER';
        bk.cancelledAt = draft.demoClockIso;
        bk.cancellationReason = 'Membership expired';
        const bucket = draft.creditBuckets.find((b) => b.id === bk.bucketId);
        const res = draft.creditReservations.find((r) => r.id === bk.creditReservationId);
        if (bucket) {
          releaseReservedCredit({
            bucket,
            reservation: res,
            bookingId: bk.id,
            actorId: auth.id,
            reason: 'Released on membership expiration',
            nowIso: draft.demoClockIso,
            transactions: draft.entitlementTransactions,
          });
        }
      }
      ms.status = 'EXPIRED';
      draft.creditBuckets
        .filter((b) => b.membershipId === ms.id)
        .forEach((b) =>
          expireBucketCredits({
            bucket: b,
            actorId: auth.id,
            nowIso: draft.demoClockIso,
            transactions: draft.entitlementTransactions,
          }),
        );
      addAudit(draft, auth, 'MEMBERSHIP_AUTO_EXPIRED', 'Membership', ms.id, prevMsStatus, 'EXPIRED');
    }
  }

  addAudit(draft, auth, 'DEMO_CLOCK_ADVANCED', 'DemoClock', 'clock', undefined, draft.demoClockIso);
  return ctx.commit(draft);
}

export function syncDemoClockToNowCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
): KinetiqDatabaseState {
  assertCapability(actor, 'CONTROL_DEMO_CLOCK');
  const draft = cloneState(ctx.getState());
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .formatToParts(now)
    .reduce<Record<string, string>>((acc, p) => {
      if (p.type !== 'literal') acc[p.type] = p.value;
      return acc;
    }, {});
  const vnIso = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}+07:00`;
  const deltaMinutes = Math.round((parseMs(vnIso) - parseMs(draft.demoClockIso)) / 60_000);
  if (deltaMinutes < 0) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Giờ thực (${vnIso.slice(0, 16)}) sớm hơn DemoClock hiện tại (${draft.demoClockIso.slice(0, 16)}). Không hỗ trợ tua ngược để bảo toàn sổ cái; hãy dùng Khôi phục dữ liệu mẫu hoặc Nạp Snapshot.`,
      overrideEn: `Real wall-clock time (${vnIso.slice(0, 16)}) is earlier than DemoClock (${draft.demoClockIso.slice(0, 16)}). Monotonic time prevents backwards rollback; use Reset Demo Data or Snapshot Restore.`,
    });
  }
  if (deltaMinutes === 0) return ctx.getState();
  return advanceDemoClockCmd(ctx, actor, deltaMinutes);
}
