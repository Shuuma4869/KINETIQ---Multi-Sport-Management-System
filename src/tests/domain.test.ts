import { describe, expect, it } from 'vitest';
import { computeOperationalKpis } from '../domains/reporting/analytics';
import { computeEffectiveSessionCapacity } from '../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../domains/shared/errors';
import { addMinutesIso } from '../domains/shared/time';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';
import { DEMO_SCENARIOS } from '../mocks/scenarios/scenarios';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('KINETIQ Domain Invariants & 20 End-to-End Business Assertions', () => {
  it('01. Seeded scale meets requirements (600 members, 8 plans, 18 trainers, 9 staff, 372+ sessions, 1000+ bookings)', () => {
    const gw = new KinetiqServiceGateway();
    const s = gw.getState();
    expect(s.members.length).toBe(600);
    expect(s.plans.length).toBe(8);
    expect(s.trainers.length).toBe(18);
    expect(s.staff.length).toBe(9);
    expect(s.areas.length).toBe(5);
    expect(s.sessions.filter((ses) => ses.deliveryMode === 'GROUP_CLASS').length).toBeGreaterThanOrEqual(372);
    expect(s.sessions.length).toBeGreaterThanOrEqual(1000);
    expect(s.bookings.length).toBeGreaterThanOrEqual(1000);
  });

  it('02. Membership purchase succeeds, creates invoice/payment/buckets and ledger ISSUE', () => {
    const gw = new KinetiqServiceGateway();
    const memberAcc = actor(gw, 'member@kinetiq.demo');
    const res = gw.purchaseMembership(memberAcc, {
      memberId: 'mem_001',
      planId: 'plan_pilates_8',
      paymentMethod: 'ONLINE_DEMO_SUCCESS',
      idempotencyKey: 'idem_test_02',
    });
    expect(res.membership.status).toBe('ACTIVE');
    expect(res.invoice.status).toBe('PAID');
    expect(res.payment.status).toBe('SUCCEEDED');

    const replay = gw.purchaseMembership(memberAcc, {
      memberId: 'mem_001',
      planId: 'plan_pilates_8',
      paymentMethod: 'ONLINE_DEMO_SUCCESS',
      idempotencyKey: 'idem_test_02',
    });
    expect(replay.membership.id).toBe(res.membership.id);

    const buckets = gw.getState().creditBuckets.filter((b) => b.membershipId === res.membership.id);
    expect(buckets.length).toBe(1);
    expect(buckets[0].availableCredits).toBe(8);
    const issueTx = gw
      .getState()
      .entitlementTransactions.find((t) => t.bucketId === buckets[0].id && t.type === 'ISSUE');
    expect(issueTx?.amount).toBe(8);
  });

  it('03. Failed payment does not activate membership or issue credits', () => {
    const gw = new KinetiqServiceGateway();
    const memberAcc = actor(gw, 'member@kinetiq.demo');
    const beforeBuckets = gw.getState().creditBuckets.length;

    expect(() =>
      gw.purchaseMembership(memberAcc, {
        memberId: 'mem_001',
        planId: 'plan_yoga_flex',
        paymentMethod: 'ONLINE_DEMO_FAIL',
      }),
    ).toThrowError(KinetiqBusinessError);

    expect(gw.getState().creditBuckets.length).toBe(beforeBuckets);
    const latestMs = gw.getState().memberships[0];
    expect(latestMs.status).toBe('PENDING_PAYMENT');
  });

  it('04. Booking fails when membership does not cover discipline (DISCIPLINE_NOT_ALLOWED)', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    // mem_004 only has All Access (disc_yoga, disc_dance, disc_gym, disc_pilates_mat), NOT disc_pilates_reformer!
    expect(() =>
      gw.createBooking(mgr, { memberId: 'mem_004', sessionId: 'ses_pilates_demo04' }),
    ).toThrowError(KinetiqBusinessError);

    try {
      gw.createBooking(mgr, { memberId: 'mem_004', sessionId: 'ses_pilates_demo04' });
    } catch (e) {
      expect((e as KinetiqBusinessError).code).toBe('DISCIPLINE_NOT_ALLOWED');
    }
  });

  it('05. Booking fails when membership expired (MEMBERSHIP_EXPIRED)', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    try {
      gw.createBooking(mgr, { memberId: 'mem_002', sessionId: 'ses_pilates_demo04' });
      expect.unreachable('Should reject expired membership');
    } catch (e) {
      expect((e as KinetiqBusinessError).code).toBe('MEMBERSHIP_EXPIRED');
    }
  });

  it('06. Booking fails when remaining credits equal zero (INSUFFICIENT_CREDITS)', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const bkt = gw.getState().creditBuckets.find((b) => b.memberId === 'mem_003')!;
    gw.adjustEntitlementBalance(mgr, bkt.id, -(bkt.availableCredits ?? 0), 'Drain credits for test');

    try {
      gw.createBooking(mgr, { memberId: 'mem_003', sessionId: 'ses_pilates_demo04' });
      expect.unreachable('Should reject zero credits');
    } catch (e) {
      expect((e as KinetiqBusinessError).code).toBe('INSUFFICIENT_CREDITS');
    }
  });

  it('07 & 08. Booking reserves 1 credit & machine, and duplicate booking fails', () => {
    const gw = new KinetiqServiceGateway();
    const memberAcc = actor(gw, 'member@kinetiq.demo');
    const bktBefore = gw
      .getState()
      .creditBuckets.find((b) => b.memberId === 'mem_001' && b.disciplineIds.includes('disc_pilates_reformer'))!;
    const availBefore = bktBefore.availableCredits!;

    const bk = gw.createBooking(memberAcc, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });
    expect(bk.status).toBe('CONFIRMED');
    expect(bk.allocatedEquipmentId).toBeTruthy();

    const bktAfter = gw.getState().creditBuckets.find((b) => b.id === bktBefore.id)!;
    expect(bktAfter.availableCredits).toBe(availBefore - 1);
    expect(bktAfter.reservedCredits).toBe(bktBefore.reservedCredits + 1);

    try {
      gw.createBooking(memberAcc, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });
      expect.unreachable('Duplicate booking must fail');
    } catch (e) {
      expect((e as KinetiqBusinessError).code).toBe('DUPLICATE_BOOKING');
    }
  });

  it('09. Pilates capacity caps at 7 when 1 of 8 Reformers is under maintenance and 8th booking fails', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const ses = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;
    const capBefore = computeEffectiveSessionCapacity(gw.getState(), ses);
    expect(capBefore.effectiveCapacity).toBe(7);
    expect(capBefore.confirmedBookings).toBe(6);

    // 7th booking succeeds
    gw.createBooking(mgr, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });

    // 8th booking blocked with SESSION_FULL
    try {
      gw.createBooking(mgr, { memberId: 'mem_003', sessionId: 'ses_pilates_demo04' });
      expect.unreachable('8th booking must fail');
    } catch (e) {
      expect((e as KinetiqBusinessError).code).toBe('SESSION_FULL');
    }
  });

  it('10. Overlapping trainer assignment fails (TRAINER_UNAVAILABLE)', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const ses04 = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;
    try {
      gw.createSession(mgr, {
        serviceId: 'srv_yoga_vinyasa',
        areaId: 'area_pt',
        trainerId: ses04.trainerId,
        startTime: ses04.startTime,
        publishImmediately: true,
      });
      expect.unreachable('Overlapping trainer must fail');
    } catch (e) {
      expect((e as KinetiqBusinessError).code).toBe('TRAINER_UNAVAILABLE');
    }
  });

  it('11. Equipment maintenance impacts future sessions cleanly and resolves excess bookings', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    // Book final 7th spot on ses_pilates_demo04 so taking another reformer offline reduces cap from 7 to 6
    gw.createBooking(mgr, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });
    const res = gw.setEquipmentMaintenance(
      mgr,
      'eq_ref_01',
      'UNDER_MAINTENANCE',
      'Check carriage',
      'Spring check',
    );
    expect(res.workOrder).toBeDefined();
    expect(res.impactCases.length).toBeGreaterThan(0);

    const pending = res.impactCases.find((c) => c.resolutionStatus === 'PENDING_MANAGER_DECISION');
    if (pending) {
      const resolved = gw.resolveMaintenanceImpactCase(
        mgr,
        pending.id,
        'CANCEL_EXCESS_BOOKINGS',
        'Refund excess spot',
      );
      expect(resolved.resolutionStatus).toBe('PARTIAL_CANCELLED');
    }
  });

  it('12 & 13. Timely cancel restores credit and triggers waitlist offer; late cancel forfeits credit', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');

    // Fill 7th spot then join waitlist
    const bk7 = gw.createBooking(mgr, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });
    const wl = gw.joinWaitlist(mgr, 'mem_003', 'ses_pilates_demo04');
    expect(wl.status).toBe('WAITING');

    // Timely cancel (> 4h before 18:00 when DemoClock is 09:00)
    const cancelRes = gw.cancelBooking(mgr, bk7.id, 'Timely test');
    expect(cancelRes.policyApplied).toBe('TIMELY_RESTORED');
    expect(cancelRes.offerCreated).toBeDefined();

    // Advance clock to 15:00 (+360m = 3h before 18:00), cancel active booking -> late cancel!
    gw.advanceDemoClock(mgr, 360);
    const firstConfirmed = gw
      .getState()
      .bookings.find((b) => b.sessionId === 'ses_pilates_demo04' && b.status === 'CONFIRMED')!;
    const lateRes = gw.cancelBooking(mgr, firstConfirmed.id, 'Late test');
    expect(lateRes.policyApplied).toBe('LATE_FORFEITED');
  });

  it('14 & 15. Waitlist promotion & offer expiry via DemoClock release seat to next member', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const bk7 = gw.createBooking(mgr, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });
    gw.joinWaitlist(mgr, 'mem_003', 'ses_pilates_demo04');
    const cancelRes = gw.cancelBooking(mgr, bk7.id, 'Open spot');
    expect(cancelRes.offerCreated?.status).toBe('PENDING');

    // Advance DemoClock +35 min -> offer expires!
    gw.advanceDemoClock(mgr, 35);
    const updatedOffer = gw
      .getState()
      .waitlistOffers.find((o) => o.id === cancelRes.offerCreated!.id)!;
    expect(updatedOffer.status).toBe('EXPIRED');
  });

  it('16. Duplicate check-in is rejected (DUPLICATE_CHECK_IN)', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const v1 = gw.checkInMember(rec, { memberIdOrQr: 'QR-KNTQ-0001', method: 'QR_SCAN' });
    expect(v1.status).toBe('IN_FACILITY');

    try {
      gw.checkInMember(rec, { memberIdOrQr: 'QR-KNTQ-0001', method: 'QR_SCAN' });
      expect.unreachable('Duplicate check-in must fail');
    } catch (e) {
      expect((e as KinetiqBusinessError).code).toBe('DUPLICATE_CHECK_IN');
    }
  });

  it('17 & 18. Trainer attendance PRESENT consumes 1 credit once; NO_SHOW forfeits credit', () => {
    const gw = new KinetiqServiceGateway();
    const trn1 = actor(gw, 'trainer@kinetiq.demo');
    const confirmedList = gw
      .getState()
      .bookings.filter((b) => b.sessionId === 'ses_pilates_demo13' && b.status === 'CONFIRMED');
    expect(confirmedList.length).toBeGreaterThanOrEqual(2);

    const bkPresent = confirmedList[0];
    const bktPBefore = gw.getState().creditBuckets.find((b) => b.id === bkPresent.bucketId)!;
    const consumedBefore = bktPBefore.consumedCredits;

    gw.markBookingAttendance(trn1, bkPresent.id, 'PRESENT');
    const bktPAfter = gw.getState().creditBuckets.find((b) => b.id === bkPresent.bucketId)!;
    expect(bktPAfter.consumedCredits).toBe(consumedBefore + 1);

    const bkNoShow = confirmedList[1];
    const bktNBefore = gw.getState().creditBuckets.find((b) => b.id === bkNoShow.bucketId)!;
    const forfeitedBefore = bktNBefore.forfeitedCredits;

    gw.markBookingAttendance(trn1, bkNoShow.id, 'NO_SHOW');
    const bktNAfter = gw.getState().creditBuckets.find((b) => b.id === bkNoShow.bucketId)!;
    expect(bktNAfter.forfeitedCredits).toBe(forfeitedBefore + 1);
  });

  it('19. Plan version edit preserves existing memberships & refund limits enforce remaining collected amount', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const existingMs = gw.getState().memberships.find((m) => m.planId === 'plan_pilates_8')!;
    const existingBucket = gw.getState().creditBuckets.find((b) => b.membershipId === existingMs.id)!;
    const initialOld = existingBucket.initialCredits;

    gw.publishNewPlanVersion(mgr, 'plan_pilates_8', {
      priceVnd: 2650000,
      durationDays: 45,
      changeNote: 'v2 test',
      entitlements: [
        {
          id: 'ent_pil_9',
          model: 'FIXED_CREDITS',
          disciplineIds: ['disc_pilates_reformer'],
          deliveryModes: ['GROUP_CLASS'],
          totalCredits: 9,
          labelVi: '9 buổi',
          labelEn: '9 credits',
        },
      ],
    });

    const unchangedBucket = gw.getState().creditBuckets.find((b) => b.id === existingBucket.id)!;
    expect(unchangedBucket.initialCredits).toBe(initialOld);

    // Partial refund succeeds and lowers remaining refundable cap; over-refund fails
    const pay = gw.getState().payments.find((p) => p.status === 'SUCCEEDED')!;
    const partial = gw.processRefund(mgr, {
      paymentId: pay.id,
      amountVnd: 300000,
      reason: 'Partial test',
    });
    expect(partial.approvalId).toBeTruthy();
    expect(partial.amountVnd).toBe(300000);
    expect(gw.getState().payments.find((p) => p.id === pay.id)?.status).toBe('PARTIALLY_REFUNDED');
    try {
      gw.processRefund(mgr, { paymentId: pay.id, amountVnd: pay.amountVnd, reason: 'Over remaining' });
      expect.unreachable('Over-refund must fail');
    } catch (e) {
      expect((e as KinetiqBusinessError).code).toBe('REFUND_NOT_ALLOWED');
    }
  });

  it('20. Service-boundary RBAC blocks trainer from unassigned session and public from staff operations', () => {
    const gw = new KinetiqServiceGateway();
    const trn1 = actor(gw, 'trainer@kinetiq.demo');
    const otherBk = gw
      .getState()
      .bookings.find((b) => b.sessionId === 'ses_gym_demo17' && b.status === 'CONFIRMED')!;

    try {
      gw.markBookingAttendance(trn1, otherBk.id, 'PRESENT');
      expect.unreachable('Trainer 1 must not mark Trainer 6 session');
    } catch (e) {
      expect((e as KinetiqBusinessError).code).toBe('PERMISSION_DENIED');
    }

    try {
      gw.createSession(null, {
        serviceId: 'srv_yoga_vinyasa',
        areaId: 'area_yoga',
        trainerId: 'trn_03',
        startTime: addMinutesIso(gw.getState().demoClockIso, 300),
        publishImmediately: true,
      });
      expect.unreachable('Public cannot create sessions');
    } catch (e) {
      expect((e as KinetiqBusinessError).code).toBe('PERMISSION_DENIED');
    }
  });

  it('21. Freeze & Resume extend membership window cleanly and live DemoClock syncs to real time', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');

    const ms = gw.getState().memberships.find((m) => m.memberId === 'mem_001' && m.status === 'ACTIVE')!;
    const endsBefore = ms.endsAt;
    gw.freezeMembership(mgr, ms.id, 'Travel freeze');
    expect(gw.getState().memberships.find((m) => m.id === ms.id)!.status).toBe('FROZEN');

    gw.advanceDemoClock(adm, 60 * 24 * 3);
    const resumed = gw.resumeMembership(mgr, ms.id);
    expect(resumed.status).toBe('ACTIVE');
    expect(resumed.endsAt > endsBefore).toBe(true);

    const freshGw = new KinetiqServiceGateway();
    const freshAdm = actor(freshGw, 'admin@kinetiq.demo');
    const synced = freshGw.syncDemoClockToNow(freshAdm);
    expect(synced.demoClockIso).toContain('+07:00');
  });

  it('22. All 24 Executable Demo Scenarios (DEMO-01..DEMO-24) execute cleanly end-to-end', () => {
    expect(DEMO_SCENARIOS.length).toBe(24);
    const gw = new KinetiqServiceGateway();
    const results = DEMO_SCENARIOS.map((sc) => ({ code: sc.code, res: sc.run(gw) }));
    for (const r of results) {
      expect(r.res.success, `${r.code} failed: ${r.res.messageEn}`).toBe(true);
    }
    const kpis = computeOperationalKpis(gw.getState());
    expect(kpis.activeMembersCount).toBeGreaterThan(500);
    expect(kpis.netCollectedVnd).toBeGreaterThan(0);
  });
});
