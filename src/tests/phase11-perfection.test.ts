import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertBucketInvariants } from '../domains/entitlements/ledger';
import {
  computeCashAndBankBooks,
  computeDeferredRevenueSchedule,
  computeIncomeStatementPnL,
  computeVatTaxDeclarationSummary,
} from '../domains/reporting/enterpriseAnalytics';
import { parseMs } from '../domains/shared/time';
import { CURRENT_SEED_REVISION, createSeedDatabase } from '../mocks/fixtures/seedData';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';
import { loadAuthoritativeState } from '../mocks/persistence/storage';
import { numberToVietnameseWords } from '../shared/utils/printDocuments';
import { ARCHITECTURAL_AMENITIES } from '../widgets/facility-viewer/spatial/model/canonicalFacility';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('KINETIQ Phase 11 — 10/10 Full-System Perfection & Governance Suite', () => {
  it('P11-01: Returning browser snapshot with stale seedRevision auto-upgrades cleanly without corruption flag', async () => {
    const store = new Map<string, string>();
    const mockLocalStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    };

    const prevLs = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockLocalStorage,
      configurable: true,
    });

    try {
      const legacy = createSeedDatabase();
      legacy.seedRevision = 8;
      // Simulate old browser snapshot that only had 60 sessions
      legacy.sessions = legacy.sessions.slice(0, 60);
      legacy.bookings = legacy.bookings.filter((b) => legacy.sessions.some((s) => s.id === b.sessionId));
      mockLocalStorage.setItem('kinetiq_solar_fallback_v1', JSON.stringify(legacy));

      const loaded = await loadAuthoritativeState();
      expect(loaded.recoveredFromCorruption).toBe(false);
      expect(loaded.state.seedRevision).toBe(CURRENT_SEED_REVISION);
      expect(loaded.state.sessions.length).toBeGreaterThanOrEqual(1000);
      expect(mockLocalStorage.getItem('kinetiq_solar_backup_v1')).not.toBeNull();
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        value: prevLs,
        configurable: true,
      });
    }
  });

  it('P11-02: Strict lockedUntil brute-force lockout blocks even correct password until Admin unlocks account', () => {
    const gw = new KinetiqServiceGateway();
    const admin = actor(gw, 'admin@kinetiq.demo')!;
    const target = actor(gw, 'trainer@kinetiq.demo')!;
    const realPass = target.passwordDemo;
    const maxAttempts = gw.getState().governanceConfig?.maxFailedLoginAttempts ?? 5;

    for (let i = 0; i < maxAttempts; i += 1) {
      expect(() => gw.authenticateWithLogging(target.email, `wrong-pass-${i}`)).toThrow();
    }

    // Even the REAL password must be rejected while lockedUntil is active
    expect(() => gw.authenticateWithLogging(target.email, realPass)).toThrow();

    // Non-admin cannot unlock
    const mgr = actor(gw, 'manager@kinetiq.demo')!;
    expect(() =>
      gw.unlockAccountByAdmin(mgr, {
        accountId: target.id,
        reason: 'Manager unauthorized unlock',
      }),
    ).toThrow();

    // System Admin unlocks with audit reason -> real password immediately works again
    const unlocked = gw.unlockAccountByAdmin(admin, {
      accountId: target.id,
      reason: 'Xác minh danh tính HLV qua điện thoại nội bộ',
    });
    expect(unlocked.lockedUntil).toBeUndefined();
    expect(unlocked.failedLoginAttempts ?? 0).toBe(0);

    const relogged = gw.authenticateWithLogging(target.email, realPass);
    expect(relogged.id).toBe(target.id);
  });

  it('P11-03: All 6 governance feature flags + maintenanceModeEnabled are enforced at the application boundary', () => {
    const gw = new KinetiqServiceGateway();
    const admin = actor(gw, 'admin@kinetiq.demo')!;
    const member = actor(gw, 'member@kinetiq.demo')!;
    const existingFlags = gw.getState().governanceConfig!.featureFlags;

    // 1. Disable selfRegistration -> blocks public signup
    gw.updateSystemGovernanceConfig(
      admin,
      { featureFlags: { ...existingFlags, selfRegistration: false } },
      'Tạm đóng đăng ký tự phục vụ',
    );
    expect(() =>
      gw.registerMemberAccount({
        fullName: 'Khách Blocked',
        email: 'blocked.signup@test.demo',
        phone: '0901122334',
        password: 'Password123!',
      }),
    ).toThrow();

    // 2. Disable trialLeadPortal -> blocks public trial lead submission
    gw.updateSystemGovernanceConfig(
      admin,
      { featureFlags: { ...existingFlags, trialLeadPortal: false } },
      'Tạm đóng cổng tập thử',
    );
    expect(() =>
      gw.submitTrialLead({
        fullName: 'Trial Blocked',
        phone: '0902233445',
        email: 'trial.blocked@test.demo',
        interestedDisciplineId: 'disc_gym',
        preferredTimeSlot: '08:00 - 10:00',
        consentAccepted: true,
      }),
    ).toThrow();

    // 3. Disable memberSelfFreeze -> blocks member self-freeze
    gw.updateSystemGovernanceConfig(
      admin,
      { featureFlags: { ...existingFlags, memberSelfFreeze: false } },
      'Tạm khóa tự bảo lưu',
    );
    expect(() =>
      gw.memberSelfFreezeMembership(member, 'ms_demo_m1_all', 'Đi công tác'),
    ).toThrow();

    // 4. Disable memberCardSelfService -> blocks member self-lock card
    gw.updateSystemGovernanceConfig(
      admin,
      { featureFlags: { ...existingFlags, memberCardSelfService: false } },
      'Tạm khóa tự quản lý thẻ',
    );
    expect(() =>
      gw.memberSelfManageCard(member, {
        action: 'LOCK',
        reason: 'Kiểm tra cờ memberCardSelfService',
      }),
    ).toThrow();

    // 5. Disable guestPasses -> blocks Guest Pass issuance
    gw.updateSystemGovernanceConfig(
      admin,
      { featureFlags: { ...existingFlags, guestPasses: false } },
      'Tạm ngưng vé khách mời',
    );
    expect(() =>
      gw.issueGuestPass(member, {
        sponsorMemberId: 'mem_001',
        guestFullName: 'Nguyễn Khách Mời',
        guestPhone: '0903344556',
      }),
    ).toThrow();

    // 6. Enable maintenanceModeEnabled -> blocks non-admin login while preserving SYSTEM_ADMIN login
    gw.updateSystemGovernanceConfig(
      admin,
      { maintenanceModeEnabled: true, maintenanceBannerVi: 'Bảo trì định kỳ' },
      'Bật chế độ bảo trì toàn hệ thống',
    );
    expect(() => gw.authenticateWithLogging(member.email, member.passwordDemo)).toThrow();
    const adminLogin = gw.authenticateWithLogging(admin.email, admin.passwordDemo);
    expect(adminLogin.role).toBe('SYSTEM_ADMIN');

    // 7. cardStudio3D flag toggle persists cleanly
    const cfg = gw.updateSystemGovernanceConfig(
      admin,
      {
        maintenanceModeEnabled: false,
        featureFlags: { ...existingFlags, cardStudio3D: false },
      },
      'Tắt Card Studio 3D để kiểm tra cấu hình',
    );
    expect(cfg.featureFlags.cardStudio3D).toBe(false);
  });

  it('P11-04: VAS TT200 dual P&L, TK 3387 zero-gap reconciliation, S07/S08 roll-forward, VAT/AR voiding & strict 2-step Maker-Checker', () => {
    const gw = new KinetiqServiceGateway();
    const fin = actor(gw, 'finance@kinetiq.demo')!;
    const mgr = actor(gw, 'manager@kinetiq.demo')!;
    const db = gw.getState();

    // 1. TK 3387 reconciliation gap MUST be strictly 0 VND
    const deferred = computeDeferredRevenueSchedule(db);
    expect(deferred.totalCollectedVnd).toBe(
      deferred.totalRecognizedVnd + deferred.totalDeferredVnd,
    );

    const pnl = computeIncomeStatementPnL(db);
    expect(pnl.deferredReconciliationGapVnd).toBe(0);
    expect(pnl.recognizedRevenueTk5113Vnd).toBeGreaterThan(0);
    expect(pnl.deferredRevenueTk3387Vnd).toBe(deferred.totalDeferredVnd);
    expect(pnl.cashOperatingSurplusVnd).toBe(pnl.netCollectedVnd - pnl.paidExpensesVnd);
    expect(pnl.vasAccrualOperatingProfitVnd).toBe(
      pnl.recognizedPreTaxTk5113Vnd - pnl.paidExpensesVnd - pnl.accruedTrainerPayrollRemainingVnd,
    );

    // 2. S07/S08 roll-forward opening balances stay exact when filtered to a later window
    const fullBooks = computeCashAndBankBooks(db);
    const midMonthBooks = computeCashAndBankBooks(db, { dateFrom: '2026-12-10' });
    expect(midMonthBooks.cashTotals.closingVnd).toBe(fullBooks.cashTotals.closingVnd);
    expect(midMonthBooks.bankTotals.closingVnd).toBe(fullBooks.bankTotals.closingVnd);
    expect(midMonthBooks.cashTotals.openingVnd).toBeGreaterThan(0);

    // 3. Strict 2-step Maker-Checker on 02-TT operating expense
    const exp = gw.recordOperatingExpense(fin, {
      expenseDate: '2026-12-13',
      category: 'EQUIPMENT_MAINTENANCE',
      paymentMethod: 'BANK_TRANSFER',
      vendorName: 'Kỹ thuật Cơ điện Nam Việt',
      description: 'Bảo dưỡng máy lạnh khu Pilates',
      amountVnd: 3_200_000,
    });
    expect(() => gw.transitionOperatingExpense(fin, exp.id, 'APPROVE', 'Self approve')).toThrow();
    const approved = gw.transitionOperatingExpense(mgr, exp.id, 'APPROVE', 'Quản lý duyệt chứng từ');
    expect(approved.status).toBe('APPROVED');
    const paid = gw.transitionOperatingExpense(fin, exp.id, 'PAY', 'Kế toán chuyển khoản');
    expect(paid.status).toBe('PAID');

    // 4. Voiding a VAT invoice removes it from active 01/GTGT totals
    const vatBefore = computeVatTaxDeclarationSummary(gw.getState());
    const issuedVat = (gw.getState().vatInvoices ?? []).find((v) => v.status === 'ISSUED')!;
    expect(issuedVat).toBeDefined();
    const voidedVat = gw.voidVatInvoice(fin, {
      vatInvoiceId: issuedVat.id,
      reason: 'Khách hàng cập nhật lại MST công ty',
    });
    expect(voidedVat.status).toBe('VOIDED');
    const vatAfter = computeVatTaxDeclarationSummary(gw.getState());
    expect(vatAfter.totalOutputVatVnd).toBe(vatBefore.totalOutputVatVnd - issuedVat.vatAmountVnd);

    // 5. Full refund auto-voids linked ISSUED VAT invoice
    const rec = actor(gw, 'reception@kinetiq.demo')!;
    const purchase = gw.purchaseMembership(rec, {
      memberId: 'mem_002',
      planId: 'plan_yoga_flex',
      paymentMethod: 'BANK_TRANSFER',
    });
    const issuedForRefund = gw.issueVatInvoice(fin, {
      invoiceId: purchase.invoice.id,
      buyerCompanyName: 'CÔNG TY TNHH KIỂM THỬ HOÀN HỦY',
      taxCode: '0319998888',
      buyerAddress: '100 Lê Lợi, Q.1, TP.HCM',
      buyerEmail: 'kt@test.vn',
      vatRatePercent: 8,
    });
    expect(issuedForRefund.status).toBe('ISSUED');
    gw.processRefund(fin, {
      paymentId: purchase.payment.id,
      amountVnd: purchase.payment.amountVnd,
      reason: 'Khách yêu cầu hủy hợp đồng trong ngày',
    });
    const refreshedVat = (gw.getState().vatInvoices ?? []).find((v) => v.id === issuedForRefund.id);
    expect(refreshedVat?.status).toBe('VOIDED');

    // 6. Cancelling an UNPAID AR invoice marks it VOID
    const unpaidInv = gw.getState().invoices.find((i) => i.status === 'UNPAID');
    if (unpaidInv) {
      const voidedInv = gw.cancelPendingInvoice(fin, {
        invoiceId: unpaidInv.id,
        reason: 'Khách hủy đơn giữ chỗ quá hạn thanh toán',
      });
      expect(voidedInv.status).toBe('VOID');
    }
  });

  it('P11-05: 600 dossiers, balanced 18/18 trainers (0 overlaps), clean INV numbers, skipConflicts, trainer leave & TT200 words', () => {
    const gw = new KinetiqServiceGateway();
    const db = gw.getState();
    const mgr = actor(gw, 'manager@kinetiq.demo')!;
    const trn = actor(gw, 'trainer@kinetiq.demo')!;

    // 1. 600 members & 600 hydrated dossiers
    expect(db.members.length).toBeGreaterThanOrEqual(600);
    expect((db.memberDossiers ?? []).length).toBeGreaterThanOrEqual(600);

    // 2. All 18 trainers have scheduled classes AND zero same-trainer overlapping sessions
    expect(db.trainers.length).toBe(18);
    const byTrainer = new Map<string, Array<{ start: number; end: number }>>();
    for (const s of db.sessions) {
      if (s.status === 'CANCELLED' || !s.trainerId) continue;
      const list = byTrainer.get(s.trainerId) ?? [];
      list.push({ start: parseMs(s.startTime), end: parseMs(s.endTime) });
      byTrainer.set(s.trainerId, list);
    }
    for (const t of db.trainers) {
      const slots = (byTrainer.get(t.id) ?? []).sort((a, b) => a.start - b.start);
      expect(slots.length).toBeGreaterThan(0);
      for (let i = 1; i < slots.length; i += 1) {
        expect(slots[i].start).toBeGreaterThanOrEqual(slots[i - 1].end);
      }
    }

    // 3. Clean sequential invoice numbers (no INV-2026-DEMO-xxxx prefixes)
    expect(db.invoices.every((inv) => !inv.invoiceNumber.includes('DEMO'))).toBe(true);

    // 4. Reconciled PT session booking exists for ses_pt_demo_01
    expect(db.bookings.some((b) => b.sessionId === 'ses_pt_demo_01' && b.status === 'CONFIRMED')).toBe(true);

    // 5. Trainer unavailability registration works cleanly for free dates
    const leave = gw.addTrainerUnavailability(trn, {
      startTime: '2027-02-20T08:00:00+07:00',
      endTime: '2027-02-20T17:00:00+07:00',
      reason: 'Tham gia khóa bồi dưỡng chuyên môn Pilates',
    });
    expect(leave.trainerId).toBe(trn.trainerId);

    // 6. Recurring series with skipConflicts creates clean non-conflicting slots for a qualified Yoga trainer
    const yogaTrainer = db.trainers.find((t) => t.qualifiedDisciplineIds.includes('disc_yoga'))!;
    const yogaAvail = db.trainerAvailabilities.find((a) => a.trainerId === yogaTrainer.id)!;
    const seriesRes = gw.createRecurringSeries(mgr, {
      serviceId: 'srv_yoga_vinyasa',
      areaId: 'area_yoga',
      trainerId: yogaTrainer.id,
      weekdays: [yogaAvail.dayOfWeek],
      startTimeLocal: '14:30',
      effectiveFromDate: '2027-02-01',
      weeksCount: 4,
      configuredCapacity: 16,
      skipConflicts: true,
    });
    expect(seriesRes.createdSessions.length).toBeGreaterThan(0);

    // 7. TT200 Vietnamese amount-in-words converter accuracy
    expect(numberToVietnameseWords(0)).toBe('Không đồng./.');
    expect(numberToVietnameseWords(1_799_000)).toBe(
      'Một triệu bảy trăm chín mươi chín nghìn đồng chẵn./.',
    );
    expect(numberToVietnameseWords(105_000)).toBe('Một trăm lẻ năm nghìn đồng chẵn./.');
    expect(numberToVietnameseWords(1_000_000_000)).toBe('Một tỷ đồng chẵn./.');
    expect(numberToVietnameseWords(-500_000)).toBe('Âm năm trăm nghìn đồng chẵn./.');

    // 8. Entitlement conservation holds
    db.creditBuckets.forEach((b) => assertBucketInvariants(b, db.entitlementTransactions));
  });

  it('P11-06: Wave 4 media & 3D WebP+Meshopt asset budget verified (<1.3MB GLB, 100% WebP photos, <15KB logo, 5 amenities)', () => {
    const glbDir = path.join(process.cwd(), 'public', 'assets', 'spatial', 'glb');
    const glbFiles = fs.readdirSync(glbDir).filter((f) => f.endsWith('.glb'));
    expect(glbFiles.length).toBeGreaterThanOrEqual(7);
    const totalGlbBytes = glbFiles.reduce(
      (sum, f) => sum + fs.statSync(path.join(glbDir, f)).size,
      0,
    );
    // Down from 4.48 MB -> ~1.06 MB via Blender 5.3 WebP + Meshopt + material merge
    expect(totalGlbBytes).toBeLessThan(1_300_000);

    const imgDir = path.join(process.cwd(), 'src', 'assets', 'images');
    const imgFiles = fs.readdirSync(imgDir);
    expect(imgFiles.filter((f) => f.endsWith('.jpg')).length).toBe(0);
    expect(imgFiles.filter((f) => f.endsWith('.webp')).length).toBe(9);

    const logoPath = path.join(process.cwd(), 'public', 'assets', 'aistudio', 'logo_kinetiq.webp');
    expect(fs.existsSync(logoPath)).toBe(true);
    expect(fs.statSync(logoPath).size).toBeLessThan(15_000);

    const favPath = path.join(process.cwd(), 'public', 'favicon.svg');
    expect(fs.existsSync(favPath)).toBe(true);
    expect(fs.statSync(favPath).size).toBeLessThan(2_000);

    expect(ARCHITECTURAL_AMENITIES.length).toBe(5);
  });
});
