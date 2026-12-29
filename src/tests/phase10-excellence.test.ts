import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertBucketInvariants } from '../domains/entitlements/ledger';
import {
  computeAccountsReceivableAging,
  computeCashAndBankBooks,
  computeIncomeStatementPnL,
  computeVatTaxDeclarationSummary,
} from '../domains/reporting/enterpriseAnalytics';
import { parseMs } from '../domains/shared/time';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';
import { buildCanonicalSpatialFacility } from '../widgets/facility-viewer/spatial/model/canonicalFacility';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('KINETIQ Phase 10 — 9.5/10 Excellence Master Upgrade Suite', () => {
  it('P10-01: Expanded class schedule seeds >= 1000 sessions over 30+ future days with member upcoming bookings & intact ledger invariants', () => {
    const gw = new KinetiqServiceGateway();
    const db = gw.getState();

    expect(db.sessions.length).toBeGreaterThanOrEqual(1000);
    const nowMs = parseMs(db.demoClockIso);
    const maxFutureDays = Math.max(
      ...db.sessions.map((s) => (parseMs(s.startTime) - nowMs) / 86_400_000),
    );
    expect(maxFutureDays).toBeGreaterThanOrEqual(30);

    const mem1Upcoming = db.bookings.filter(
      (b) =>
        b.memberId === 'mem_001' &&
        b.status === 'CONFIRMED' &&
        db.sessions.some((s) => s.id === b.sessionId && parseMs(s.startTime) > nowMs),
    );
    expect(mem1Upcoming.length).toBeGreaterThanOrEqual(2);

    // Every seeded group session must have a certified trainer
    const trainerMap = new Map(db.trainers.map((t) => [t.id, t]));
    db.sessions
      .filter((s) => s.deliveryMode === 'GROUP_CLASS' && s.trainerId)
      .forEach((s) => {
        const t = trainerMap.get(s.trainerId);
        expect(t?.qualifiedDisciplineIds.includes(s.disciplineId)).toBe(true);
      });

    // Bucket conservation invariant across all 600 members
    db.creditBuckets.forEach((b) => {
      assertBucketInvariants(b, db.entitlementTransactions);
    });
  });

  it('P10-02: Member self-service card lifecycle (LOCK, UNLOCK, staff-lock protection, REPLACE, CANCEL, ISSUE)', () => {
    const gw = new KinetiqServiceGateway();
    const memberActor = actor(gw, 'member@kinetiq.demo');
    const managerActor = actor(gw, 'manager@kinetiq.demo');
    expect(memberActor).not.toBeNull();
    expect(managerActor).not.toBeNull();

    // 1. Member self-locks active card
    const locked = gw.memberSelfManageCard(memberActor, {
      action: 'LOCK',
      reason: 'Tạm mất ví trên xe, khóa khẩn cấp',
    });
    expect(locked.status).toBe('SUSPENDED');

    // 2. Member can unlock their OWN self-locked card
    const unlocked = gw.memberSelfManageCard(memberActor, {
      action: 'UNLOCK',
      reason: 'Đã tìm thấy thẻ',
    });
    expect(unlocked.status).toBe('ACTIVE');

    // 3. Replace generates new card serial & marks old card REPLACED
    const replaced = gw.memberSelfManageCard(memberActor, {
      action: 'REPLACE',
      reason: 'Trầy xước mặt thẻ NFC',
    });
    expect(replaced.status).toBe('ACTIVE');
    expect(replaced.id).not.toBe(unlocked.id);
    const oldCard = (gw.getState().membershipCards ?? []).find((c) => c.id === unlocked.id);
    expect(oldCard?.status).toBe('REPLACED');

    // 4. Cancel revokes card, then member can ISSUE a new one while holding active membership
    const cancelled = gw.memberSelfManageCard(memberActor, {
      action: 'CANCEL',
      reason: 'Hủy thẻ cũ để phát hành lại',
    });
    expect(cancelled.status).toBe('REVOKED');

    const reissued = gw.memberSelfManageCard(memberActor, {
      action: 'ISSUE',
      reason: 'Đăng ký mở lại thẻ điện tử',
    });
    expect(reissued.status).toBe('ACTIVE');
    expect(reissued.id).not.toBe(cancelled.id);

    // 5. Staff-suspended card CANNOT be unlocked by the member themselves
    gw.manageMemberCard(managerActor, {
      memberId: memberActor!.memberId!,
      action: 'SUSPEND',
      reason: 'Phòng vận hành tạm giữ xác minh an ninh',
    });
    expect(() =>
      gw.memberSelfManageCard(memberActor, {
        action: 'UNLOCK',
        reason: 'Thử tự mở khóa trái phép',
      }),
    ).toThrow();
  });

  it('P10-03: Member self-service tier upgrade & self-freeze/resume membership', () => {
    const gw = new KinetiqServiceGateway();
    const memberActor = actor(gw, 'member@kinetiq.demo');
    expect(memberActor).not.toBeNull();

    // Register fresh member, buy Yoga/Gym base plan, then upgrade to APEX
    const { account, member } = gw.registerMemberAccount({
      fullName: 'Phạm Bảo Trâm',
      email: 'tram.p10@test.demo',
      phone: '0909887766',
      password: 'Password123!',
    });
    gw.purchaseMembership(account, {
      memberId: member.id,
      planId: 'plan_yoga_flex',
      paymentMethod: 'BANK_TRANSFER',
    });

    const preview = gw.previewTierUpgrade(account, {
      memberId: member.id,
      targetTierCode: 'APEX',
      targetPlanId: 'plan_all_access',
    });
    expect(preview.pricing?.finalAmountVnd ?? 0).toBeGreaterThan(0);

    gw.memberUpgradeTier(account, {
      targetPlanId: 'plan_all_access',
      paymentMethod: 'BANK_TRANSFER',
    });

    const upgradedMs = gw.getState().memberships.find((m) => m.memberId === member.id && m.planId === 'plan_all_access');
    expect(upgradedMs?.status).toBe('ACTIVE');

    // Member self-freeze and self-resume
    const frozenRes = gw.memberSelfFreezeMembership(memberActor, 'ms_demo_m1_all', 'Đi công tác 2 tuần');
    expect(frozenRes.membership.status).toBe('FROZEN');
    const resumed = gw.memberSelfResumeMembership(memberActor, 'ms_demo_m1_all');
    expect(resumed.status).toBe('ACTIVE');
  });

  it('P10-04: Universal profile & password management across roles + login audit & lockout protection', () => {
    const gw = new KinetiqServiceGateway();
    const testEmails = [
      'member@kinetiq.demo',
      'reception@kinetiq.demo',
      'trainer@kinetiq.demo',
      'finance@kinetiq.demo',
      'manager@kinetiq.demo',
      'admin@kinetiq.demo',
    ];

    // All 6 roles can update their own profile & change password cleanly
    for (const email of testEmails) {
      const a = actor(gw, email);
      expect(a).not.toBeNull();
      const updated = gw.updateOwnProfile(a, {
        displayName: `${a!.displayName} (Verified)`,
        phone: '0901234567',
      });
      expect(updated.displayName).toContain('(Verified)');

      gw.changeOwnPassword(updated, {
        currentPassword: updated.passwordDemo,
        newPassword: 'NewStrong!2027',
        confirmPassword: 'NewStrong!2027',
      });

      const loggedIn = gw.authenticateWithLogging(email, 'NewStrong!2027');
      expect(loggedIn.email).toBe(email);
    }

    // Wrong current password rejected
    const fin = actor(gw, 'finance@kinetiq.demo')!;
    expect(() =>
      gw.changeOwnPassword(fin, {
        currentPassword: 'WrongPassword!',
        newPassword: 'AnotherStrong!9',
        confirmPassword: 'AnotherStrong!9',
      }),
    ).toThrow();

    // Reusing same password rejected
    expect(() =>
      gw.changeOwnPassword(fin, {
        currentPassword: 'NewStrong!2027',
        newPassword: 'NewStrong!2027',
        confirmPassword: 'NewStrong!2027',
      }),
    ).toThrow();

    // Failed login attempts trigger security events & lockout
    const maxAttempts = gw.getState().governanceConfig?.maxFailedLoginAttempts ?? 5;
    for (let i = 0; i < maxAttempts; i++) {
      expect(() => gw.authenticateWithLogging('trainer@kinetiq.demo', `bad-pass-${i}`)).toThrow();
    }
    const secEvents = gw.getState().securityEvents ?? [];
    expect(secEvents.some((e) => e.eventType === 'LOGIN_FAILED')).toBe(true);
    expect(secEvents.some((e) => e.eventType === 'PASSWORD_CHANGED')).toBe(true);
    expect(secEvents.some((e) => e.eventType === 'ACCOUNT_LOCKED')).toBe(true);
  });

  it('P10-05: Enterprise Accountant P&L B02-DN, Operating Expenses S07/S08-DN deductions, VAT 01/GTGT & AR Collection', () => {
    const gw = new KinetiqServiceGateway();
    const finActor = actor(gw, 'finance@kinetiq.demo')!;
    const beforeBooks = computeCashAndBankBooks(gw.getState());
    const beforePnl = computeIncomeStatementPnL(gw.getState());

    expect(beforePnl.paidExpensesVnd).toBeGreaterThan(0);
    expect(beforePnl.netCollectedVnd).toBe(beforePnl.grossCollectedVnd - beforePnl.refundsVnd);

    // Record -> Strict Maker-Checker rejects self-approval by creator -> Manager approves -> Accountant pays
    const managerActor = actor(gw, 'manager@kinetiq.demo')!;
    const exp = gw.recordOperatingExpense(finActor, {
      expenseDate: '2026-12-13',
      category: 'UTILITIES',
      paymentMethod: 'CASH',
      vendorName: 'Công ty Cấp nước Bến Thành',
      description: 'Hóa đơn nước phòng tắm & spa tháng 12',
      amountVnd: 2_500_000,
    });
    expect(exp.status).toBe('PENDING_APPROVAL');
    expect(() => gw.transitionOperatingExpense(finActor, exp.id, 'APPROVE', 'Tự duyệt')).toThrow();
    const approved = gw.transitionOperatingExpense(managerActor, exp.id, 'APPROVE', 'Đã duyệt chứng từ 2 bước');
    expect(approved.status).toBe('APPROVED');
    const paid = gw.transitionOperatingExpense(finActor, exp.id, 'PAY', 'Đã chi tiền mặt tại quỹ');
    expect(paid.status).toBe('PAID');

    const afterBooks = computeCashAndBankBooks(gw.getState());
    expect(afterBooks.cashTotals.closingVnd).toBe(beforeBooks.cashTotals.closingVnd - 2_500_000);

    // VAT 01/GTGT summary consistency
    const vatSummary = computeVatTaxDeclarationSummary(gw.getState());
    expect(vatSummary.totalOutputVatVnd).toBe(vatSummary.rate8VatVnd + vatSummary.rate10VatVnd);

    // AR Aging + 1-click Invoice Collection settles unpaid invoice
    const arBefore = computeAccountsReceivableAging(gw.getState());
    if (arBefore.rows.length > 0) {
      const target = arBefore.rows[0];
      const collected = gw.collectOutstandingInvoice(finActor, {
        invoiceId: target.invoiceId,
        method: 'BANK_TRANSFER',
        note: 'Đối soát sao kê MB Bank',
      });
      expect(collected.payment.status).toBe('SUCCEEDED');
      const arAfter = computeAccountsReceivableAging(gw.getState());
      expect(arAfter.totalOutstandingVnd).toBeLessThan(arBefore.totalOutstandingVnd);
    }
  });

  it('P10-06: System Admin governance config, audited password reset, broadcast announcements & RBAC denial', () => {
    const gw = new KinetiqServiceGateway();
    const adminActor = actor(gw, 'admin@kinetiq.demo')!;
    const receptionActor = actor(gw, 'reception@kinetiq.demo')!;
    const memberActor = actor(gw, 'member@kinetiq.demo')!;

    // Non-admin strictly denied
    expect(() =>
      gw.updateSystemGovernanceConfig(
        receptionActor,
        { legalEntityName: 'Hack Co.' },
        'Unauthorized attempt',
      ),
    ).toThrow();
    expect(() =>
      gw.broadcastSystemAnnouncement(memberActor, {
        targetScope: 'ALL',
        category: 'SYSTEM',
        titleVi: 'Spam',
        bodyVi: 'Spam body',
      }),
    ).toThrow();

    // Admin updates legal entity & feature flags
    const cfg = gw.updateSystemGovernanceConfig(
      adminActor,
      {
        legalEntityName: 'CÔNG TY TNHH KINETIQ FLAGSHIP VIỆT NAM',
        passwordMinLength: 10,
      },
      'Cập nhật pháp nhân chi nhánh Flagship',
    );
    expect(cfg.legalEntityName).toBe('CÔNG TY TNHH KINETIQ FLAGSHIP VIỆT NAM');
    expect(cfg.passwordMinLength).toBe(10);

    // Admin broadcasts announcement to ALL_STAFF
    const bcast = gw.broadcastSystemAnnouncement(adminActor, {
      targetScope: 'ALL_STAFF',
      category: 'SYSTEM',
      titleVi: 'Bảo trì hệ thống kiểm soát QR',
      bodyVi: 'Thực hiện từ 23:00 đến 23:30 ngày 15/12/2026.',
    });
    expect(bcast.recipientCount).toBeGreaterThanOrEqual(5);

    // Admin resets trainer password with audit reason & clears lockout
    const resetAcc = gw.resetAccountPasswordByAdmin(adminActor, {
      accountId: actor(gw, 'trainer@kinetiq.demo')!.id,
      newTemporaryPassword: 'TempReset!2027',
      reason: 'HLV quên mật khẩu khi đổi thiết bị',
    });
    expect(resetAcc.lockedUntil).toBeUndefined();
    const relogged = gw.authenticateWithLogging('trainer@kinetiq.demo', 'TempReset!2027');
    expect(relogged.role).toBe('TRAINER');
  });

  it('P10-07: Expanded 3D canonical facility (34.8x25.4m, 4 architectural rooms, Lounge/Spa cameras & Blender GLB)', () => {
    const gw = new KinetiqServiceGateway();
    const db = gw.getState();
    const canonical = buildCanonicalSpatialFacility(db.areas, db.equipment);

    expect(canonical.geometryRevision).toBe('7.0.0-flagship-expanded');
    expect(canonical.bounds.width).toBeCloseTo(34.8, 1);
    expect(canonical.bounds.depth).toBeCloseTo(25.4, 1);
    expect(canonical.architecturalRooms.length).toBe(4);
    expect(canonical.cameraAnchors.LOUNGE_BAR).toBeDefined();
    expect(canonical.cameraAnchors.WELLNESS_SPA).toBeDefined();

    // All 5 operational zones & all 28 equipment nodes stay strictly inside expanded bounds
    canonical.zones.forEach((z) => {
      expect(z.minX).toBeGreaterThanOrEqual(canonical.bounds.minX);
      expect(z.maxX).toBeLessThanOrEqual(canonical.bounds.maxX);
      expect(z.minZ).toBeGreaterThanOrEqual(canonical.bounds.minZ);
      expect(z.maxZ).toBeLessThanOrEqual(canonical.bounds.maxZ);
    });
    canonical.equipment.forEach((eq) => {
      expect(eq.x).toBeGreaterThanOrEqual(canonical.bounds.minX);
      expect(eq.x).toBeLessThanOrEqual(canonical.bounds.maxX);
      expect(eq.z).toBeGreaterThanOrEqual(canonical.bounds.minZ);
      expect(eq.z).toBeLessThanOrEqual(canonical.bounds.maxZ);
    });

    // Verify Blender GLB assets exist and are non-empty
    const shellGlb = path.join(process.cwd(), 'public', 'assets', 'spatial', 'glb', 'kinetiq-architectural-shell.glb');
    expect(fs.existsSync(shellGlb)).toBe(true);
    expect(fs.statSync(shellGlb).size).toBeGreaterThan(20_000);
  });
});
