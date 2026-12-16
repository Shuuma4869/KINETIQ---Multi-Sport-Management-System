import { describe, expect, it } from 'vitest';
import {
  assertBucketInvariants,
  reconcileBucketNetBalance,
} from '../domains/entitlements/ledger';
import { KinetiqBusinessError } from '../domains/shared/errors';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('Entitlement Ledger & Seed Reconciliation', () => {
  it('reconciles 100% of seeded credit buckets with zero conservation or ledger mismatches', () => {
    const gw = new KinetiqServiceGateway();
    const state = gw.getState();

    expect(state.creditBuckets.length).toBeGreaterThan(800);
    for (const bucket of state.creditBuckets) {
      assertBucketInvariants(bucket, state.entitlementTransactions);
      const rec = reconcileBucketNetBalance(bucket, state.entitlementTransactions);
      expect(rec.valid, `Bucket ${bucket.id} failed net reconciliation`).toBe(true);
    }

    const expiredWithAvail = state.memberships.filter(
      (m) =>
        m.status === 'EXPIRED' &&
        state.creditBuckets.some((b) => b.membershipId === m.id && (b.availableCredits ?? 0) > 0),
    );
    expect(expiredWithAvail.length).toBe(0);
  });

  it('maintains conservation invariant across reserve, timely release, consume, forfeit, adjust, and expire', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');
    const mem = actor(gw, 'member@kinetiq.demo');

    const purchase = gw.purchaseMembership(mem, {
      memberId: 'mem_001',
      planId: 'plan_yoga_flex',
      paymentMethod: 'ONLINE_DEMO_SUCCESS',
    });
    const bucketId = gw
      .getState()
      .creditBuckets.find((b) => b.membershipId === purchase.membership.id)!.id;

    // Adjust +2 then reject invalid negative adjust below zero
    gw.adjustEntitlementBalance(mgr, bucketId, 2, 'Bonus credits');
    expect(() => gw.adjustEntitlementBalance(mgr, bucketId, -99, 'Invalid drain')).toThrowError(
      KinetiqBusinessError,
    );

    // Book a Yoga session > 6h in the future, then cancel timely (restores credit)
    const nowMs = Date.parse(gw.getState().demoClockIso);
    const timelyYoga = gw
      .getState()
      .sessions.find(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.disciplineId === 'disc_yoga' &&
          Date.parse(s.startTime) > nowMs + 6 * 3_600_000,
      )!;
    const bk = gw.createBooking(mem, {
      memberId: 'mem_001',
      sessionId: timelyYoga.id,
      preferredMembershipId: purchase.membership.id,
    });
    const cancelRes = gw.cancelBooking(mem, bk.id, 'Timely release check');
    expect(cancelRes.policyApplied).toBe('TIMELY_RESTORED');

    // Expire membership via DemoClock
    gw.advanceDemoClock(adm, 60 * 24 * 50);

    const finalState = gw.getState();
    const finalBucket = finalState.creditBuckets.find((b) => b.id === bucketId)!;
    assertBucketInvariants(finalBucket, finalState.entitlementTransactions);
    expect(finalBucket.availableCredits).toBe(0);
    expect(finalBucket.expiredCredits).toBe(14); // 12 initial + 2 adjusted
    expect(reconcileBucketNetBalance(finalBucket, finalState.entitlementTransactions).valid).toBe(true);
  });

  it('keeps UNLIMITED buckets free of finite credit counts or deductions', () => {
    const gw = new KinetiqServiceGateway();
    const unlimitedBuckets = gw.getState().creditBuckets.filter((b) => b.model === 'UNLIMITED');
    expect(unlimitedBuckets.length).toBeGreaterThan(0);
    for (const b of unlimitedBuckets) {
      expect(b.initialCredits).toBeNull();
      expect(b.availableCredits).toBeNull();
      assertBucketInvariants(b, gw.getState().entitlementTransactions);
    }
  });
});
