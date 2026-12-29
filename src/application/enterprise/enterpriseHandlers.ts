import { assertCapability } from '../../domains/identity/rbac';
import { ensureMembershipIdentityHydrated, syncMemberTierAndCardInDraft } from '../../domains/membership/tierDomain';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { addDaysIso, getVnDateKey, getVnTimeHm, parseMs } from '../../domains/shared/time';
import {
  AccountingPeriodClosing,
  CreditBucket,
  LockerAssignment,
  MemberDossierRecord,
  OperatingExpenseCategory,
  OperatingExpenseRecord,
  PaymentMethod,
  PaymentTransaction,
  ReceptionShiftHandover,
  ShiftSlot,
  TrainerFitnessAssessment,
  TrainerUnavailability,
  UserAccount,
  VatInvoiceRecord,
} from '../../domains/shared/types';
import {
  MutationContext,
  addAudit,
  addNotification,
  cloneState,
  findMemberAccountId,
  uid,
} from '../shared/transactionBoundary';
import { appendLedgerTx } from '../../domains/entitlements/ledger';

export function logShiftHandoverCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    shiftDate: string;
    shiftSlot: ShiftSlot;
    receivedByName: string;
    openingCashVnd: number;
    actualCashCountedVnd: number;
    notes?: string;
  },
): ReceptionShiftHandover {
  const verified = assertCapability(actor, 'CHECK_IN_FACILITY');
  if (!input.shiftDate || !input.receivedByName.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng chọn ngày trực và ghi rõ người nhận bàn giao ca.',
      overrideEn: 'Shift date and receiving staff name are required.',
    });
  }
  if (input.openingCashVnd < 0 || input.actualCashCountedVnd < 0) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Số tiền đầu ca và tiền kiểm đếm thực tế không được âm.',
      overrideEn: 'Cash amounts cannot be negative.',
    });
  }

  const draft = cloneState(ctx.getState());
  const inShiftSlot = (iso: string) => {
    if (getVnDateKey(iso) !== input.shiftDate) return false;
    const hm = getVnTimeHm(iso);
    if (input.shiftSlot === 'MORNING') return hm < '14:00';
    if (input.shiftSlot === 'AFTERNOON') return hm >= '14:00' && hm < '18:00';
    return hm >= '18:00';
  };
  const dayPays = draft.payments.filter((p) => p.status !== 'FAILED' && inShiftSlot(p.createdAt));
  const payMap = new Map(draft.payments.map((p) => [p.id, p]));
  const cashRefundsInShift = draft.refunds
    .filter((r) => inShiftSlot(r.createdAt) && payMap.get(r.paymentId)?.method === 'CASH')
    .reduce((s, r) => s + r.amountVnd, 0);
  const cashExpensesInShift = (draft.operatingExpenses ?? [])
    .filter((e) => e.status === 'PAID' && e.paymentMethod === 'CASH' && inShiftSlot(e.paidAt ?? e.createdAt))
    .reduce((s, e) => s + e.amountVnd, 0);
  const grossCashInShift = dayPays
    .filter((p) => p.method === 'CASH')
    .reduce((s, p) => s + p.amountVnd, 0);
  const systemCashCollectedVnd = Math.max(0, grossCashInShift - cashRefundsInShift - cashExpensesInShift);
  const bankTransferTotalVnd = dayPays
    .filter((p) => p.method === 'BANK_TRANSFER')
    .reduce((s, p) => s + p.amountVnd, 0);
  const onlineTotalVnd = dayPays
    .filter((p) => p.method === 'ONLINE_DEMO_SUCCESS')
    .reduce((s, p) => s + p.amountVnd, 0);

  const expectedCash = input.openingCashVnd + systemCashCollectedVnd;
  const varianceVnd = input.actualCashCountedVnd - expectedCash;
  const activeLockersCount = (draft.lockerAssignments ?? []).filter((l) => l.status === 'IN_USE').length;

  const record: ReceptionShiftHandover = {
    id: uid('sh'),
    shiftDate: input.shiftDate,
    shiftSlot: input.shiftSlot,
    handedByActorId: verified.id,
    handedByName: verified.displayName,
    receivedByName: input.receivedByName.trim(),
    openingCashVnd: Math.round(input.openingCashVnd),
    systemCashCollectedVnd,
    actualCashCountedVnd: Math.round(input.actualCashCountedVnd),
    varianceVnd,
    bankTransferTotalVnd,
    onlineTotalVnd,
    activeLockersCount,
    notes: input.notes?.trim() ?? '',
    status: varianceVnd === 0 ? 'MATCHED' : 'VARIANCE',
    createdAt: draft.demoClockIso,
  };

  draft.shiftHandovers = [record, ...(draft.shiftHandovers ?? [])];
  addAudit(draft, verified, 'SHIFT_HANDOVER_LOGGED', 'ReceptionShiftHandover', record.id, undefined, record.status, `Bàn giao ca ${record.shiftDate} · Chênh lệch quỹ: ${varianceVnd} VND`);

  ctx.commit(draft);
  return record;
}

export function upsertMemberDossierCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    memberId: string;
    contractSigned: boolean;
    idCardVerified: boolean;
    idCardLast4?: string;
    parqCompleted: boolean;
    medicalNotes?: string;
    physicalCardIssued: boolean;
  },
): MemberDossierRecord {
  const verified = assertCapability(actor, 'MANAGE_MEMBERS');
  const draft = cloneState(ctx.getState());
  const member = draft.members.find((m) => m.id === input.memberId);
  if (!member) {
    throw new KinetiqBusinessError('NOT_FOUND', undefined, {
      overrideVi: 'Không tìm thấy hồ sơ hội viên.',
      overrideEn: 'Member record not found.',
    });
  }

  const list = [...(draft.memberDossiers ?? [])];
  const idx = list.findIndex((d) => d.memberId === input.memberId);
  const existing = idx >= 0 ? list[idx] : undefined;

  const next: MemberDossierRecord = {
    id: existing?.id ?? uid('dos'),
    memberId: member.id,
    contractCode:
      existing?.contractCode ??
      `HD-KNTQ-2026-${member.memberCode.replace(/\D/g, '').padStart(4, '0')}`,
    contractSigned: input.contractSigned,
    contractSignedAt: input.contractSigned
      ? existing?.contractSignedAt ?? draft.demoClockIso
      : undefined,
    idCardVerified: input.idCardVerified,
    idCardLast4: input.idCardLast4?.trim().slice(-4) || existing?.idCardLast4,
    parqCompleted: input.parqCompleted,
    parqSignedAt: input.parqCompleted
      ? existing?.parqSignedAt ?? draft.demoClockIso
      : undefined,
    medicalNotes: input.medicalNotes?.trim() || undefined,
    physicalCardIssued: input.physicalCardIssued,
    updatedByActorId: verified.id,
    updatedAt: draft.demoClockIso,
  };

  if (idx >= 0) list[idx] = next;
  else list.unshift(next);
  draft.memberDossiers = list;

  addAudit(draft, verified, 'MEMBER_DOCUMENT_UPDATED', 'MemberDossierRecord', next.id, undefined, undefined, `Cập nhật hồ sơ hợp đồng & PAR-Q cho ${member.fullName}`);

  ctx.commit(draft);
  return next;
}

export function assignLockerCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    lockerCode: string;
    memberId: string;
    visitId?: string;
    towelsIssued?: number;
  },
): LockerAssignment {
  const verified = assertCapability(actor, 'CHECK_IN_FACILITY');
  const code = input.lockerCode.trim().toUpperCase();
  if (!code) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng chọn mã tủ đồ hợp lệ.',
      overrideEn: 'Valid locker code is required.',
    });
  }

  const draft = cloneState(ctx.getState());
  const member = draft.members.find((m) => m.id === input.memberId);
  if (!member) {
    throw new KinetiqBusinessError('NOT_FOUND', undefined, {
      overrideVi: 'Không tìm thấy hội viên để cấp tủ đồ.',
      overrideEn: 'Member not found.',
    });
  }

  const list = draft.lockerAssignments ?? [];
  if (list.some((l) => l.lockerCode === code && l.status === 'IN_USE')) {
    throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
      overrideVi: `Tủ đồ ${code} hiện đang có hội viên khác sử dụng. Vui lòng chọn tủ trống.`,
      overrideEn: `Locker ${code} is currently occupied.`,
    });
  }

  const record: LockerAssignment = {
    id: uid('lck'),
    lockerCode: code,
    memberId: member.id,
    visitId: input.visitId,
    towelsIssued: Math.max(0, Math.min(5, Math.round(input.towelsIssued ?? 1))),
    status: 'IN_USE',
    assignedByActorId: verified.id,
    assignedAt: draft.demoClockIso,
  };

  draft.lockerAssignments = [record, ...list];
  addAudit(draft, verified, 'LOCKER_ASSIGNED', 'LockerAssignment', record.id, undefined, 'IN_USE', `Cấp tủ ${code} (${record.towelsIssued} khăn) cho ${member.fullName}`);

  ctx.commit(draft);
  return record;
}

export function returnLockerCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  assignmentId: string,
): LockerAssignment {
  const verified = assertCapability(actor, 'CHECK_IN_FACILITY');
  const draft = cloneState(ctx.getState());
  const list = [...(draft.lockerAssignments ?? [])];
  const idx = list.findIndex((l) => l.id === assignmentId);
  if (idx < 0) {
    throw new KinetiqBusinessError('NOT_FOUND', undefined, {
      overrideVi: 'Không tìm thấy lượt mượn tủ đồ.',
      overrideEn: 'Locker assignment not found.',
    });
  }
  const existing = list[idx];
  if (existing.status === 'RETURNED') return existing;

  const updated: LockerAssignment = {
    ...existing,
    status: 'RETURNED',
    returnedAt: draft.demoClockIso,
  };
  list[idx] = updated;
  draft.lockerAssignments = list;

  addAudit(draft, verified, 'LOCKER_RETURNED', 'LockerAssignment', updated.id, 'IN_USE', 'RETURNED', `Thu hồi chìa khóa tủ ${updated.lockerCode}`);

  ctx.commit(draft);
  return updated;
}

export function issueVatInvoiceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    invoiceId: string;
    buyerCompanyName: string;
    taxCode: string;
    buyerAddress: string;
    buyerEmail: string;
    vatRatePercent: 8 | 10;
  },
): VatInvoiceRecord {
  const verified = assertCapability(actor, 'VIEW_FINANCE');
  const draft = cloneState(ctx.getState());
  const invoice = draft.invoices.find((i) => i.id === input.invoiceId);
  if (!invoice) {
    throw new KinetiqBusinessError('NOT_FOUND', undefined, {
      overrideVi: 'Không tìm thấy hóa đơn gốc để xuất hóa đơn GTGT.',
      overrideEn: 'Source invoice not found.',
    });
  }
  if (invoice.status !== 'PAID' && invoice.status !== 'PARTIALLY_REFUNDED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chỉ có thể xuất hóa đơn GTGT cho giao dịch đã thanh toán.',
      overrideEn: 'Only settled invoices are eligible for VAT e-invoicing.',
    });
  }
  const taxCodeClean = input.taxCode.trim();
  if (!/^[0-9-]{10,14}$/.test(taxCodeClean)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Mã số thuế doanh nghiệp phải gồm 10 đến 14 chữ số (có thể chứa dấu gạch ngang).',
      overrideEn: 'Tax code must be 10–14 digits.',
    });
  }
  if (!input.buyerCompanyName.trim() || !input.buyerAddress.trim() || !input.buyerEmail.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập đầy đủ tên công ty, địa chỉ và email nhận hóa đơn điện tử.',
      overrideEn: 'Company name, address, and email are required.',
    });
  }
  const existing = (draft.vatInvoices ?? []).find(
    (v) => v.invoiceId === invoice.id && v.status === 'ISSUED',
  );
  if (existing) {
    throw new KinetiqBusinessError('DUPLICATE_CONTACT', undefined, {
      overrideVi: `Hóa đơn ${invoice.invoiceNumber} đã được xuất hóa đơn GTGT số ${existing.vatInvoiceNumber}.`,
      overrideEn: `VAT invoice ${existing.vatInvoiceNumber} already exists for this payment.`,
    });
  }

  const totalAmountVnd = Math.max(0, invoice.collectedAmountVnd - invoice.refundedAmountVnd);
  const preTaxAmountVnd = Math.round(totalAmountVnd / (1 + input.vatRatePercent / 100));
  const vatAmountVnd = totalAmountVnd - preTaxAmountVnd;
  const nextNumber = String(101 + (draft.vatInvoices?.length ?? 0)).padStart(7, '0');

  const record: VatInvoiceRecord = {
    id: uid('vat'),
    invoiceId: invoice.id,
    serial: draft.governanceConfig?.vatInvoiceSerialPrefix || '1C26TKN',
    vatInvoiceNumber: nextNumber,
    buyerCompanyName: input.buyerCompanyName.trim(),
    taxCode: taxCodeClean,
    buyerAddress: input.buyerAddress.trim(),
    buyerEmail: input.buyerEmail.trim(),
    vatRatePercent: input.vatRatePercent,
    preTaxAmountVnd,
    vatAmountVnd,
    totalAmountVnd,
    status: 'ISSUED',
    issuedByActorId: verified.id,
    issuedAt: draft.demoClockIso,
  };

  draft.vatInvoices = [record, ...(draft.vatInvoices ?? [])];
  addAudit(draft, verified, 'VAT_INVOICE_ISSUED', 'VatInvoiceRecord', record.id, undefined, 'ISSUED', `Xuất HĐ GTGT ${record.vatInvoiceNumber} (MST ${record.taxCode}) cho ${invoice.invoiceNumber}`);

  ctx.commit(draft);
  return record;
}

export function voidVatInvoiceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: { vatInvoiceId: string; reason: string },
): VatInvoiceRecord {
  const verified = assertCapability(actor, 'VIEW_FINANCE');
  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do hủy hóa đơn GTGT để lưu sổ kiểm toán thuế.',
      overrideEn: 'A reason is required to void a VAT e-invoice.',
    });
  }
  const draft = cloneState(ctx.getState());
  const list = [...(draft.vatInvoices ?? [])];
  const idx = list.findIndex((v) => v.id === input.vatInvoiceId);
  if (idx < 0) throw new KinetiqBusinessError('NOT_FOUND');
  const existing = list[idx];
  if (existing.status !== 'ISSUED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Hóa đơn GTGT này đã ở trạng thái hủy trước đó.',
      overrideEn: 'VAT invoice is already voided.',
    });
  }
  const next: VatInvoiceRecord = {
    ...existing,
    status: 'VOIDED',
  };
  list[idx] = next;
  draft.vatInvoices = list;
  addAudit(draft, verified, 'VAT_INVOICE_VOIDED', 'VatInvoiceRecord', next.id, 'ISSUED', 'VOIDED', cleanReason);
  ctx.commit(draft);
  return next;
}

export function closeAccountingPeriodCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    periodLabel: string;
    dateFrom: string;
    dateTo: string;
    note?: string;
  },
): AccountingPeriodClosing {
  const verified = assertCapability(actor, 'VIEW_FINANCE');
  if (!input.dateFrom || !input.dateTo || input.dateFrom > input.dateTo) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Khoảng ngày chốt sổ kế toán không hợp lệ.',
      overrideEn: 'Invalid accounting period date range.',
    });
  }

  const draft = cloneState(ctx.getState());
  const pays = draft.payments.filter((p) => {
    if (p.status === 'FAILED') return false;
    const k = getVnDateKey(p.createdAt);
    return k >= input.dateFrom && k <= input.dateTo;
  });
  const cashCollectedVnd = pays
    .filter((p) => p.method === 'CASH')
    .reduce((s, p) => s + p.amountVnd, 0);
  const bankTransferCollectedVnd = pays
    .filter((p) => p.method === 'BANK_TRANSFER')
    .reduce((s, p) => s + p.amountVnd, 0);
  const onlineCollectedVnd = pays
    .filter((p) => p.method === 'ONLINE_DEMO_SUCCESS')
    .reduce((s, p) => s + p.amountVnd, 0);
  const refundedTotalVnd = draft.refunds
    .filter((r) => {
      const k = getVnDateKey(r.createdAt);
      return k >= input.dateFrom && k <= input.dateTo;
    })
    .reduce((s, r) => s + r.amountVnd, 0);
  const totalExpensesVnd = (draft.operatingExpenses ?? [])
    .filter((e) => e.status === 'PAID' && e.expenseDate >= input.dateFrom && e.expenseDate <= input.dateTo)
    .reduce((s, e) => s + e.amountVnd, 0);
  const netCollectedVnd = Math.max(0, cashCollectedVnd + bankTransferCollectedVnd + onlineCollectedVnd - refundedTotalVnd);

  const record: AccountingPeriodClosing = {
    id: uid('cls'),
    periodLabel: input.periodLabel.trim() || `Chốt sổ (${input.dateFrom} → ${input.dateTo})`,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    cashCollectedVnd,
    bankTransferCollectedVnd,
    onlineCollectedVnd,
    refundedTotalVnd,
    netCollectedVnd,
    totalExpensesVnd,
    netCashMovementVnd: netCollectedVnd - totalExpensesVnd,
    transactionCount: pays.length,
    note: input.note?.trim() || 'Đã đối soát đầy đủ số liệu thu gói, hoàn tiền và chi phí vận hành 02-TT.',
    closedByActorId: verified.id,
    closedAt: draft.demoClockIso,
  };

  draft.accountingClosings = [record, ...(draft.accountingClosings ?? [])];
  addAudit(draft, verified, 'FINANCE_PERIOD_RECONCILED', 'AccountingPeriodClosing', record.id, undefined, undefined, record.periodLabel);

  ctx.commit(draft);
  return record;
}

export function recordFitnessAssessmentCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    memberId: string;
    weightKg: number;
    heightCm?: number;
    bodyFatPercent: number;
    muscleMassKg: number;
    visceralFatLevel?: number;
    goalVi: string;
    injuryPrecautions?: string;
    trainingPlanNote: string;
  },
): TrainerFitnessAssessment {
  const verified = assertCapability(actor, 'MARK_ATTENDANCE');
  if (input.weightKg <= 0 || input.bodyFatPercent < 0 || input.muscleMassKg <= 0) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Cân nặng, tỷ lệ mỡ và khối cơ phải là số hợp lệ lớn hơn 0.',
      overrideEn: 'Invalid body composition values.',
    });
  }
  if (!input.goalVi.trim() || !input.trainingPlanNote.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập mục tiêu tập luyện và ghi chú giáo án cho học viên.',
      overrideEn: 'Goal and training plan notes are required.',
    });
  }

  const draft = cloneState(ctx.getState());
  const member = draft.members.find((m) => m.id === input.memberId);
  if (!member) {
    throw new KinetiqBusinessError('NOT_FOUND', undefined, {
      overrideVi: 'Không tìm thấy học viên.',
      overrideEn: 'Member not found.',
    });
  }

  const trainerId = verified.trainerId ?? draft.trainers[0]?.id ?? 'trn_01';
  const bmi =
    input.heightCm && input.heightCm > 0
      ? Number((input.weightKg / ((input.heightCm / 100) ** 2)).toFixed(1))
      : undefined;

  const record: TrainerFitnessAssessment = {
    id: uid('fit'),
    memberId: member.id,
    trainerId,
    recordedAt: draft.demoClockIso,
    weightKg: Number(input.weightKg.toFixed(1)),
    heightCm: input.heightCm ? Math.round(input.heightCm) : undefined,
    bmi,
    bodyFatPercent: Number(input.bodyFatPercent.toFixed(1)),
    muscleMassKg: Number(input.muscleMassKg.toFixed(1)),
    visceralFatLevel: input.visceralFatLevel ? Math.round(input.visceralFatLevel) : undefined,
    goalVi: input.goalVi.trim(),
    injuryPrecautions: input.injuryPrecautions?.trim() || undefined,
    trainingPlanNote: input.trainingPlanNote.trim(),
    createdByActorId: verified.id,
  };

  draft.fitnessAssessments = [record, ...(draft.fitnessAssessments ?? [])];
  addAudit(draft, verified, 'TRAINER_ASSESSMENT_SAVED', 'TrainerFitnessAssessment', record.id, undefined, undefined, `Ghi nhận chỉ số thể chất InBody cho ${member.fullName}`);

  ctx.commit(draft);
  return record;
}

// ============================================================================
// OPERATING EXPENSES (PHIẾU CHI 02-TT) & ACCOUNTS RECEIVABLE COLLECTION
// ============================================================================

export function recordOperatingExpenseCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    expenseDate: string;
    category: OperatingExpenseCategory;
    paymentMethod: 'CASH' | 'BANK_TRANSFER';
    vendorName: string;
    description: string;
    amountVnd: number;
  },
): OperatingExpenseRecord {
  const verified = assertCapability(actor, 'VIEW_FINANCE');
  if (!input.vendorName.trim() || !input.description.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập đầy đủ đơn vị nhận tiền và nội dung chi.',
      overrideEn: 'Vendor name and expense description are required.',
    });
  }
  if (!Number.isSafeInteger(input.amountVnd) || input.amountVnd <= 0) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Số tiền chi phí phải là số nguyên dương (VND).',
      overrideEn: 'Expense amount must be a positive safe integer in VND.',
    });
  }

  const draft = cloneState(ctx.getState());
  const list = draft.operatingExpenses ?? [];
  const nextSeq = list.length + 1;
  const nowIso = draft.demoClockIso;

  const record: OperatingExpenseRecord = {
    id: uid('exp'),
    voucherNumber: `PC-2026-${String(nextSeq).padStart(4, '0')}`,
    expenseDate: input.expenseDate || getVnDateKey(nowIso),
    category: input.category,
    paymentMethod: input.paymentMethod,
    vendorName: input.vendorName.trim(),
    description: input.description.trim(),
    amountVnd: input.amountVnd,
    // Strict Maker-Checker: every newly created voucher starts PENDING_APPROVAL and must be approved by a second authorized actor
    status: 'PENDING_APPROVAL',
    createdByActorId: verified.id,
    createdAt: nowIso,
  };

  draft.operatingExpenses = [record, ...list];
  addAudit(
    draft,
    verified,
    'OPERATING_EXPENSE_RECORDED',
    'OperatingExpenseRecord',
    record.id,
    undefined,
    record.status,
    `${record.voucherNumber} · ${record.amountVnd} VND · ${record.vendorName}`,
  );
  ctx.commit(draft);
  return record;
}

export function transitionOperatingExpenseCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  expenseId: string,
  action: 'APPROVE' | 'PAY' | 'REJECT',
  note?: string,
): OperatingExpenseRecord {
  const verified = assertCapability(actor, 'VIEW_FINANCE');
  const draft = cloneState(ctx.getState());
  const list = [...(draft.operatingExpenses ?? [])];
  const idx = list.findIndex((e) => e.id === expenseId);
  if (idx < 0) throw new KinetiqBusinessError('NOT_FOUND');

  const existing = list[idx];
  const prevStatus = existing.status;
  const nowIso = draft.demoClockIso;

  if (action === 'APPROVE') {
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Chỉ phiếu chi đang chờ duyệt mới có thể phê duyệt.',
        overrideEn: 'Only pending vouchers can be approved.',
      });
    }
    if (verified.id === existing.createdByActorId) {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Vi phạm kiểm soát 2 bước (Maker-Checker): người lập phiếu chi không được tự phê duyệt phiếu của chính mình.',
        overrideEn: 'Maker-Checker violation: voucher creator cannot self-approve their own expense voucher.',
      });
    }
    if (verified.role !== 'MANAGER' && verified.role !== 'SYSTEM_ADMIN') {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Chỉ Quản lý Trung tâm hoặc Quản trị Hệ thống mới có quyền phê duyệt Phiếu chi 02-TT.',
        overrideEn: 'Only Center Manager or System Admin can approve 02-TT operating expense vouchers.',
      });
    }
    const next: OperatingExpenseRecord = {
      ...existing,
      status: 'APPROVED',
      approvedByActorId: verified.id,
      approvedAt: nowIso,
    };
    list[idx] = next;
    draft.operatingExpenses = list;
    addAudit(draft, verified, 'OPERATING_EXPENSE_APPROVED', 'OperatingExpenseRecord', next.id, prevStatus, 'APPROVED', note);
    ctx.commit(draft);
    return next;
  }

  if (action === 'PAY') {
    if (existing.status !== 'APPROVED') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Phiếu chi phải được phê duyệt trước khi xác nhận giải ngân đã chi.',
        overrideEn: 'Voucher must be approved before marking as paid.',
      });
    }
    const next: OperatingExpenseRecord = {
      ...existing,
      status: 'PAID',
      paidAt: nowIso,
    };
    list[idx] = next;
    draft.operatingExpenses = list;
    addAudit(draft, verified, 'OPERATING_EXPENSE_PAID', 'OperatingExpenseRecord', next.id, prevStatus, 'PAID', note);
    ctx.commit(draft);
    return next;
  }

  // REJECT
  if (existing.status !== 'PENDING_APPROVAL' && existing.status !== 'APPROVED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể từ chối phiếu chi đã thanh toán hoặc đã từ chối.',
      overrideEn: 'Cannot reject a paid or already rejected voucher.',
    });
  }
  const next: OperatingExpenseRecord = {
    ...existing,
    status: 'REJECTED',
    rejectionReason: note?.trim() || 'Không đạt điều kiện phê duyệt chi phí',
  };
  list[idx] = next;
  draft.operatingExpenses = list;
  addAudit(draft, verified, 'OPERATING_EXPENSE_REJECTED', 'OperatingExpenseRecord', next.id, prevStatus, 'REJECTED', next.rejectionReason);
  ctx.commit(draft);
  return next;
}

export function collectOutstandingInvoiceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    invoiceId: string;
    method: Exclude<PaymentMethod, 'ONLINE_DEMO_FAIL'>;
    note?: string;
  },
): { invoiceId: string; payment: PaymentTransaction; activatedMembershipId?: string } {
  const verified = assertCapability(actor, 'VIEW_FINANCE');
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const inv = draft.invoices.find((i) => i.id === input.invoiceId);
  if (!inv) throw new KinetiqBusinessError('NOT_FOUND');

  if (inv.status !== 'UNPAID' && inv.status !== 'FAILED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Hóa đơn này hiện không còn công nợ chưa thanh toán.',
      overrideEn: 'Invoice has no remaining unpaid balance.',
    });
  }
  const remaining = Math.max(0, inv.amountVnd - inv.collectedAmountVnd);
  if (remaining <= 0) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Số dư công nợ phải thu bằng 0.',
      overrideEn: 'Outstanding balance is zero.',
    });
  }

  const member = draft.members.find((m) => m.id === inv.memberId);
  if (!member || member.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Hồ sơ hội viên hiện không ở trạng thái hoạt động nên không thể gạch nợ kích hoạt gói.',
      overrideEn: 'Member profile must be ACTIVE before settling receivable and activating contract.',
    });
  }

  const nowIso = draft.demoClockIso;
  const payment: PaymentTransaction = {
    id: uid('pay'),
    invoiceId: inv.id,
    orderId: inv.orderId,
    memberId: inv.memberId,
    method: input.method,
    amountVnd: remaining,
    status: 'SUCCEEDED',
    processedByActorId: verified.id,
    createdAt: nowIso,
  };
  draft.payments.unshift(payment);

  inv.collectedAmountVnd = inv.amountVnd;
  inv.status = 'PAID';

  const order = draft.orders.find((o) => o.id === inv.orderId);
  if (order) order.status = 'COMPLETED';

  let activatedMembershipId: string | undefined;
  const ms = draft.memberships.find((m) => m.orderId === inv.orderId && m.status === 'PENDING_PAYMENT');
  if (ms) {
    const plan = draft.plans.find((p) => p.id === ms.planId);
    const pv = plan?.versions.find((v) => v.id === ms.planVersionId) ?? plan?.versions[0];
    const nowMs = parseMs(nowIso);
    // Re-anchor overdue or already-expired pending contracts from settlement date so member receives full paid duration
    if (parseMs(ms.startsAt) <= nowMs) {
      const durationDays = pv?.durationDays ?? Math.max(1, Math.round((parseMs(ms.endsAt) - parseMs(ms.startsAt)) / 86_400_000));
      ms.startsAt = nowIso;
      ms.endsAt = addDaysIso(nowIso, durationDays);
      ms.status = 'ACTIVE';
    } else {
      ms.status = 'SCHEDULED';
    }
    ms.version += 1;
    activatedMembershipId = ms.id;
    if (pv) {
      pv.entitlements.forEach((ent) => {
        const exists = draft.creditBuckets.some((b) => b.membershipId === ms.id && b.entitlementId === ent.id);
        if (exists) return;
        const bucket: CreditBucket = {
          id: uid('bkt'),
          membershipId: ms.id,
          memberId: ms.memberId,
          entitlementId: ent.id,
          model: ent.model,
          disciplineIds: [...ent.disciplineIds],
          deliveryModes: [...ent.deliveryModes],
          initialCredits: ent.totalCredits,
          availableCredits: ent.totalCredits,
          reservedCredits: 0,
          consumedCredits: 0,
          forfeitedCredits: 0,
          expiredCredits: 0,
          accessWindow: ent.accessWindow ? { ...ent.accessWindow } : undefined,
          validFrom: ms.startsAt,
          validUntil: ms.endsAt,
        };
        draft.creditBuckets.push(bucket);
        if (ent.totalCredits !== null) {
          appendLedgerTx(draft.entitlementTransactions, {
            bucket,
            type: 'ISSUE',
            amount: ent.totalCredits,
            actorId: verified.id,
            reason: `Kích hoạt quyền tập sau khi tất toán công nợ (${inv.invoiceNumber})`,
            idempotencyKey: `issue:${ms.id}:${ent.id}`,
            nowIso,
          });
        }
      });
    }
    syncMemberTierAndCardInDraft(draft, ms.memberId, verified.id, `Tất toán công nợ hóa đơn ${inv.invoiceNumber}`);
  }

  addNotification(draft, {
    recipientActorId: findMemberAccountId(draft, inv.memberId),
    category: 'BILLING',
    titleVi: `Đã xác nhận thu công nợ ${inv.invoiceNumber}`,
    titleEn: `Payment Settled: ${inv.invoiceNumber}`,
    bodyVi: `Khoản công nợ ${remaining.toLocaleString('vi-VN')} ₫ đã được gạch nợ thành công.`,
    bodyEn: `Your outstanding balance for ${inv.invoiceNumber} has been settled.`,
    linkTo: '/member/payments',
  });
  addAudit(draft, verified, 'RECEIVABLE_COLLECTED', 'Invoice', inv.id, 'FAILED/UNPAID', 'PAID', input.note?.trim() || `${input.method} · ${remaining} VND`);
  ctx.commit(draft);
  return { invoiceId: inv.id, payment, activatedMembershipId };
}

export function cancelPendingInvoiceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: { invoiceId: string; reason: string },
): { invoiceId: string; status: 'VOID' } {
  const verified = assertCapability(actor, 'VIEW_FINANCE');
  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do hủy hóa đơn công nợ chưa thanh toán.',
      overrideEn: 'Reason is required to cancel an unpaid invoice.',
    });
  }
  const draft = cloneState(ctx.getState());
  const inv = draft.invoices.find((i) => i.id === input.invoiceId);
  if (!inv) throw new KinetiqBusinessError('NOT_FOUND');
  if (inv.status !== 'UNPAID' && inv.status !== 'FAILED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chỉ có thể hủy hóa đơn chưa thu tiền (Chưa thanh toán / Thất bại).',
      overrideEn: 'Only unpaid or failed invoices can be cancelled.',
    });
  }
  const prevStatus = inv.status;
  inv.status = 'VOID';
  const ord = draft.orders.find((o) => o.id === inv.orderId);
  if (ord) ord.status = 'CANCELLED';
  const ms = draft.memberships.find((m) => m.orderId === inv.orderId && m.status === 'PENDING_PAYMENT');
  if (ms) {
    ms.status = 'CANCELLED';
    ms.version += 1;
  }
  addAudit(draft, verified, 'INVOICE_CANCELLED', 'Invoice', inv.id, prevStatus, 'VOID', cleanReason);
  ctx.commit(draft);
  return { invoiceId: inv.id, status: 'VOID' };
}

export function addTrainerUnavailabilityCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: { startTime: string; endTime: string; reason: string; trainerId?: string },
): TrainerUnavailability {
  const verified = assertCapability(actor, 'MARK_ATTENDANCE');
  if (!input.reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do đăng ký nghỉ phép / báo bận.',
      overrideEn: 'Reason is required for trainer leave/unavailability.',
    });
  }
  if (parseMs(input.endTime) <= parseMs(input.startTime)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thời gian kết thúc phải sau thời gian bắt đầu.',
      overrideEn: 'End time must be after start time.',
    });
  }
  const draft = cloneState(ctx.getState());
  const trainerId =
    verified.role === 'TRAINER'
      ? verified.trainerId
      : input.trainerId ?? verified.trainerId ?? draft.trainers[0]?.id;
  if (!trainerId) throw new KinetiqBusinessError('NOT_FOUND');

  const record: TrainerUnavailability = {
    id: uid('tunav'),
    trainerId,
    startTime: input.startTime,
    endTime: input.endTime,
    reason: input.reason.trim(),
    createdAt: draft.demoClockIso,
  };
  draft.trainerUnavailabilities = [record, ...(draft.trainerUnavailabilities ?? [])];
  addAudit(draft, verified, 'TRAINER_UNAVAILABILITY_LOGGED', 'TrainerUnavailability', record.id, undefined, 'ACTIVE', record.reason);
  ctx.commit(draft);
  return record;
}
