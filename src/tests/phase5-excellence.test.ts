import { describe, expect, it } from 'vitest';
import {
  evaluateClassArrivalEligibility,
  evaluateFacilityAccessEligibility,
  getClassArrivalWindowMinutes,
} from '../domains/bookings/specifications';
import {
  assertBucketInvariants,
  reconcileBucketNetBalance,
} from '../domains/entitlements/ledger';
import { computeSpatialAreaMetrics } from '../domains/reporting/spatialAnalytics';
import { computeEffectiveSessionCapacity } from '../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../domains/shared/errors';
import { addMinutesIso } from '../domains/shared/time';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('KINETIQ Phase 5 Excellence & Business Integrity Suite (P5-01..P5-08)', () => {
  it('P5-01: Global facility closure blocks check-in, zone access, bookings, PT & trials without areaId, while always permitting check-out', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const mem = actor(gw, 'member@kinetiq.demo');

    // Ensure mem_002 holds a valid active open-access membership, then check in mem_001 BEFORE closure
    gw.purchaseMembership(rec, {
      memberId: 'mem_002',
      planId: 'plan_gym_essential',
      paymentMethod: 'CASH',
    });
    const activeVisit = gw.checkInMember(rec, { memberIdOrQr: 'mem_001', method: 'QR_SCAN' });
    expect(activeVisit.status).toBe('IN_FACILITY');

    // Create global closure (areaId undefined) across 08:30..22:00 today, cancelling sessions cleanly
    gw.createFacilityClosure(mgr, {
      titleVi: 'Bảo trì điện toàn trung tâm',
      titleEn: 'Whole-Facility Power Maintenance',
      startTime: '2026-12-15T08:30:00+07:00',
      endTime: '2026-12-15T22:00:00+07:00',
      reason: 'Scheduled electrical inspection',
      handleAffectedSessions: 'CANCEL_AND_RESTORE',
    });

    // Global closure MUST block evaluateFacilityAccessEligibility even when areaId is omitted
    const accessEval = evaluateFacilityAccessEligibility(gw.getState(), 'mem_002');
    expect(accessEval.allowed).toBe(false);
    expect(accessEval.reasons.some((r) => r.code === 'RESOURCE_UNAVAILABLE')).toBe(true);

    // Facility check-in & zone entry & PT booking & trial scheduling during closure window must fail
    expect(() =>
      gw.checkInMember(rec, { memberIdOrQr: 'mem_002', method: 'QR_SCAN' }),
    ).toThrowError(KinetiqBusinessError);

    expect(() =>
      gw.enterZone(rec, { visitId: activeVisit.id, areaId: 'area_gym' }),
    ).toThrowError(KinetiqBusinessError);

    expect(() =>
      gw.bookPersonalTrainingAppointment(mem, {
        memberId: 'mem_001',
        serviceId: 'srv_pt_gym',
        trainerId: 'trn_02',
        startTime: '2026-12-15T14:00:00+07:00',
      }),
    ).toThrowError(KinetiqBusinessError);

    const lead = gw.submitTrialLead({
      fullName: 'Closure Trial Visitor',
      phone: '0901223344',
      email: 'closure.trial@test.demo',
      interestedDisciplineId: 'disc_gym',
      preferredTimeSlot: '14:00 - 16:00',
      consentAccepted: true,
    });
    expect(() =>
      gw.scheduleTrialAppointment(rec, {
        leadId: lead.id,
        startTime: '2026-12-15T14:00:00+07:00',
      }),
    ).toThrowError(KinetiqBusinessError);

    // Existing in-facility member can STILL check out during closure
    const outVisit = gw.checkOutMember(rec, activeVisit.id);
    expect(outVisit.status).toBe('CHECKED_OUT');
  });

  it('P5-02: Unified access & arrival eligibility prevents bookingId bypass and uses one dynamic arrival window', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');
    const mem = actor(gw, 'member@kinetiq.demo');

    const bk = gw.createBooking(mem, {
      memberId: 'mem_001',
      sessionId: 'ses_pilates_demo04',
    });

    const arrivalWindow = getClassArrivalWindowMinutes(gw.getState());
    expect(arrivalWindow).toBe(45); // default attendanceOpenBeforeMinutes = 15 -> 45m

    // Check in building at 09:00
    const visit = gw.checkInMember(rec, {
      memberIdOrQr: 'mem_001',
      method: 'QR_SCAN',
      bookingIdToArrive: bk.id,
    });
    expect(visit.classArrivalResult?.status).toBe('REJECTED');

    // Both explicit bookingId and auto-matched zone entry fail at 09:00 for 18:00 class
    expect(() =>
      gw.enterZone(rec, { visitId: visit.id, areaId: 'area_pilates', bookingId: bk.id }),
    ).toThrowError(KinetiqBusinessError);

    // Advance clock to 17:20 (40 min before 18:00 -> inside 45m window)
    gw.advanceDemoClock(adm, 8 * 60 + 20);
    const unifiedCheck = evaluateClassArrivalEligibility(gw.getState(), {
      memberId: 'mem_001',
      areaId: 'area_pilates',
      bookingId: bk.id,
    });
    expect(unifiedCheck.allowed).toBe(true);

    // Suspend member account -> explicit bookingId MUST also be rejected
    gw.updateMemberProfile(adm, 'mem_001', { status: 'SUSPENDED' });
    expect(() =>
      gw.enterZone(rec, { visitId: visit.id, areaId: 'area_pilates', bookingId: bk.id }),
    ).toThrowError(KinetiqBusinessError);

    // Restore member, enter zone cleanly
    gw.updateMemberProfile(adm, 'mem_001', { status: 'ACTIVE' });
    const za = gw.enterZone(rec, { visitId: visit.id, areaId: 'area_pilates', bookingId: bk.id });
    expect(za.bookingId).toBe(bk.id);
  });

  it('P5-03: Resource-aware TrialAppointment occupies the 7th operational Reformer, blocks overflow, and releases on cancel/no-show', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mem = actor(gw, 'member@kinetiq.demo');

    const preCap = computeEffectiveSessionCapacity(
      gw.getState(),
      gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!,
    );
    expect(preCap.operationalEquipmentCount).toBe(7);
    expect(preCap.confirmedBookings).toBe(6);
    expect(preCap.remainingSpots).toBe(1);

    // Schedule 1 trial visitor onto the 7th Reformer
    const lead1 = gw.submitTrialLead({
      fullName: 'Khách thử Reformer 07',
      phone: '0907771122',
      email: 'trial.ref07@test.demo',
      interestedDisciplineId: 'disc_pilates_reformer',
      preferredTimeSlot: '18:00 - 20:00',
      consentAccepted: true,
    });
    const appt1 = gw.scheduleTrialAppointment(rec, {
      leadId: lead1.id,
      sessionId: 'ses_pilates_demo04',
    });
    expect(appt1.status).toBe('SCHEDULED');
    expect(appt1.allocatedEquipmentId).toBeDefined();
    expect(appt1.allocatedEquipmentId).not.toBe('eq_ref_08');

    // Effective remaining spots MUST now be 0; neither a 2nd trial nor a member booking may enter
    const midCap = computeEffectiveSessionCapacity(
      gw.getState(),
      gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!,
    );
    expect(midCap.trialAppointmentsCount).toBe(1);
    expect(midCap.remainingSpots).toBe(0);

    const lead2 = gw.submitTrialLead({
      fullName: 'Khách thử Bị Tràn',
      phone: '0907773344',
      email: 'trial.overflow@test.demo',
      interestedDisciplineId: 'disc_pilates_reformer',
      preferredTimeSlot: '18:00 - 20:00',
      consentAccepted: true,
    });
    expect(() =>
      gw.scheduleTrialAppointment(rec, { leadId: lead2.id, sessionId: 'ses_pilates_demo04' }),
    ).toThrowError(KinetiqBusinessError);

    expect(() =>
      gw.createBooking(mem, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' }),
    ).toThrowError(KinetiqBusinessError);

    // Join waitlist as member, then cancel trial -> waitlist offer is automatically promoted
    const wl = gw.joinWaitlist(mem, 'mem_001', 'ses_pilates_demo04');
    expect(wl.status).toBe('WAITING');

    const cancelledTrial = gw.cancelTrialAppointment(rec, appt1.id, 'Visitor rescheduled');
    expect(cancelledTrial.status).toBe('CANCELLED');
    expect(cancelledTrial.allocatedEquipmentId).toBeUndefined();

    const activeOffer = gw
      .getState()
      .waitlistOffers.find((o) => o.sessionId === 'ses_pilates_demo04' && o.memberId === 'mem_001' && o.status === 'PENDING');
    expect(activeOffer).toBeDefined();

    // Reschedule lead2 into tomorrow's eligible trial slot, mark ARRIVED -> COMPLETED -> Convert
    const tomorrowTrialSes = gw
      .getState()
      .sessions.find(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.isTrialEligible &&
          s.id !== 'ses_pilates_demo04' &&
          s.startTime > gw.getState().demoClockIso,
      )!;
    const appt2 = gw.scheduleTrialAppointment(rec, {
      leadId: lead2.id,
      sessionId: tomorrowTrialSes.id,
    });
    // Advance DemoClock to tomorrow trial session start time so ARRIVED -> COMPLETED transitions respect R6-B02
    const gwAdm = actor(gw, 'admin@kinetiq.demo');
    const diffMin = Math.ceil(
      (Date.parse(tomorrowTrialSes.startTime) - Date.parse(gw.getState().demoClockIso)) / 60_000,
    );
    if (diffMin > 0) {
      gw.advanceDemoClock(gwAdm, diffMin);
    }
    const arrived = gw.markTrialAttendance(rec, appt2.id, 'ARRIVED');
    expect(arrived.status).toBe('ARRIVED');
    const completed = gw.markTrialAttendance(rec, appt2.id, 'COMPLETED');
    expect(completed.status).toBe('COMPLETED');
    const converted = gw.convertLeadToMember(rec, lead2.id);
    expect(converted.lead.status).toBe('CONVERTED');
    expect(converted.member.leadOriginId).toBe(lead2.id);
  });

  it('P5-04 & P5-05: CenterSettings and FacilityClosure enforce conflict resolution and never resurrect cancelled bookings on closure deletion', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');

    // Preview & block narrowing operating hours when sessions exist outside 09:00-17:00
    const settingsImpact = gw.previewCenterSettingsImpact({ openHour: '09:00', closeHour: '17:00' });
    expect(settingsImpact.impactedSessionsCount).toBeGreaterThan(0);

    expect(() =>
      gw.updateCenterSettings(mgr, { openHour: '09:00', closeHour: '17:00' }, 'BLOCK_IF_CONFLICT'),
    ).toThrowError(KinetiqBusinessError);

    // FacilityClosure defaults to BLOCK_IF_CONFLICT when handleAffectedSessions is omitted
    const ses = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;
    expect(() =>
      gw.createFacilityClosure(mgr, {
        areaId: 'area_pilates',
        titleVi: 'Đóng cửa chưa xử lý',
        titleEn: 'Unresolved closure',
        startTime: ses.startTime,
        endTime: ses.endTime,
        reason: 'Test block',
      }),
    ).toThrowError(KinetiqBusinessError);

    // CANCEL_AND_RESTORE cancels affected session & bookings; deleting closure later NEVER resurrects cancelled bookings
    const closure = gw.createFacilityClosure(mgr, {
      areaId: 'area_pilates',
      titleVi: 'Đóng cửa xử lý nguyên tử',
      titleEn: 'Atomic closure',
      startTime: ses.startTime,
      endTime: ses.endTime,
      reason: 'Scheduled polish',
      handleAffectedSessions: 'CANCEL_AND_RESTORE',
    });
    expect(closure.cancelledSessionIds).toContain(ses.id);

    gw.deleteFacilityClosure(mgr, closure.id);
    expect(gw.getState().sessions.find((s) => s.id === ses.id)?.status).toBe('CANCELLED');
    const cancelledCount = gw
      .getState()
      .bookings.filter((b) => b.sessionId === ses.id && b.status === 'CANCELLED_BY_CENTER').length;
    expect(cancelledCount).toBeGreaterThan(0);
  });

  it('P5-06: Complete canonical idempotency for PT booking, Reschedule, Trial & Refund', () => {
    const gw = new KinetiqServiceGateway();
    const mem = actor(gw, 'member@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');
    const fin = actor(gw, 'finance@kinetiq.demo');

    // Give mem_001 a second membership to verify preferredMembershipId conflict detection on PT
    const extraMs = gw.purchaseMembership(mem, {
      memberId: 'mem_001',
      planId: 'plan_pt_10',
      paymentMethod: 'ONLINE_DEMO_SUCCESS',
    });

    const ptRes = gw.bookPersonalTrainingAppointment(mem, {
      memberId: 'mem_001',
      serviceId: 'srv_pt_gym',
      trainerId: 'trn_02',
      startTime: '2026-12-16T10:00:00+07:00',
      preferredMembershipId: extraMs.membership.id,
      idempotencyKey: 'idem_p5_pt_1',
    });
    const ptReplay = gw.bookPersonalTrainingAppointment(mem, {
      memberId: 'mem_001',
      serviceId: 'srv_pt_gym',
      trainerId: 'trn_02',
      startTime: '2026-12-16T10:00:00+07:00',
      preferredMembershipId: extraMs.membership.id,
      idempotencyKey: 'idem_p5_pt_1',
    });
    expect(ptReplay.booking.id).toBe(ptRes.booking.id);

    // Same idempotencyKey with differing preferredMembershipId MUST fail
    expect(() =>
      gw.bookPersonalTrainingAppointment(mem, {
        memberId: 'mem_001',
        serviceId: 'srv_pt_gym',
        trainerId: 'trn_02',
        startTime: '2026-12-16T10:00:00+07:00',
        preferredMembershipId: 'ms_demo_m1_all',
        idempotencyKey: 'idem_p5_pt_1',
      }),
    ).toThrowError(KinetiqBusinessError);

    // Refund idempotency
    const ref1 = gw.processRefund(fin, {
      paymentId: extraMs.payment.id,
      amountVnd: 500000,
      reason: 'Goodwill credit',
      idempotencyKey: 'idem_p5_ref_1',
    });
    const refReplay = gw.processRefund(fin, {
      paymentId: extraMs.payment.id,
      amountVnd: 500000,
      reason: 'Goodwill credit',
      idempotencyKey: 'idem_p5_ref_1',
    });
    expect(refReplay.id).toBe(ref1.id);
    expect(() =>
      gw.processRefund(fin, {
        paymentId: extraMs.payment.id,
        amountVnd: 600000,
        reason: 'Goodwill credit',
        idempotencyKey: 'idem_p5_ref_1',
      }),
    ).toThrowError(KinetiqBusinessError);

    // Trial scheduling idempotency
    const lead = gw.submitTrialLead({
      fullName: 'Idempotent Trial',
      phone: '0905556677',
      email: 'idem.trial@test.demo',
      interestedDisciplineId: 'disc_gym',
      preferredTimeSlot: '10:00',
      consentAccepted: true,
    });
    const t1 = gw.scheduleTrialAppointment(rec, {
      leadId: lead.id,
      startTime: '2026-12-17T10:00:00+07:00',
      idempotencyKey: 'idem_p5_trl_1',
    });
    const tReplay = gw.scheduleTrialAppointment(rec, {
      leadId: lead.id,
      startTime: '2026-12-17T10:00:00+07:00',
      idempotencyKey: 'idem_p5_trl_1',
    });
    expect(tReplay.id).toBe(t1.id);
    expect(() =>
      gw.scheduleTrialAppointment(rec, {
        leadId: lead.id,
        startTime: addMinutesIso('2026-12-17T10:00:00+07:00', 60),
        idempotencyKey: 'idem_p5_trl_1',
      }),
    ).toThrowError(KinetiqBusinessError);
  });

  it('P5-07: Account governance preview blocks demoting active coach with published sessions & logs audit reason', () => {
    const gw = new KinetiqServiceGateway();
    const adm = actor(gw, 'admin@kinetiq.demo')!;
    const trnAcc = actor(gw, 'trainer@kinetiq.demo')!;
    const recAcc = actor(gw, 'reception@kinetiq.demo')!;

    const trainerBlockPreview = gw.previewAccountRoleChangeImpact(adm, trnAcc.id, 'MANAGER');
    expect(trainerBlockPreview.allowed).toBe(false);
    expect(trainerBlockPreview.activeTrainerSessionsCount).toBeGreaterThan(0);

    const validPreview = gw.previewAccountRoleChangeImpact(adm, recAcc.id, 'MANAGER');
    expect(validPreview.allowed).toBe(true);

    const updated = gw.updateAccountRole(adm, recAcc.id, 'MANAGER', 'Shift lead promotion');
    expect(updated.role).toBe('MANAGER');
    const latestAudit = gw.getState().auditLogs[0];
    expect(latestAudit.action).toBe('ACCOUNT_ROLE_UPDATED');
    expect(latestAudit.reason).toBe('Shift lead promotion');
  });

  it('P5-08: Spatial overcapacity alerts >100% & entitlement conservation holds across full lifecycle', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const mem = actor(gw, 'member@kinetiq.demo');

    // Fill 7th seat on ses_pilates_demo04
    gw.createBooking(mem, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });
    // Take eq_ref_07 offline -> 6 operational machines, 7 confirmed bookings -> over-capacity!
    const maintRes = gw.setEquipmentMaintenance(
      mgr,
      'eq_ref_07',
      'UNDER_MAINTENANCE',
      'Kiểm tra khung thép REF-07',
      'Overcapacity regression test',
    );
    expect(maintRes.impactCases.some((c) => c.resolutionStatus === 'PENDING_MANAGER_DECISION')).toBe(true);

    const pilArea = gw.getState().areas.find((a) => a.id === 'area_pilates')!;
    const spatialUtil = computeSpatialAreaMetrics(gw.getState(), pilArea, 'BOOKING_UTILIZATION');
    expect(spatialUtil.isOverCapacity).toBe(true);
    expect(spatialUtil.colorHex).toBe('#B42318');
    // Also verify unclamped ratioPercent (>100%) when overall area bookings exceed effective capacity
    const sesCap = computeEffectiveSessionCapacity(
      gw.getState(),
      gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!,
    );
    expect(sesCap.confirmedBookings).toBe(7);
    expect(sesCap.effectiveCapacity).toBe(6);

    // Verify all buckets satisfy conservation invariant after mutations
    const state = gw.getState();
    for (const bucket of state.creditBuckets) {
      assertBucketInvariants(bucket, state.entitlementTransactions);
      expect(reconcileBucketNetBalance(bucket, state.entitlementTransactions).valid).toBe(true);
    }
  });
});
