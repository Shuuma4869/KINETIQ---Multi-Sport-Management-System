import { describe, expect, it } from 'vitest';
import { KinetiqBusinessError } from '../domains/shared/errors';
import { addHoursIso } from '../domains/shared/time';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('Booking, Idempotency & Waitlist Lifecycle', () => {
  it('supports idempotent createBooking and rejects conflicting idempotencyKey payload', () => {
    const gw = new KinetiqServiceGateway();
    const mem = actor(gw, 'member@kinetiq.demo');

    const b1 = gw.createBooking(mem, {
      memberId: 'mem_001',
      sessionId: 'ses_pilates_demo04',
      idempotencyKey: 'bk_idem_01',
    });
    const b2 = gw.createBooking(mem, {
      memberId: 'mem_001',
      sessionId: 'ses_pilates_demo04',
      idempotencyKey: 'bk_idem_01',
    });
    expect(b2.id).toBe(b1.id);

    const otherSes = gw
      .getState()
      .sessions.find(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.disciplineId === 'disc_yoga' &&
          s.startTime > gw.getState().demoClockIso,
      )!;

    expect(() =>
      gw.createBooking(mem, {
        memberId: 'mem_001',
        sessionId: otherSes.id,
        idempotencyKey: 'bk_idem_01',
      }),
    ).toThrowError(KinetiqBusinessError);
  });

  it('rejects waitlist offer explicitly via rejectWaitlistOffer and promotes next FIFO candidate', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');

    // Fill 7th spot on ses_pilates_demo04
    const bk7 = gw.createBooking(mgr, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });

    // Two members join waitlist in FIFO order
    gw.joinWaitlist(mgr, 'mem_003', 'ses_pilates_demo04');
    gw.joinWaitlist(mgr, 'mem_005', 'ses_pilates_demo04');

    // Cancel 7th booking -> mem_003 receives offer #1
    const cancelRes = gw.cancelBooking(mgr, bk7.id, 'Open spot for waitlist');
    const offer1 = cancelRes.offerCreated!;
    expect(offer1.memberId).toBe('mem_003');

    // mem_003 declines offer -> mem_005 immediately receives offer #2
    const declineRes = gw.rejectWaitlistOffer(mgr, offer1.id);
    expect(declineRes.offer.status).toBe('DECLINED');
    expect(declineRes.promotedOffer?.memberId).toBe('mem_005');
    expect(declineRes.promotedOffer?.status).toBe('PENDING');

    // mem_005 accepts offer #2 -> confirmed booking created
    const acceptedBk = gw.acceptWaitlistOffer(mgr, declineRes.promotedOffer!.id);
    expect(acceptedBk.status).toBe('CONFIRMED');
    expect(acceptedBk.memberId).toBe('mem_005');
  });

  it('auto-cancels offer and promotes next candidate when first offered member expires before accepting', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');

    const bk7 = gw.createBooking(mgr, { memberId: 'mem_001', sessionId: 'ses_pilates_demo04' });
    gw.joinWaitlist(mgr, 'mem_003', 'ses_pilates_demo04');
    gw.joinWaitlist(mgr, 'mem_005', 'ses_pilates_demo04');

    const cancelRes = gw.cancelBooking(mgr, bk7.id, 'Open spot');
    const offer1 = cancelRes.offerCreated!;

    // Freeze mem_003 before mem_003 attempts to accept the offer
    const mem3Ms = gw
      .getState()
      .memberships.find((m) => m.memberId === 'mem_003' && m.status === 'ACTIVE')!;
    gw.freezeMembership(mgr, mem3Ms.id, 'Frozen before offer accept');

    expect(() => gw.acceptWaitlistOffer(mgr, offer1.id)).toThrowError(KinetiqBusinessError);

    // Waitlist hold should not stay orphaned on frozen mem_003; mem_005 should now hold PENDING offer
    const promoted = gw
      .getState()
      .waitlistOffers.find((o) => o.sessionId === 'ses_pilates_demo04' && o.memberId === 'mem_005');
    expect(promoted?.status).toBe('PENDING');
  });

  it('treats exact 4h cancellation cutoff boundary as timely restore', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');

    const ses04 = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;
    const bk = gw.createBooking(mgr, { memberId: 'mem_001', sessionId: ses04.id });

    // DemoClock starts at 09:00; ses04 is at 18:00; exact 4h cutoff is 14:00 (+300m)
    const exactCutoff = addHoursIso(ses04.startTime, -4);
    const diffMinutes = Math.round(
      (Date.parse(exactCutoff) - Date.parse(gw.getState().demoClockIso)) / 60_000,
    );
    gw.advanceDemoClock(adm, diffMinutes);

    const res = gw.cancelBooking(mgr, bk.id, 'Boundary exact 4h');
    expect(res.policyApplied).toBe('TIMELY_RESTORED');
  });

  it('preserves original CONFIRMED booking on failed reschedule and moves atomically when valid', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');

    const ses04 = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;
    const bk = gw.createBooking(mgr, { memberId: 'mem_001', sessionId: ses04.id });
    const bucketBefore = gw.getState().creditBuckets.find((b) => b.id === bk.bucketId)!;
    const availBefore = bucketBefore.availableCredits;
    const resvBefore = bucketBefore.reservedCredits;

    // Attempt to reschedule to a non-existent session -> must fail and preserve original booking
    expect(() =>
      gw.rescheduleBooking(mgr, { bookingId: bk.id, targetSessionId: 'ses_nonexistent' }),
    ).toThrowError(KinetiqBusinessError);

    const preserved = gw.getState().bookings.find((b) => b.id === bk.id)!;
    expect(preserved.status).toBe('CONFIRMED');
    const bucketAfterFail = gw.getState().creditBuckets.find((b) => b.id === bk.bucketId)!;
    expect(bucketAfterFail.availableCredits).toBe(availBefore);
    expect(bucketAfterFail.reservedCredits).toBe(resvBefore);

    // Reschedule to another eligible future Pilates session -> succeeds atomically
    const altSession = gw
      .getState()
      .sessions.find(
        (s) =>
          s.id !== ses04.id &&
          s.disciplineId === ses04.disciplineId &&
          s.status === 'PUBLISHED' &&
          Date.parse(s.startTime) > Date.parse(gw.getState().demoClockIso) &&
          s.id !== 'ses_pilates_demo05',
      );
    if (altSession) {
      const moved = gw.rescheduleBooking(mgr, {
        bookingId: bk.id,
        targetSessionId: altSession.id,
      });
      expect(moved.cancelledBooking.status).toBe('CANCELLED_TIMELY');
      expect(moved.newBooking.status).toBe('CONFIRMED');
      expect(moved.newBooking.sessionId).toBe(altSession.id);
      const bucketAfterMove = gw.getState().creditBuckets.find((b) => b.id === bk.bucketId)!;
      expect(bucketAfterMove.availableCredits).toBe(availBefore);
      expect(bucketAfterMove.reservedCredits).toBe(resvBefore);
    }
  });

  it('enforces idempotency on PT appointments and allows timely PT cancellation', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');

    const ptPlan = gw
      .getState()
      .plans.find((p) =>
        p.versions.some(
          (v) => v.id === p.currentVersionId && v.entitlements.some((e) => e.deliveryModes.includes('APPOINTMENT')),
        ),
      )!;
    expect(ptPlan).toBeDefined();

    gw.purchaseMembership(mgr, {
      memberId: 'mem_001',
      planId: ptPlan.id,
      paymentMethod: 'ONLINE_DEMO_SUCCESS',
    });

    const ptService = gw.getState().services.find((s) => s.deliveryMode === 'APPOINTMENT')!;
    const ptTrainer = gw
      .getState()
      .trainers.find((t) => t.qualifiedDisciplineIds.includes(ptService.disciplineId))!;

    const input = {
      memberId: 'mem_001',
      serviceId: ptService.id,
      trainerId: ptTrainer.id,
      startTime: '2026-12-20T15:00:00+07:00',
      idempotencyKey: 'pt-idem-001',
    };
    const first = gw.bookPersonalTrainingAppointment(mgr, input);
    const replay = gw.bookPersonalTrainingAppointment(mgr, input);
    expect(replay.booking.id).toBe(first.booking.id);

    expect(() =>
      gw.bookPersonalTrainingAppointment(mgr, {
        ...input,
        startTime: '2026-12-20T16:30:00+07:00',
      }),
    ).toThrowError(KinetiqBusinessError);

    const cancelled = gw.cancelBooking(mgr, first.booking.id, 'Member rescheduled PT');
    expect(cancelled.policyApplied).toBe('TIMELY_RESTORED');
  });
});
