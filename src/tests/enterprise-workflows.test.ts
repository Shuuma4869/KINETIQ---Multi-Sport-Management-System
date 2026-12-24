import { describe, expect, it } from 'vitest';
import {
  computeCashAndBankBooks,
  computeDeferredRevenueSchedule,
  computeSystemIntegrityReport,
  computeTrainerKpiAndPayroll,
} from '../domains/reporting/enterpriseAnalytics';
import { createSeedDatabase } from '../mocks/fixtures/seedData';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';
import { validateSnapshotState } from '../mocks/persistence/storage';
import {
  formatAuditAction,
  formatCapability,
  formatCheckInMethod,
  formatDisciplineNames,
  formatEntitlementModel,
  formatGatewayNote,
  formatLeadSource,
  formatPaymentMethod,
  formatPlanVersionLabel,
} from '../shared/i18n/displayFormatters';

function setupGateway() {
  const gw = new KinetiqServiceGateway(createSeedDatabase());
  const state = gw.getState();
  const findRole = (role: string) => state.accounts.find((a) => a.role === role) ?? null;
  return {
    gw,
    state,
    member: findRole('MEMBER'),
    reception: findRole('RECEPTIONIST'),
    trainer: findRole('TRAINER'),
    finance: findRole('ACCOUNTANT'),
    manager: findRole('MANAGER'),
    admin: findRole('SYSTEM_ADMIN'),
  };
}

describe('Enterprise Workflows & Vietnamese UX Polish', () => {
  it('seeds exactly 50 CRM trial leads while preserving lead_001..lead_003 and valid appointments', () => {
    const { state } = setupGateway();
    expect(state.leads.length).toBe(50);
    expect(state.leads.some((l) => l.id === 'lead_001' && l.status === 'NEW')).toBe(true);
    expect(state.leads.some((l) => l.id === 'lead_002' && l.status === 'TRIAL_SCHEDULED')).toBe(true);
    expect(state.leads.some((l) => l.id === 'lead_003' && l.status === 'TRIAL_COMPLETED')).toBe(true);

    const trials = state.trialAppointments ?? [];
    expect(trials.length).toBeGreaterThanOrEqual(20);
    for (const t of trials) {
      expect(state.leads.some((l) => l.id === t.leadId)).toBe(true);
      expect(t.startTime < t.endTime).toBe(true);
      if (t.sessionId) {
        expect(state.sessions.some((s) => s.id === t.sessionId)).toBe(true);
      }
    }

    // Also verifies old v1 snapshot hydration upgrades lead count to 50 seamlessly
    const stripped = {
      ...state,
      leads: state.leads.slice(0, 3),
      shiftHandovers: [],
      memberDossiers: [],
      lockerAssignments: [],
      vatInvoices: [],
      accountingClosings: [],
      fitnessAssessments: [],
    };
    const hydrated = validateSnapshotState(stripped);
    expect(hydrated.valid).toBe(true);
    expect(hydrated.state?.leads.length).toBe(50);
    expect(hydrated.state?.shiftHandovers?.length).toBeGreaterThan(0);
    expect(hydrated.state?.vatInvoices?.length).toBeGreaterThan(0);
  });

  it('formats technical enums and IDs cleanly into Vietnamese display copy', () => {
    const { state } = setupGateway();
    expect(formatEntitlementModel('UNLIMITED', 'vi')).toBe('Không giới hạn lượt');
    expect(formatEntitlementModel('SHARED_CREDITS', 'vi')).toBe('Quỹ lượt dùng chung');
    expect(formatEntitlementModel('FIXED_CREDITS', 'vi')).toBe('Số lượt cố định');
    expect(formatDisciplineNames(state, ['disc_gym', 'disc_yoga'], 'vi')).toContain('Gym');
    expect(formatPlanVersionLabel(state, 'plan_all_access', 'pv_all_v1', 'vi')).not.toContain('pv_');
    expect(formatLeadSource('WALK_IN', 'vi')).not.toContain('WALK_IN');
    expect(formatPaymentMethod('ONLINE_DEMO_SUCCESS', 'vi')).not.toContain('ONLINE_DEMO_SUCCESS');
    expect(formatPaymentMethod('BANK_TRANSFER', 'vi')).not.toContain('BANK_TRANSFER');
    expect(formatGatewayNote('VERIFIED_SETTLED', 'SUCCEEDED', 'vi')).not.toContain('VERIFIED_SETTLED');
    expect(formatCheckInMethod('QR_SCAN', 'vi')).not.toContain('QR_SCAN');
    expect(formatAuditAction('EQUIPMENT_MAINTENANCE_OPENED', 'vi')).not.toContain('_');
    expect(formatCapability('VIEW_FINANCE', 'vi')).not.toContain('VIEW_FINANCE');
  });

  it('enforces Reception shift handover variance, locker uniqueness, and dossier updates', () => {
    const { gw, reception, member, state } = setupGateway();
    expect(reception).not.toBeNull();

    // Locker conflict protection
    const occupiedCode = state.lockerAssignments?.[0]?.lockerCode ?? 'L-04';
    expect(() =>
      gw.assignLocker(reception, { lockerCode: occupiedCode, memberId: 'mem_002', towelsIssued: 1 }),
    ).toThrow();

    const freeLocker = gw.assignLocker(reception, {
      lockerCode: 'L-39',
      memberId: 'mem_002',
      towelsIssued: 2,
    });
    expect(freeLocker.status).toBe('IN_USE');

    const returned = gw.returnLocker(reception, freeLocker.id);
    expect(returned.status).toBe('RETURNED');

    // Member cannot assign lockers
    expect(() =>
      gw.assignLocker(member, { lockerCode: 'L-38', memberId: 'mem_001' }),
    ).toThrow();

    // Shift handover variance calculation
    const sh = gw.logShiftHandover(reception, {
      shiftDate: state.demoClockIso.slice(0, 10),
      shiftSlot: 'EVENING',
      receivedByName: 'Quản lý ca tối',
      openingCashVnd: 2_000_000,
      actualCashCountedVnd: 2_000_000,
      notes: 'Kiểm quỹ cuối ca',
    });
    expect(sh.varianceVnd).toBe(2_000_000 - (2_000_000 + sh.systemCashCollectedVnd));

    // Dossier upsert
    const dos = gw.upsertMemberDossier(reception, {
      memberId: 'mem_005',
      contractSigned: true,
      idCardVerified: true,
      idCardLast4: '8899',
      parqCompleted: true,
      medicalNotes: 'Ổn định',
      physicalCardIssued: true,
    });
    expect(dos.contractSigned).toBe(true);
    expect(dos.idCardLast4).toBe('8899');
  });

  it('enforces Finance VAT invoice math, duplicate protection, period closing, and deferred revenue conservation', () => {
    const { gw, finance, member, state } = setupGateway();
    expect(finance).not.toBeNull();

    const existingVatInvIds = new Set((state.vatInvoices ?? []).map((v) => v.invoiceId));
    const eligible = state.invoices.find(
      (i) => (i.status === 'PAID' || i.status === 'PARTIALLY_REFUNDED') && !existingVatInvIds.has(i.id),
    );
    expect(eligible).toBeDefined();

    // Member blocked from issuing VAT invoice
    expect(() =>
      gw.issueVatInvoice(member, {
        invoiceId: eligible!.id,
        buyerCompanyName: 'Test Co',
        taxCode: '0319999999',
        buyerAddress: 'HCM',
        buyerEmail: 'a@test.vn',
        vatRatePercent: 8,
      }),
    ).toThrow();

    const vat = gw.issueVatInvoice(finance, {
      invoiceId: eligible!.id,
      buyerCompanyName: 'Công ty Cổ phần Kiểm thử KINETIQ',
      taxCode: '0319988776',
      buyerAddress: '88 Nguyễn Đình Chiểu, Q1',
      buyerEmail: 'finance@kinetiq-test.vn',
      vatRatePercent: 10,
    });
    expect(vat.preTaxAmountVnd + vat.vatAmountVnd).toBe(vat.totalAmountVnd);

    // Duplicate VAT invoice blocked
    expect(() =>
      gw.issueVatInvoice(finance, {
        invoiceId: eligible!.id,
        buyerCompanyName: 'Công ty Cổ phần Kiểm thử KINETIQ',
        taxCode: '0319988776',
        buyerAddress: '88 Nguyễn Đình Chiểu, Q1',
        buyerEmail: 'finance@kinetiq-test.vn',
        vatRatePercent: 10,
      }),
    ).toThrow();

    const closing = gw.closeAccountingPeriod(finance, {
      periodLabel: 'Chốt thử nghiệm',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
    });
    expect(closing.netCollectedVnd).toBeGreaterThanOrEqual(0);

    const deferred = computeDeferredRevenueSchedule(gw.getState());
    expect(deferred.totalRecognizedVnd + deferred.totalDeferredVnd).toBe(deferred.totalCollectedVnd);

    const books = computeCashAndBankBooks(gw.getState());
    expect(books.cashRows.length + books.bankRows.length).toBeGreaterThan(0);
  });

  it('persists Trainer InBody assessments, payroll KPIs, and maintains global system integrity', () => {
    const { gw, trainer, member, state } = setupGateway();
    expect(trainer).not.toBeNull();

    // Member cannot log coach assessment
    expect(() =>
      gw.recordFitnessAssessment(member, {
        memberId: 'mem_001',
        weightKg: 55,
        bodyFatPercent: 20,
        muscleMassKg: 24,
        goalVi: 'Tăng sức bền',
        trainingPlanNote: '3 buổi/tuần',
      }),
    ).toThrow();

    const fit = gw.recordFitnessAssessment(trainer, {
      memberId: 'mem_002',
      weightKg: 72,
      heightCm: 175,
      bodyFatPercent: 17.5,
      muscleMassKg: 35.1,
      goalVi: 'Cải thiện sức mạnh tối đa',
      trainingPlanNote: 'Tập 4 buổi/tuần theo chu kỳ 8 tuần',
    });
    expect(fit.bmi).toBeCloseTo(23.5, 1);

    const kpis = computeTrainerKpiAndPayroll(gw.getState());
    expect(kpis.length).toBe(state.trainers.length);

    const integrity = computeSystemIntegrityReport(gw.getState());
    expect(integrity.overallHealthy).toBe(true);
    expect(integrity.bucketConservationPassed).toBe(true);
    expect(integrity.totalLeadsCount).toBe(50);
  });
});
