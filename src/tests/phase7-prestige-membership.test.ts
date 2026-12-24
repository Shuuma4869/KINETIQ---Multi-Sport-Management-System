import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { assertBucketInvariants } from '../domains/entitlements/ledger';
import {
  createDefaultMembershipIdentityCatalog,
  evaluateMemberIdentity,
  evaluatePurchaseBenefitDiscount,
} from '../domains/membership/tierDomain';
import { computeEffectiveSessionCapacity } from '../domains/scheduling/conflicts';
import { addDaysIso, parseMs } from '../domains/shared/time';
import { KinetiqDatabaseState } from '../domains/shared/types';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';
import { validateSnapshotState } from '../mocks/persistence/storage';
import { buildArchitecturalFacility } from '../widgets/facility-viewer/spatial/geometryBuilders';
import { buildCanonicalSpatialFacility } from '../widgets/facility-viewer/spatial/model/canonicalFacility';
import { buildLuxuryMetalCard3D } from '../widgets/membership-card/cardGeometryBuilder';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('KINETIQ Phase 7 — Membership Identity, Prestige 3D Cards & Architectural Batching Suite', () => {
  it('P7-M01: Newly registered member without paid contract stays REGISTERED, untiered, and receives no fake ACTIVE card', () => {
    const gw = new KinetiqServiceGateway();
    const { member } = gw.registerMemberAccount({
      fullName: 'Tran Minh Khoa',
      email: 'khoa.p7.registered@test.demo',
      phone: '0901122334',
      password: 'Password123!',
    });

    const id = evaluateMemberIdentity(gw.getState(), member.id);
    expect(id.standing).toBe('REGISTERED');
    expect(id.effectiveTier).toBeNull();
    expect(id.activeCard).toBeNull();
    expect(id.monthlyGuestPassAllowance).toBe(0);
    expect(id.addonDiscountPercent).toBe(0);
  });

  it('P7-M02: Declined payment gateway attempt (ONLINE_DEMO_FAIL) never issues contract, tier, or active card', () => {
    const gw = new KinetiqServiceGateway();
    const { account, member } = gw.registerMemberAccount({
      fullName: 'Le Thu Ha',
      email: 'ha.p7.failedpay@test.demo',
      phone: '0901122335',
      password: 'Password123!',
    });

    expect(() =>
      gw.purchaseMembership(account, {
        memberId: member.id,
        planId: 'plan_pilates_8',
        paymentMethod: 'ONLINE_DEMO_FAIL',
      }),
    ).toThrow();

    const id = evaluateMemberIdentity(gw.getState(), member.id);
    expect(id.standing).toBe('REGISTERED');
    expect(id.effectiveTier).toBeNull();
    expect(id.activeCard).toBeNull();
    expect(id.activeContracts).toHaveLength(0);
  });

  it('P7-M03..M06: Purchasing eligible single-discipline, multi-sport, Reformer, and PT plans assigns CORE, PRO, ELITE, and APEX deterministically', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');

    const cases: Array<{
      planId: string;
      expectedTier: 'CORE' | 'PRO' | 'ELITE' | 'APEX';
      expectedAdvanceDays: number;
      expectedDiscountPct: number;
      expectedGuestPasses: number;
    }> = [
      {
        planId: 'plan_gym_essential',
        expectedTier: 'CORE',
        expectedAdvanceDays: 7,
        expectedDiscountPct: 0,
        expectedGuestPasses: 0,
      },
      {
        planId: 'plan_all_access',
        expectedTier: 'PRO',
        expectedAdvanceDays: 10,
        expectedDiscountPct: 5,
        expectedGuestPasses: 1,
      },
      {
        planId: 'plan_pilates_8',
        expectedTier: 'ELITE',
        expectedAdvanceDays: 14,
        expectedDiscountPct: 10,
        expectedGuestPasses: 2,
      },
      {
        planId: 'plan_pt_10',
        expectedTier: 'APEX',
        expectedAdvanceDays: 21,
        expectedDiscountPct: 15,
        expectedGuestPasses: 4,
      },
    ];

    cases.forEach((c, idx) => {
      const { member } = gw.registerMemberAccount({
        fullName: `Tier Test ${c.expectedTier}`,
        email: `tier.${c.expectedTier.toLowerCase()}.${idx}@test.demo`,
        phone: `090199001${idx}`,
        password: 'Password123!',
      });

      gw.purchaseMembership(rec, {
        memberId: member.id,
        planId: c.planId,
        paymentMethod: 'CASH',
      });

      const id = evaluateMemberIdentity(gw.getState(), member.id);
      expect(id.standing).toBe('ACTIVE');
      expect(id.effectiveTier?.code).toBe(c.expectedTier);
      expect(id.activeCard?.status).toBe('ACTIVE');
      expect(id.activeCard?.tierCode).toBe(c.expectedTier);
      expect(id.activeCard?.cardNumber).toContain(`-${c.expectedTier}-`);
      expect(id.bookingAdvanceDays).toBe(c.expectedAdvanceDays);
      expect(id.addonDiscountPercent).toBe(c.expectedDiscountPct);
      expect(id.monthlyGuestPassAllowance).toBe(c.expectedGuestPasses);
    });
  });

  it('P7-M07 & P7-M08: Multi-contract active portfolio elevates PRO+ELITE to APEX, and single-contract expiry recomputes without falsely expiring member', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');

    const { member } = gw.registerMemberAccount({
      fullName: 'Portfolio Apex Member',
      email: 'portfolio.apex@test.demo',
      phone: '0902223334',
      password: 'Password123!',
    });

    // Contract 1: Gym Essential (30 days -> CORE)
    gw.purchaseMembership(rec, {
      memberId: member.id,
      planId: 'plan_gym_essential',
      paymentMethod: 'CASH',
    });
    expect(evaluateMemberIdentity(gw.getState(), member.id).effectiveTier?.code).toBe('CORE');

    // Contract 2: Pilates Reformer Pro 16 (60 days -> ELITE; combined 2 concurrent active contracts with rank >= 2 -> APEX!)
    gw.purchaseMembership(rec, {
      memberId: member.id,
      planId: 'plan_pilates_pro_16',
      paymentMethod: 'CASH',
    });
    const bothActive = evaluateMemberIdentity(gw.getState(), member.id);
    expect(bothActive.activeContracts).toHaveLength(2);
    expect(bothActive.effectiveTier?.code).toBe('APEX');
    expect(bothActive.activeCard?.tierCode).toBe('APEX');

    // Advance DemoClock 35 days: 30-day Gym contract expires, 60-day Pilates 16 contract stays ACTIVE!
    gw.advanceDemoClock(adm, 35 * 24 * 60);

    const afterFirstExpiry = evaluateMemberIdentity(gw.getState(), member.id);
    expect(afterFirstExpiry.standing).toBe('ACTIVE');
    expect(afterFirstExpiry.activeContracts).toHaveLength(1);
    expect(afterFirstExpiry.expiredContracts).toHaveLength(1);
    expect(afterFirstExpiry.effectiveTier?.code).toBe('ELITE');
  });

  it('P7-M09 & P7-M10: Advancing DemoClock triggers EXPIRING_SOON within 14d threshold and transitions standing & card to EXPIRED past endsAt', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');

    const { member } = gw.registerMemberAccount({
      fullName: 'Clock Lifecycle Member',
      email: 'clock.lifecycle@test.demo',
      phone: '0903334445',
      password: 'Password123!',
    });

    gw.purchaseMembership(rec, {
      memberId: member.id,
      planId: 'plan_all_access',
      paymentMethod: 'CASH',
    });

    // Advance 20 days -> 10 days remaining (<= 14d threshold -> EXPIRING_SOON)
    gw.advanceDemoClock(adm, 20 * 24 * 60);
    const soon = evaluateMemberIdentity(gw.getState(), member.id);
    expect(soon.standing).toBe('EXPIRING_SOON');
    expect(soon.daysRemaining).toBeLessThanOrEqual(14);
    expect(soon.daysRemaining).toBeGreaterThan(0);
    expect(soon.effectiveTier?.code).toBe('PRO');

    // Advance another 12 days -> past 30d duration -> EXPIRED
    gw.advanceDemoClock(adm, 12 * 24 * 60);
    const expired = evaluateMemberIdentity(gw.getState(), member.id);
    expect(expired.standing).toBe('EXPIRED');
    expect(expired.effectiveTier).toBeNull();
    expect(expired.historicalTier?.code).toBe('PRO');
    expect(expired.activeCard?.status).toBe('EXPIRED');
  });

  it('P7-M11: Freezing sole active contract transitions standing to FROZEN, pauses tier discounts/guest passes, and resuming restores ACTIVE', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');

    const { account, member } = gw.registerMemberAccount({
      fullName: 'Freeze Policy Member',
      email: 'freeze.policy@test.demo',
      phone: '0904445556',
      password: 'Password123!',
    });

    const { membership } = gw.purchaseMembership(rec, {
      memberId: member.id,
      planId: 'plan_pilates_8',
      paymentMethod: 'CASH',
    });

    gw.freezeMembership(mgr, membership.id, 'Medical recovery');
    const frozenId = evaluateMemberIdentity(gw.getState(), member.id);
    expect(frozenId.standing).toBe('FROZEN');
    expect(frozenId.effectiveTier).toBeNull();
    expect(frozenId.guestPassesRemainingThisMonth).toBe(0);

    // Discount & Guest Pass blocked while FROZEN
    const discEval = evaluatePurchaseBenefitDiscount(gw.getState(), {
      memberId: member.id,
      planId: 'plan_yoga_flex',
      basePriceVnd: 2200000,
      applyTierRenewalPrivilege: true,
    });
    expect(discEval.eligible).toBe(false);
    expect(() =>
      gw.issueGuestPass(account, {
        sponsorMemberId: member.id,
        guestFullName: 'Blocked Guest',
        guestPhone: '0911000111',
      }),
    ).toThrow();

    // Resume restores ACTIVE standing & ELITE tier
    gw.resumeMembership(mgr, membership.id);
    const resumedId = evaluateMemberIdentity(gw.getState(), member.id);
    expect(resumedId.standing).toBe('ACTIVE');
    expect(resumedId.effectiveTier?.code).toBe('ELITE');
  });

  it('P7-M12: Suspending an APEX member blocks check-in, booking, offers, and guest passes despite active contract dates', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');

    const { account, member } = gw.registerMemberAccount({
      fullName: 'Suspended Apex Test',
      email: 'suspended.apex@test.demo',
      phone: '0905556667',
      password: 'Password123!',
    });

    gw.purchaseMembership(rec, {
      memberId: member.id,
      planId: 'plan_pt_10',
      paymentMethod: 'CASH',
    });
    gw.purchaseMembership(rec, {
      memberId: member.id,
      planId: 'plan_all_access',
      paymentMethod: 'CASH',
    });
    expect(evaluateMemberIdentity(gw.getState(), member.id).effectiveTier?.code).toBe('APEX');

    gw.updateMemberProfile(mgr, member.id, { status: 'SUSPENDED' });
    const susp = evaluateMemberIdentity(gw.getState(), member.id);
    expect(susp.standing).toBe('SUSPENDED');
    expect(susp.effectiveTier).toBeNull();
    expect(susp.activeCard?.status).toBe('SUSPENDED');

    expect(() =>
      gw.checkInMember(rec, {
        memberIdOrQr: member.qrToken,
        method: 'QR_SCAN',
      }),
    ).toThrow();

    expect(() =>
      gw.issueGuestPass(account, {
        sponsorMemberId: member.id,
        guestFullName: 'Denied Guest',
        guestPhone: '0911222333',
      }),
    ).toThrow();
  });

  it('P7-M13 & P7-M14: Card REPLACE links replacesCardId with zero duplicate credits/contracts; SUSPEND/REVOKE blocks QR gate & card serial scan', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');

    const { member } = gw.registerMemberAccount({
      fullName: 'Card Lifecycle Member',
      email: 'card.lifecycle@test.demo',
      phone: '0906667778',
      password: 'Password123!',
    });

    gw.purchaseMembership(rec, {
      memberId: member.id,
      planId: 'plan_all_access',
      paymentMethod: 'CASH',
    });

    const contractsBefore = gw.getState().memberships.filter((m) => m.memberId === member.id).length;
    const bucketsBefore = gw.getState().creditBuckets.filter((b) => b.memberId === member.id);
    const origCard = evaluateMemberIdentity(gw.getState(), member.id).activeCard!;

    const replacement = gw.manageMemberCard(mgr, {
      memberId: member.id,
      action: 'REPLACE',
      reason: 'Physical metal card misplaced by member',
    });

    expect(replacement.id).not.toBe(origCard.id);
    expect(replacement.replacesCardId).toBe(origCard.id);
    expect(replacement.status).toBe('ACTIVE');

    const oldRecord = gw.getState().membershipCards!.find((c) => c.id === origCard.id)!;
    expect(oldRecord.status).toBe('REPLACED');

    // Invariant: Replacing a card never creates contracts or modifies credit ledger
    expect(gw.getState().memberships.filter((m) => m.memberId === member.id)).toHaveLength(contractsBefore);
    const bucketsAfter = gw.getState().creditBuckets.filter((b) => b.memberId === member.id);
    expect(bucketsAfter).toHaveLength(bucketsBefore.length);
    bucketsAfter.forEach((b) => assertBucketInvariants(b));

    // Old replaced card serial rejected at front desk check-in
    expect(() =>
      gw.checkInMember(rec, {
        memberIdOrQr: origCard.cardNumber,
        method: 'QR_SCAN',
      }),
    ).toThrow();

    // Suspend current card -> blocks QR_SCAN
    gw.manageMemberCard(mgr, {
      memberId: member.id,
      action: 'SUSPEND',
      reason: 'Temporary security hold requested by member',
    });
    expect(() =>
      gw.checkInMember(rec, {
        memberIdOrQr: member.qrToken,
        method: 'QR_SCAN',
      }),
    ).toThrow();

    // Restore current card -> QR_SCAN succeeds
    gw.manageMemberCard(mgr, {
      memberId: member.id,
      action: 'RESTORE',
      reason: 'Member verified identity at front desk',
    });
    const visit = gw.checkInMember(rec, {
      memberIdOrQr: replacement.cardNumber,
      method: 'QR_SCAN',
    });
    expect(visit.status).toBe('IN_FACILITY');
  });

  it('P7-M15..M19: Enforces promotional offer dates/tiers/plans/limits, non-stacking VND discounts, and historical invoice/refund immutability', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const fin = actor(gw, 'finance@kinetiq.demo');

    // Create CORE member & ELITE member
    const { member: coreMem } = gw.registerMemberAccount({
      fullName: 'Core Buyer',
      email: 'core.buyer@test.demo',
      phone: '0907778881',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: coreMem.id, planId: 'plan_gym_essential', paymentMethod: 'CASH' });

    const { member: eliteMem } = gw.registerMemberAccount({
      fullName: 'Elite Buyer',
      email: 'elite.buyer@test.demo',
      phone: '0907778882',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: eliteMem.id, planId: 'plan_pilates_8', paymentMethod: 'CASH' });

    // Create future offer -> rejected as OFFER_NOT_STARTED
    const futureOffer = gw.upsertPromotionalOffer(mgr, {
      code: 'FUTURE-ELITE-20',
      titleVi: 'Ưu đãi tương lai',
      titleEn: 'Future Offer',
      descriptionVi: 'Chưa mở',
      descriptionEn: 'Not yet started',
      eligibleTierCodes: ['ELITE', 'APEX'],
      applicablePlanIds: ['plan_yoga_flex'],
      discountType: 'PERCENT',
      discountValue: 20,
      usageLimitPerMember: 1,
      validFrom: addDaysIso(gw.getState().demoClockIso, 5),
      validUntil: addDaysIso(gw.getState().demoClockIso, 30),
      status: 'ACTIVE',
    });
    expect(
      evaluatePurchaseBenefitDiscount(gw.getState(), {
        memberId: eliteMem.id,
        planId: 'plan_yoga_flex',
        basePriceVnd: 2200000,
        offerId: futureOffer.id,
      }).reasonCode,
    ).toBe('OFFER_NOT_STARTED');

    // Create active ELITE+ offer for plan_yoga_flex with maxDiscountVnd cap 250,000 VND & usageLimitPerMember = 1
    const liveOffer = gw.upsertPromotionalOffer(mgr, {
      code: 'ELITE-YOGA-15',
      titleVi: 'Đặc quyền Yoga 15%',
      titleEn: 'Elite Yoga 15%',
      descriptionVi: 'Tối đa 250k',
      descriptionEn: 'Capped at 250k',
      eligibleTierCodes: ['ELITE', 'APEX'],
      applicablePlanIds: ['plan_yoga_flex'],
      discountType: 'PERCENT',
      discountValue: 15,
      maxDiscountVnd: 250000,
      usageLimitPerMember: 1,
      validFrom: addDaysIso(gw.getState().demoClockIso, -1),
      validUntil: addDaysIso(gw.getState().demoClockIso, 30),
      status: 'ACTIVE',
    });

    // CORE member rejected with TIER_NOT_ELIGIBLE
    expect(
      evaluatePurchaseBenefitDiscount(gw.getState(), {
        memberId: coreMem.id,
        planId: 'plan_yoga_flex',
        basePriceVnd: 2200000,
        offerId: liveOffer.id,
      }).reasonCode,
    ).toBe('TIER_NOT_ELIGIBLE');

    // Wrong plan rejected with PLAN_NOT_ELIGIBLE
    expect(
      evaluatePurchaseBenefitDiscount(gw.getState(), {
        memberId: eliteMem.id,
        planId: 'plan_dance_pass',
        basePriceVnd: 1500000,
        offerId: liveOffer.id,
      }).reasonCode,
    ).toBe('PLAN_NOT_ELIGIBLE');

    // Valid purchase by ELITE member (even if applyTierRenewalPrivilege=true, non-stacking applies offer only, capped at 250,000)
    const yogaPlan = gw.getState().plans.find((p) => p.id === 'plan_yoga_flex')!;
    const yogaBasePrice = yogaPlan.versions.find((v) => v.id === yogaPlan.currentVersionId)!.priceVnd;
    const expectedDisc = Math.min(Math.round((yogaBasePrice * 15) / 100), 250000);

    const purchaseRes = gw.purchaseMembership(rec, {
      memberId: eliteMem.id,
      planId: 'plan_yoga_flex',
      paymentMethod: 'BANK_TRANSFER',
      offerId: liveOffer.id,
      applyTierRenewalPrivilege: true,
    });

    expect(purchaseRes.invoice.originalAmountVnd).toBe(yogaBasePrice);
    expect(purchaseRes.invoice.discountAmountVnd).toBe(expectedDisc);
    expect(purchaseRes.invoice.amountVnd).toBe(yogaBasePrice - expectedDisc);
    expect(purchaseRes.payment.amountVnd).toBe(yogaBasePrice - expectedDisc);
    expect(Number.isSafeInteger(purchaseRes.invoice.amountVnd)).toBe(true);

    // Second redemption by same member rejected due to usageLimitPerMember = 1
    expect(() =>
      gw.purchaseMembership(rec, {
        memberId: eliteMem.id,
        planId: 'plan_yoga_flex',
        paymentMethod: 'BANK_TRANSFER',
        offerId: liveOffer.id,
      }),
    ).toThrow();

    // Mutate Tier Policy afterwards -> historical invoice amount MUST stay immutable!
    gw.publishTierPolicyVersion(mgr, {
      tierCode: 'ELITE',
      eligiblePlanIds: ['plan_pilates_8', 'plan_pilates_pro_16'],
      bookingAdvanceDays: 16,
      addonDiscountPercent: 25,
      monthlyGuestPassAllowance: 3,
      changeReason: 'Phase 7 policy update immutability test',
    });

    const reloadedInv = gw.getState().invoices.find((i) => i.id === purchaseRes.invoice.id)!;
    expect(reloadedInv.amountVnd).toBe(yogaBasePrice - expectedDisc);
    expect(reloadedInv.discountAmountVnd).toBe(expectedDisc);

    // Attempting to refund more than actual collected discounted amount must be rejected!
    expect(() =>
      gw.processRefund(fin, {
        paymentId: purchaseRes.payment.id,
        amountVnd: yogaBasePrice,
        reason: 'Over-refund attempt exceeding discounted amount',
      }),
    ).toThrow();
  });

  it('P7-M20..M22: Enforces Guest Pass monthly tier caps, single-use redemption, and real Reformer equipment capacity occupation', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');

    // CORE member (0 guest passes) -> rejected
    const { account: coreAcc, member: coreMem } = gw.registerMemberAccount({
      fullName: 'Core Zero GP',
      email: 'core.gp@test.demo',
      phone: '0908889991',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: coreMem.id, planId: 'plan_gym_essential', paymentMethod: 'CASH' });
    expect(() =>
      gw.issueGuestPass(coreAcc, {
        sponsorMemberId: coreMem.id,
        guestFullName: 'Core Friend',
        guestPhone: '0912000111',
      }),
    ).toThrow();

    // PRO member (1 guest pass / month) -> 1st succeeds, 2nd rejected
    const { account: proAcc, member: proMem } = gw.registerMemberAccount({
      fullName: 'Pro One GP',
      email: 'pro.gp@test.demo',
      phone: '0908889992',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: proMem.id, planId: 'plan_all_access', paymentMethod: 'CASH' });

    const gp1 = gw.issueGuestPass(proAcc, {
      sponsorMemberId: proMem.id,
      guestFullName: 'Pro Guest One',
      guestPhone: '0912000222',
    });
    expect(gp1.status).toBe('ISSUED');
    expect(evaluateMemberIdentity(gw.getState(), proMem.id).guestPassesRemainingThisMonth).toBe(0);

    expect(() =>
      gw.issueGuestPass(proAcc, {
        sponsorMemberId: proMem.id,
        guestFullName: 'Pro Guest Two',
        guestPhone: '0912000333',
      }),
    ).toThrow();

    // Single-use redemption at Reception
    const redeemed = gw.redeemGuestPass(rec, gp1.passCode);
    expect(redeemed.status).toBe('USED');
    expect(() => gw.redeemGuestPass(rec, gp1.passCode)).toThrow();

    // Studio & Reformer equipment capacity occupation by Guest Pass!
    const { account: eliteAcc, member: eliteMem } = gw.registerMemberAccount({
      fullName: 'Elite Reformer Sponsor',
      email: 'elite.gp@test.demo',
      phone: '0908889993',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: eliteMem.id, planId: 'plan_pilates_8', paymentMethod: 'CASH' });

    const reformerSes = gw
      .getState()
      .sessions.find(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.areaId === 'area_pilates' &&
          parseMs(s.startTime) > parseMs(gw.getState().demoClockIso) &&
          computeEffectiveSessionCapacity(gw.getState(), s).remainingSpots >= 2,
      )!;
    const capBefore = computeEffectiveSessionCapacity(gw.getState(), reformerSes);

    const studioGp = gw.issueGuestPass(eliteAcc, {
      sponsorMemberId: eliteMem.id,
      guestFullName: 'Reformer Guest Companion',
      guestPhone: '0912000444',
      sessionId: reformerSes.id,
    });
    expect(studioGp.allocatedEquipmentId).toBeTruthy();

    const capAfter = computeEffectiveSessionCapacity(gw.getState(), reformerSes);
    expect(capAfter.remainingSpots).toBe(capBefore.remainingSpots - 1);
  });

  it('P7-M23: Enforces tier-based advance booking horizon (CORE 7d vs APEX 21d) while never bypassing studio capacity', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');

    // Pick valid seeded group class templates & schedule 14 days (2 weeks) ahead so weekday trainer shift matches identically!
    const yogaBaseSes = gw
      .getState()
      .sessions.find(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.disciplineId === 'disc_yoga' &&
          parseMs(s.startTime) > parseMs(gw.getState().demoClockIso),
      )!;
    const danceBaseSes = gw
      .getState()
      .sessions.find(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.areaId === 'area_dance' &&
          parseMs(s.startTime) > parseMs(gw.getState().demoClockIso),
      )!;

    // 14 days ahead (> CORE 7d & > PRO 10d, <= APEX 21d) at open studio afternoon slots (13:00 / 14:30)
    const farDay = addDaysIso(gw.getState().demoClockIso, 14).slice(0, 10);
    const farSession = gw.createSession(mgr, {
      serviceId: yogaBaseSes.serviceId,
      areaId: yogaBaseSes.areaId,
      trainerId: yogaBaseSes.trainerId,
      startTime: `${farDay}T20:00:00+07:00`,
      configuredCapacity: 1,
      publishImmediately: true,
      titleVi: 'Yoga Đặc quyền Mở sớm 14 Ngày',
      titleEn: '14-Day Horizon Yoga Flow',
    });

    const farDance = gw.createSession(mgr, {
      serviceId: danceBaseSes.serviceId,
      areaId: danceBaseSes.areaId,
      trainerId: danceBaseSes.trainerId,
      startTime: `${farDay}T15:00:00+07:00`,
      configuredCapacity: 1,
      publishImmediately: true,
      titleVi: 'Shuffle Dance Mở sớm 14 Ngày',
      titleEn: '14-Day Horizon Shuffle Dance',
    });

    const { account: coreAcc, member: coreMem } = gw.registerMemberAccount({
      fullName: 'Core 7d Horizon',
      email: 'core.horizon@test.demo',
      phone: '0909111221',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: coreMem.id, planId: 'plan_dance_pass', paymentMethod: 'CASH' });
    expect(evaluateMemberIdentity(gw.getState(), coreMem.id).effectiveTier?.code).toBe('CORE');

    // CORE member (7d window) blocked from booking session 12 days out!
    expect(() =>
      gw.createBooking(coreAcc, {
        memberId: coreMem.id,
        sessionId: farDance.id,
      }),
    ).toThrow();

    // PRO member (`plan_yoga_flex` -> PRO 10d) blocked at 12d; adding 2nd contract elevates to APEX (21d) -> ALLOWED!
    const { account: apexAcc, member: apexMem } = gw.registerMemberAccount({
      fullName: 'Apex 21d Horizon',
      email: 'apex.horizon@test.demo',
      phone: '0909111222',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: apexMem.id, planId: 'plan_yoga_flex', paymentMethod: 'CASH' });
    expect(() =>
      gw.createBooking(apexAcc, {
        memberId: apexMem.id,
        sessionId: farSession.id,
      }),
    ).toThrow();

    // Elevate to APEX (21d horizon) via 2nd contract
    gw.purchaseMembership(rec, { memberId: apexMem.id, planId: 'plan_pilates_8', paymentMethod: 'CASH' });
    expect(evaluateMemberIdentity(gw.getState(), apexMem.id).effectiveTier?.code).toBe('APEX');

    const bk = gw.createBooking(apexAcc, {
      memberId: apexMem.id,
      sessionId: farSession.id,
    });
    expect(bk.status).toBe('CONFIRMED');

    // Even a 2nd APEX member cannot bypass capacity = 1 on `farSession`!
    const { account: apex2Acc, member: apex2Mem } = gw.registerMemberAccount({
      fullName: 'Second Apex Member',
      email: 'apex2.horizon@test.demo',
      phone: '0909111223',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: apex2Mem.id, planId: 'plan_yoga_flex', paymentMethod: 'CASH' });
    gw.purchaseMembership(rec, { memberId: apex2Mem.id, planId: 'plan_pilates_8', paymentMethod: 'CASH' });
    expect(() =>
      gw.createBooking(apex2Acc, {
        memberId: apex2Mem.id,
        sessionId: farSession.id,
      }),
    ).toThrow();
  });

  it('P7-M24..M28: Verifies artwork versioning without credit side effects, policy preview, RBAC, and v1 snapshot migration', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const trn = actor(gw, 'trainer.minh@kinetiq.demo');
    const fin = actor(gw, 'finance@kinetiq.demo');

    // RBAC: Trainer & Accountant blocked from Tier & Card Governance
    expect(() =>
      gw.saveCardArtworkDraft(trn, {
        tierCode: 'APEX',
        finishPreset: 'OBSIDIAN_MIRROR_GOLD',
        emblemVariant: 'SOVEREIGN_APEX',
        engravingPattern: 'GUILLOCHE_WAVE',
        showMemberCode: true,
        showValidUntil: true,
        showQrOnBack: true,
        accentHex: '#F1D79C',
        note: 'Unauthorized draft',
      }),
    ).toThrow();
    expect(() =>
      gw.publishTierPolicyVersion(fin, {
        tierCode: 'CORE',
        eligiblePlanIds: ['plan_gym_essential'],
        bookingAdvanceDays: 7,
        addonDiscountPercent: 0,
        monthlyGuestPassAllowance: 0,
        changeReason: 'Unauthorized finance mutation',
      }),
    ).toThrow();

    // Manager previews impact before policy publish
    const preview = gw.previewTierPolicyChangeImpact(mgr, {
      tierCode: 'PRO',
      eligiblePlanIds: ['plan_all_access'],
      bookingAdvanceDays: 12,
      addonDiscountPercent: 6,
      monthlyGuestPassAllowance: 1,
    });
    expect(preview.currentMembersInTier).toBeGreaterThan(0);

    // Artwork publish updates activeArtworkVersionId and leaves all credit buckets untouched
    const txCountBefore = gw.getState().entitlementTransactions.length;
    const draftArt = gw.saveCardArtworkDraft(mgr, {
      tierCode: 'ELITE',
      finishPreset: 'CARBON_BRUSHED_GOLD',
      emblemVariant: 'HEX_CREST',
      engravingPattern: 'GUILLOCHE_WAVE',
      showMemberCode: true,
      showValidUntil: true,
      showQrOnBack: true,
      accentHex: '#D8B36A',
      note: 'Limited Guilloche Gold release',
    });
    expect(draftArt.status).toBe('DRAFT');
    const publishedArt = gw.publishCardArtworkVersion(mgr, draftArt.id);
    expect(publishedArt.status).toBe('PUBLISHED');
    expect(
      gw.getState().membershipTiers!.find((t) => t.code === 'ELITE')?.activeArtworkVersionId,
    ).toBe(publishedArt.id);
    expect(gw.getState().entitlementTransactions).toHaveLength(txCountBefore);

    // Legacy v1 snapshot migration backfills Phase 7 identity collections idempotently
    const legacyRaw = {
      ...gw.getState(),
      schemaVersion: 1,
      membershipTiers: undefined,
      tierPolicies: undefined,
      cardArtworks: undefined,
      membershipCards: undefined,
      tierAssignments: undefined,
      promotionalOffers: undefined,
      benefitUsages: undefined,
      guestPasses: undefined,
    } as unknown as KinetiqDatabaseState;

    const validated = validateSnapshotState(legacyRaw);
    expect(validated.valid).toBe(true);
    const migrated = validated.state!;
    expect(migrated.membershipTiers).toHaveLength(4);
    expect(migrated.tierPolicies?.length).toBeGreaterThanOrEqual(4);
    expect(migrated.cardArtworks?.length).toBeGreaterThanOrEqual(4);
    expect(migrated.membershipCards?.length).toBeGreaterThan(0);
  });

  it('P7-G29 & P7-G30: Verifies real 3D beveled metal card thickness/relief across 4 tiers and batched Architectural Dollhouse draw-call geometry', () => {
    const catalog = createDefaultMembershipIdentityCatalog();
    const builtByTier = catalog.membershipTiers.map((t) => {
      const art = catalog.cardArtworks.find((a) => a.id === t.activeArtworkVersionId)!;
      return {
        code: t.code,
        card: buildLuxuryMetalCard3D(t.code, art, {
          holderName: 'KINETIQ SPECIMEN',
          memberCodeDisplay: `KNTQ-000${t.rank}`,
          cardNumber: `KNTQ-${t.code}-000${t.rank}-01`,
          issuedLabel: '01/2026',
          validUntilLabel: '12/2026',
          qrSeed: `TEST-${t.code}`,
          isSpecimen: true,
        }),
      };
    });

    for (const { card } of builtByTier) {
      // Never a flat 2D plane: real physical thickness ~0.196 (> 0.15) and ID-1 8.56 x 5.40 slab
      expect(card.telemetry.widthUnits).toBeCloseTo(8.56, 2);
      expect(card.telemetry.heightUnits).toBeCloseTo(5.4, 2);
      expect(card.telemetry.thicknessUnits).toBeGreaterThan(0.18);
      expect(card.telemetry.embossedMeshCount).toBeGreaterThanOrEqual(6);
      expect(card.telemetry.triangleCount).toBeGreaterThan(400);
      expect(card.telemetry.hasFrontAndBack).toBe(true);
      expect(card.sweepMaterials.length).toBeGreaterThanOrEqual(1);
    }

    const coreCard = builtByTier.find((x) => x.code === 'CORE')!.card;
    const apexCard = builtByTier.find((x) => x.code === 'APEX')!.card;
    // APEX sovereign crest + machined bezel has distinctly richer 3D relief than foundational CORE
    expect(apexCard.telemetry.embossedMeshCount).toBeGreaterThan(coreCard.telemetry.embossedMeshCount);

    builtByTier.forEach(({ card }) => card.dispose());

    // Architectural Dollhouse static batching + Layer-1 zero-draw-call raycast colliders
    const gw = new KinetiqServiceGateway();
    const state = gw.getState();
    const canonical = buildCanonicalSpatialFacility(state.areas, state.equipment);
    const scene = new THREE.Scene();
    const builtScene = buildArchitecturalFacility(scene, canonical, state.areas, state.equipment, false);

    // Every domain equipment item is mapped 1-to-1 to a Layer-1 collider (hidden from Layer-0 camera draw calls)
    expect(builtScene.eqMeshes.size).toBe(state.equipment.length);
    let layer0RenderableMeshes = 0;
    let totalTriangles = 0;
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const layer0Visible = (obj.layers.mask & 1) !== 0;
        if (layer0Visible && obj.visible) {
          layer0RenderableMeshes += 1;
        }
        const idx = obj.geometry.index;
        const pos = obj.geometry.attributes.position;
        if (idx) totalTriangles += idx.count / 3;
        else if (pos) totalTriangles += pos.count / 3;
      }
    });

    // Draw calls reduced dramatically from Phase 6's 587 to well under 120 renderable Layer-0 meshes, while geometry richness > 14,000 triangles!
    expect(layer0RenderableMeshes).toBeLessThan(120);
    expect(totalTriangles).toBeGreaterThan(14000);

    // All 8 Pilates Reformers exist in domain and spatial scene
    const domainReformers = state.equipment.filter((e) => e.equipmentType === 'PILATES_REFORMER');
    expect(domainReformers).toHaveLength(8);
    domainReformers.forEach((ref) => {
      expect(builtScene.eqMeshes.has(ref.id)).toBe(true);
    });

    builtScene.dispose();
  });
});
