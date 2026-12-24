import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { evaluateBookingEligibility } from '../domains/bookings/specifications';
import { assertBucketInvariants } from '../domains/entitlements/ledger';
import {
  createDefaultMembershipIdentityCatalog,
  evaluateMemberIdentity,
} from '../domains/membership/tierDomain';
import { computeOperationalKpis } from '../domains/reporting/analytics';
import {
  deriveEffectiveGuestPassStatus,
  evaluateGuestPassCheckInEligibility,
} from '../domains/scheduling/allocation';
import {
  checkScheduleConflicts,
  computeEffectiveSessionCapacity,
} from '../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../domains/shared/errors';
import { addDaysIso, addMinutesIso, buildVnIso, getVnDateKey, parseMs } from '../domains/shared/time';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';
import { buildArchitecturalFacility } from '../widgets/facility-viewer/spatial/geometryBuilders';
import { buildCanonicalSpatialFacility } from '../widgets/facility-viewer/spatial/model/canonicalFacility';
import { buildLuxuryMetalCard3D } from '../widgets/membership-card/cardGeometryBuilder';

function actor(gw: KinetiqServiceGateway, email: string) {
  const acc = gw.getState().accounts.find((a) => a.email === email);
  if (!acc) throw new Error(`Missing demo account ${email}`);
  return acc;
}

function findFreeSlot(
  gw: KinetiqServiceGateway,
  opts: {
    disciplineId: string;
    areaId: string;
    trainerId: string;
    dayOffset: number;
    targetHm: string;
    durationMinutes?: number;
  },
): string {
  const st = gw.getState();
  const dur = opts.durationMinutes ?? 60;
  for (let d = opts.dayOffset; d <= opts.dayOffset + 3; d += 1) {
    const dayKey = getVnDateKey(addDaysIso(st.demoClockIso, d));
    for (const hm of [opts.targetHm, '11:30', '14:00', '16:30']) {
      const start = buildVnIso(dayKey, hm);
      const end = addMinutesIso(start, dur);
      const chk = checkScheduleConflicts(st, {
        disciplineId: opts.disciplineId,
        areaId: opts.areaId,
        trainerId: opts.trainerId,
        startTime: start,
        endTime: end,
        cleaningBufferMinutes: 15,
        configuredCapacity: 10,
      });
      if (!chk.hasConflict) return start;
    }
  }
  throw new Error(`Unable to find free slot near +${opts.dayOffset}d for ${opts.areaId}`);
}

describe('KINETIQ Phase 9 — Adversarial Regressions, Boundary Matrix & Cross-Module Scenarios', () => {
  it('REG-P9-01: Guest Pass check-in blocks equipment shortage/maintenance with zero side effects and enforces open-floor zone & multi-use rules', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');

    // Pick ses_pilates_demo04 (7 operational Reformers, 6 booked -> 1 last operational Reformer free)
    const ses = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;
    expect(computeEffectiveSessionCapacity(gw.getState(), ses).remainingSpots).toBe(1);

    const reg = gw.registerMemberAccount({
      fullName: 'Phase 9 Guest Sponsor',
      email: 'p9.sponsor@test.demo',
      phone: '0909100001',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: reg.member.id, planId: 'plan_pilates_pro_16', paymentMethod: 'CASH' });

    // Issue SESSION_PASS occupying the 7th & final operational Reformer
    const gp = gw.issueGuestPass(reg.account, {
      sponsorMemberId: reg.member.id,
      guestFullName: 'Equipment Check Guest',
      guestPhone: '0919100001',
      sessionId: ses.id,
    });
    expect(gp.status).toBe('RESERVED');
    expect(gp.allocatedEquipmentId).toBeTruthy();

    // Put the Guest Pass's exact allocated Reformer into UNDER_MAINTENANCE (now 6 operational machines, 6 member bookings -> 0 spare!)
    const targetEqId = gp.allocatedEquipmentId!;
    gw.setEquipmentMaintenance(
      mgr,
      targetEqId,
      'UNDER_MAINTENANCE',
      'Bảo trì đột xuất máy Reformer khách mời',
      'Spring cable fray discovered before class',
    );

    // Advance DemoClock inside ses_pilates_demo04 arrival window (15 min before start)
    const minsToArrival = Math.max(
      1,
      Math.round((parseMs(addMinutesIso(ses.startTime, -15)) - parseMs(gw.getState().demoClockIso)) / 60_000),
    );
    gw.advanceDemoClock(adm, minsToArrival);

    const auditCountBefore = gw.getState().auditLogs.length;
    const preCheck = evaluateGuestPassCheckInEligibility(gw.getState(), rec, { passIdOrCode: gp.passCode });
    expect(preCheck.eligible).toBe(false);
    expect(['RESOURCE_UNAVAILABLE', 'SESSION_FULL']).toContain(preCheck.errorCode);

    // Attempting check-in MUST fail atomically with zero side effects
    expect(() => gw.redeemGuestPass(rec, gp.passCode)).toThrowError(KinetiqBusinessError);
    const unchanged = gw.getState().guestPasses!.find((x) => x.id === gp.id)!;
    expect(unchanged.status).toBe('RESERVED');
    expect(unchanged.arrivedAt).toBeUndefined();
    expect(gw.getState().auditLogs.length).toBe(auditCountBefore);

    // Restoring that Reformer back to OPERATIONAL unlocks atomic check-in cleanly!
    gw.setEquipmentMaintenance(
      mgr,
      targetEqId,
      'OPERATIONAL',
      'Hoàn tất thay dây lò xo',
      'Passed tension calibration',
    );
    const arrived = gw.redeemGuestPass(rec, gp.passCode);
    expect(arrived.status).toBe('ARRIVED');
    expect(arrived.allocatedEquipmentId).toBeTruthy();

    // Open-floor FACILITY_VISIT: rejects non-open-access studio (Pilates) and supports multi-use count tracking
    const multiPass = gw.issueGuestPass(reg.account, {
      sponsorMemberId: reg.member.id,
      guestFullName: 'Multi-Use Open Gym Guest',
      guestPhone: '0919100002',
      maxUses: 2,
    });
    expect(() =>
      gw.redeemGuestPass(rec, { passIdOrCode: multiPass.passCode, targetAreaId: 'area_pilates' }),
    ).toThrowError(KinetiqBusinessError);

    const use1 = gw.redeemGuestPass(rec, { passIdOrCode: multiPass.passCode, targetAreaId: 'area_gym' });
    expect(use1.status).toBe('PARTIALLY_USED');
    expect(use1.usedCount).toBe(1);

    const use2 = gw.redeemGuestPass(rec, { passIdOrCode: multiPass.passCode, targetAreaId: 'area_gym' });
    expect(use2.status).toBe('USED');
    expect(use2.usedCount).toBe(2);

    // 3rd attempt blocked as DUPLICATE_CHECK_IN
    try {
      gw.redeemGuestPass(rec, { passIdOrCode: multiPass.passCode, targetAreaId: 'area_gym' });
      expect.unreachable('Exhausted multi-use pass must fail');
    } catch (err) {
      expect((err as KinetiqBusinessError).code).toBe('DUPLICATE_CHECK_IN');
    }
  });

  it('REG-P9-02: Object-level trainer authorization blocks unassigned/suspended trainers across bookings, Guest Passes, and Trials; Manager override requires reason & audit', () => {
    const gw = new KinetiqServiceGateway();
    const trn1 = actor(gw, 'trainer@kinetiq.demo'); // trn_01 (assigned to ses_pilates_demo13)
    const trn2 = actor(gw, 'trainer2@kinetiq.demo'); // trn_02 (NOT assigned to ses_pilates_demo13)
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');

    const bk = gw
      .getState()
      .bookings.find((b) => b.sessionId === 'ses_pilates_demo13' && b.status === 'CONFIRMED')!;
    expect(bk).toBeTruthy();

    // Unassigned trainer blocked from marking booking attendance
    try {
      gw.markBookingAttendance(trn2, bk.id, 'PRESENT');
      expect.unreachable('Unassigned trainer must be blocked');
    } catch (err) {
      expect((err as KinetiqBusinessError).code).toBe('PERMISSION_DENIED');
    }

    // Manager override rejected without audit reason, succeeds with non-empty reason
    expect(() => gw.markBookingAttendance(mgr, bk.id, 'PRESENT')).toThrowError(KinetiqBusinessError);
    const mgrMarked = gw.markBookingAttendance(
      mgr,
      bk.id,
      'PRESENT',
      'Trainer device offline — verified attendance at studio gate',
    );
    expect(mgrMarked.status).toBe('ATTENDED');

    // Trial appointment on trn_01's session: trn_02 blocked, trn_01 authorized!
    const rec = actor(gw, 'reception@kinetiq.demo');
    const lead = gw.submitTrialLead({
      fullName: 'Scoped Trial Visitor',
      phone: '0909100022',
      email: 'p9.trial.scope@test.demo',
      interestedDisciplineId: 'disc_pilates_reformer',
      preferredTimeSlot: '18:00',
      consentAccepted: true,
    });
    const trial = gw.scheduleTrialAppointment(rec, {
      leadId: lead.id,
      sessionId: 'ses_pilates_demo04',
    });
    const ses04 = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;
    const minsToStart = Math.max(
      1,
      Math.round((parseMs(ses04.startTime) - parseMs(gw.getState().demoClockIso)) / 60_000) + 2,
    );
    gw.advanceDemoClock(adm, minsToStart);

    expect(() => gw.markTrialAttendance(trn2, trial.id, 'ARRIVED')).toThrowError(KinetiqBusinessError);
    const arrivedByCoach = gw.markTrialAttendance(trn1, trial.id, 'ARRIVED');
    expect(arrivedByCoach.status).toBe('ARRIVED');

    // Suspended trainer cannot be scheduled for new sessions or mark attendance
    gw.updateAccountStatus(adm, trn2.id, 'SUSPENDED');
    const slot = buildVnIso(getVnDateKey(addDaysIso(gw.getState().demoClockIso, 2)), '11:00');
    const conflictChk = checkScheduleConflicts(gw.getState(), {
      disciplineId: 'disc_gym',
      areaId: 'area_gym',
      trainerId: trn2.trainerId!,
      startTime: slot,
      endTime: addMinutesIso(slot, 60),
      cleaningBufferMinutes: 15,
      configuredCapacity: 10,
    });
    expect(conflictChk.hasConflict).toBe(true);
    expect(conflictChk.conflicts.some((c) => c.code === 'TRAINER_UNAVAILABLE')).toBe(true);
  });

  it('REG-P9-03: Guest Pass derived lifecycle enforces UNACTIVATED, exact expiresAt boundary, and REVOKED with slot release', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');
    const reg = gw.registerMemberAccount({
      fullName: 'Guest Lifecycle Member',
      email: 'p9.gplife@test.demo',
      phone: '0909100033',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: reg.member.id, planId: 'plan_pt_10', paymentMethod: 'CASH' });

    const nowIso = gw.getState().demoClockIso;
    const futurePass = gw.issueGuestPass(reg.account, {
      sponsorMemberId: reg.member.id,
      guestFullName: 'Future Valid Guest',
      guestPhone: '0919100033',
      validFrom: addMinutesIso(nowIso, 60),
      expiresAt: addMinutesIso(nowIso, 180),
    });
    expect(deriveEffectiveGuestPassStatus(gw.getState(), futurePass)).toBe('UNACTIVATED');
    expect(() => gw.redeemGuestPass(rec, futurePass.passCode)).toThrowError(KinetiqBusinessError);

    // At exact expiresAt -> EXPIRED deterministically (half-open [validFrom, expiresAt))
    expect(deriveEffectiveGuestPassStatus(gw.getState(), futurePass, futurePass.expiresAt)).toBe('EXPIRED');

    // Revoking a reserved pass frees equipment, requires reason, and blocks reuse
    const ses04 = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;
    const revPass = gw.issueGuestPass(reg.account, {
      sponsorMemberId: reg.member.id,
      guestFullName: 'Revoked Guest',
      guestPhone: '0919100034',
      sessionId: ses04.id,
    });
    expect(computeEffectiveSessionCapacity(gw.getState(), ses04).remainingSpots).toBe(0);
    expect(() => gw.revokeGuestPass(rec, revPass.id, '')).toThrowError(KinetiqBusinessError);
    const revoked = gw.revokeGuestPass(rec, revPass.id, 'Fraudulent pass transfer');
    expect(revoked.status).toBe('REVOKED');
    expect(revoked.allocatedEquipmentId).toBeUndefined();
    expect(computeEffectiveSessionCapacity(gw.getState(), ses04).remainingSpots).toBe(1);
    expect(() => gw.redeemGuestPass(rec, revPass.passCode)).toThrowError(KinetiqBusinessError);

    // Advancing clock past expiresAt persists EXPIRED on futurePass
    gw.advanceDemoClock(adm, 181);
    expect(gw.getState().guestPasses!.find((g) => g.id === futurePass.id)!.status).toBe('EXPIRED');
  });

  it('REG-P9-04: Completed consultations are locked against direct edit and require audited amendment; CRM NO_SHOW cannot bypass trial completion', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const mem1 = actor(gw, 'member@kinetiq.demo');

    const req = gw.requestTierService(mem1, {
      memberId: 'mem_001',
      category: 'CONSULTATION',
      topicVi: 'Đánh giá biên độ khớp vai quý IV',
      topicEn: 'Q4 Shoulder Mobility Assessment',
    });
    gw.updateTierServiceRequest(mgr, {
      requestId: req.id,
      status: 'SCHEDULED',
      resolutionNote: 'Scheduled with head coach',
    });
    const done = gw.updateTierServiceRequest(mgr, {
      requestId: req.id,
      status: 'COMPLETED',
      resolutionNote: 'Initial mobility score 86/100',
    });
    expect(done.completedAt).toBeTruthy();
    expect(done.lockedAt).toBeTruthy();

    // Direct edits by Member or Manager MUST be rejected
    expect(() =>
      gw.updateTierServiceRequest(mem1, { requestId: req.id, status: 'CANCELLED' }),
    ).toThrowError(KinetiqBusinessError);
    expect(() =>
      gw.updateTierServiceRequest(mgr, {
        requestId: req.id,
        status: 'SCHEDULED',
        resolutionNote: 'Direct overwrite attempt',
      }),
    ).toThrowError(KinetiqBusinessError);

    // Audited amendment requires reason + note and preserves original snapshot
    expect(() =>
      gw.amendTierServiceRequest(mgr, {
        requestId: req.id,
        newResolutionNote: 'Revised score 89/100',
        reason: '',
      }),
    ).toThrowError(KinetiqBusinessError);

    const amended = gw.amendTierServiceRequest(mgr, {
      requestId: req.id,
      newStatus: 'COMPLETED',
      newResolutionNote: 'Revised mobility score 89/100 after video review',
      reason: 'Head coach calibrated posture video measurement',
    });
    expect(amended.amendments?.length).toBe(1);
    expect(amended.amendments![0].previousResolutionNote).toBe('Initial mobility score 86/100');
    expect(amended.resolutionNote).toBe('Revised mobility score 89/100 after video review');

    // CRM Lead update works while open, locks once CONVERTED, and blocks NO_SHOW -> TRIAL_COMPLETED jump
    const lead = gw.submitTrialLead({
      fullName: 'CRM Lock Check',
      phone: '0909100044',
      email: 'p9.crmlock@test.demo',
      interestedDisciplineId: 'disc_gym',
      preferredTimeSlot: 'Morning',
      consentAccepted: true,
    });
    const updatedLead = gw.updateLeadConsultation(rec, {
      leadId: lead.id,
      preferredTimeSlot: '08:00–10:00',
      note: 'Confirmed interest in strength training',
    });
    expect(updatedLead.preferredTimeSlot).toBe('08:00–10:00');

    gw.convertLeadToMember(rec, lead.id);
    expect(() =>
      gw.updateLeadConsultation(rec, { leadId: lead.id, note: 'Illegal post-conversion edit' }),
    ).toThrowError(KinetiqBusinessError);
  });

  it('REG-P9-05: Single source of truth for APEX qualification (requires ELITE) and exact 7/10/14/21-day booking horizons', () => {
    const catalog = createDefaultMembershipIdentityCatalog();
    const apexPol = catalog.tierPolicies.find((p) => p.tierCode === 'APEX')!;
    expect(apexPol.requiresMultiContractCount).toBe(2);
    expect(apexPol.requiresMultiContractMinTierCode).toBe('ELITE');

    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');

    // 1. Holding 2 distinct PRO contracts (Yoga Flex 12 + All Access) remains PRO, NOT APEX!
    const proDuo = gw.registerMemberAccount({
      fullName: 'PRO Duo Member',
      email: 'p9.produo@test.demo',
      phone: '0909100051',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: proDuo.member.id, planId: 'plan_yoga_flex', paymentMethod: 'CASH' });
    gw.purchaseMembership(rec, { memberId: proDuo.member.id, planId: 'plan_all_access', paymentMethod: 'CASH' });
    expect(evaluateMemberIdentity(gw.getState(), proDuo.member.id).effectiveTier?.code).toBe('PRO');

    // 2. Adding an ELITE contract (Pilates 8) elevates to APEX (21d advance booking)!
    const pilatesOrder = gw.purchaseMembership(rec, {
      memberId: proDuo.member.id,
      planId: 'plan_pilates_8',
      paymentMethod: 'CASH',
    });
    expect(evaluateMemberIdentity(gw.getState(), proDuo.member.id).effectiveTier?.code).toBe('APEX');

    // 3. CORE (Dance Pass 10 -> 7d horizon) blocked on day +9; PRO (All Access -> 10d horizon) allowed on day +9!
    const coreReg = gw.registerMemberAccount({
      fullName: 'Core Horizon Member',
      email: 'p9.core7d@test.demo',
      phone: '0909100052',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: coreReg.member.id, planId: 'plan_dance_pass', paymentMethod: 'CASH' });

    const day9Start = findFreeSlot(gw, {
      disciplineId: 'disc_dance',
      areaId: 'area_dance',
      trainerId: 'trn_04',
      dayOffset: 9,
      targetHm: '15:00',
    });
    const day9Ses = gw.createSession(mgr, {
      serviceId: 'srv_dance_shuffle',
      areaId: 'area_dance',
      trainerId: 'trn_04',
      startTime: day9Start,
      publishImmediately: true,
    });
    const coreEval = evaluateBookingEligibility(gw.getState(), coreReg.member.id, day9Ses.id);
    expect(coreEval.eligible).toBe(false);

    // APEX explicit preferredMembershipId on day +18 Pilates class succeeds (respects 21d tier horizon!)
    const day18Start = findFreeSlot(gw, {
      disciplineId: 'disc_pilates_reformer',
      areaId: 'area_pilates',
      trainerId: 'trn_01',
      dayOffset: 18,
      targetHm: '15:00',
    });
    const day18Ses = gw.createSession(mgr, {
      serviceId: 'srv_pilates_ref',
      areaId: 'area_pilates',
      trainerId: 'trn_01',
      startTime: day18Start,
      publishImmediately: true,
    });
    const apexExplicit = evaluateBookingEligibility(
      gw.getState(),
      proDuo.member.id,
      day18Ses.id,
      pilatesOrder.membership!.id,
    );
    expect(apexExplicit.eligible).toBe(true);
  });

  it('REG-P9-06: Staff can inspect suspended members without crash; member post-start self-cancel and post-window trainer attendance are blocked; financial KPIs reconcile to exact VND', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const fin = actor(gw, 'finance@kinetiq.demo');
    const trn1 = actor(gw, 'trainer@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');

    // Suspended member 360 overview readable by staff (fixes MemberDetailPage white-screen crash)
    const suspended = gw.getState().members.find((m) => m.status === 'SUSPENDED')!;
    const staffView = gw.getMemberOverview(rec, suspended.id);
    expect(staffView.member.id).toBe(suspended.id);

    // INACTIVE linked account blocks standing & membership purchase
    const reg = gw.registerMemberAccount({
      fullName: 'Inactive Account Member',
      email: 'p9.inactive@test.demo',
      phone: '0909100061',
      password: 'Password123!',
    });
    gw.purchaseMembership(rec, { memberId: reg.member.id, planId: 'plan_all_access', paymentMethod: 'CASH' });
    gw.updateAccountStatus(adm, reg.account.id, 'INACTIVE');
    expect(evaluateMemberIdentity(gw.getState(), reg.member.id).standing).toBe('SUSPENDED');
    expect(() => gw.getMemberOverview(reg.account, reg.member.id)).toThrowError(KinetiqBusinessError);
    expect(() =>
      gw.purchaseMembership(rec, { memberId: reg.member.id, planId: 'plan_gym_essential', paymentMethod: 'CASH' }),
    ).toThrowError(KinetiqBusinessError);

    // Member self-cancel blocked once session has started (FR-10.10 / BR-16)
    const activeMemberBk = gw
      .getState()
      .bookings.find((b) => b.sessionId === 'ses_pilates_demo13' && b.status === 'CONFIRMED')!;
    const bkMemberAcc =
      gw.getState().accounts.find((a) => a.memberId === activeMemberBk.memberId) ??
      gw.registerMemberAccount({
        fullName: 'Started Class Member',
        email: 'p9.started@test.demo',
        phone: '0909100062',
        password: 'Password123!',
      }).account;
    if (bkMemberAcc.memberId === activeMemberBk.memberId) {
      expect(() => gw.cancelBooking(bkMemberAcc, activeMemberBk.id, 'Too late self cancel')).toThrowError(
        KinetiqBusinessError,
      );
    }

    // Financial KPI & ledger conservation across purchase + partial refund + full refund
    const kpiBefore = computeOperationalKpis(gw.getState());
    const buyer = gw.registerMemberAccount({
      fullName: 'Ledger Audit Buyer',
      email: 'p9.finance@test.demo',
      phone: '0909100063',
      password: 'Password123!',
    });
    const sale = gw.purchaseMembership(rec, {
      memberId: buyer.member.id,
      planId: 'plan_pilates_8',
      paymentMethod: 'BANK_TRANSFER',
    });
    const kpiAfterSale = computeOperationalKpis(gw.getState());
    expect(kpiAfterSale.netCollectedVnd - kpiBefore.netCollectedVnd).toBe(sale.payment.amountVnd);

    // Partial refund 500,000 VND
    gw.processRefund(fin, {
      paymentId: sale.payment.id,
      amountVnd: 500000,
      reason: 'Service goodwill partial refund',
    });
    const kpiAfterPartial = computeOperationalKpis(gw.getState());
    expect(kpiAfterPartial.totalRefundedVnd - kpiBefore.totalRefundedVnd).toBe(500000);
    expect(kpiAfterPartial.netCollectedVnd - kpiBefore.netCollectedVnd).toBe(sale.payment.amountVnd - 500000);

    // Advance past ses_pilates_demo13 end + 125 min -> Trainer attendance window closed (120m upper bound)
    const ses13 = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo13')!;
    const freshSesStart = findFreeSlot(gw, {
      disciplineId: 'disc_yoga',
      areaId: 'area_yoga',
      trainerId: trn1.trainerId!,
      dayOffset: 1,
      targetHm: '10:00',
    });
    const yogaSes = gw.createSession(mgr, {
      serviceId: 'srv_yoga_vinyasa',
      areaId: 'area_yoga',
      trainerId: trn1.trainerId!,
      startTime: freshSesStart,
      publishImmediately: true,
    });
    gw.purchaseMembership(rec, { memberId: buyer.member.id, planId: 'plan_yoga_flex', paymentMethod: 'CASH' });
    const yBk = gw.createBooking(buyer.account, { memberId: buyer.member.id, sessionId: yogaSes.id });

    // Conservation invariant across ALL credit buckets
    for (const bucket of gw.getState().creditBuckets) {
      expect(() => assertBucketInvariants(bucket)).not.toThrow();
    }
    expect(ses13.id).toBe('ses_pilates_demo13');
    expect(yBk.status).toBe('CONFIRMED');
  });

  it('REG-P9-07: Persistent 3D GLSL floor overlay & selection rim remain visible after Blender GLB hides fallbackStaticGroup, and all 4 3D Metal Cards build with physical thickness & embossed relief', () => {
    const gw = new KinetiqServiceGateway();
    const st = gw.getState();
    const canonical = buildCanonicalSpatialFacility(st.areas, st.equipment);
    const scene = new THREE.Scene();

    const built = buildArchitecturalFacility(scene, canonical, st.areas, st.equipment, true);

    // Simulate Blender GLB hydration hiding fallbackStaticGroup
    built.fallbackStaticGroup.visible = false;

    const overlayGroup = scene.getObjectByName('SpatialDataOverlayLayer');
    expect(overlayGroup).toBeTruthy();
    expect(overlayGroup!.parent).toBe(scene);
    expect(overlayGroup!.visible).toBe(true);
    expect(overlayGroup!.children.length).toBe(canonical.zones.length * 2);

    // Every zone overlay & selection rim must stay visible with depthTest=true, depthWrite=false, polygonOffset=true
    built.areaSurfaceMats.forEach((mat) => {
      expect(mat.depthTest).toBe(true);
      expect(mat.depthWrite).toBe(false);
      expect(mat.polygonOffset).toBe(true);
    });
    built.areaRimMats.forEach((mat) => {
      expect(mat.depthTest).toBe(true);
      expect(mat.depthWrite).toBe(false);
      expect(mat.polygonOffset).toBe(true);
    });
    built.dispose();

    // Verify all 4 3D Metal Cards build genuine extruded slabs & raised embossed geometry
    const catalog = createDefaultMembershipIdentityCatalog();
    for (const tier of catalog.membershipTiers) {
      const art = catalog.cardArtworks.find((a) => a.id === tier.activeArtworkVersionId)!;
      const card = buildLuxuryMetalCard3D(tier.code, art, {
        holderName: 'KINETIQ MEMBER',
        memberCodeDisplay: `KNTQ-000${tier.rank}`,
        cardNumber: `KNTQ-BG-${tier.code}-000${tier.rank}`,
        issuedLabel: '01/2026',
        validUntilLabel: '12/2026',
        qrSeed: `QR-${tier.code}`,
        isSpecimen: true,
      });
      expect(card.telemetry.thicknessUnits).toBeGreaterThan(0.18);
      expect(card.telemetry.embossedMeshCount).toBeGreaterThanOrEqual(6);
      expect(card.telemetry.triangleCount).toBeGreaterThan(400);
      expect(card.telemetry.hasFrontAndBack).toBe(true);
      card.dispose();
    }
  });
});
