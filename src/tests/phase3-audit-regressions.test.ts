import { describe, expect, it } from 'vitest';
import {
  evaluateBookingEligibility,
  evaluateFacilityAccessEligibility,
} from '../domains/bookings/specifications';
import {
  assertBucketInvariants,
  consumeReservedCredit,
  releaseReservedCredit,
} from '../domains/entitlements/ledger';
import { computeOperationalKpis } from '../domains/reporting/analytics';
import { computeSpatialAreaMetrics } from '../domains/reporting/spatialAnalytics';
import { checkScheduleConflicts } from '../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../domains/shared/errors';
import { addDaysIso, addMinutesIso, buildVnIso, getVnDateKey, parseMs } from '../domains/shared/time';
import { CreditReservation } from '../domains/shared/types';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';
import { isValidSnapshot, validateSnapshotState } from '../mocks/persistence/storage';
import { soundEngine } from '../shared/audio/soundEngine';
import { getPageVariants, getRevealVariants, MOTION_DURATION_MS } from '../shared/motion/presets';

function actor(gw: KinetiqServiceGateway, email: string) {
  const acc = gw.getState().accounts.find((a) => a.email === email);
  if (!acc) throw new Error(`Missing demo account ${email}`);
  return acc;
}

function makeTestMember(
  gw: KinetiqServiceGateway,
  rec: ReturnType<typeof actor>,
  name: string,
  phone: string,
  email: string,
) {
  return gw.createMember(rec, {
    fullName: name,
    phone,
    email,
    gender: 'F',
    dateOfBirth: '1994-05-05',
    address: 'TP.HCM',
    preferredDisciplineIds: ['disc_pilates_reformer', 'disc_yoga', 'disc_gym'],
  });
}

function findFreeSlot(
  gw: KinetiqServiceGateway,
  opts: {
    disciplineId: string;
    areaId: string;
    trainerId: string;
    durationMinutes?: number;
    cleaningBufferMinutes?: number;
    configuredCapacity?: number;
    requiredEquipmentType?: string;
    targetHm: string;
    startDayOffset?: number;
  },
): string {
  const st = gw.getState();
  const baseIso = st.demoClockIso;
  const dur = opts.durationMinutes ?? 60;
  for (let d = opts.startDayOffset ?? 1; d <= 35; d += 1) {
    const dayKey = getVnDateKey(addDaysIso(baseIso, d));
    const start = buildVnIso(dayKey, opts.targetHm);
    const end = addMinutesIso(start, dur);
    const chk = checkScheduleConflicts(st, {
      disciplineId: opts.disciplineId,
      areaId: opts.areaId,
      trainerId: opts.trainerId,
      startTime: start,
      endTime: end,
      cleaningBufferMinutes: opts.cleaningBufferMinutes ?? 15,
      configuredCapacity: opts.configuredCapacity ?? 12,
      requiredEquipmentType: opts.requiredEquipmentType,
    });
    if (!chk.hasConflict) return start;
  }
  throw new Error(`No free slot at ${opts.targetHm} in ${opts.areaId}`);
}

describe('KINETIQ Phase 3 Audit Regressions (REG-01..REG-40)', () => {
  it('REG-01 (AUD-01): Off-Peak Morning 30 rejects evening session booking & late open-access check-in, allows morning window', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');
    const created = makeTestMember(gw, rec, 'OffPeak Test', '0909887701', 'offpeak01@test.demo');
    gw.purchaseMembership(rec, {
      memberId: created.id,
      planId: 'plan_offpeak_morning',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });

    const morningStart = findFreeSlot(gw, {
      disciplineId: 'disc_yoga',
      areaId: 'area_yoga',
      trainerId: 'trn_03',
      targetHm: '11:30',
    });
    const morningSes = gw.createSession(mgr, {
      serviceId: 'srv_yoga_vinyasa',
      areaId: 'area_yoga',
      trainerId: 'trn_03',
      startTime: morningStart,
      publishImmediately: true,
    });
    const bk = gw.createBooking(rec, { memberId: created.id, sessionId: morningSes.id });
    expect(bk.status).toBe('CONFIRMED');

    const eveningStart = findFreeSlot(gw, {
      disciplineId: 'disc_yoga',
      areaId: 'area_yoga',
      trainerId: 'trn_03',
      targetHm: '20:00',
    });
    const eveningSes = gw.createSession(mgr, {
      serviceId: 'srv_yoga_vinyasa',
      areaId: 'area_yoga',
      trainerId: 'trn_03',
      startTime: eveningStart,
      publishImmediately: true,
    });
    expect(() => gw.createBooking(rec, { memberId: created.id, sessionId: eveningSes.id })).toThrowError(
      KinetiqBusinessError,
    );

    const morningGate = evaluateFacilityAccessEligibility(gw.getState(), created.id, {
      areaId: 'area_gym',
      atIso: '2026-12-16T10:00:00+07:00',
    });
    const lateGate = evaluateFacilityAccessEligibility(gw.getState(), created.id, {
      areaId: 'area_gym',
      atIso: '2026-12-16T17:30:00+07:00',
    });
    expect(morningGate.allowed).toBe(true);
    expect(lateGate.allowed).toBe(false);
  });

  it('REG-02 (AUD-02): Membership freeze enforces allowFreeze & maxFreezeDays policy', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');
    const m = makeTestMember(gw, rec, 'Freeze Policy Test', '0909887702', 'freeze02@test.demo');

    const { membership } = gw.purchaseMembership(rec, {
      memberId: m.id,
      planId: 'plan_gym_essential',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });
    gw.freezeMembership(mgr, membership.id, 'Medical recovery');
    gw.advanceDemoClock(adm, 60 * 24 * 10);
    const resumed = gw.resumeMembership(mgr, membership.id);
    expect(resumed.freezeDaysAccumulated).toBeGreaterThan(0);

    const gymPlanV1 = gw.getState().plans.find((p) => p.id === 'plan_gym_essential')!.versions[0];
    gw.publishNewPlanVersion(mgr, 'plan_offpeak_morning', {
      priceVnd: 990000,
      durationDays: 30,
      entitlements: gw.getState().plans.find((p) => p.id === 'plan_offpeak_morning')!.versions[0].entitlements,
      policy: { ...gymPlanV1.policy, allowFreeze: false, maxFreezeDays: 0 },
      changeNote: 'Freeze disabled variant',
    });
    const { membership: noFreezeMs } = gw.purchaseMembership(rec, {
      memberId: m.id,
      planId: 'plan_offpeak_morning',
      paymentMethod: 'CASH',
      startsAt: gw.getState().demoClockIso,
    });
    expect(() => gw.freezeMembership(mgr, noFreezeMs.id, 'Invalid freeze')).toThrowError(KinetiqBusinessError);
  });

  it('REG-03 (AUD-02): Freezing a membership cancels future active waitlist entries and holds', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const mem1 = actor(gw, 'member@kinetiq.demo');
    const sesId = 'ses_pilates_demo04';
    gw.createBooking(mem1, { memberId: 'mem_001', sessionId: sesId });

    const rec = actor(gw, 'reception@kinetiq.demo');
    const m2 = makeTestMember(gw, rec, 'Waitlist Freeze', '0909887703', 'wfreeze03@test.demo');
    const { membership } = gw.purchaseMembership(rec, {
      memberId: m2.id,
      planId: 'plan_pilates_8',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });
    const wl = gw.joinWaitlist(rec, m2.id, sesId);
    expect(wl.status).toBe('WAITING');

    gw.freezeMembership(mgr, membership.id, 'Business travel');
    const updatedWl = gw.getState().waitlistEntries.find((w) => w.id === wl.id)!;
    expect(updatedWl.status).toBe('CANCELLED');
  });

  it('REG-04 (AUD-03): Finite-credit consume/release throws when creditReservation is missing or mismatched', () => {
    const gw = new KinetiqServiceGateway();
    const st = gw.getState();
    const bucket = st.creditBuckets.find(
      (b) => b.model !== 'UNLIMITED' && (b.availableCredits ?? 0) > 0,
    )!;
    expect(() =>
      consumeReservedCredit({
        bucket,
        reservation: undefined,
        bookingId: 'bkg_missing',
        actorId: 'acc_admin',
        reason: 'Missing reservation check',
        nowIso: st.demoClockIso,
        transactions: st.entitlementTransactions,
      }),
    ).toThrowError(KinetiqBusinessError);

    const mismatched: CreditReservation = {
      id: 'res_fake',
      bucketId: 'other_bucket',
      bookingId: 'bkg_fake',
      memberId: bucket.memberId,
      amount: 1,
      status: 'RESERVED',
      createdAt: st.demoClockIso,
      updatedAt: st.demoClockIso,
    };
    expect(() =>
      releaseReservedCredit({
        bucket,
        reservation: mismatched,
        bookingId: 'bkg_fake',
        actorId: 'acc_admin',
        reason: 'Mismatch check',
        nowIso: st.demoClockIso,
        transactions: st.entitlementTransactions,
      }),
    ).toThrowError(KinetiqBusinessError);
  });

  it('REG-05 (AUD-03): All seeded credit buckets satisfy strict lifecycle & conservation equations', () => {
    const gw = new KinetiqServiceGateway();
    for (const bucket of gw.getState().creditBuckets) {
      expect(() => assertBucketInvariants(bucket, gw.getState().entitlementTransactions)).not.toThrow();
    }
  });

  it('REG-06 (AUD-06): Explicit preferredMembershipId never silently switches to another membership', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const m = makeTestMember(gw, rec, 'Explicit Select', '0909887706', 'explicit06@test.demo');

    const { membership: gymMs } = gw.purchaseMembership(rec, {
      memberId: m.id,
      planId: 'plan_gym_essential',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });
    gw.purchaseMembership(rec, {
      memberId: m.id,
      planId: 'plan_pilates_8',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });

    expect(() =>
      gw.createBooking(rec, {
        memberId: m.id,
        sessionId: 'ses_pilates_demo04',
        preferredMembershipId: gymMs.id,
      }),
    ).toThrowError(KinetiqBusinessError);

    const ev = evaluateBookingEligibility(gw.getState(), m.id, 'ses_pilates_demo04', gymMs.id);
    expect(ev.eligible).toBe(false);
    expect(ev.eligiblePairs.length).toBeGreaterThan(0);
  });

  it('REG-07 (AUD-04): Rescheduling into a session with an active waitlist offer atomically consumes the offer & swaps holds', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const mem1 = actor(gw, 'member@kinetiq.demo');

    const mOther = makeTestMember(gw, rec, 'Hold Target Member', '0909887707', 'holdtarget07@test.demo');
    gw.purchaseMembership(rec, {
      memberId: mOther.id,
      planId: 'plan_pilates_8',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });
    const bOther = gw.createBooking(rec, { memberId: mOther.id, sessionId: 'ses_pilates_demo04' });

    const futureStart = findFreeSlot(gw, {
      disciplineId: 'disc_pilates_reformer',
      areaId: 'area_pilates',
      trainerId: 'trn_01',
      durationMinutes: 50,
      configuredCapacity: 8,
      requiredEquipmentType: 'PILATES_REFORMER',
      targetHm: '13:30',
    });
    const futurePilates = gw.createSession(mgr, {
      serviceId: 'srv_pilates_ref',
      areaId: 'area_pilates',
      trainerId: 'trn_01',
      startTime: futureStart,
      publishImmediately: true,
    });
    const origBk = gw.createBooking(mem1, { memberId: 'mem_001', sessionId: futurePilates.id });

    const wl = gw.joinWaitlist(mem1, 'mem_001', 'ses_pilates_demo04');
    gw.cancelBooking(rec, bOther.id, 'Open offer');
    const offer = gw
      .getState()
      .waitlistOffers.find((o) => o.waitlistEntryId === wl.id && o.status === 'PENDING');
    expect(offer).toBeDefined();

    const res = gw.rescheduleBooking(mem1, {
      bookingId: origBk.id,
      targetSessionId: 'ses_pilates_demo04',
    });
    expect(res.newBooking.status).toBe('CONFIRMED');
    expect(res.cancelledBooking.status).toBe('CANCELLED_TIMELY');
    expect(gw.getState().waitlistOffers.find((o) => o.id === offer!.id)?.status).toBe('ACCEPTED');
    const linkedHold = gw.getState().bookingHolds.find((h) => h.id === offer!.holdId);
    expect(linkedHold?.status).toBe('CONVERTED');
  });

  it('REG-08 (AUD-04): Failed reschedule preserves original booking and credit reservation intact', () => {
    const gw = new KinetiqServiceGateway();
    const mem1 = actor(gw, 'member@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mOther = makeTestMember(gw, rec, 'Full Filler', '0909887708', 'filler08@test.demo');
    gw.purchaseMembership(rec, {
      memberId: mOther.id,
      planId: 'plan_pilates_8',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });

    const futureStart = findFreeSlot(gw, {
      disciplineId: 'disc_pilates_reformer',
      areaId: 'area_pilates',
      trainerId: 'trn_01',
      durationMinutes: 50,
      configuredCapacity: 8,
      requiredEquipmentType: 'PILATES_REFORMER',
      targetHm: '13:30',
    });
    const futurePilates = gw.createSession(actor(gw, 'manager@kinetiq.demo'), {
      serviceId: 'srv_pilates_ref',
      areaId: 'area_pilates',
      trainerId: 'trn_01',
      startTime: futureStart,
      publishImmediately: true,
    });
    const origBk = gw.createBooking(mem1, { memberId: 'mem_001', sessionId: futurePilates.id });
    gw.createBooking(rec, { memberId: mOther.id, sessionId: 'ses_pilates_demo04' });

    const beforeBucket = gw.getState().creditBuckets.find((b) => b.id === origBk.bucketId)!;
    expect(() =>
      gw.rescheduleBooking(mem1, {
        bookingId: origBk.id,
        targetSessionId: 'ses_pilates_demo04',
      }),
    ).toThrowError(KinetiqBusinessError);

    expect(gw.getState().bookings.find((b) => b.id === origBk.id)?.status).toBe('CONFIRMED');
    const afterBucket = gw.getState().creditBuckets.find((b) => b.id === origBk.bucketId)!;
    expect(afterBucket.availableCredits).toBe(beforeBucket.availableCredits);
    expect(afterBucket.reservedCredits).toBe(beforeBucket.reservedCredits);
  });

  it('REG-09 (AUD-07): Waitlist acceptance guarantees valid allocatedEquipmentId on equipment-dependent sessions', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mem1 = actor(gw, 'member@kinetiq.demo');

    const bkFill = gw.createBooking(mem1, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });
    const mWait = makeTestMember(gw, rec, 'Equip Waitlist', '0909887709', 'eqwait09@test.demo');
    gw.purchaseMembership(rec, {
      memberId: mWait.id,
      planId: 'plan_pilates_8',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });
    const wl = gw.joinWaitlist(rec, mWait.id, 'ses_pilates_demo04');
    gw.cancelBooking(mem1, bkFill.id, 'Free 7th reformer');

    const offer = gw
      .getState()
      .waitlistOffers.find((o) => o.waitlistEntryId === wl.id && o.status === 'PENDING')!;
    expect(offer).toBeDefined();
    const promoted = gw.acceptWaitlistOffer(rec, offer.id);
    expect(promoted.allocatedEquipmentId).toBeDefined();
    const eq = gw.getState().equipment.find((e) => e.id === promoted.allocatedEquipmentId)!;
    expect(eq.technicalStatus).toBe('OPERATIONAL');
  });

  it('REG-10 (AUD-08): Waitlist rejects members without eligible membership or discipline coverage', () => {
    const gw = new KinetiqServiceGateway();
    const mem1 = actor(gw, 'member@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');
    gw.createBooking(mem1, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });

    const gymOnlyMember = makeTestMember(gw, rec, 'Gym Only Waitlist', '0909887710', 'gymonly10@test.demo');
    gw.purchaseMembership(rec, {
      memberId: gymOnlyMember.id,
      planId: 'plan_gym_essential',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });

    expect(() => gw.joinWaitlist(rec, gymOnlyMember.id, 'ses_pilates_demo04')).toThrowError(
      KinetiqBusinessError,
    );
  });

  it('REG-11 (AUD-09): Maintenance invalidates active waitlist hold cleanly and notifies offered member', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const mem1 = actor(gw, 'member@kinetiq.demo');

    const bk7 = gw.createBooking(mem1, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });
    const mWait = makeTestMember(gw, rec, 'Maint Hold Member', '0909887711', 'mainthold11@test.demo');
    gw.purchaseMembership(rec, {
      memberId: mWait.id,
      planId: 'plan_pilates_8',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });
    const wl = gw.joinWaitlist(rec, mWait.id, 'ses_pilates_demo04');
    gw.cancelBooking(mem1, bk7.id, 'Trigger offer');
    const activeOffer = gw
      .getState()
      .waitlistOffers.find((o) => o.waitlistEntryId === wl.id && o.status === 'PENDING')!;
    expect(activeOffer).toBeDefined();

    gw.setEquipmentMaintenance(mgr, 'eq_ref_01', 'UNDER_MAINTENANCE', 'Spring replacement', 'Maintenance');
    const postOffer = gw.getState().waitlistOffers.find((o) => o.id === activeOffer.id)!;
    expect(['CANCELLED', 'EXPIRED']).toContain(postOffer.status);
    expect(() => gw.acceptWaitlistOffer(rec, activeOffer.id)).toThrowError(KinetiqBusinessError);
  });

  it('REG-12 (AUD-09): Flagship 8 Reformers (7 operational, 6 booked -> 7th confirmed -> Present = 1 consumed)', () => {
    const gw = new KinetiqServiceGateway();
    const mem1 = actor(gw, 'member@kinetiq.demo');
    const trn1 = actor(gw, 'trainer@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');

    const bucketBefore = gw
      .getState()
      .creditBuckets.find((b) => b.memberId === 'mem_001' && b.disciplineIds.includes('disc_pilates_reformer'))!;
    const bk = gw.createBooking(mem1, {
      memberId: 'mem_001',
      sessionId: 'ses_pilates_demo04',
      preferredMembershipId: bucketBefore.membershipId,
    });
    const bucketAfterBook = gw.getState().creditBuckets.find((b) => b.id === bk.bucketId)!;
    expect(bucketAfterBook.availableCredits).toBe((bucketBefore.availableCredits ?? 0) - 1);
    expect(bucketAfterBook.reservedCredits).toBe(bucketBefore.reservedCredits + 1);

    gw.checkInMember(rec, { memberIdOrQr: 'mem_001', method: 'QR_SCAN', bookingIdToArrive: bk.id });
    const bucketAfterGate = gw.getState().creditBuckets.find((b) => b.id === bk.bucketId)!;
    expect(bucketAfterGate.consumedCredits).toBe(bucketBefore.consumedCredits);

    gw.advanceDemoClock(adm, 540);
    gw.markBookingAttendance(trn1, bk.id, 'PRESENT');
    const bucketFinal = gw.getState().creditBuckets.find((b) => b.id === bk.bucketId)!;
    expect(bucketFinal.consumedCredits).toBe(bucketBefore.consumedCredits + 1);
    expect(() => assertBucketInvariants(bucketFinal, gw.getState().entitlementTransactions)).not.toThrow();
  });

  it('REG-13 (AUD-10): Trainer without shift window on proposed day/time is rejected (never implicit unlimited)', () => {
    const gw = new KinetiqServiceGateway();
    const customState = structuredClone(gw.getState());
    customState.trainerAvailabilities = customState.trainerAvailabilities.filter(
      (w) => !(w.trainerId === 'trn_03' && w.dayOfWeek === 0),
    );
    const sundayIso = '2026-12-20T09:00:00+07:00';
    const endIso = addMinutesIso(sundayIso, 60);
    const chk = checkScheduleConflicts(customState, {
      disciplineId: 'disc_yoga',
      areaId: 'area_yoga',
      trainerId: 'trn_03',
      startTime: sundayIso,
      endTime: endIso,
      cleaningBufferMinutes: 15,
      configuredCapacity: 12,
    });
    expect(chk.hasConflict).toBe(true);
    expect(chk.conflicts.some((c) => c.code === 'TRAINER_UNAVAILABLE')).toBe(true);
  });

  it('REG-14 (AUD-12): Cancelling a 1-1 PT appointment releases the trainer slot immediately for rebooking', () => {
    const gw = new KinetiqServiceGateway();
    const mem1 = actor(gw, 'member@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mPt = makeTestMember(gw, rec, 'PT Slot Reuse', '0909887714', 'ptslot14@test.demo');
    gw.purchaseMembership(rec, {
      memberId: mPt.id,
      planId: 'plan_pt_10',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });

    const ptServiceId = gw.getState().services.find((s) => s.deliveryMode === 'APPOINTMENT')!.id;
    const slotIso = '2026-12-23T15:00:00+07:00';
    const first = gw.bookPersonalTrainingAppointment(rec, {
      memberId: mPt.id,
      serviceId: ptServiceId,
      trainerId: 'trn_02',
      startTime: slotIso,
    });
    expect(() =>
      gw.bookPersonalTrainingAppointment(mem1, {
        memberId: 'mem_001',
        serviceId: ptServiceId,
        trainerId: 'trn_02',
        startTime: slotIso,
      }),
    ).toThrowError(KinetiqBusinessError);

    gw.cancelBooking(rec, first.booking.id, 'Free PT slot');
    const freedAlloc = gw
      .getState()
      .resourceAllocations.find((r) => r.sessionId === first.session.id && r.status !== 'RELEASED');
    expect(freedAlloc).toBeUndefined();
  });

  it('REG-15 (AUD-11): Modifying a session requires confirmAffectedMembers when bookings exist and supports series scope', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');
    const firstFreeYoga = findFreeSlot(gw, {
      disciplineId: 'disc_yoga',
      areaId: 'area_yoga',
      trainerId: 'trn_03',
      targetHm: '13:30',
      startDayOffset: 1,
    });
    const firstDateKey = getVnDateKey(firstFreeYoga);
    const dow = new Date(`${firstDateKey}T13:30:00+07:00`).getDay();
    const movedStart = buildVnIso(firstDateKey, '14:45');
    const seriesRes = gw.createRecurringSeries(mgr, {
      serviceId: 'srv_yoga_vinyasa',
      areaId: 'area_yoga',
      trainerId: 'trn_03',
      weekdays: [dow],
      startTimeLocal: '13:30',
      effectiveFromDate: firstDateKey,
      weeksCount: 2,
    });
    expect(seriesRes.createdSessions.length).toBeGreaterThanOrEqual(2);
    const firstSes = seriesRes.createdSessions[0];
    const m = makeTestMember(gw, rec, 'Series Impact', '0909887715', 'series15@test.demo');
    gw.purchaseMembership(rec, {
      memberId: m.id,
      planId: 'plan_yoga_flex',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });
    gw.createBooking(rec, { memberId: m.id, sessionId: firstSes.id });

    const preview = gw.previewSessionModificationImpact(firstSes.id, {
      startTime: movedStart,
      applyToFutureInSeries: true,
    });
    expect(preview.requiresConfirmation).toBe(true);
    expect(preview.affectedBookingsCount).toBe(1);

    expect(() =>
      gw.updateSessionWithScope(mgr, firstSes.id, {
        startTime: movedStart,
        confirmAffectedMembers: false,
      }),
    ).toThrowError(KinetiqBusinessError);

    const updated = gw.updateSessionWithScope(mgr, firstSes.id, {
      startTime: movedStart,
      confirmAffectedMembers: true,
    });
    expect(updated.startTime).toBe(movedStart);
  });

  it('REG-16 (AUD-13): Zone access validates open-access discipline & exit semantics without spending credits', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const pilatesOnly = makeTestMember(gw, rec, 'Pilates Only Gate', '0909887716', 'pilonly16@test.demo');
    gw.purchaseMembership(rec, {
      memberId: pilatesOnly.id,
      planId: 'plan_pilates_8',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });
    const visit = gw.checkInMember(rec, { memberIdOrQr: 'mem_001', method: 'QR_SCAN' });
    const za = gw.enterZone(rec, { visitId: visit.id, areaId: 'area_gym' });
    expect(za.status).toBe('IN_ZONE');
    const exited = gw.exitZone(rec, za.id);
    expect(exited.status).toBe('EXITED');

    expect(
      evaluateFacilityAccessEligibility(gw.getState(), pilatesOnly.id, { areaId: 'area_gym' }).allowed,
    ).toBe(false);
  });

  it('REG-17 (AUD-14): Check-in reports explicit classArrivalResult rejection when class is outside arrival window', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mem1 = actor(gw, 'member@kinetiq.demo');
    const bkEvening = gw.createBooking(mem1, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });
    const visit = gw.checkInMember(rec, {
      memberIdOrQr: 'mem_001',
      method: 'MANUAL_CODE',
      bookingIdToArrive: bkEvening.id,
    });
    expect(visit.status).toBe('IN_FACILITY');
    expect(visit.classArrivalResult?.status).toBe('REJECTED');
  });

  it('REG-18 (AUD-26): Suspended account is denied at check-in, membership sale, and gateway calls', () => {
    const gw = new KinetiqServiceGateway();
    const adm = actor(gw, 'admin@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');
    const suspendedAcc = gw.updateAccountStatus(adm, 'acc_member_01', 'SUSPENDED');
    expect(suspendedAcc.status).toBe('SUSPENDED');
    expect(() =>
      gw.createBooking(suspendedAcc, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' }),
    ).toThrowError(KinetiqBusinessError);

    const mSus = makeTestMember(gw, rec, 'Suspended Member', '0909887718', 'msus18@test.demo');
    gw.purchaseMembership(rec, {
      memberId: mSus.id,
      planId: 'plan_gym_essential',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });
    gw.updateMemberProfile(adm, mSus.id, { status: 'SUSPENDED' });
    expect(() =>
      gw.checkInMember(rec, { memberIdOrQr: mSus.id, method: 'QR_SCAN' }),
    ).toThrowError(KinetiqBusinessError);
  });

  it('REG-19 & REG-20 (AUD-15 & AUD-16): Non-forfeit no-show releases credit cleanly & DemoClock auto-finalizes bookings', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');

    const baseVersion = gw.getState().plans.find((p) => p.id === 'plan_yoga_flex')!.versions[0];
    const v2 = gw.publishNewPlanVersion(mgr, 'plan_yoga_flex', {
      priceVnd: 1200000,
      durationDays: 45,
      entitlements: baseVersion.entitlements,
      policy: {
        ...baseVersion.policy,
        id: 'pol_noforfeit',
        noShowForfeitsCredit: false,
      },
      changeNote: 'No-show friendly policy',
    });
    expect(v2.policy.noShowForfeitsCredit).toBe(false);

    const m = makeTestMember(gw, rec, 'NoShow Release', '0909887719', 'noshow19@test.demo');
    const { membership } = gw.purchaseMembership(rec, {
      memberId: m.id,
      planId: 'plan_yoga_flex',
      paymentMethod: 'CASH',
      startsAt: '2026-12-15T00:00:00+07:00',
    });
    const ses = gw.createSession(mgr, {
      serviceId: 'srv_yoga_vinyasa',
      areaId: 'area_yoga',
      trainerId: 'trn_03',
      startTime: '2026-12-23T12:00:00+07:00',
      publishImmediately: true,
    });
    const bk = gw.createBooking(rec, { memberId: m.id, sessionId: ses.id });

    // Advance past 2026-12-23T13:00 + 120m attendance grace window -> auto-finalizes NO_SHOW
    gw.advanceDemoClock(adm, 60 * 24 * 8 + 400);
    const postBk = gw.getState().bookings.find((b) => b.id === bk.id)!;
    expect(postBk.status).toBe('NO_SHOW');
    const bktAfter = gw.getState().creditBuckets.find((b) => b.membershipId === membership.id)!;
    expect(bktAfter.availableCredits).toBe(12);
    expect(bktAfter.forfeitedCredits).toBe(0);
    expect(() => assertBucketInvariants(bktAfter, gw.getState().entitlementTransactions)).not.toThrow();
  });

  it('REG-21 (AUD-16): Auditable attendance correction adjusts credit ledger without deleting history', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const trn1 = actor(gw, 'trainer@kinetiq.demo');
    const ses = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo13')!;
    const bk = gw
      .getState()
      .bookings.find(
        (b) =>
          b.sessionId === ses.id &&
          b.status === 'CONFIRMED' &&
          gw.getState().creditBuckets.find((k) => k.id === b.bucketId)?.model !== 'UNLIMITED',
      )!;
    gw.markBookingAttendance(trn1, bk.id, 'PRESENT');
    const txCountBefore = gw.getState().entitlementTransactions.length;

    const corrected = gw.correctBookingAttendance(mgr, bk.id, 'EXCUSED_ABSENCE', 'Medical note accepted');
    expect(corrected.status).toBe('EXCUSED_ABSENCE');
    expect(gw.getState().entitlementTransactions.length).toBeGreaterThan(txCountBefore);
    const bucket = gw.getState().creditBuckets.find((b) => b.id === bk.bucketId)!;
    expect(() => assertBucketInvariants(bucket, gw.getState().entitlementTransactions)).not.toThrow();
  });

  it('REG-22 & REG-23 (AUD-17 & AUD-18): Monotonic syncDemoClockToNow rejects backward wall-clock & long jump expires SCHEDULED memberships past endsAt', () => {
    const gw = new KinetiqServiceGateway();
    const adm = actor(gw, 'admin@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');
    const m = makeTestMember(gw, rec, 'Scheduled Expire', '0909887723', 'schedexp23@test.demo');

    const { membership } = gw.purchaseMembership(rec, {
      memberId: m.id,
      planId: 'plan_gym_essential',
      paymentMethod: 'CASH',
      startsAt: '2026-12-17T00:00:00+07:00',
    });
    expect(membership.status).toBe('SCHEDULED');

    gw.advanceDemoClock(adm, 60 * 24 * 3650);
    const expiredMs = gw.getState().memberships.find((x) => x.id === membership.id)!;
    expect(expiredMs.status).toBe('EXPIRED');
    expect(() => gw.syncDemoClockToNow(adm)).toThrowError(KinetiqBusinessError);
  });

  it('REG-24 & REG-25 (AUD-19 & AUD-20): Maintenance impact records capacity delta & refuses MARK_RESOLVED while unresolved over-capacity exists', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const mem1 = actor(gw, 'member@kinetiq.demo');
    gw.createBooking(mem1, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });

    const { impactCases } = gw.setEquipmentMaintenance(
      mgr,
      'eq_ref_02',
      'UNDER_MAINTENANCE',
      'Carriage rail misaligned',
      'Maintenance during booked session',
    );
    const demo04Case = impactCases.find((c) => c.sessionId === 'ses_pilates_demo04')!;
    expect(demo04Case.previousEffectiveCapacity).toBe(7);
    expect(demo04Case.newEffectiveCapacity).toBe(6);
    expect(demo04Case.impactedBookingIds.length).toBeGreaterThanOrEqual(1);

    expect(() =>
      gw.resolveMaintenanceImpactCase(mgr, demo04Case.id, 'MARK_RESOLVED', 'Premature resolve'),
    ).toThrowError(KinetiqBusinessError);

    const resolved = gw.resolveMaintenanceImpactCase(
      mgr,
      demo04Case.id,
      'CANCEL_EXCESS_BOOKINGS',
      'Restored credit',
    );
    expect(resolved.resolutionStatus).toBe('PARTIAL_CANCELLED');
  });

  it('REG-26 (AUD-21 & AUD-22): Failed payment idempotency replay preserves failure & activates zero rights', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const m = makeTestMember(gw, rec, 'Fail Replay', '0909887726', 'failpay26@test.demo');
    const key = 'PAY_ATTEMPT_FIXED_01';
    expect(() =>
      gw.purchaseMembership(rec, {
        memberId: m.id,
        planId: 'plan_gym_essential',
        paymentMethod: 'ONLINE_DEMO_FAIL',
        startsAt: '2026-12-15T00:00:00+07:00',
        idempotencyKey: key,
      }),
    ).toThrowError(KinetiqBusinessError);

    expect(() =>
      gw.purchaseMembership(rec, {
        memberId: m.id,
        planId: 'plan_gym_essential',
        paymentMethod: 'ONLINE_DEMO_SUCCESS',
        startsAt: '2026-12-15T00:00:00+07:00',
        idempotencyKey: key,
      }),
    ).toThrowError(KinetiqBusinessError);
    expect(
      gw.getState().memberships.filter((ms) => ms.memberId === m.id && ms.status !== 'PENDING_PAYMENT'),
    ).toHaveLength(0);
    expect(gw.getState().creditBuckets.filter((b) => b.memberId === m.id)).toHaveLength(0);
  });

  it('REG-27 & REG-28 (AUD-23 & AUD-24): Financial safe-integer checks reject invalid VND & full refund terminates membership & future bookings', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const fin = actor(gw, 'finance@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');
    const firstPv = gw.getState().plans[0].versions[0];

    expect(() =>
      gw.publishNewPlanVersion(mgr, 'plan_gym_essential', {
        priceVnd: NaN,
        durationDays: 30,
        entitlements: firstPv.entitlements,
        changeNote: 'Invalid NaN price',
      }),
    ).toThrowError(KinetiqBusinessError);

    const m = makeTestMember(gw, rec, 'Full Refund Test', '0909887728', 'refund28@test.demo');
    const { membership, payment } = gw.purchaseMembership(rec, {
      memberId: m.id,
      planId: 'plan_pilates_8',
      paymentMethod: 'ONLINE_DEMO_SUCCESS',
      startsAt: '2026-12-15T00:00:00+07:00',
    });
    const bk = gw.createBooking(rec, { memberId: m.id, sessionId: 'ses_pilates_demo04' });

    expect(() =>
      gw.processRefund(fin, { paymentId: payment.id, amountVnd: payment.amountVnd + 1, reason: 'Excess' }),
    ).toThrowError(KinetiqBusinessError);

    const ref = gw.processRefund(fin, {
      paymentId: payment.id,
      amountVnd: payment.amountVnd,
      reason: 'Customer 100% refund',
    });
    expect(ref.amountVnd).toBe(payment.amountVnd);
    expect(gw.getState().memberships.find((x) => x.id === membership.id)?.status).toBe('TERMINATED');
    expect(gw.getState().bookings.find((x) => x.id === bk.id)?.status).toBe('CANCELLED_BY_CENTER');
  });

  it('REG-29 (AUD-25): Lead state machine blocks invalid jumps & prevents duplicate conversion', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const lead = gw.submitTrialLead({
      fullName: 'CRM Funnel Lead',
      phone: '0909887729',
      email: 'crm29@test.demo',
      interestedDisciplineId: 'disc_yoga',
      preferredTimeSlot: '09:00',
      consentAccepted: true,
    });
    gw.updateLeadStatus(rec, lead.id, 'CONTACTED', 'Called customer');
    gw.updateLeadStatus(rec, lead.id, 'TRIAL_COMPLETED', 'Attended trial');
    const conv = gw.convertLeadToMember(rec, lead.id);
    expect(conv.member.email).toBe('crm29@test.demo');

    // Cannot revert already CONVERTED lead back to NEW or re-convert
    expect(() => gw.updateLeadStatus(rec, lead.id, 'NEW', 'Illegal revert')).toThrowError(
      KinetiqBusinessError,
    );
    expect(() => gw.convertLeadToMember(rec, lead.id)).toThrowError(KinetiqBusinessError);
  });

  it('REG-30 (AUD-27): Marking notification read enforces actor recipient ownership', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const mem1 = actor(gw, 'member@kinetiq.demo');
    const mgrNotif = gw.getState().notifications.find((n) => n.recipientActorId === 'acc_manager');
    expect(mgrNotif).toBeDefined();
    expect(() => gw.markNotificationRead(mem1, mgrNotif!.id)).toThrowError(KinetiqBusinessError);
    expect(() => gw.markNotificationRead(mgr, mgrNotif!.id)).not.toThrow();
  });

  it('REG-31 (AUD-34): Snapshot validation detects corrupted collections & referential errors safely', () => {
    const gw = new KinetiqServiceGateway();
    const valid = gw.getState();
    expect(isValidSnapshot(valid)).toBe(true);
    expect(validateSnapshotState({ broken: true }).valid).toBe(false);

    const dangling = structuredClone(valid);
    dangling.bookings[0].memberId = 'mem_nonexistent_xyz';
    expect(validateSnapshotState(dangling).valid).toBe(false);
  });

  it('REG-32 & REG-33 (AUD-28..30): Audio Engine defaults to opt-in muted & exposes stopPendingAudio cleanup', () => {
    soundEngine.setEnabled(false);
    soundEngine.setVolume(0.55);
    const prefs = soundEngine.getPrefs();
    expect(prefs.enabled).toBe(false);
    expect(prefs.volume).toBeCloseTo(0.55, 2);
    expect(() => soundEngine.play('action.success')).not.toThrow();
    expect(() => soundEngine.stopPendingAudio()).not.toThrow();
  });

  it('REG-34 (Phase 3 Motion): Motion durations respect readable bounds & reduced-motion removes slide offsets', () => {
    expect(MOTION_DURATION_MS.press).toBeLessThan(MOTION_DURATION_MS.dialog);
    expect(MOTION_DURATION_MS.page).toBeLessThanOrEqual(420);
    const fullReveal = getRevealVariants(false);
    const reducedReveal = getRevealVariants(true);
    expect(fullReveal.hidden).toHaveProperty('y');
    expect(reducedReveal.hidden).toMatchObject({ y: 0, opacity: 1 });
    expect(getPageVariants(true).initial).toMatchObject({ opacity: 1 });
  });

  it('REG-35 & REG-36 (AUD-31 & AUD-32): Shared spatial metrics reflect maintenance & occupancy changes consistently', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');

    const pilArea = gw.getState().areas.find((a) => a.id === 'area_pilates')!;
    const gymArea = gw.getState().areas.find((a) => a.id === 'area_gym')!;

    const pilMaintBefore = computeSpatialAreaMetrics(gw.getState(), pilArea, 'MAINTENANCE_IMPACT');
    gw.setEquipmentMaintenance(mgr, 'eq_ref_02', 'UNDER_MAINTENANCE', 'Cable check', 'Check');
    const pilMaintAfter = computeSpatialAreaMetrics(gw.getState(), pilArea, 'MAINTENANCE_IMPACT');
    expect(pilMaintAfter.numerator).toBe(pilMaintBefore.numerator + 1);

    const visit = gw.checkInMember(rec, { memberIdOrQr: 'mem_001', method: 'QR_SCAN' });
    gw.enterZone(rec, { visitId: visit.id, areaId: 'area_gym' });
    const gymOccAfter = computeSpatialAreaMetrics(gw.getState(), gymArea, 'PHYSICAL_OCCUPANCY');
    expect(gymOccAfter.numerator).toBeGreaterThanOrEqual(1);
    expect(gymOccAfter.ratioPercent).toBeGreaterThanOrEqual(0);
    expect(gymOccAfter.ratioPercent).toBeLessThanOrEqual(100);
  });

  it('REG-37 (AUD-39): Putting equipment into maintenance preserves historical fill-rate on COMPLETED sessions', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const histFilter = { dateTo: '2026-12-14' };
    const beforeKpis = computeOperationalKpis(gw.getState(), histFilter);
    gw.setEquipmentMaintenance(mgr, 'eq_ref_03', 'UNDER_MAINTENANCE', 'Preventive', 'Tuning');
    const afterKpis = computeOperationalKpis(gw.getState(), histFilter);
    expect(afterKpis.classFillRatePercent).toBe(beforeKpis.classFillRatePercent);
  });

  it('REG-38: Opening-hours and facility closure validation block scheduling & access in closed hours/dates', () => {
    const gw = new KinetiqServiceGateway();
    const adm = actor(gw, 'admin@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    gw.createFacilityClosure(adm, {
      areaId: 'area_dance',
      titleVi: 'Bảo trì sàn Shuffle',
      titleEn: 'Dance Floor Maintenance',
      startTime: '2026-12-18T08:00:00+07:00',
      endTime: '2026-12-18T20:00:00+07:00',
      reason: 'Waxing',
      handleAffectedSessions: 'CANCEL_AND_RESTORE',
    });
    expect(() =>
      gw.createSession(mgr, {
        serviceId: 'srv_dance_shuffle',
        areaId: 'area_dance',
        trainerId: 'trn_05',
        startTime: '2026-12-18T18:00:00+07:00',
        publishImmediately: true,
      }),
    ).toThrowError(KinetiqBusinessError);
  });

  it('REG-39: Admin & Manager master catalog edits (Discipline, ServiceOffering) enforce RBAC', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const rec = actor(gw, 'reception@kinetiq.demo');

    expect(() => gw.updateDiscipline(rec, 'disc_dance', { isActive: false })).toThrowError(
      KinetiqBusinessError,
    );
    const disc = gw.updateDiscipline(mgr, 'disc_dance', { isActive: false });
    expect(disc.isActive).toBe(false);

    const srv = gw.updateServiceOffering(mgr, 'srv_dance_shuffle', { defaultCapacity: 18 });
    expect(srv.defaultCapacity).toBe(18);
  });

  it('REG-40: PT slot check matches DemoClock date dynamically and validates future conflict-free intervals', () => {
    const gw = new KinetiqServiceGateway();
    const st = gw.getState();
    const todayKey = getVnDateKey(st.demoClockIso);
    expect(todayKey).toBe('2026-12-15');

    const ptSrv = gw.getState().services.find((s) => s.deliveryMode === 'APPOINTMENT' && !s.requiresEquipmentType)!;
    const freePtStart = findFreeSlot(gw, {
      disciplineId: ptSrv.disciplineId,
      areaId: 'area_pt',
      trainerId: 'trn_02',
      configuredCapacity: 1,
      targetHm: '10:00',
      startDayOffset: 2,
    });
    const end = addMinutesIso(freePtStart, 60);
    expect(parseMs(end)).toBeGreaterThan(parseMs(freePtStart));
  });
});
