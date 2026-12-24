import { describe, expect, it } from 'vitest';
import { computeSpatialAreaMetrics } from '../domains/reporting/spatialAnalytics';
import { KinetiqBusinessError } from '../domains/shared/errors';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('KINETIQ Phase 4 Business & Domain Hardening Regressions', () => {
  it('P4-01: enterZone enforces opening hours, zone closure, booking arrival window & single-zone live physical occupancy', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const mem = actor(gw, 'member@kinetiq.demo');

    const bkPil = gw.createBooking(mem, {
      memberId: 'mem_001',
      sessionId: 'ses_pilates_demo04',
    });
    expect(bkPil.status).toBe('CONFIRMED');

    const visit = gw.checkInMember(rec, { memberIdOrQr: 'mem_001', method: 'QR_SCAN' });
    // mem_001 enters Gym open floor first
    const z1 = gw.enterZone(rec, { visitId: visit.id, areaId: 'area_gym' });
    expect(z1.status).toBe('IN_ZONE');

    // Early arrival at 09:00 for 18:00 ses_pilates_demo04 must fail instead of bypassing via bookingId
    expect(() => gw.enterZone(rec, { visitId: visit.id, areaId: 'area_pilates', bookingId: bkPil.id })).toThrowError(
      KinetiqBusinessError,
    );

    // Create a closure on area_pt and block zone entry immediately even when member holds All Access
    gw.createFacilityClosure(mgr, {
      areaId: 'area_pt',
      titleVi: 'Vệ sinh máy PT',
      titleEn: 'PT Zone Sanitizing',
      startTime: '2026-12-15T06:00:00+07:00',
      endTime: '2026-12-15T22:00:00+07:00',
      reason: 'Scheduled deep clean',
    });
    expect(() => gw.enterZone(rec, { visitId: visit.id, areaId: 'area_pt' })).toThrowError(
      KinetiqBusinessError,
    );

    // Check out closes any open zone records cleanly
    gw.checkOutMember(rec, visit.id);
    const activeAfterCheckout = gw
      .getState()
      .zoneAccesses.filter((z) => z.visitId === visit.id && z.status !== 'EXITED');
    expect(activeAfterCheckout).toHaveLength(0);
  });

  it('P4-02: Inactive plans and inactive disciplines block sales, trial registration, sessions & PT bookings', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const mem = actor(gw, 'member@kinetiq.demo');

    gw.updatePlanStatus(mgr, 'plan_yoga_flex', false);
    expect(() =>
      gw.purchaseMembership(mem, {
        memberId: 'mem_001',
        planId: 'plan_yoga_flex',
        paymentMethod: 'ONLINE_DEMO_SUCCESS',
      }),
    ).toThrowError(KinetiqBusinessError);

    gw.updateDiscipline(mgr, 'disc_dance', { isActive: false });
    expect(() =>
      gw.submitTrialLead({
        fullName: 'Inactive Test Lead',
        phone: '0919001122',
        email: 'inactive.dance@test.demo',
        interestedDisciplineId: 'disc_dance',
        preferredTimeSlot: '18:00 - 20:00',
        consentAccepted: true,
      }),
    ).toThrowError(KinetiqBusinessError);

    expect(() =>
      gw.createSession(mgr, {
        serviceId: 'srv_dance_shuffle',
        areaId: 'area_dance',
        trainerId: 'trn_05',
        startTime: '2026-12-19T18:00:00+07:00',
        publishImmediately: true,
      }),
    ).toThrowError(KinetiqBusinessError);
  });

  it('P4-03: Scheduling a trial requires an explicit session or timestamp within facility hours', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');

    const lead = gw.submitTrialLead({
      fullName: 'Trial Slot Test',
      phone: '0908887766',
      email: 'trialslot@test.demo',
      interestedDisciplineId: 'disc_pilates_reformer',
      preferredTimeSlot: '18:00 - 20:00',
      consentAccepted: true,
    });

    // Reject scheduling without slot or session
    expect(() => gw.updateLeadStatus(rec, lead.id, 'TRIAL_SCHEDULED', 'No slot provided')).toThrowError(
      KinetiqBusinessError,
    );

    // Reject out-of-hours custom slot
    expect(() =>
      gw.updateLeadStatus(rec, lead.id, 'TRIAL_SCHEDULED', 'Late slot', undefined, '2026-12-16T23:00:00+07:00'),
    ).toThrowError(KinetiqBusinessError);

    // Accept upcoming published trial-eligible session
    const nowIso = gw.getState().demoClockIso;
    const ses = gw.getState().sessions.find((s) => s.status === 'PUBLISHED' && s.isTrialEligible && s.startTime > nowIso)!;
    const scheduled = gw.updateLeadStatus(rec, lead.id, 'TRIAL_SCHEDULED', 'Matched studio trial', ses.id);
    expect(scheduled.trialSessionId).toBe(ses.id);
    expect(scheduled.trialScheduledAt).toBe(ses.startTime);
  });

  it('P4-04: CenterSettings & FacilityClosure impact preview and atomic closure cancellation restore 100% credits', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const ses = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;

    // Test settings validation & update
    expect(() => gw.updateCenterSettings(mgr, { openHour: '21:00', closeHour: '08:00' })).toThrowError(
      KinetiqBusinessError,
    );
    const updated = gw.updateCenterSettings(mgr, { cancellationDeadlineHours: 6 });
    expect(updated.cancellationDeadlineHours).toBe(6);

    // Preview impact on ses_pilates_demo04 window & capture pre-closure credits + ledger state
    const impactedBookingsBefore = gw
      .getState()
      .bookings.filter((b) => b.sessionId === ses.id && b.status === 'CONFIRMED');
    const sampleBk = impactedBookingsBefore.find((b) => {
      const bkt = gw.getState().creditBuckets.find((cb) => cb.id === b.bucketId);
      return bkt && bkt.model !== 'UNLIMITED';
    }) ?? impactedBookingsBefore[0];
    const sampleBucketBefore = gw.getState().creditBuckets.find((cb) => cb.id === sampleBk.bucketId)!;
    const availBefore = sampleBucketBefore.availableCredits;
    const releaseTxCountBefore = gw
      .getState()
      .entitlementTransactions.filter((t) => t.type === 'RELEASE').length;
    const notifCountBefore = gw.getState().notifications.length;

    const preview = gw.previewFacilityClosureImpact({
      areaId: 'area_pilates',
      startTime: ses.startTime,
      endTime: ses.endTime,
    });
    expect(preview.affectedSessions.some((s) => s.id === ses.id)).toBe(true);
    expect(preview.affectedBookingsCount).toBe(impactedBookingsBefore.length);

    // Creating closure with CANCEL_AND_RESTORE cancels affected sessions, releases credits, and notifies members
    const closure = gw.createFacilityClosure(mgr, {
      areaId: 'area_pilates',
      titleVi: 'Bảo dưỡng khẩn cấp studio',
      titleEn: 'Emergency studio inspection',
      startTime: ses.startTime,
      endTime: ses.endTime,
      reason: 'Safety verification',
      handleAffectedSessions: 'CANCEL_AND_RESTORE',
    });
    expect(closure.cancelledSessionIds).toContain(ses.id);
    expect(gw.getState().sessions.find((s) => s.id === ses.id)?.status).toBe('CANCELLED');
    expect(gw.getState().bookings.find((b) => b.id === sampleBk.id)?.status).toBe('CANCELLED_BY_CENTER');

    const sampleBucketAfter = gw.getState().creditBuckets.find((cb) => cb.id === sampleBk.bucketId)!;
    if (sampleBucketAfter.model !== 'UNLIMITED' && availBefore !== null) {
      expect(sampleBucketAfter.availableCredits).toBe(availBefore + 1);
      const releaseTxCountAfter = gw
        .getState()
        .entitlementTransactions.filter((t) => t.type === 'RELEASE').length;
      expect(releaseTxCountAfter).toBeGreaterThan(releaseTxCountBefore);
    }
    expect(gw.getState().notifications.length).toBeGreaterThan(notifCountBefore);
  });

  it('P4-05: Admin last-account safeguards & STANDARD spatial mode return authoritative area metrics', () => {
    const gw = new KinetiqServiceGateway();
    const adm = actor(gw, 'admin@kinetiq.demo')!;
    const trnAcc = actor(gw, 'trainer@kinetiq.demo')!;

    // Cannot suspend or demote the sole active SYSTEM_ADMIN
    expect(() => gw.updateAccountStatus(adm, adm.id, 'SUSPENDED')).toThrowError(KinetiqBusinessError);
    expect(() => gw.updateAccountRole(adm, adm.id, 'MANAGER')).toThrowError(KinetiqBusinessError);

    // Cannot promote staff without trainerId to TRAINER or assign PUBLIC role
    const recAcc = actor(gw, 'reception@kinetiq.demo')!;
    expect(() => gw.updateAccountRole(adm, recAcc.id, 'TRAINER')).toThrowError(KinetiqBusinessError);
    expect(() => gw.updateAccountRole(adm, trnAcc.id, 'PUBLIC')).toThrowError(KinetiqBusinessError);

    // STANDARD mode reports real floorplan sqm and capacity cleanly
    const pilArea = gw.getState().areas.find((a) => a.id === 'area_pilates')!;
    const metric = computeSpatialAreaMetrics(gw.getState(), pilArea, 'STANDARD');
    expect(metric.numerator).toBe(pilArea.areaSqm);
    expect(metric.denominator).toBe(pilArea.capacity);
    expect(metric.hasData).toBe(true);
  });

  it('P4-06: Idempotency guards reject differing startsAt or preferredMembershipId reuse', () => {
    const gw = new KinetiqServiceGateway();
    const mem = actor(gw, 'member@kinetiq.demo');

    const p1 = gw.purchaseMembership(mem, {
      memberId: 'mem_001',
      planId: 'plan_yoga_flex',
      paymentMethod: 'ONLINE_DEMO_SUCCESS',
      startsAt: '2026-12-16T00:00:00+07:00',
      idempotencyKey: 'idem_p4_purchase_1',
    });
    expect(() =>
      gw.purchaseMembership(mem, {
        memberId: 'mem_001',
        planId: 'plan_yoga_flex',
        paymentMethod: 'ONLINE_DEMO_SUCCESS',
        startsAt: '2026-12-20T00:00:00+07:00',
        idempotencyKey: 'idem_p4_purchase_1',
      }),
    ).toThrowError(KinetiqBusinessError);

    const bk = gw.createBooking(mem, {
      memberId: 'mem_001',
      sessionId: 'ses_pilates_demo04',
      idempotencyKey: 'idem_p4_bk_1',
    });
    expect(bk.status).toBe('CONFIRMED');
    // Same key + exact payload replays safely
    const replay = gw.createBooking(mem, {
      memberId: 'mem_001',
      sessionId: 'ses_pilates_demo04',
      idempotencyKey: 'idem_p4_bk_1',
    });
    expect(replay.id).toBe(bk.id);
    // Same key + differing preferredMembershipId must be rejected
    expect(() =>
      gw.createBooking(mem, {
        memberId: 'mem_001',
        sessionId: 'ses_pilates_demo04',
        preferredMembershipId: p1.membership.id,
        idempotencyKey: 'idem_p4_bk_1',
      }),
    ).toThrowError(KinetiqBusinessError);
  });
});
