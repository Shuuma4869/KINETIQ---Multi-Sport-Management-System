import { assertBucketInvariants } from '../entitlements/ledger';
import { addDaysIso, getVnDateKey, parseMs } from '../shared/time';
import { KinetiqDatabaseState, OperatingExpenseCategory } from '../shared/types';

export interface DeferredRevenueRow {
  membershipId: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  planNameVi: string;
  planNameEn: string;
  startsAt: string;
  endsAt: string;
  collectedAmountVnd: number;
  elapsedPercent: number;
  recognizedRevenueVnd: number; // TK 5113
  deferredRevenueVnd: number;   // TK 3387
  status: string;
}

export function computeDeferredRevenueSchedule(state: KinetiqDatabaseState): {
  rows: DeferredRevenueRow[];
  totalCollectedVnd: number;
  totalRecognizedVnd: number;
  totalDeferredVnd: number;
} {
  const nowMs = parseMs(state.demoClockIso);
  const memberMap = new Map(state.members.map((m) => [m.id, m]));
  const invByOrder = new Map(state.invoices.map((i) => [i.orderId, i]));

  const rows: DeferredRevenueRow[] = state.memberships
    .filter(
      (ms) =>
        ms.status === 'ACTIVE' ||
        ms.status === 'FROZEN' ||
        ms.status === 'EXPIRED' ||
        ms.status === 'SCHEDULED',
    )
    .map((ms) => {
      const m = memberMap.get(ms.memberId);
      const inv = invByOrder.get(ms.orderId);
      const collected = inv
        ? Math.max(0, inv.collectedAmountVnd - inv.refundedAmountVnd)
        : ms.pricePaidSnapshotVnd;
      const startMs = parseMs(ms.startsAt);
      const endMs = parseMs(ms.endsAt);
      const durationMs = Math.max(86_400_000, endMs - startMs);
      // SCHEDULED paid contracts remain 100% deferred (TK 3387); FROZEN contracts pause accrual at frozenAt
      const effectiveEvalMs =
        ms.status === 'FROZEN' && ms.frozenAt ? Math.min(nowMs, parseMs(ms.frozenAt)) : nowMs;
      const elapsedRatio =
        ms.status === 'SCHEDULED'
          ? 0
          : ms.status === 'EXPIRED'
            ? 1
            : Math.min(1, Math.max(0, (effectiveEvalMs - startMs) / durationMs));
      const recognized = Math.round(collected * elapsedRatio);
      const deferred = Math.max(0, collected - recognized);

      return {
        membershipId: ms.id,
        memberId: ms.memberId,
        memberCode: m?.memberCode ?? ms.memberId,
        memberName: m?.fullName ?? ms.memberId,
        planNameVi: ms.planNameSnapshotVi,
        planNameEn: ms.planNameSnapshotEn,
        startsAt: ms.startsAt,
        endsAt: ms.endsAt,
        collectedAmountVnd: collected,
        elapsedPercent: Math.round(elapsedRatio * 100),
        recognizedRevenueVnd: recognized,
        deferredRevenueVnd: deferred,
        status: ms.status,
      };
    });

  const totalCollectedVnd = rows.reduce((s, r) => s + r.collectedAmountVnd, 0);
  const totalRecognizedVnd = rows.reduce((s, r) => s + r.recognizedRevenueVnd, 0);
  const totalDeferredVnd = rows.reduce((s, r) => s + r.deferredRevenueVnd, 0);

  return { rows, totalCollectedVnd, totalRecognizedVnd, totalDeferredVnd };
}

export interface AccountingBookRow {
  id: string;
  date: string;
  timestamp: string;
  refNo: string;
  description: string;
  method: string;
  memberName: string;
  inVnd: number;
  outVnd: number;
  balanceVnd: number;
}

export function computeCashAndBankBooks(
  state: KinetiqDatabaseState,
  filter?: { dateFrom?: string; dateTo?: string; openingCashVnd?: number; openingBankVnd?: number },
): {
  cashRows: AccountingBookRow[];
  bankRows: AccountingBookRow[];
  cashTotals: { openingVnd: number; inVnd: number; outVnd: number; closingVnd: number };
  bankTotals: { openingVnd: number; inVnd: number; outVnd: number; closingVnd: number };
} {
  const memberMap = new Map(state.members.map((m) => [m.id, m]));
  const invMap = new Map(state.invoices.map((i) => [i.id, i]));
  const payMap = new Map(state.payments.map((p) => [p.id, p]));

  type RawEntry = Omit<AccountingBookRow, 'balanceVnd'> & { book: 'CASH' | 'BANK' };
  const allEntries: RawEntry[] = [];

  for (const p of state.payments) {
    if (p.status === 'FAILED') continue;
    const inv = invMap.get(p.invoiceId);
    const m = memberMap.get(p.memberId);
    allEntries.push({
      id: `in_${p.id}`,
      book: p.method === 'CASH' ? 'CASH' : 'BANK',
      date: getVnDateKey(p.createdAt),
      timestamp: p.createdAt,
      refNo: inv?.invoiceNumber ?? p.invoiceId,
      description: `Thu gói hội viên — ${m?.fullName ?? p.memberId}`,
      method: p.method,
      memberName: m?.fullName ?? p.memberId,
      inVnd: p.amountVnd,
      outVnd: 0,
    });
  }

  state.refunds.forEach((r, idx) => {
    const origPay = payMap.get(r.paymentId);
    const inv = invMap.get(r.invoiceId);
    const m = memberMap.get(r.memberId);
    const refundVoucherNo = `PC-HT-2026-${String(idx + 1).padStart(4, '0')}`;
    allEntries.push({
      id: `out_${r.id}`,
      book: origPay?.method === 'CASH' ? 'CASH' : 'BANK',
      date: getVnDateKey(r.createdAt),
      timestamp: r.createdAt,
      refNo: refundVoucherNo,
      description: `Chi hoàn tiền (${inv?.invoiceNumber ?? r.invoiceId}): ${r.reason}`,
      method: origPay?.method ?? 'BANK_TRANSFER',
      memberName: m?.fullName ?? r.memberId,
      inVnd: 0,
      outVnd: r.amountVnd,
    });
  });

  for (const exp of state.operatingExpenses ?? []) {
    if (exp.status !== 'PAID') continue;
    const expIso = exp.paidAt ?? exp.createdAt;
    allEntries.push({
      id: `exp_${exp.id}`,
      book: exp.paymentMethod === 'CASH' ? 'CASH' : 'BANK',
      date: exp.expenseDate,
      timestamp: expIso,
      refNo: exp.voucherNumber,
      description: `Chi phí vận hành: ${exp.description}`,
      method: exp.paymentMethod,
      memberName: exp.vendorName,
      inVnd: 0,
      outVnd: exp.amountVnd,
    });
  }

  allEntries.sort((a, b) => parseMs(a.timestamp) - parseMs(b.timestamp));

  // Roll forward all pre-dateFrom entries into opening balance so date-filtered books stay mathematically exact
  const buildBook = (bookType: 'CASH' | 'BANK', baseOpening: number) => {
    const scopedAll = allEntries.filter((e) => e.book === bookType);
    let carriedOpening = baseOpening;
    const inWindow: RawEntry[] = [];
    for (const e of scopedAll) {
      if (filter?.dateFrom && e.date < filter.dateFrom) {
        carriedOpening += e.inVnd - e.outVnd;
        continue;
      }
      if (filter?.dateTo && e.date > filter.dateTo) continue;
      inWindow.push(e);
    }

    let bal = carriedOpening;
    let inSum = 0;
    let outSum = 0;
    const rows: AccountingBookRow[] = inWindow.map((e) => {
      bal += e.inVnd - e.outVnd;
      inSum += e.inVnd;
      outSum += e.outVnd;
      return {
        id: e.id,
        date: e.date,
        timestamp: e.timestamp,
        refNo: e.refNo,
        description: e.description,
        method: e.method,
        memberName: e.memberName,
        inVnd: e.inVnd,
        outVnd: e.outVnd,
        balanceVnd: bal,
      };
    });
    return { rows, totals: { openingVnd: carriedOpening, inVnd: inSum, outVnd: outSum, closingVnd: bal } };
  };

  const cashBuilt = buildBook('CASH', filter?.openingCashVnd ?? 0);
  const bankBuilt = buildBook('BANK', filter?.openingBankVnd ?? 0);

  return {
    cashRows: cashBuilt.rows,
    bankRows: bankBuilt.rows,
    cashTotals: cashBuilt.totals,
    bankTotals: bankBuilt.totals,
  };
}

export interface TrainerKpiRow {
  trainerId: string;
  fullName: string;
  specialtyVi: string;
  specialtyEn: string;
  groupSessionsCount: number;
  ptSessionsCount: number;
  totalHours: number;
  avgFillRatePercent: number;
  attendedCount: number;
  noShowCount: number;
  estimatedBaseVnd: number;
  estimatedCommissionVnd: number;
  estimatedTotalVnd: number;
}

export function computeTrainerKpiAndPayroll(
  state: KinetiqDatabaseState,
  onlyTrainerId?: string,
  periodFilter?: { dateFrom?: string; dateTo?: string; completedOnly?: boolean },
): TrainerKpiRow[] {
  const trainers = onlyTrainerId
    ? state.trainers.filter((t) => t.id === onlyTrainerId)
    : state.trainers;
  const nowKey = getVnDateKey(state.demoClockIso);
  const currentMonthPrefix = nowKey.slice(0, 7); // YYYY-MM
  const effectiveFrom = periodFilter?.dateFrom ?? `${currentMonthPrefix}-01`;
  const effectiveTo = periodFilter?.dateTo ?? `${currentMonthPrefix}-31`;

  return trainers.map((tr) => {
    const sessions = state.sessions.filter((s) => {
      if (s.trainerId !== tr.id) return false;
      if (s.status !== 'PUBLISHED' && s.status !== 'COMPLETED') return false;
      if (periodFilter?.completedOnly && s.status !== 'COMPLETED') return false;
      const dKey = getVnDateKey(s.startTime);
      if (effectiveFrom && dKey < effectiveFrom) return false;
      if (effectiveTo && dKey > effectiveTo) return false;
      return true;
    });
    const groupSessions = sessions.filter((s) => s.deliveryMode === 'GROUP_CLASS');
    const ptSessions = sessions.filter((s) => s.deliveryMode === 'APPOINTMENT');
    const totalMinutes = sessions.reduce(
      (sum, s) => sum + Math.max(0, (parseMs(s.endTime) - parseMs(s.startTime)) / 60_000),
      0,
    );
    const totalHours = Number((totalMinutes / 60).toFixed(1));

    let capSum = 0;
    let bookedSum = 0;
    let attendedCount = 0;
    let noShowCount = 0;
    for (const s of sessions) {
      capSum += Math.max(1, s.configuredCapacity);
      const sBooks = state.bookings.filter((b) => b.sessionId === s.id);
      bookedSum += sBooks.filter((b) => b.status === 'CONFIRMED' || b.status === 'ATTENDED' || b.status === 'NO_SHOW').length;
      attendedCount += sBooks.filter((b) => b.status === 'ATTENDED').length;
      noShowCount += sBooks.filter((b) => b.status === 'NO_SHOW').length;
    }

    const avgFillRatePercent = capSum > 0 ? Math.min(100, Math.round((bookedSum / capSum) * 100)) : 0;
    const estimatedBaseVnd = 12_000_000;
    const groupCommission = groupSessions.length * 180_000;
    const ptCommission = ptSessions.length * 320_000;
    const bonusVnd = avgFillRatePercent >= 60 ? 1_500_000 : 0;
    const estimatedCommissionVnd = groupCommission + ptCommission + bonusVnd;

    return {
      trainerId: tr.id,
      fullName: tr.fullName,
      specialtyVi: tr.specialtiesVi.join(' · '),
      specialtyEn: tr.specialtiesEn.join(' · '),
      groupSessionsCount: groupSessions.length,
      ptSessionsCount: ptSessions.length,
      totalHours,
      avgFillRatePercent,
      attendedCount,
      noShowCount,
      estimatedBaseVnd,
      estimatedCommissionVnd,
      estimatedTotalVnd: estimatedBaseVnd + estimatedCommissionVnd,
    };
  });
}

export interface RetentionWatchRow {
  memberId: string;
  memberCode: string;
  fullName: string;
  phone: string;
  planNameVi: string;
  endsAt: string;
  daysLeft: number;
  lastVisitAt?: string;
  riskLevel: 'HIGH' | 'MEDIUM' | 'LOW';
}

export function computeRetentionWatchlist(
  state: KinetiqDatabaseState,
  horizonDays = 14,
): RetentionWatchRow[] {
  const nowMs = parseMs(state.demoClockIso);
  const horizonMs = parseMs(addDaysIso(state.demoClockIso, horizonDays));
  const memberMap = new Map(state.members.map((m) => [m.id, m]));

  const lastVisitByMember = new Map<string, string>();
  for (const v of state.visits) {
    const prev = lastVisitByMember.get(v.memberId);
    if (!prev || parseMs(v.checkedInAt) > parseMs(prev)) {
      lastVisitByMember.set(v.memberId, v.checkedInAt);
    }
  }

  return state.memberships
    .filter((ms) => {
      if (ms.status !== 'ACTIVE') return false;
      const endMs = parseMs(ms.endsAt);
      return endMs >= nowMs && endMs <= horizonMs;
    })
    .map((ms) => {
      const m = memberMap.get(ms.memberId);
      const daysLeft = Math.max(0, Math.ceil((parseMs(ms.endsAt) - nowMs) / 86_400_000));
      const riskLevel: RetentionWatchRow['riskLevel'] =
        daysLeft <= 5 ? 'HIGH' : daysLeft <= 10 ? 'MEDIUM' : 'LOW';
      return {
        memberId: ms.memberId,
        memberCode: m?.memberCode ?? ms.memberId,
        fullName: m?.fullName ?? ms.memberId,
        phone: m?.phone ?? '—',
        planNameVi: ms.planNameSnapshotVi,
        endsAt: ms.endsAt,
        daysLeft,
        lastVisitAt: lastVisitByMember.get(ms.memberId),
        riskLevel,
      };
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export interface SystemIntegrityReport {
  bucketConservationPassed: boolean;
  bucketViolationCount: number;
  negativeCreditBucketsCount: number;
  orphanedBookingsCount: number;
  orphanedMembershipsCount: number;
  dossierCompletionPercent: number;
  vatIssuedCount: number;
  paidInvoicesCount: number;
  openShiftHandoversCount: number;
  activeLockersCount: number;
  accountingClosingsCount: number;
  totalLeadsCount: number;
  totalTrialAppointmentsCount: number;
  overallHealthy: boolean;
}

export function computeSystemIntegrityReport(state: KinetiqDatabaseState): SystemIntegrityReport {
  const violations: string[] = [];
  for (const bucket of state.creditBuckets) {
    try {
      assertBucketInvariants(bucket, state.entitlementTransactions);
    } catch (err) {
      violations.push(err instanceof Error ? err.message : String(err));
    }
  }
  const bucketCheck = { valid: violations.length === 0, violations };
  const negativeCreditBucketsCount = state.creditBuckets.filter(
    (b) => b.model !== 'UNLIMITED' && (b.availableCredits ?? 0) < 0,
  ).length;
  const memberIds = new Set(state.members.map((m) => m.id));
  const sessionIds = new Set(state.sessions.map((s) => s.id));
  const orphanedBookingsCount = state.bookings.filter(
    (b) => !memberIds.has(b.memberId) || !sessionIds.has(b.sessionId),
  ).length;
  const orphanedMembershipsCount = state.memberships.filter((ms) => !memberIds.has(ms.memberId)).length;

  const dossiers = state.memberDossiers ?? [];
  const completeDossiers = dossiers.filter((d) => d.contractSigned && d.parqCompleted).length;
  const dossierCompletionPercent =
    dossiers.length > 0 ? Math.round((completeDossiers / dossiers.length) * 100) : 0;

  const vatIssuedCount = (state.vatInvoices ?? []).filter((v) => v.status === 'ISSUED').length;
  const paidInvoicesCount = state.invoices.filter(
    (i) => i.status === 'PAID' || i.status === 'PARTIALLY_REFUNDED',
  ).length;
  const openShiftHandoversCount = (state.shiftHandovers ?? []).filter(
    (s) => s.status === 'HANDED_OVER' || s.status === 'VARIANCE',
  ).length;
  const activeLockersCount = (state.lockerAssignments ?? []).filter((l) => l.status === 'IN_USE').length;

  const overallHealthy =
    bucketCheck.valid &&
    negativeCreditBucketsCount === 0 &&
    orphanedBookingsCount === 0 &&
    orphanedMembershipsCount === 0;

  return {
    bucketConservationPassed: bucketCheck.valid,
    bucketViolationCount: bucketCheck.violations.length,
    negativeCreditBucketsCount,
    orphanedBookingsCount,
    orphanedMembershipsCount,
    dossierCompletionPercent,
    vatIssuedCount,
    paidInvoicesCount,
    openShiftHandoversCount,
    activeLockersCount,
    accountingClosingsCount: (state.accountingClosings ?? []).length,
    totalLeadsCount: state.leads.length,
    totalTrialAppointmentsCount: (state.trialAppointments ?? []).length,
    overallHealthy,
  };
}

export const EXPENSE_CATEGORY_LABELS_VI: Record<OperatingExpenseCategory, string> = {
  RENT: 'Thuê mặt bằng & Hạ tầng',
  UTILITIES: 'Điện, Nước & HVAC',
  PAYROLL_COMMISSION: 'Lương & Hoa hồng nhân sự / HLV',
  EQUIPMENT_MAINTENANCE: 'Bảo trì & Thay thế thiết bị',
  MARKETING: 'Marketing & Tuyển sinh',
  SUPPLIES: 'Vật tư tiêu hao & Khăn tập',
  OTHER: 'Chi phí vận hành khác',
};

export interface IncomeStatementPnL {
  grossCollectedVnd: number;
  refundsVnd: number;
  netCollectedVnd: number;
  recognizedRevenueTk5113Vnd: number;
  recognizedPreTaxTk5113Vnd: number;
  estimatedVatLiabilityTk33311Vnd: number;
  deferredRevenueTk3387Vnd: number;
  deferredReconciliationGapVnd: number;
  paidExpensesVnd: number;
  pendingExpensesVnd: number;
  payrollAdvancePaidVnd: number;
  estimatedTrainerPayrollVnd: number;
  accruedTrainerPayrollRemainingVnd: number;
  expensesByCategory: Array<{ category: OperatingExpenseCategory; labelVi: string; amountVnd: number }>;
  // Cash Flow Basis (Thặng dư dòng tiền vận hành)
  cashOperatingSurplusVnd: number;
  cashOperatingMarginPercent: number;
  // VAS TT200 Accrual Basis (Kết quả kinh doanh dồn tích theo TK 5113)
  vasAccrualOperatingProfitVnd: number;
  vasAccrualMarginPercent: number;
  // Legacy aliases retained for backward compatibility
  operatingProfitEbitdaVnd: number;
  operatingMarginPercent: number;
  cashBookClosingVnd: number;
  bankBookClosingVnd: number;
}

export function computeIncomeStatementPnL(state: KinetiqDatabaseState): IncomeStatementPnL {
  const grossCollectedVnd = state.payments
    .filter((p) => p.status !== 'FAILED')
    .reduce((s, p) => s + p.amountVnd, 0);
  const refundsVnd = state.refunds.reduce((s, r) => s + r.amountVnd, 0);
  const netCollectedVnd = Math.max(0, grossCollectedVnd - refundsVnd);

  const deferred = computeDeferredRevenueSchedule(state);
  const expenses = state.operatingExpenses ?? [];
  const paidExpenses = expenses.filter((e) => e.status === 'PAID');
  const paidExpensesVnd = paidExpenses.reduce((s, e) => s + e.amountVnd, 0);
  const pendingExpensesVnd = expenses
    .filter((e) => e.status === 'PENDING_APPROVAL' || e.status === 'APPROVED')
    .reduce((s, e) => s + e.amountVnd, 0);
  const payrollAdvancePaidVnd = paidExpenses
    .filter((e) => e.category === 'PAYROLL_COMMISSION')
    .reduce((s, e) => s + e.amountVnd, 0);

  const catTotals = new Map<OperatingExpenseCategory, number>();
  paidExpenses.forEach((e) => {
    catTotals.set(e.category, (catTotals.get(e.category) ?? 0) + e.amountVnd);
  });
  const expensesByCategory = (Object.keys(EXPENSE_CATEGORY_LABELS_VI) as OperatingExpenseCategory[])
    .map((cat) => ({
      category: cat,
      labelVi: EXPENSE_CATEGORY_LABELS_VI[cat],
      amountVnd: catTotals.get(cat) ?? 0,
    }))
    .filter((row) => row.amountVnd > 0)
    .sort((a, b) => b.amountVnd - a.amountVnd);

  // Pillar A: Cash Operating Surplus (Thực thu − Thực chi vận hành)
  const cashOperatingSurplusVnd = netCollectedVnd - paidExpensesVnd;
  const cashOperatingMarginPercent =
    netCollectedVnd > 0 ? Number(((cashOperatingSurplusVnd / netCollectedVnd) * 100).toFixed(1)) : 0;

  // Pillar B: VAS TT200 Accrual Operating Result (TK 5113 trước thuế − Chi phí vận hành − Quỹ lương HLV phát sinh thêm chưa tạm ứng)
  const recognizedPreTaxTk5113Vnd = Math.round(deferred.totalRecognizedVnd / 1.08);
  const estimatedVatLiabilityTk33311Vnd = Math.max(0, deferred.totalRecognizedVnd - recognizedPreTaxTk5113Vnd);
  const deferredReconciliationGapVnd = Math.abs(
    netCollectedVnd - (deferred.totalRecognizedVnd + deferred.totalDeferredVnd),
  );

  // Current month trainer payroll (up to DemoClock date for completed sessions)
  const currentMonth = getVnDateKey(state.demoClockIso).slice(0, 7);
  const todayKey = getVnDateKey(state.demoClockIso);
  const estimatedTrainerPayrollVnd = computeTrainerKpiAndPayroll(state, undefined, {
    dateFrom: `${currentMonth}-01`,
    dateTo: todayKey,
    completedOnly: true,
  }).reduce((s, r) => s + r.estimatedTotalVnd, 0);
  const accruedTrainerPayrollRemainingVnd = Math.max(0, estimatedTrainerPayrollVnd - payrollAdvancePaidVnd);

  const vasAccrualOperatingProfitVnd =
    recognizedPreTaxTk5113Vnd - paidExpensesVnd - accruedTrainerPayrollRemainingVnd;
  const vasAccrualMarginPercent =
    recognizedPreTaxTk5113Vnd > 0
      ? Number(((vasAccrualOperatingProfitVnd / recognizedPreTaxTk5113Vnd) * 100).toFixed(1))
      : 0;

  const books = computeCashAndBankBooks(state);

  return {
    grossCollectedVnd,
    refundsVnd,
    netCollectedVnd,
    recognizedRevenueTk5113Vnd: deferred.totalRecognizedVnd,
    recognizedPreTaxTk5113Vnd,
    estimatedVatLiabilityTk33311Vnd,
    deferredRevenueTk3387Vnd: deferred.totalDeferredVnd,
    deferredReconciliationGapVnd,
    paidExpensesVnd,
    pendingExpensesVnd,
    payrollAdvancePaidVnd,
    estimatedTrainerPayrollVnd,
    accruedTrainerPayrollRemainingVnd,
    expensesByCategory,
    cashOperatingSurplusVnd,
    cashOperatingMarginPercent,
    vasAccrualOperatingProfitVnd,
    vasAccrualMarginPercent,
    operatingProfitEbitdaVnd: cashOperatingSurplusVnd,
    operatingMarginPercent: cashOperatingMarginPercent,
    cashBookClosingVnd: books.cashTotals.closingVnd,
    bankBookClosingVnd: books.bankTotals.closingVnd,
  };
}

export interface ReceivableAgingRow {
  invoiceId: string;
  invoiceNumber: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  memberPhone: string;
  issuedAt: string;
  dueAt: string;
  outstandingVnd: number;
  daysOutstanding: number;
  bucket: '0_7_DAYS' | '8_30_DAYS' | 'OVER_30_DAYS';
  status: string;
  descriptionVi: string;
}

export function computeAccountsReceivableAging(state: KinetiqDatabaseState): {
  rows: ReceivableAgingRow[];
  totalOutstandingVnd: number;
  bucket0to7Vnd: number;
  bucket8to30Vnd: number;
  bucketOver30Vnd: number;
} {
  const nowMs = parseMs(state.demoClockIso);
  const memberMap = new Map(state.members.map((m) => [m.id, m]));
  const rows: ReceivableAgingRow[] = state.invoices
    .filter((i) => i.status === 'UNPAID' || i.status === 'FAILED')
    .map((inv) => {
      const m = memberMap.get(inv.memberId);
      const outstandingVnd = Math.max(0, inv.amountVnd - inv.collectedAmountVnd);
      const baseAgeMs = parseMs(inv.dueAt) <= nowMs ? parseMs(inv.dueAt) : parseMs(inv.issuedAt);
      const daysOutstanding = Math.max(
        0,
        Math.floor((nowMs - baseAgeMs) / 86_400_000),
      );
      const bucket: ReceivableAgingRow['bucket'] =
        daysOutstanding <= 7 ? '0_7_DAYS' : daysOutstanding <= 30 ? '8_30_DAYS' : 'OVER_30_DAYS';
      return {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        memberId: inv.memberId,
        memberCode: m?.memberCode ?? inv.memberId,
        memberName: m?.fullName ?? inv.memberId,
        memberPhone: m?.phone ?? '—',
        issuedAt: inv.issuedAt,
        dueAt: inv.dueAt,
        outstandingVnd,
        daysOutstanding,
        bucket,
        status: inv.status,
        descriptionVi: inv.descriptionVi,
      };
    })
    .filter((r) => r.outstandingVnd > 0)
    .sort((a, b) => b.daysOutstanding - a.daysOutstanding);

  return {
    rows,
    totalOutstandingVnd: rows.reduce((s, r) => s + r.outstandingVnd, 0),
    bucket0to7Vnd: rows.filter((r) => r.bucket === '0_7_DAYS').reduce((s, r) => s + r.outstandingVnd, 0),
    bucket8to30Vnd: rows.filter((r) => r.bucket === '8_30_DAYS').reduce((s, r) => s + r.outstandingVnd, 0),
    bucketOver30Vnd: rows.filter((r) => r.bucket === 'OVER_30_DAYS').reduce((s, r) => s + r.outstandingVnd, 0),
  };
}

export function computeVatTaxDeclarationSummary(state: KinetiqDatabaseState) {
  const issued = (state.vatInvoices ?? []).filter((v) => v.status === 'ISSUED');
  const rate8 = issued.filter((v) => v.vatRatePercent === 8);
  const rate10 = issued.filter((v) => v.vatRatePercent === 10);
  const invoicedIds = new Set(issued.map((v) => v.invoiceId));
  const pendingInvoicesCount = state.invoices.filter(
    (inv) => (inv.status === 'PAID' || inv.status === 'PARTIALLY_REFUNDED') && !invoicedIds.has(inv.id),
  ).length;
  return {
    issuedCount: issued.length,
    voidedCount: (state.vatInvoices ?? []).filter((v) => v.status === 'VOIDED').length,
    pendingInvoicesCount,
    rate8PreTaxVnd: rate8.reduce((s, v) => s + v.preTaxAmountVnd, 0),
    rate8VatVnd: rate8.reduce((s, v) => s + v.vatAmountVnd, 0),
    rate10PreTaxVnd: rate10.reduce((s, v) => s + v.preTaxAmountVnd, 0),
    rate10VatVnd: rate10.reduce((s, v) => s + v.vatAmountVnd, 0),
    totalPreTaxVnd: issued.reduce((s, v) => s + v.preTaxAmountVnd, 0),
    totalOutputVatVnd: issued.reduce((s, v) => s + v.vatAmountVnd, 0),
  };
}
