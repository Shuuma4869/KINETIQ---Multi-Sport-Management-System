import {
  addMinutesIso,
  getVnTimeHm,
  intervalsOverlap,
  isValidIso,
  parseMs,
} from '../shared/time';
import {
  ClassSession,
  GuestPass,
  KinetiqDatabaseState,
  TrialAppointment,
} from '../shared/types';

export interface OperatingHoursImpactResult {
  impactedSessionsCount: number;
  impactedBookingCount: number;
  impactedHoldsCount: number;
  impactedTrialsCount: number;
  impactedGuestPassesCount: number;
  impactedSessions: Array<{
    id: string;
    titleVi: string;
    titleEn: string;
    startTime: string;
    endTime: string;
    deliveryMode: ClassSession['deliveryMode'];
    confirmedBookings: number;
  }>;
  impactedTrials: Array<{
    id: string;
    leadId: string;
    startTime: string;
    endTime: string;
  }>;
  sampleSessionIds: string[];
}

export interface FacilityClosureImpactResult {
  areaValid: boolean;
  affectedSessions: ClassSession[];
  affectedBookingsCount: number;
  affectedHoldsCount: number;
  affectedTrialsCount: number;
  affectedTrials: TrialAppointment[];
  affectedGuestPassesCount: number;
  affectedGuestPasses: GuestPass[];
  activeVisitsInScopeCount: number;
}

/**
 * Shared operational impact evaluator for CenterSettings opening-hour changes.
 * Both UI preview and transactional commit read this single source of truth (R6-B05).
 */
export function evaluateOperatingHoursImpact(
  state: KinetiqDatabaseState,
  patch: { openHour?: string; closeHour?: string },
): OperatingHoursImpactResult {
  const nextOpen = patch.openHour ?? state.settings.openHour;
  const nextClose = patch.closeHour ?? state.settings.closeHour;
  const nowMs = parseMs(state.demoClockIso);

  const impactedSessions = state.sessions.filter((s) => {
    if (s.status === 'CANCELLED' || s.status === 'COMPLETED' || parseMs(s.endTime) < nowMs) {
      return false;
    }
    const startHm = getVnTimeHm(s.startTime);
    const endHm = getVnTimeHm(s.endTime);
    return startHm < nextOpen || endHm > nextClose;
  });

  const impactedBookingCount = impactedSessions.reduce(
    (sum, s) =>
      sum +
      state.bookings.filter((b) => b.sessionId === s.id && b.status === 'CONFIRMED').length,
    0,
  );
  const impactedHoldsCount = impactedSessions.reduce(
    (sum, s) =>
      sum +
      state.bookingHolds.filter((h) => h.sessionId === s.id && h.status === 'ACTIVE').length,
    0,
  );
  const impactedTrials = (state.trialAppointments ?? []).filter((t) => {
    if ((t.status !== 'SCHEDULED' && t.status !== 'ARRIVED') || parseMs(t.endTime) < nowMs) {
      return false;
    }
    const startHm = getVnTimeHm(t.startTime);
    const endHm = getVnTimeHm(t.endTime);
    return startHm < nextOpen || endHm > nextClose;
  });

  const impactedSessionIdSet = new Set(impactedSessions.map((s) => s.id));
  const impactedGuestPassesCount = (state.guestPasses ?? []).filter(
    (gp) =>
      gp.sessionId &&
      impactedSessionIdSet.has(gp.sessionId) &&
      (gp.status === 'RESERVED' || gp.status === 'ARRIVED'),
  ).length;

  return {
    impactedSessionsCount: impactedSessions.length,
    impactedBookingCount,
    impactedHoldsCount,
    impactedTrialsCount: impactedTrials.length,
    impactedGuestPassesCount,
    impactedSessions: impactedSessions.map((s) => ({
      id: s.id,
      titleVi: s.titleVi,
      titleEn: s.titleEn,
      startTime: s.startTime,
      endTime: s.endTime,
      deliveryMode: s.deliveryMode,
      confirmedBookings: state.bookings.filter((b) => b.sessionId === s.id && b.status === 'CONFIRMED').length,
    })),
    impactedTrials: impactedTrials.map((t) => ({
      id: t.id,
      leadId: t.leadId,
      startTime: t.startTime,
      endTime: t.endTime,
    })),
    sampleSessionIds: impactedSessions.slice(0, 5).map((s) => s.id),
  };
}

/**
 * Shared operational impact evaluator for FacilityClosure creation & preview (R6-B04, R6-B05).
 * Evaluates sessions (including cleaning buffer), confirmed bookings, active holds,
 * active/arrived trial appointments, and active in-facility visits.
 */
export function evaluateClosureImpact(
  state: KinetiqDatabaseState,
  input: { areaId?: string; startTime: string; endTime: string },
): FacilityClosureImpactResult {
  const areaValid = !input.areaId || state.areas.some((a) => a.id === input.areaId);
  if (!areaValid || !isValidIso(input.startTime) || !isValidIso(input.endTime)) {
    return {
      areaValid,
      affectedSessions: [],
      affectedBookingsCount: 0,
      affectedHoldsCount: 0,
      affectedTrialsCount: 0,
      affectedTrials: [],
      affectedGuestPassesCount: 0,
      affectedGuestPasses: [],
      activeVisitsInScopeCount: 0,
    };
  }

  const affectedSessions = state.sessions.filter(
    (s) =>
      s.status !== 'CANCELLED' &&
      s.status !== 'COMPLETED' &&
      (!input.areaId || s.areaId === input.areaId) &&
      intervalsOverlap(
        s.startTime,
        addMinutesIso(s.endTime, s.cleaningBufferMinutes),
        input.startTime,
        input.endTime,
      ),
  );
  const sessionIdSet = new Set(affectedSessions.map((s) => s.id));
  const affectedBookingsCount = state.bookings.filter(
    (b) => sessionIdSet.has(b.sessionId) && b.status === 'CONFIRMED',
  ).length;
  const affectedHoldsCount = state.bookingHolds.filter(
    (h) => sessionIdSet.has(h.sessionId) && h.status === 'ACTIVE',
  ).length;
  const affectedTrials = (state.trialAppointments ?? []).filter(
    (t) =>
      (t.status === 'SCHEDULED' || t.status === 'ARRIVED') &&
      (!input.areaId || t.areaId === input.areaId) &&
      intervalsOverlap(t.startTime, t.endTime, input.startTime, input.endTime),
  );
  const affectedGuestPasses = (state.guestPasses ?? []).filter(
    (gp) =>
      (gp.status === 'RESERVED' || gp.status === 'ARRIVED') &&
      gp.sessionId &&
      sessionIdSet.has(gp.sessionId),
  );

  const nowMs = parseMs(state.demoClockIso);
  const closureCoversNow = parseMs(input.startTime) <= nowMs && nowMs < parseMs(input.endTime);
  const activeVisitsInScopeCount = !closureCoversNow
    ? 0
    : input.areaId
      ? state.zoneAccesses.filter((z) => z.areaId === input.areaId && z.status !== 'EXITED').length
      : state.visits.filter((v) => v.status === 'IN_FACILITY').length;

  return {
    areaValid,
    affectedSessions,
    affectedBookingsCount,
    affectedHoldsCount,
    affectedTrialsCount: affectedTrials.length,
    affectedTrials,
    affectedGuestPassesCount: affectedGuestPasses.length,
    affectedGuestPasses,
    activeVisitsInScopeCount,
  };
}
