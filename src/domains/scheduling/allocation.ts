import { addMinutesIso, intervalsOverlap, isPointInHalfOpenInterval } from '../shared/time';
import {
  ClassSession,
  EquipmentItem,
  FacilityClosure,
  KinetiqDatabaseState,
} from '../shared/types';

export interface SessionEquipmentExclusion {
  excludeBookingId?: string;
  excludeHoldId?: string;
  excludeMemberId?: string;
  excludeTrialId?: string;
  excludeGuestPassId?: string;
}

export interface IntervalEquipmentExclusion {
  excludeSessionId?: string;
  excludeTrialId?: string;
  excludeGuestPassId?: string;
}

export function getRequiredEquipmentType(
  state: KinetiqDatabaseState,
  session: Pick<ClassSession, 'serviceId' | 'disciplineId'>,
): string | undefined {
  const service = state.services.find((sv) => sv.id === session.serviceId);
  const discipline = state.disciplines.find((d) => d.id === session.disciplineId);
  return service?.requiresEquipmentType ?? discipline?.requiresSpecificEquipmentType;
}

/**
 * Authoritative half-open [start, end) point-in-time closure lookup (R7-02).
 * Exact startTime is blocked; exact endTime is permitted.
 */
export function findClosureCoveringPoint(
  state: KinetiqDatabaseState,
  atIso: string,
  areaId?: string,
): FacilityClosure | undefined {
  return state.closures.find(
    (c) =>
      (!c.areaId || (areaId !== undefined && c.areaId === areaId)) &&
      isPointInHalfOpenInterval(atIso, c.startTime, c.endTime),
  );
}

/**
 * Authoritative interval [start, end) closure lookup (used for booking/trial/guest-pass windows).
 */
export function findClosureOverlappingInterval(
  state: KinetiqDatabaseState,
  startIso: string,
  endIso: string,
  areaId?: string,
): FacilityClosure | undefined {
  return state.closures.find(
    (c) =>
      (!c.areaId || (areaId !== undefined && c.areaId === areaId)) &&
      intervalsOverlap(startIso, endIso, c.startTime, c.endTime),
  );
}

/**
 * Single source of truth for equipment IDs already held inside a given session
 * across ALL concurrent holders: Bookings, BookingHolds, TrialAppointments, and GuestPasses (R7-01).
 */
export function collectSessionReservedEquipmentIds(
  state: KinetiqDatabaseState,
  sessionId: string,
  exclusion: SessionEquipmentExclusion = {},
): Set<string> {
  const used = new Set<string>();

  for (const b of state.bookings) {
    if (
      b.sessionId === sessionId &&
      b.id !== exclusion.excludeBookingId &&
      (b.status === 'CONFIRMED' || b.status === 'ATTENDED') &&
      b.allocatedEquipmentId
    ) {
      used.add(b.allocatedEquipmentId);
    }
  }

  for (const h of state.bookingHolds) {
    if (
      h.sessionId === sessionId &&
      h.status === 'ACTIVE' &&
      h.id !== exclusion.excludeHoldId &&
      (!exclusion.excludeMemberId || h.memberId !== exclusion.excludeMemberId) &&
      h.allocatedEquipmentId
    ) {
      used.add(h.allocatedEquipmentId);
    }
  }

  for (const t of state.trialAppointments ?? []) {
    if (
      t.sessionId === sessionId &&
      t.id !== exclusion.excludeTrialId &&
      (t.status === 'SCHEDULED' || t.status === 'ARRIVED') &&
      t.allocatedEquipmentId
    ) {
      used.add(t.allocatedEquipmentId);
    }
  }

  for (const gp of state.guestPasses ?? []) {
    if (
      gp.sessionId === sessionId &&
      gp.id !== exclusion.excludeGuestPassId &&
      (gp.status === 'RESERVED' || gp.status === 'ARRIVED' || gp.status === 'USED') &&
      gp.allocatedEquipmentId
    ) {
      used.add(gp.allocatedEquipmentId);
    }
  }

  return used;
}

/**
 * Single source of truth validating whether a physical equipment item is operational
 * and completely unbooked across [startTime, endTimeWithBuffer) by ANY session, resource allocation,
 * trial appointment, or active guest pass (R7-01).
 */
export function isEquipmentOperationalAndAvailableInInterval(
  state: KinetiqDatabaseState,
  item: EquipmentItem,
  startTime: string,
  endTimeWithBuffer: string,
  exclusionOrSessionId?: string | IntervalEquipmentExclusion,
): boolean {
  if (item.technicalStatus !== 'OPERATIONAL') {
    return false;
  }

  const exclusion: IntervalEquipmentExclusion =
    typeof exclusionOrSessionId === 'string'
      ? { excludeSessionId: exclusionOrSessionId }
      : (exclusionOrSessionId ?? {});

  const overlappingAllocation = state.resourceAllocations.some(
    (alloc) =>
      alloc.resourceKind === 'EQUIPMENT' &&
      alloc.resourceId === item.id &&
      alloc.status !== 'RELEASED' &&
      alloc.sessionId !== exclusion.excludeSessionId &&
      intervalsOverlap(startTime, endTimeWithBuffer, alloc.startTime, alloc.bufferEndTime),
  );
  if (overlappingAllocation) return false;

  const overlappingTrialEq = (state.trialAppointments ?? []).some((t) => {
    if (t.status !== 'SCHEDULED' && t.status !== 'ARRIVED') return false;
    if (t.id === exclusion.excludeTrialId) return false;
    if (t.sessionId && t.sessionId === exclusion.excludeSessionId) return false;
    if (t.allocatedEquipmentId !== item.id) return false;
    return intervalsOverlap(startTime, endTimeWithBuffer, t.startTime, t.endTime);
  });
  if (overlappingTrialEq) return false;

  const overlappingGuestEq = (state.guestPasses ?? []).some((gp) => {
    if (gp.status !== 'RESERVED' && gp.status !== 'ARRIVED' && gp.status !== 'USED') return false;
    if (gp.id === exclusion.excludeGuestPassId) return false;
    if (!gp.sessionId || gp.sessionId === exclusion.excludeSessionId) return false;
    if (gp.allocatedEquipmentId !== item.id) return false;
    const gpSes = state.sessions.find((s) => s.id === gp.sessionId);
    if (!gpSes || gpSes.status === 'CANCELLED') return false;
    const gpBufferEnd = addMinutesIso(gpSes.endTime, gpSes.cleaningBufferMinutes);
    return intervalsOverlap(startTime, endTimeWithBuffer, gpSes.startTime, gpBufferEnd);
  });
  if (overlappingGuestEq) return false;

  const overlappingSession = state.sessions.some((s) => {
    if (s.id === exclusion.excludeSessionId || s.status === 'CANCELLED') return false;
    const sBufferEnd = addMinutesIso(s.endTime, s.cleaningBufferMinutes);
    return (
      s.allocatedEquipmentIds.includes(item.id) &&
      intervalsOverlap(startTime, endTimeWithBuffer, s.startTime, sBufferEnd)
    );
  });

  return !overlappingSession;
}

export function getOperationalEquipmentForSession(
  state: KinetiqDatabaseState,
  session: ClassSession,
): EquipmentItem[] {
  const eqType = getRequiredEquipmentType(state, session);
  if (!eqType) return [];

  const sessionEndWithBuffer = addMinutesIso(session.endTime, session.cleaningBufferMinutes);
  return state.equipment.filter(
    (item) =>
      item.areaId === session.areaId &&
      item.equipmentType === eqType &&
      isEquipmentOperationalAndAvailableInInterval(state, item, session.startTime, sessionEndWithBuffer, {
        excludeSessionId: session.id,
      }),
  );
}

/**
 * Finds the next free operational equipment unit in a session after accounting for ALL active holders.
 */
export function findAvailableEquipmentUnitForSession(
  state: KinetiqDatabaseState,
  session: ClassSession,
  exclusion: SessionEquipmentExclusion = {},
): EquipmentItem | undefined {
  const operationalList = getOperationalEquipmentForSession(state, session);
  if (operationalList.length === 0) return undefined;
  const reservedIds = collectSessionReservedEquipmentIds(state, session.id, exclusion);
  return operationalList.find((unit) => !reservedIds.has(unit.id));
}

/**
 * Finds the next free operational equipment unit across a standalone [start, end) time window.
 */
export function findAvailableEquipmentUnitForInterval(
  state: KinetiqDatabaseState,
  areaId: string,
  equipmentType: string,
  startTime: string,
  endTimeWithBuffer: string,
  exclusion: IntervalEquipmentExclusion = {},
): EquipmentItem | undefined {
  return state.equipment.find(
    (eq) =>
      eq.areaId === areaId &&
      eq.equipmentType === equipmentType &&
      isEquipmentOperationalAndAvailableInInterval(state, eq, startTime, endTimeWithBuffer, exclusion),
  );
}
