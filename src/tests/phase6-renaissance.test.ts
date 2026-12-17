import { describe, expect, it } from 'vitest';
import { getClassArrivalWindowMinutes } from '../domains/bookings/specifications';
import { assertBucketInvariants, reconcileBucketNetBalance } from '../domains/entitlements/ledger';
import {
  evaluateClosureImpact,
  evaluateOperatingHoursImpact,
} from '../domains/scheduling/impact';
import { KinetiqBusinessError } from '../domains/shared/errors';
import { addMinutesIso, parseMs } from '../domains/shared/time';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';
import { ASSET_MANIFEST_BY_DOMAIN_TYPE } from '../widgets/facility-viewer/spatial/assets/assetManifest';
import {
  buildCanonicalSpatialFacility,
  projectWorldToPlan2D,
} from '../widgets/facility-viewer/spatial/model/canonicalFacility';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('KINETIQ Phase 6 Architectural Renaissance & Domain Hardening Suite (R6-B01..R6-B08)', () => {
  it('R6-B01: Separates classArrivalOpenBeforeMinutes from attendanceOpenBeforeMinutes with zero arbitrary multiplier coupling', () => {
    const gw = new KinetiqServiceGateway();
    const adm = actor(gw, 'admin@kinetiq.demo');

    expect(gw.getState().settings.classArrivalOpenBeforeMinutes).toBe(45);
    expect(getClassArrivalWindowMinutes(gw.getState())).toBe(45);

    gw.updateCenterSettings(adm, {
      attendanceOpenBeforeMinutes: 25,
      classArrivalOpenBeforeMinutes: 50,
    });
    expect(gw.getState().settings.attendanceOpenBeforeMinutes).toBe(25);
    expect(getClassArrivalWindowMinutes(gw.getState())).toBe(50);

    gw.updateCenterSettings(adm, {
      attendanceOpenBeforeMinutes: 10,
    });
    expect(getClassArrivalWindowMinutes(gw.getState())).toBe(50);
  });

  it('R6-B02: Enforces strict TrialAppointment state machine, historicalEquipmentId retention & audited correction', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const adm = actor(gw, 'admin@kinetiq.demo');
    const demo04 = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;

    const lead = gw.submitTrialLead({
      fullName: 'Phase 6 State Machine Guest',
      phone: '0908887766',
      email: 'p6.statemachine@test.demo',
      interestedDisciplineId: 'disc_pilates_reformer',
      preferredTimeSlot: 'Today',
      consentAccepted: true,
    });

    const trial = gw.scheduleTrialAppointment(rec, {
      leadId: lead.id,
      sessionId: demo04.id,
      startTime: demo04.startTime,
    });
    expect(trial.status).toBe('SCHEDULED');
    expect(trial.allocatedEquipmentId).toBeTruthy();
    const assignedUnitId = trial.allocatedEquipmentId!;

    // Reject premature COMPLETED before ARRIVED
    expect(() =>
      gw.markTrialAttendance(rec, trial.id, 'COMPLETED'),
    ).toThrowError(KinetiqBusinessError);

    // Reject premature NO_SHOW before startTime + noShowFinalizeAfterMinutes
    expect(() =>
      gw.markTrialAttendance(rec, trial.id, 'NO_SHOW'),
    ).toThrowError(KinetiqBusinessError);

    // Advance clock into class arrival window (startTime - 15m), check in as ARRIVED
    const nowMs = parseMs(gw.getState().demoClockIso);
    const arrivalTargetMs = parseMs(demo04.startTime) - 15 * 60_000;
    const minsToArrival = Math.max(1, Math.ceil((arrivalTargetMs - nowMs) / 60_000));
    gw.advanceDemoClock(adm, minsToArrival);

    const arrived = gw.markTrialAttendance(rec, trial.id, 'ARRIVED');
    expect(arrived.status).toBe('ARRIVED');
    expect(arrived.arrivedAt).toBeTruthy();

    // Reject COMPLETED before class startTime
    expect(() =>
      gw.markTrialAttendance(rec, trial.id, 'COMPLETED'),
    ).toThrowError(KinetiqBusinessError);

    // Advance past startTime and mark COMPLETED; equipment released but historicalEquipmentId preserved
    gw.advanceDemoClock(adm, 20);
    const completed = gw.markTrialAttendance(rec, trial.id, 'COMPLETED');
    expect(completed.status).toBe('COMPLETED');
    expect(completed.completedAt).toBeTruthy();
    expect(completed.allocatedEquipmentId).toBeUndefined();
    expect(completed.historicalEquipmentId).toBe(assignedUnitId);

    // Duplicate outcome via regular command rejected
    expect(() =>
      gw.markTrialAttendance(rec, trial.id, 'COMPLETED'),
    ).toThrowError(KinetiqBusinessError);

    // Terminal COMPLETED trial cannot be corrected backwards via correctTrialAttendance
    expect(() =>
      gw.correctTrialAttendance(mgr, {
        trialAppointmentId: trial.id,
        targetOutcome: 'ARRIVED',
        reason: 'Attempted revert',
      }),
    ).toThrowError(KinetiqBusinessError);

    // Verify audited correction from NO_SHOW -> ARRIVED on a second trial after no-show cutoff
    const lead2 = gw.submitTrialLead({
      fullName: 'Phase 6 Late Arrival Guest',
      phone: '0908887755',
      email: 'p6.latearrival@test.demo',
      interestedDisciplineId: 'disc_gym',
      preferredTimeSlot: 'Afternoon',
      consentAccepted: true,
    });
    const futureTrialStart = addMinutesIso(gw.getState().demoClockIso, 30);
    const trial2 = gw.scheduleTrialAppointment(rec, {
      leadId: lead2.id,
      startTime: futureTrialStart,
    });
    const minsToNoShow =
      Math.max(
        1,
        Math.ceil(
          (parseMs(trial2.startTime) +
            gw.getState().settings.noShowFinalizeAfterMinutes * 60_000 -
            parseMs(gw.getState().demoClockIso)) /
            60_000,
        ),
      ) + 1;
    gw.advanceDemoClock(adm, minsToNoShow);
    const noShow = gw.markTrialAttendance(rec, trial2.id, 'NO_SHOW');
    expect(noShow.status).toBe('NO_SHOW');

    expect(() =>
      gw.correctTrialAttendance(mgr, {
        trialAppointmentId: trial2.id,
        targetOutcome: 'ARRIVED',
        reason: '',
      }),
    ).toThrowError(KinetiqBusinessError);

    const corrected = gw.correctTrialAttendance(mgr, {
      trialAppointmentId: trial2.id,
      targetOutcome: 'ARRIVED',
      reason: 'Guest arrived late after traffic delay; approved by desk manager',
    });
    expect(corrected.status).toBe('ARRIVED');
    const auditHit = gw.getState().auditLogs.find(
      (a) => a.entityType === 'TrialAppointment' && a.action === 'TRIAL_ATTENDANCE_CORRECTED',
    );
    expect(auditHit).toBeTruthy();
  });

  it('R6-B03: Equipment maintenance tracks impactedTrialIds and resolves excess trial allocations cleanly without phantom credits', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const demo04 = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;

    const lead = gw.submitTrialLead({
      fullName: 'Maintenance Impact Trial Guest',
      phone: '0907771122',
      email: 'p6.maint.trial@test.demo',
      interestedDisciplineId: 'disc_pilates_reformer',
      preferredTimeSlot: 'Today',
      consentAccepted: true,
    });
    const trial = gw.scheduleTrialAppointment(rec, {
      leadId: lead.id,
      sessionId: demo04.id,
      startTime: demo04.startTime,
    });
    const trialEquipId = trial.allocatedEquipmentId!;
    const txCountBefore = gw.getState().entitlementTransactions.length;

    const maintRes = gw.setEquipmentMaintenance(
      mgr,
      trialEquipId,
      'UNDER_MAINTENANCE',
      'Kiểm tra lò xo Reformer',
      'Carriage spring inspection',
    );
    const impactCase = maintRes.impactCases.find(
      (c) => c.resolutionStatus === 'PENDING_MANAGER_DECISION',
    );
    expect(impactCase).toBeTruthy();
    expect(impactCase!.impactedTrialIds).toContain(trial.id);

    const resolved = gw.resolveMaintenanceImpactCase(
      mgr,
      impactCase!.id,
      'CANCEL_EXCESS_BOOKINGS',
      'Cancel trial over-capacity seat cleanly',
    );
    expect(resolved.resolutionStatus).toBe('PARTIAL_CANCELLED');
    const updatedTrial = gw.getState().trialAppointments.find((t) => t.id === trial.id)!;
    expect(updatedTrial.status).toBe('CANCELLED');
    expect(updatedTrial.allocatedEquipmentId).toBeUndefined();

    // Zero bogus membership entitlement transactions created for non-member trial lead
    expect(gw.getState().entitlementTransactions.length).toBe(txCountBefore);
  });

  it('R6-B04 & R6-B05: Closure validates areaId/reason & Shared Impact Engine catches setting conflicts consistently', () => {
    const gw = new KinetiqServiceGateway();
    const mgr = actor(gw, 'manager@kinetiq.demo');
    const demo04 = gw.getState().sessions.find((s) => s.id === 'ses_pilates_demo04')!;

    expect(() =>
      gw.createFacilityClosure(mgr, {
        areaId: 'area_non_existent',
        titleVi: 'Lỗi zone',
        titleEn: 'Invalid zone',
        startTime: demo04.startTime,
        endTime: demo04.endTime,
        reason: 'Test invalid zone',
        handleAffectedSessions: 'BLOCK_IF_CONFLICT',
      }),
    ).toThrowError(KinetiqBusinessError);

    const state = gw.getState();
    const evalHours = evaluateOperatingHoursImpact(state, {
      openHour: '11:00',
      closeHour: '18:00',
    });
    expect(evalHours.impactedSessionsCount).toBeGreaterThan(0);

    // Commit shrinking hours without acknowledgeConflicts must fail cleanly
    expect(() =>
      gw.updateCenterSettings(mgr, {
        openHour: '11:00',
        closeHour: '18:00',
      }),
    ).toThrowError(KinetiqBusinessError);

    const closureEval = evaluateClosureImpact(state, {
      areaId: 'area_pilates',
      startTime: demo04.startTime,
      endTime: demo04.endTime,
    });
    expect(closureEval.areaValid).toBe(true);
    expect(closureEval.affectedSessions.some((s) => s.id === demo04.id)).toBe(true);
  });

  it('R6-B06 & R6-B08: Idempotency replays identical mutations safely, rejects conflicts, and preserves bucket conservation', () => {
    const gw = new KinetiqServiceGateway();
    const mem = actor(gw, 'member@kinetiq.demo');

    const bk = gw.createBooking(mem, {
      memberId: 'mem_001',
      sessionId: 'ses_pilates_demo04',
    });

    const c1 = gw.cancelBooking(
      mem,
      bk.id,
      'Schedule change',
      'idem_cancel_bk_test_1',
    );
    const c2 = gw.cancelBooking(
      mem,
      bk.id,
      'Schedule change',
      'idem_cancel_bk_test_1',
    );
    expect(c2.booking.id).toBe(c1.booking.id);
    expect(c2.booking.status).toBe('CANCELLED_TIMELY');

    expect(() =>
      gw.cancelBooking(mem, bk.id, 'Different reason', 'idem_cancel_bk_test_1'),
    ).toThrowError(KinetiqBusinessError);

    const state = gw.getState();
    state.creditBuckets.forEach((b) => {
      assertBucketInvariants(b, state.entitlementTransactions);
      expect(reconcileBucketNetBalance(b, state.entitlementTransactions).valid).toBe(true);
    });
  });

  it('Stage 5 & 6 Spatial Parity: Canonical facility maps every domain unit 1:1 with monotone 2D SVG projection & fixture isolation', () => {
    const gw = new KinetiqServiceGateway();
    const db = gw.getState();
    const canonical = buildCanonicalSpatialFacility(db.areas, db.equipment);

    expect(canonical.zones.length).toBe(db.areas.length);
    expect(canonical.equipment.length).toBe(db.equipment.length);

    const eqIds = new Set(canonical.equipment.map((e) => e.equipmentId));
    canonical.fixtures.forEach((fx) => {
      expect(eqIds.has(fx.id)).toBe(false);
    });

    canonical.equipment.forEach((node) => {
      const entry = ASSET_MANIFEST_BY_DOMAIN_TYPE.get(node.equipmentType);
      expect(entry).toBeDefined();
      expect(entry?.assetId).toBe(node.assetId);
    });

    const p1 = projectWorldToPlan2D(1.8, 1.5, canonical.bounds, 920, 660, 34);
    const p2 = projectWorldToPlan2D(6.3, 4.5, canonical.bounds, 920, 660, 34);
    expect(p2.u).toBeGreaterThan(p1.u);
    expect(p2.v).toBeGreaterThan(p1.v);

    const nextIso = addMinutesIso(db.demoClockIso, 15);
    expect(nextIso).not.toBe(db.demoClockIso);
  });
});
