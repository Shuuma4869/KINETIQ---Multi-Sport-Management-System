import { expireBucketCredits, releaseReservedCredit } from '../../domains/entitlements/ledger';
import { assertCapability } from '../../domains/identity/rbac';
import { syncMemberTierAndCardInDraft } from '../../domains/membership/tierDomain';
import {
  evaluateClosureImpact,
  evaluateOperatingHoursImpact,
} from '../../domains/scheduling/impact';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  addMinutesIso,
  isValidIso,
  parseMs,
} from '../../domains/shared/time';
import {
  BroadcastAnnouncementRecord,
  CenterSettings,
  Discipline,
  FacilityClosure,
  KinetiqDatabaseState,
  NotificationItem,
  RefundTransaction,
  Role,
  ServiceOffering,
  SystemGovernanceConfig,
  UserAccount,
} from '../../domains/shared/types';
import { validatePasswordAgainstPolicy } from '../identity/identityHandlers';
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
    // Automatically void any ISSUED VAT e-invoice linked to this fully refunded invoice
    for (const vat of draft.vatInvoices ?? []) {
      if (vat.invoiceId === invoice.id && vat.status === 'ISSUED') {
        vat.status = 'VOIDED';
        addAudit(draft, auth, 'VAT_INVOICE_AUTO_VOIDED', 'VatInvoiceRecord', vat.id, 'ISSUED', 'VOIDED', `Tự động hủy HĐ GTGT do hoàn tiền toàn phần ${invoice.invoiceNumber}`);
      }
    }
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
      syncMemberTierAndCardInDraft(draft, ms.memberId, auth.id, `Contract terminated on full refund ${refund.id}`);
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
  return evaluateOperatingHoursImpact(state, patch);
}

export function updateCenterSettingsCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  patch: Partial<Omit<CenterSettings, 'timezone'>>,
  resolutionStrategy: 'BLOCK_IF_CONFLICT' | 'CANCEL_AND_RESTORE_IMPACTED' = 'BLOCK_IF_CONFLICT',
  idempotencyKey?: string,
): CenterSettings {
  const auth = assertCapability(actor, 'MANAGE_CENTER_SETTINGS');
  const currentState = ctx.getState();
  const nextSettings: CenterSettings = {
    ...currentState.settings,
    ...patch,
    timezone: 'Asia/Ho_Chi_Minh',
  };
  const canonicalPayload = {
    patch: nextSettings,
    resolutionStrategy,
  };
  const idem = assertOrReplayIdempotency(
    currentState,
    auth,
    'UPDATE_CENTER_SETTINGS',
    idempotencyKey,
    canonicalPayload,
  );
  if (idem?.status === 'SUCCEEDED') {
    return currentState.settings;
  }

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
    ['classArrivalOpenBeforeMinutes', 'Cửa sổ mở check-in đến lớp'],
    ['attendanceOpenBeforeMinutes', 'Cửa sổ mở điểm danh HLV'],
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

  const impact = evaluateOperatingHoursImpact(currentState, {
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
  const prevSummary = `${draft.settings.openHour}-${draft.settings.closeHour} | cancel=${draft.settings.cancellationDeadlineHours}h | arr=${draft.settings.classArrivalOpenBeforeMinutes}m | att=${draft.settings.attendanceOpenBeforeMinutes}m`;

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
      .filter((t) => trialIds.has(t.id) && (t.status === 'SCHEDULED' || t.status === 'ARRIVED'))
      .forEach((t) => {
        t.status = 'CANCELLED';
        if (t.allocatedEquipmentId && !t.historicalEquipmentId) {
          t.historicalEquipmentId = t.allocatedEquipmentId;
        }
        t.allocatedEquipmentId = undefined;
        t.cancellationReason = `Operating hours adjusted to ${nextSettings.openHour}–${nextSettings.closeHour}`;
        t.updatedAt = draft.demoClockIso;
        const lead = draft.leads.find((l) => l.id === t.leadId);
        if (lead && lead.status === 'TRIAL_SCHEDULED') {
          lead.status = 'CONTACTED';
          lead.trialSessionId = undefined;
          lead.trialScheduledAt = undefined;
          lead.updatedAt = draft.demoClockIso;
        }
      });
  }

  draft.settings = nextSettings;
  recordCommandIdempotency(draft, {
    key: idempotencyKey,
    command: 'UPDATE_CENTER_SETTINGS',
    actor: auth,
    canonicalPayload,
    status: 'SUCCEEDED',
    entityId: 'settings',
  });
  const nextSummary = `${nextSettings.openHour}-${nextSettings.closeHour} | cancel=${nextSettings.cancellationDeadlineHours}h | arr=${nextSettings.classArrivalOpenBeforeMinutes}m | att=${nextSettings.attendanceOpenBeforeMinutes}m`;
  addAudit(draft, auth, 'CENTER_SETTINGS_UPDATED', 'CenterSettings', 'settings', prevSummary, nextSummary);
  ctx.commit(draft);
  return nextSettings;
}

export function previewFacilityClosureImpactQuery(
  state: KinetiqDatabaseState,
  input: { areaId?: string; startTime: string; endTime: string },
) {
  return evaluateClosureImpact(state, input);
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
  if (!input.reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do đóng cửa khu vực.',
      overrideEn: 'Facility closure reason is required.',
    });
  }
  if (parseMs(input.endTime) <= parseMs(input.startTime)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thời điểm kết thúc đóng cửa phải sau thời điểm bắt đầu.',
      overrideEn: 'Closure endTime must be after startTime.',
    });
  }

  const draft = cloneState(ctx.getState());
  if (input.areaId && !draft.areas.some((a) => a.id === input.areaId)) {
    throw new KinetiqBusinessError('NOT_FOUND', undefined, {
      overrideVi: `Không tìm thấy phân khu ${input.areaId} để tạo lịch đóng cửa.`,
      overrideEn: `Training area ${input.areaId} does not exist.`,
    });
  }

  const policy = input.handleAffectedSessions ?? 'BLOCK_IF_CONFLICT';
  const impact = evaluateClosureImpact(draft, {
    areaId: input.areaId,
    startTime: input.startTime,
    endTime: input.endTime,
  });

  if (
    policy === 'BLOCK_IF_CONFLICT' &&
    (impact.affectedSessions.length > 0 || impact.affectedTrials.length > 0 || impact.affectedGuestPasses.length > 0)
  ) {
    throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
      overrideVi: `Có ${impact.affectedSessions.length} buổi tập, ${impact.affectedTrials.length} lịch thử & ${impact.affectedGuestPasses.length} Guest Pass chồng lấn lịch đóng cửa. Chọn 'Hủy buổi ảnh hưởng & Hoàn lượt' để xử lý nguyên tử.`,
      overrideEn: `${impact.affectedSessions.length} session(s), ${impact.affectedTrials.length} trial(s) and ${impact.affectedGuestPasses.length} guest pass(es) overlap with the closure window.`,
    });
  }

  const cancelledSessionIds: string[] = [];
  if (policy === 'CANCEL_AND_RESTORE') {
    for (const ses of impact.affectedSessions) {
      cancelSessionInDraft(draft, auth, ses, `Facility closure: ${input.titleVi}`);
      cancelledSessionIds.push(ses.id);
    }
    for (const t of impact.affectedTrials) {
      if (t.status === 'CANCELLED') continue;
      t.status = 'CANCELLED';
      if (t.allocatedEquipmentId && !t.historicalEquipmentId) {
        t.historicalEquipmentId = t.allocatedEquipmentId;
      }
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
    for (const gp of impact.affectedGuestPasses) {
      if (gp.status === 'CANCELLED') continue;
      gp.status = 'CANCELLED';
      if (gp.allocatedEquipmentId && !gp.historicalEquipmentId) {
        gp.historicalEquipmentId = gp.allocatedEquipmentId;
      }
      gp.allocatedEquipmentId = undefined;
      gp.cancelledAt = draft.demoClockIso;
      gp.cancelledReason = `Facility closure: ${input.titleVi}`;
      gp.updatedAt = draft.demoClockIso;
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
        const unresolvedGuests = (draft.guestPasses ?? []).filter(
          (gp) => gp.sessionId === ses.id && (gp.status === 'RESERVED' || gp.status === 'ARRIVED'),
        );
        for (const gp of unresolvedGuests) {
          const prevGp = gp.status;
          if (gp.allocatedEquipmentId && !gp.historicalEquipmentId) {
            gp.historicalEquipmentId = gp.allocatedEquipmentId;
          }
          gp.allocatedEquipmentId = undefined;
          if (prevGp === 'ARRIVED') {
            gp.status = 'COMPLETED';
            gp.completedAt = draft.demoClockIso;
          } else {
            gp.status = 'NO_SHOW';
            gp.noShowMarkedAt = draft.demoClockIso;
          }
          gp.updatedAt = draft.demoClockIso;
          addAudit(draft, auth, 'GUEST_PASS_AUTO_FINALIZED', 'GuestPass', gp.id, prevGp, gp.status, ses.titleEn);
        }
      }
    }
  }

  for (const gp of draft.guestPasses ?? []) {
    if (gp.status === 'UNACTIVATED' && gp.validFrom && parseMs(gp.validFrom) <= nowMs && nowMs < parseMs(gp.expiresAt)) {
      gp.status = gp.sessionId ? 'RESERVED' : 'ISSUED';
      gp.updatedAt = draft.demoClockIso;
    }
    if (
      (gp.status === 'ISSUED' || gp.status === 'UNACTIVATED' || gp.status === 'PARTIALLY_USED') &&
      parseMs(gp.expiresAt) <= nowMs
    ) {
      const prevGp = gp.status;
      gp.status = 'EXPIRED';
      gp.updatedAt = draft.demoClockIso;
      addAudit(draft, auth, 'GUEST_PASS_EXPIRED', 'GuestPass', gp.id, prevGp, 'EXPIRED', gp.passCode);
    }
  }

  for (const trl of draft.trialAppointments ?? []) {
    if (
      (trl.status === 'SCHEDULED' || trl.status === 'ARRIVED') &&
      parseMs(trl.endTime) + 120 * 60_000 < nowMs
    ) {
      const prevTrl = trl.status;
      if (trl.allocatedEquipmentId && !trl.historicalEquipmentId) {
        trl.historicalEquipmentId = trl.allocatedEquipmentId;
      }
      trl.allocatedEquipmentId = undefined;
      if (prevTrl === 'ARRIVED') {
        trl.status = 'COMPLETED';
        trl.attendanceOutcome = 'COMPLETED';
        trl.completedAt = draft.demoClockIso;
        const lead = draft.leads.find((l) => l.id === trl.leadId);
        if (lead && lead.status === 'TRIAL_SCHEDULED') {
          lead.status = 'TRIAL_COMPLETED';
          lead.updatedAt = draft.demoClockIso;
        }
      } else {
        trl.status = 'NO_SHOW';
        trl.attendanceOutcome = 'NO_SHOW';
        trl.noShowMarkedAt = draft.demoClockIso;
      }
      trl.updatedAt = draft.demoClockIso;
      addAudit(draft, auth, 'TRIAL_AUTO_FINALIZED', 'TrialAppointment', trl.id, prevTrl, trl.status);
    }
  }

  for (const ms of draft.memberships) {
    if (ms.status === 'SCHEDULED' && parseMs(ms.startsAt) <= nowMs && nowMs <= parseMs(ms.endsAt)) {
      ms.status = 'ACTIVE';
      syncMemberTierAndCardInDraft(draft, ms.memberId, auth.id, 'Scheduled contract auto-activated');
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
      syncMemberTierAndCardInDraft(draft, ms.memberId, auth.id, 'Contract elapsed past endsAt');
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

// ============================================================================
// SYSTEM ADMIN ENTERPRISE GOVERNANCE: SECURITY, LEGAL, FLAGS, BROADCAST
// ============================================================================

export function updateSystemGovernanceConfigCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  patch: Partial<SystemGovernanceConfig>,
  reason: string,
): SystemGovernanceConfig {
  const auth = assertCapability(actor, 'MANAGE_SYSTEM');
  if (!reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do cập nhật cấu hình quản trị hệ thống.',
      overrideEn: 'Reason is required for system governance updates.',
    });
  }
  const draft = cloneState(ctx.getState());
  const current: SystemGovernanceConfig = draft.governanceConfig ?? {
    legalEntityName: 'CÔNG TY TNHH THỂ THAO & SỨC KHỎE KINETIQ VIỆT NAM',
    taxCode: '0318945612',
    legalAddressVi: '88 Nguyễn Đình Chiểu, Phường Đa Kao, Quận 1, TP. Hồ Chí Minh',
    bankAccountName: 'CT TNHH THE THAO KINETIQ VIET NAM',
    bankAccountNumber: '8888 6868 9999',
    bankName: 'MB Bank — CN Sài Gòn',
    vatInvoiceSerialPrefix: '1C26TKN',
    passwordMinLength: 8,
    passwordRequireUppercase: true,
    passwordRequireNumber: true,
    passwordRequireSpecial: true,
    maxFailedLoginAttempts: 5,
    sessionTimeoutMinutes: 120,
    maintenanceModeEnabled: false,
    maintenanceBannerVi: '',
    featureFlags: {
      selfRegistration: true,
      memberCardSelfService: true,
      cardStudio3D: true,
      guestPasses: true,
      memberSelfFreeze: true,
      trialLeadPortal: true,
    },
  };

  const next: SystemGovernanceConfig = {
    ...current,
    ...patch,
    featureFlags: {
      ...current.featureFlags,
      ...(patch.featureFlags ?? {}),
    },
    updatedAt: draft.demoClockIso,
    updatedByActorId: auth.id,
  };

  if (!next.legalEntityName.trim() || !next.taxCode.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Tên pháp nhân và mã số thuế doanh nghiệp không được để trống.',
      overrideEn: 'Legal entity name and tax code are required.',
    });
  }
  if (next.passwordMinLength < 6 || next.passwordMinLength > 24) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Độ dài tối thiểu mật khẩu phải nằm trong khoảng 6–24 ký tự.',
      overrideEn: 'Minimum password length must be between 6 and 24 characters.',
    });
  }
  if (next.maxFailedLoginAttempts < 3 || next.maxFailedLoginAttempts > 10) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Ngưỡng khóa tài khoản khi sai mật khẩu phải từ 3–10 lần.',
      overrideEn: 'Max failed login attempts must be between 3 and 10.',
    });
  }
  if (next.sessionTimeoutMinutes < 15 || next.sessionTimeoutMinutes > 480) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thời gian hết hạn phiên đăng nhập phải từ 15–480 phút.',
      overrideEn: 'Session timeout must be between 15 and 480 minutes.',
    });
  }

  draft.governanceConfig = next;
  if (!Array.isArray(draft.securityEvents)) draft.securityEvents = [];
  draft.securityEvents.unshift({
    id: uid('sec'),
    actorId: auth.id,
    actorEmail: auth.email,
    actorRole: auth.role,
    eventType: 'GOVERNANCE_UPDATED',
    summaryVi: `Cập nhật cấu hình hệ thống & bảo mật: ${reason.trim()}`,
    createdAt: draft.demoClockIso,
  });
  addAudit(draft, auth, 'SYSTEM_GOVERNANCE_UPDATED', 'SystemGovernanceConfig', 'governance', undefined, 'UPDATED', reason.trim());
  ctx.commit(draft);
  return next;
}

export function resetAccountPasswordByAdminCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    accountId: string;
    newTemporaryPassword: string;
    reason: string;
  },
): UserAccount {
  const auth = assertCapability(actor, 'MANAGE_SYSTEM');
  if (!input.reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Cần nhập lý do bắt buộc khi đặt lại mật khẩu tài khoản.',
      overrideEn: 'Audit reason is required to reset an account password.',
    });
  }
  const draft = cloneState(ctx.getState());
  const target = draft.accounts.find((a) => a.id === input.accountId);
  if (!target) throw new KinetiqBusinessError('NOT_FOUND');

  const check = validatePasswordAgainstPolicy(input.newTemporaryPassword, draft.governanceConfig);
  if (!check.valid) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Mật khẩu tạm thời chưa đáp ứng chính sách bảo mật mật khẩu hiện hành.',
      overrideEn: 'Temporary password violates active password policy.',
    });
  }

  target.passwordDemo = input.newTemporaryPassword;
  target.passwordUpdatedAt = draft.demoClockIso;
  target.failedLoginAttempts = 0;
  target.lockedUntil = undefined;

  if (!Array.isArray(draft.securityEvents)) draft.securityEvents = [];
  draft.securityEvents.unshift({
    id: uid('sec'),
    actorId: auth.id,
    actorEmail: target.email,
    actorRole: target.role,
    eventType: 'ADMIN_PASSWORD_RESET',
    summaryVi: `Quản trị viên ${auth.displayName} đã cấp lại mật khẩu tạm thời (${input.reason.trim()}).`,
    createdAt: draft.demoClockIso,
  });

  addNotification(draft, {
    recipientActorId: target.id,
    category: 'SYSTEM',
    titleVi: 'Mật khẩu tài khoản đã được đặt lại bởi Quản trị viên',
    titleEn: 'Account Password Reset by Admin',
    bodyVi: 'Vui lòng đăng nhập bằng mật khẩu tạm thời vừa cấp và đổi mật khẩu cá nhân ngay.',
    bodyEn: 'Please sign in with your temporary password and update it immediately.',
    linkTo: target.role === 'MEMBER' ? '/member/profile' : '/login',
  });
  addAudit(draft, auth, 'ADMIN_PASSWORD_RESET', 'UserAccount', target.id, undefined, 'RESET', input.reason.trim());
  ctx.commit(draft);
  return target;
}

export function unlockAccountByAdminCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: { accountId: string; reason: string },
): UserAccount {
  const auth = assertCapability(actor, 'MANAGE_SYSTEM');
  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Cần nhập lý do bắt buộc khi mở khóa bảo mật tài khoản.',
      overrideEn: 'Audit reason is required to unlock an account.',
    });
  }
  const draft = cloneState(ctx.getState());
  const target = draft.accounts.find((a) => a.id === input.accountId);
  if (!target) throw new KinetiqBusinessError('NOT_FOUND');

  target.failedLoginAttempts = 0;
  target.lockedUntil = undefined;
  if (target.status === 'SUSPENDED') {
    target.status = 'ACTIVE';
  }

  if (!Array.isArray(draft.securityEvents)) draft.securityEvents = [];
  draft.securityEvents.unshift({
    id: uid('sec'),
    actorId: auth.id,
    actorEmail: target.email,
    actorRole: target.role,
    eventType: 'GOVERNANCE_UPDATED',
    summaryVi: `Quản trị viên ${auth.displayName} đã mở khóa đăng nhập cho tài khoản ${target.email} (${cleanReason}).`,
    createdAt: draft.demoClockIso,
  });

  addNotification(draft, {
    recipientActorId: target.id,
    category: 'SYSTEM',
    titleVi: 'Tài khoản của bạn đã được mở khóa',
    titleEn: 'Your Account Has Been Unlocked',
    bodyVi: 'Quản trị Hệ thống đã mở khóa bảo mật tài khoản. Bạn có thể đăng nhập bình thường.',
    bodyEn: 'System Administration has unlocked your account. You may sign in normally.',
    linkTo: target.role === 'MEMBER' ? '/member' : '/login',
  });
  addAudit(draft, auth, 'ADMIN_UNLOCK_ACCOUNT', 'UserAccount', target.id, 'LOCKED', 'ACTIVE', cleanReason);
  ctx.commit(draft);
  return target;
}

export function broadcastSystemAnnouncementCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    targetScope: 'ALL' | 'MEMBERS' | 'ALL_STAFF' | Role;
    category: NotificationItem['category'];
    titleVi: string;
    titleEn?: string;
    bodyVi: string;
    bodyEn?: string;
    linkTo?: string;
  },
): BroadcastAnnouncementRecord {
  const auth = assertCapability(actor, 'MANAGE_SYSTEM');
  if (!input.titleVi.trim() || !input.bodyVi.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập đầy đủ tiêu đề và nội dung thông báo toàn hệ thống.',
      overrideEn: 'Announcement title and message are required.',
    });
  }

  const draft = cloneState(ctx.getState());
  const recipients = draft.accounts.filter((a) => {
    if (a.status !== 'ACTIVE') return false;
    if (input.targetScope === 'ALL') return true;
    if (input.targetScope === 'MEMBERS') return a.role === 'MEMBER';
    if (input.targetScope === 'ALL_STAFF') return a.role !== 'MEMBER' && a.role !== 'PUBLIC';
    return a.role === input.targetScope;
  });

  const titleEn = input.titleEn?.trim() || input.titleVi.trim();
  const bodyEn = input.bodyEn?.trim() || input.bodyVi.trim();

  recipients.forEach((rec) => {
    addNotification(draft, {
      recipientActorId: rec.id,
      category: input.category,
      titleVi: input.titleVi.trim(),
      titleEn,
      bodyVi: input.bodyVi.trim(),
      bodyEn,
      linkTo: input.linkTo?.trim() || (rec.role === 'MEMBER' ? '/member/notifications' : '/'),
    });
  });

  const record: BroadcastAnnouncementRecord = {
    id: uid('brd'),
    targetScope: input.targetScope,
    category: input.category,
    titleVi: input.titleVi.trim(),
    titleEn,
    bodyVi: input.bodyVi.trim(),
    bodyEn,
    recipientCount: recipients.length,
    sentByActorId: auth.id,
    sentAt: draft.demoClockIso,
  };

  draft.broadcastHistory = [record, ...(draft.broadcastHistory ?? [])];
  if (!Array.isArray(draft.securityEvents)) draft.securityEvents = [];
  draft.securityEvents.unshift({
    id: uid('sec'),
    actorId: auth.id,
    actorEmail: auth.email,
    actorRole: auth.role,
    eventType: 'BROADCAST_SENT',
    summaryVi: `Phát thông báo "${record.titleVi}" tới ${recipients.length} tài khoản (${record.targetScope}).`,
    createdAt: draft.demoClockIso,
  });
  addAudit(draft, auth, 'SYSTEM_BROADCAST_SENT', 'BroadcastAnnouncementRecord', record.id, undefined, input.targetScope, record.titleVi);
  ctx.commit(draft);
  return record;
}
