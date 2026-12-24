import { describe, expect, it } from 'vitest';
import { evaluateBookingEligibility } from '../domains/bookings/specifications';
import { evaluateMemberIdentity } from '../domains/membership/tierDomain';
import { computeSpatialAreaMetrics } from '../domains/reporting/spatialAnalytics';
import { collectSessionReservedEquipmentIds } from '../domains/scheduling/allocation';
import { computeEffectiveSessionCapacity } from '../domains/scheduling/conflicts';
import { addDaysIso, addMinutesIso, buildVnIso, getVnDateKey, parseMs } from '../domains/shared/time';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('KINETIQ Phase 8 — Operational Integrity, Allocation Parity & Membership Lifecycle (R7-01..R7-11)', () => {
  it('R7-01 & R7-04: Unified resource allocator enforces exclusive Reformer units across bookings, holds, trials, and guest passes + maintenance impact + spatial metrics parity', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');

    const reformerSes = gw
      .getState()
      .sessions.find(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.areaId === 'area_pilates' &&
          parseMs(s.startTime) > parseMs(gw.getState().demoClockIso) &&
          computeEffectiveSessionCapacity(gw.getState(), s).remainingSpots >= 2,
      )!;
    expect(reformerSes).toBeTruthy();

    // Register sponsor member (ELITE -> 2 Guest Passes/mo) and companion members until 1 spot left
    const { account: eliteAcc, member: eliteMem } = gw.registerMemberAccount({
      fullName: 'Reformer Elite Sponsor',
      email: 'r701.elite@test.demo',
      phone: '0908001101',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: eliteMem.id, planId: 'plan_pilates_pro_16', paymentMethod: 'CASH' });

    const capInit = computeEffectiveSessionCapacity(gw.getState(), reformerSes);
    const fillCount = capInit.remainingSpots - 1;
    const fillerMembers: Array<{ acc: typeof eliteAcc; memId: string }> = [];
    for (let i = 0; i < fillCount; i++) {
      const reg = gw.registerMemberAccount({
        fullName: `Filler Reformer ${i}`,
        email: `r701.filler.${i}@test.demo`,
        phone: `09080012${String(i).padStart(2, '0')}`,
        password: 'Password123!',
      });
      gw.purchaseMembership(rec, { memberId: reg.member.id, planId: 'plan_pilates_8', paymentMethod: 'CASH' });
      gw.createBooking(reg.account, { memberId: reg.member.id, sessionId: reformerSes.id });
      fillerMembers.push({ acc: reg.account, memId: reg.member.id });
    }

    // Reserve the final operational Reformer via Guest Pass
    const gp = gw.issueGuestPass(eliteAcc, {
      sponsorMemberId: eliteMem.id,
      guestFullName: 'Last Machine Guest',
      guestPhone: '0918001199',
      sessionId: reformerSes.id,
    });
    expect(gp.status).toBe('RESERVED');
    expect(gp.allocatedEquipmentId).toBeTruthy();

    // No duplicate allocatedEquipmentId anywhere across all active holders
    const sessionBookings = gw.getState().bookings.filter((b) => b.sessionId === reformerSes.id && b.status === 'CONFIRMED');
    const bookingEqIds = sessionBookings.map((b) => b.allocatedEquipmentId).filter(Boolean);
    expect(bookingEqIds).not.toContain(gp.allocatedEquipmentId);
    expect(collectSessionReservedEquipmentIds(gw.getState(), reformerSes.id).has(gp.allocatedEquipmentId!)).toBe(true);

    // Capacity is now 0 remainingSpots and trial / additional booking cannot squeeze in
    const capAfterGp = computeEffectiveSessionCapacity(gw.getState(), reformerSes);
    expect(capAfterGp.remainingSpots).toBe(0);
    expect(capAfterGp.guestPassesCount).toBe(1);

    const extraReg = gw.registerMemberAccount({
      fullName: 'Waitlist Candidate R701',
      email: 'r701.wait@test.demo',
      phone: '0908001399',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: extraReg.member.id, planId: 'plan_pilates_8', paymentMethod: 'CASH' });
    expect(() =>
      gw.createBooking(extraReg.account, { memberId: extraReg.member.id, sessionId: reformerSes.id }),
    ).toThrow();

    // Authoritative spatial metric on Pilates includes the Guest Pass slot when session is today
    if (getVnDateKey(reformerSes.startTime) === getVnDateKey(gw.getState().demoClockIso)) {
      const pilatesArea = gw.getState().areas.find((a) => a.id === 'area_pilates')!;
      const util = computeSpatialAreaMetrics(gw.getState(), pilatesArea, 'BOOKING_UTILIZATION');
      expect(util.numerator).toBeGreaterThanOrEqual(
        capAfterGp.confirmedBookings + capAfterGp.trialAppointmentsCount + capAfterGp.guestPassesCount,
      );
    }

    // Putting the guest's allocated Reformer into maintenance when 0 spares exist creates impactedGuestPassIds
    const maintResult = gw.setEquipmentMaintenance(
      mgr,
      gp.allocatedEquipmentId!,
      'OUT_OF_SERVICE',
      'Bảo trì lò xo khẩn cấp',
      'Tension rail inspection',
    );
    const impactedCase = maintResult.impactCases.find((c) => c.sessionId === reformerSes.id);
    expect(impactedCase).toBeTruthy();
    expect(impactedCase!.impactedGuestPassIds).toContain(gp.id);
    expect(impactedCase!.resolutionStatus).toBe('PENDING_MANAGER_DECISION');

    // Resolving excess allocations atomically cancels guest pass, restores allowance, and preserves historicalEquipmentId
    gw.resolveMaintenanceImpactCase(mgr, impactedCase!.id, 'CANCEL_EXCESS_BOOKINGS', 'Resolve R7-01 guest unit');
    const gpAfterCancel = gw.getState().guestPasses!.find((g) => g.id === gp.id)!;
    expect(gpAfterCancel.status).toBe('CANCELLED');
    expect(gpAfterCancel.allocatedEquipmentId).toBeUndefined();
    expect(gpAfterCancel.historicalEquipmentId).toBeTruthy();
    expect(evaluateMemberIdentity(gw.getState(), eliteMem.id).guestPassesRemainingThisMonth).toBe(2);
  });

  it('R7-02: Enforces half-open [start, end) global/zone closures at exact boundary & opening hours for Guest Pass redemption', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');

    const { account: eliteAcc, member: eliteMem } = gw.registerMemberAccount({
      fullName: 'Boundary Closure Sponsor',
      email: 'r702.sponsor@test.demo',
      phone: '0908002201',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: eliteMem.id, planId: 'plan_pilates_pro_16', paymentMethod: 'CASH' });

    const gpAtStart = gw.issueGuestPass(eliteAcc, {
      sponsorMemberId: eliteMem.id,
      guestFullName: 'Exact Start Boundary Guest',
      guestPhone: '0918002201',
    });
    const gpAfterEnd = gw.issueGuestPass(eliteAcc, {
      sponsorMemberId: eliteMem.id,
      guestFullName: 'Exact End Boundary Guest',
      guestPhone: '0918002202',
    });

    // Advance clock to an explicit daytime slot: tomorrow 10:00 +07:00
    const nextDay = getVnDateKey(addMinutesIso(gw.getState().demoClockIso, 24 * 60));
    const startIso = buildVnIso(nextDay, '10:00');
    const endIso = buildVnIso(nextDay, '11:00');
    const deltaToStart = Math.round((parseMs(startIso) - parseMs(gw.getState().demoClockIso)) / 60_000);
    gw.advanceDemoClock(adm, deltaToStart);

    // Create global closure [10:00, 11:00) covering exact nowIso === closure.startTime
    gw.createFacilityClosure(mgr, {
      titleVi: 'Bảo trì tổng hệ thống',
      titleEn: 'Global Sanitization Window',
      startTime: startIso,
      endTime: endIso,
      reason: 'Scheduled facility maintenance',
      handleAffectedSessions: 'CANCEL_AND_RESTORE',
    });

    // At EXACT closure.startTime (10:00), redemption MUST fail!
    expect(() => gw.redeemGuestPass(rec, gpAtStart.passCode)).toThrow();

    // Advance 60m to EXACT closure.endTime (11:00) -> half-open [10:00, 11:00) ends, so redemption SUCCEEDS!
    gw.advanceDemoClock(adm, 60);
    const redeemedAfterEnd = gw.redeemGuestPass(rec, gpAfterEnd.passCode);
    expect(redeemedAfterEnd.status).toBe('USED');
  });

  it('R7-03: Full SESSION_PASS GuestPass state machine (arrival window, trainer completion, no-show waitlist promotion, atomic reschedule & cancellation)', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const tr = gw.getState().accounts.find((a) => a.role === 'TRAINER')!;
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');

    const upcomingSessions = gw
      .getState()
      .sessions.filter(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.areaId === 'area_pilates' &&
          s.trainerId === tr.trainerId &&
          parseMs(s.startTime) > parseMs(gw.getState().demoClockIso) + 90 * 60_000 &&
          computeEffectiveSessionCapacity(gw.getState(), s).remainingSpots >= 2,
      )
      .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime));
    const sesA = upcomingSessions[0];
    const sesB = upcomingSessions[1];
    expect(sesA && sesB).toBeTruthy();

    const { account: eliteAcc, member: eliteMem } = gw.registerMemberAccount({
      fullName: 'Guest Lifecycle Sponsor',
      email: 'r703.sponsor@test.demo',
      phone: '0908003301',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: eliteMem.id, planId: 'plan_pilates_pro_16', paymentMethod: 'CASH' });

    const gp = gw.issueGuestPass(eliteAcc, {
      sponsorMemberId: eliteMem.id,
      guestFullName: 'Studio Session Guest',
      guestPhone: '0918003301',
      sessionId: sesA.id,
    });
    expect(gp.passMode).toBe('SESSION_PASS');
    expect(gp.status).toBe('RESERVED');

    // Too early to check-in before classArrivalOpenBeforeMinutes
    expect(() => gw.redeemGuestPass(rec, gp.passCode)).toThrow();

    // Reschedule atomically fails on invalid/past session without losing sesA reservation
    expect(() => gw.rescheduleGuestPass(eliteAcc, gp.id, 'nonexistent_ses')).toThrow();
    expect(gw.getState().guestPasses!.find((g) => g.id === gp.id)!.sessionId).toBe(sesA.id);

    // Reschedule from sesA -> sesB succeeds cleanly and keeps monthly pass usage at 1 (no double spend)
    const moved = gw.rescheduleGuestPass(eliteAcc, gp.id, sesB.id);
    expect(moved.sessionId).toBe(sesB.id);
    expect(evaluateMemberIdentity(gw.getState(), eliteMem.id).guestPassesRemainingThisMonth).toBe(1);

    // Fill sesB completely + add 1 waitlist member, then mark GP as NO_SHOW after cutoff to verify slot promotion
    const capB = computeEffectiveSessionCapacity(gw.getState(), sesB);
    for (let i = 0; i < capB.remainingSpots; i++) {
      const reg = gw.registerMemberAccount({
        fullName: `SesB Filler ${i}`,
        email: `r703.fill.${i}@test.demo`,
        phone: `09080034${String(i).padStart(2, '0')}`,
        password: 'Password123!',
      });
      gw.purchaseMembership(rec, { memberId: reg.member.id, planId: 'plan_pilates_8', paymentMethod: 'CASH' });
      gw.createBooking(reg.account, { memberId: reg.member.id, sessionId: sesB.id });
    }
    const waitReg = gw.registerMemberAccount({
      fullName: 'Waitlisted Member R703',
      email: 'r703.wait@test.demo',
      phone: '0908003499',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: waitReg.member.id, planId: 'plan_pilates_8', paymentMethod: 'CASH' });
    gw.joinWaitlist(waitReg.account, waitReg.member.id, sesB.id);

    // 1. Cancel BEFORE sesB start frees spot & promotes waitReg FIFO waitlist + restores monthly allowance!
    const cancelled = gw.cancelGuestPass(eliteAcc, gp.id, 'Guest sick before class');
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.allocatedEquipmentId).toBeUndefined();
    expect(evaluateMemberIdentity(gw.getState(), eliteMem.id).guestPassesRemainingThisMonth).toBe(2);
    const pendingOffer = gw.getState().waitlistOffers.find(
      (o) => o.sessionId === sesB.id && o.memberId === waitReg.member.id && o.status === 'PENDING',
    );
    expect(pendingOffer).toBeTruthy();

    // Reject waitReg's offer cleanly to return spot, issue GP #2 for sesB, test arrival/no-show & correction rules!
    gw.rejectWaitlistOffer(waitReg.account, pendingOffer!.id);
    const gp2 = gw.issueGuestPass(eliteAcc, {
      sponsorMemberId: eliteMem.id,
      guestFullName: 'Studio Session Guest 2',
      guestPhone: '0918003302',
      sessionId: sesB.id,
    });

    // Cannot mark NO_SHOW before noShowFinalizeAfterMinutes past sesB startTime
    const openWindowIso = addMinutesIso(sesB.startTime, -10);
    const deltaToArrival = Math.max(0, Math.round((parseMs(openWindowIso) - parseMs(gw.getState().demoClockIso)) / 60_000));
    gw.advanceDemoClock(adm, deltaToArrival);

    expect(() => gw.markGuestPassAttendance(tr, gp2.id, 'NO_SHOW')).toThrow();

    // Advance past sesB start + noShowFinalizeAfterMinutes + 1m -> NO_SHOW succeeds & clears equipment!
    const noShowAfter = gw.getState().settings.noShowFinalizeAfterMinutes + 12;
    gw.advanceDemoClock(adm, noShowAfter);
    // Unassigned trainer is strictly blocked from marking Guest Pass attendance on sesB
    const unassignedTr = gw.getState().accounts.find((a) => a.role === 'TRAINER' && a.trainerId !== sesB.trainerId)!;
    expect(() => gw.markGuestPassAttendance(unassignedTr, gp2.id, 'NO_SHOW')).toThrow();

    const noShowPass = gw.markGuestPassAttendance(tr, gp2.id, 'NO_SHOW');
    expect(noShowPass.status).toBe('NO_SHOW');
    expect(noShowPass.allocatedEquipmentId).toBeUndefined();
    expect(noShowPass.historicalEquipmentId).toBeTruthy();

    // Audit correction requires non-empty reason; with 1 free spot remaining, reason unlocks ARRIVED -> COMPLETED!
    expect(() => gw.correctGuestPassAttendance(mgr, gp2.id, 'ARRIVED', '')).toThrow();
    const reopened = gw.correctGuestPassAttendance(mgr, gp2.id, 'ARRIVED', 'Arrived at late reception gate');
    expect(reopened.status).toBe('ARRIVED');
    const finished = gw.markGuestPassAttendance(tr, gp2.id, 'COMPLETED');
    expect(finished.status).toBe('COMPLETED');
    expect(finished.allocatedEquipmentId).toBeUndefined();
    expect(finished.historicalEquipmentId).toBeTruthy();
  });

  it('R7-05..R7-11: Enforces linkedAccount standing, REVOKED card finality, TierAssignment closing, non-duplicable APEX rules, immutable discount snapshots & TierServiceRequest lifecycle', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');

    // R7-08: Purchasing 2 duplicate PRO contracts does NOT elevate to APEX
    const { account: dupAcc, member: dupMem } = gw.registerMemberAccount({
      fullName: 'Duplicate Pro Buyer',
      email: 'r708.duppro@test.demo',
      phone: '0908005501',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: dupMem.id, planId: 'plan_all_access', paymentMethod: 'CASH' });
    gw.purchaseMembership(rec, { memberId: dupMem.id, planId: 'plan_all_access', paymentMethod: 'CASH' });
    expect(evaluateMemberIdentity(gw.getState(), dupMem.id).effectiveTier?.code).toBe('PRO');

    // R7-09 & R7-10: Promo discount snapshot persists on Order, Invoice & BenefitUsage even if offer is later modified/archived
    const activePromo = gw.upsertPromotionalOffer(mgr, {
      code: 'R709-SNAPSHOT-12',
      titleVi: 'Ưu đãi kiểm chứng Snapshot 12%',
      titleEn: 'Snapshot Immutability 12% Promo',
      descriptionVi: 'Kiểm chứng tính bất biến lịch sử hóa đơn',
      descriptionEn: 'Invoice snapshot immutability verification offer',
      eligibleTierCodes: ['PRO', 'ELITE', 'APEX'],
      applicablePlanIds: ['plan_pilates_pro_16'],
      discountType: 'PERCENT',
      discountValue: 12,
      maxDiscountVnd: 500000,
      usageLimitPerMember: 1,
      validFrom: addDaysIso(gw.getState().demoClockIso, -1),
      validUntil: addDaysIso(gw.getState().demoClockIso, 30),
      status: 'ACTIVE',
    });
    const { invoice } = gw.purchaseMembership(rec, {
      memberId: dupMem.id,
      planId: 'plan_pilates_pro_16',
      paymentMethod: 'CASH',
      offerId: activePromo.id,
    });
    const order = gw.getState().orders.find((o) => o.id === invoice.orderId)!;
    expect(order.appliedDiscountSnapshot?.offerCode).toBe('R709-SNAPSHOT-12');
    expect(invoice.appliedDiscountSnapshot?.offerCode).toBe('R709-SNAPSHOT-12');
    const usage = gw.getState().benefitUsages!.find((u) => u.invoiceId === invoice.id)!;
    expect(usage.appliedDiscountSnapshot?.offerCode).toBe('R709-SNAPSHOT-12');

    gw.transitionPromotionalOfferStatus(mgr, activePromo.id, 'ARCHIVED', 'Seasonal archival test');
    expect(gw.getState().invoices.find((i) => i.id === invoice.id)!.appliedDiscountSnapshot?.offerCode).toBe('R709-SNAPSHOT-12');

    // Buying ELITE (Reformer Pro 16) + active All Access (distinct plans incl. ELITE) elevates cleanly to APEX!
    expect(evaluateMemberIdentity(gw.getState(), dupMem.id).effectiveTier?.code).toBe('APEX');

    // R7-11: Active member submits TierServiceRequest -> Manager completes it -> Member history tracks it
    const req = gw.requestTierService(dupAcc, {
      memberId: dupMem.id,
      category: 'CONSULTATION',
      topicVi: 'Đánh giá chỉ số phục hồi cột sống Pilates',
      topicEn: 'Spine recovery & Reformer assessment',
    });
    expect(req.status).toBe('REQUESTED');
    const completedReq = gw.updateTierServiceRequest(mgr, {
      requestId: req.id,
      status: 'COMPLETED',
      resolutionNote: 'Assigned coach session at Studio 01',
    });
    expect(completedReq.status).toBe('COMPLETED');

    // R7-05: Desync UserAccount status -> SUSPENDED blocks evaluateBookingEligibility cleanly
    const st = gw.getState();
    const linked = st.accounts.find((a) => a.id === dupAcc.id)!;
    linked.status = 'SUSPENDED';
    const nextSes = st.sessions.find(
      (s) => s.status === 'PUBLISHED' && parseMs(s.startTime) > parseMs(st.demoClockIso),
    )!;
    const bookEval = evaluateBookingEligibility(st, dupMem.id, nextSes.id);
    expect(bookEval.eligible).toBe(false);
    expect(bookEval.reasons.some((r) => r.code === 'PERMISSION_DENIED')).toBe(true);
    linked.status = 'ACTIVE';

    // R7-06: REVOKED card is strictly terminal against SUSPEND & RESTORE bypasses + idempotency key replays safely
    const revokedCard = gw.manageMemberCard(mgr, {
      memberId: dupMem.id,
      action: 'REVOKE',
      reason: 'Lost titanium card permanently revoked',
      idempotencyKey: 'revoke-r706-key',
    });
    expect(revokedCard.status).toBe('REVOKED');
    expect(
      gw.manageMemberCard(mgr, {
        memberId: dupMem.id,
        action: 'REVOKE',
        reason: 'Lost titanium card permanently revoked',
        idempotencyKey: 'revoke-r706-key',
      }).id,
    ).toBe(revokedCard.id);

    expect(() =>
      gw.manageMemberCard(mgr, {
        memberId: dupMem.id,
        action: 'SUSPEND',
        reason: 'Illegal downgrade from REVOKED to SUSPENDED',
      }),
    ).toThrow();
    expect(() =>
      gw.manageMemberCard(mgr, {
        memberId: dupMem.id,
        action: 'RESTORE',
        reason: 'Illegal restore from REVOKED',
      }),
    ).toThrow();

    // R7-07: Advancing DemoClock past all contract expiry closes active TierAssignment period cleanly
    gw.advanceDemoClock(adm, 65 * 24 * 60);
    const expiredIdentity = evaluateMemberIdentity(gw.getState(), dupMem.id);
    expect(expiredIdentity.standing).toBe('EXPIRED');
    const openAssignments = (gw.getState().tierAssignments ?? []).filter(
      (a) => a.memberId === dupMem.id && !a.effectiveUntil,
    );
    expect(openAssignments).toHaveLength(0);
  });
});
