import { describe, expect, it } from 'vitest';
import { computeOperationalKpis } from '../domains/reporting/analytics';
import { KinetiqBusinessError } from '../domains/shared/errors';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';
import { loadAuthoritativeState } from '../mocks/persistence/storage';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('Finance, Full Refund Termination, Reporting & Persistence', () => {
  it('terminates membership, cancels future bookings, and expires remaining credits on full refund', () => {
    const gw = new KinetiqServiceGateway();
    const mem = actor(gw, 'member@kinetiq.demo');
    const fin = actor(gw, 'finance@kinetiq.demo');

    const purchase = gw.purchaseMembership(mem, {
      memberId: 'mem_001',
      planId: 'plan_yoga_flex',
      paymentMethod: 'ONLINE_DEMO_SUCCESS',
      idempotencyKey: 'fin_full_ref_purchase',
    });

    const yogaSes = gw
      .getState()
      .sessions.find(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.disciplineId === 'disc_yoga' &&
          s.startTime > gw.getState().demoClockIso,
      )!;
    const futureBk = gw.createBooking(mem, {
      memberId: 'mem_001',
      sessionId: yogaSes.id,
      preferredMembershipId: purchase.membership.id,
    });

    const refund = gw.processRefund(fin, {
      paymentId: purchase.payment.id,
      amountVnd: purchase.payment.amountVnd,
      reason: 'Full refund termination test',
      idempotencyKey: 'ref_idem_01',
    });
    expect(refund.amountVnd).toBe(purchase.payment.amountVnd);

    // Idempotent retry returns the same refund
    const retryRefund = gw.processRefund(fin, {
      paymentId: purchase.payment.id,
      amountVnd: purchase.payment.amountVnd,
      reason: 'Full refund termination test',
      idempotencyKey: 'ref_idem_01',
    });
    expect(retryRefund.id).toBe(refund.id);

    const state = gw.getState();
    const terminatedMs = state.memberships.find((m) => m.id === purchase.membership.id)!;
    expect(terminatedMs.status).toBe('TERMINATED');

    const cancelledBk = state.bookings.find((b) => b.id === futureBk.id)!;
    expect(cancelledBk.status).toBe('CANCELLED_BY_CENTER');

    const bkt = state.creditBuckets.find((b) => b.membershipId === purchase.membership.id)!;
    expect(bkt.availableCredits).toBe(0);
    expect(bkt.expiredCredits).toBe(12);
  });

  it('persists purchase idempotency across cloned/reloaded gateway instances', () => {
    const gw1 = new KinetiqServiceGateway();
    const mem = actor(gw1, 'member@kinetiq.demo');

    const first = gw1.purchaseMembership(mem, {
      memberId: 'mem_001',
      planId: 'plan_dance_pass',
      paymentMethod: 'ONLINE_DEMO_SUCCESS',
      idempotencyKey: 'persist_idem_01',
    });

    // Simulate reload into fresh gateway instance (in-memory Map cleared)
    const gw2 = new KinetiqServiceGateway(structuredClone(gw1.getState()));
    const second = gw2.purchaseMembership(mem, {
      memberId: 'mem_001',
      planId: 'plan_dance_pass',
      paymentMethod: 'ONLINE_DEMO_SUCCESS',
      idempotencyKey: 'persist_idem_01',
    });

    expect(second.membership.id).toBe(first.membership.id);
    expect(second.payment.id).toBe(first.payment.id);
  });

  it('rejects backwards DemoClock shifts and computes distinct physical occupancy vs bookings', () => {
    const gw = new KinetiqServiceGateway();
    const adm = actor(gw, 'admin@kinetiq.demo');

    expect(() => gw.advanceDemoClock(adm, -10)).toThrowError(KinetiqBusinessError);

    const kpis = computeOperationalKpis(gw.getState());
    expect(kpis.currentFacilityOccupancy).toBe(
      gw.getState().visits.filter((v) => v.status === 'IN_FACILITY').length,
    );
    expect(kpis.netCollectedVnd).toBe(kpis.grossCollectedVnd - kpis.totalRefundedVnd);
  });

  it('recovers cleanly to seed state when storage snapshot is unavailable', async () => {
    const loaded = await loadAuthoritativeState();
    expect(loaded.state.members.length).toBe(600);
    expect(loaded.state.schemaVersion).toBe(1);
  });
});
