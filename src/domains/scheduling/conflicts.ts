import { KinetiqBusinessError } from '../shared/errors';
import {
  addMinutesIso,
  getVnDateKey,
  getVnDayOfWeek,
  getVnTimeHm,
  intervalsOverlap,
  isValidIso,
  parseMs,
} from '../shared/time';
import {
  ClassSession,
  EquipmentItem,
  KinetiqDatabaseState,
  TrainingArea,
} from '../shared/types';

export interface ScheduleConflictCheckInput {
  excludeSessionId?: string;
  disciplineId: string;
  areaId: string;
  trainerId: string;
  startTime: string;
  endTime: string;
  cleaningBufferMinutes: number;
  configuredCapacity: number;
  requiredEquipmentType?: string;
}

export interface ScheduleConflictResult {
  hasConflict: boolean;
  conflicts: Array<{
    code: 'TRAINER_UNAVAILABLE' | 'RESOURCE_UNAVAILABLE' | 'VALIDATION_ERROR';
    messageVi: string;
    messageEn: string;
  }>;
  eligibleEquipmentIds: string[];
  effectiveCapacity: number;
}

export function isEquipmentOperationalAndAvailableInInterval(
  state: KinetiqDatabaseState,
  item: EquipmentItem,
  startTime: string,
  endTimeWithBuffer: string,
  excludeSessionId?: string,
): boolean {
  if (item.technicalStatus !== 'OPERATIONAL') {
    return false;
  }

  // Check active resource allocations overlapping this interval
  const overlappingAllocation = state.resourceAllocations.some(
    (alloc) =>
      alloc.resourceKind === 'EQUIPMENT' &&
      alloc.resourceId === item.id &&
      alloc.status !== 'RELEASED' &&
      alloc.sessionId !== excludeSessionId &&
      intervalsOverlap(startTime, endTimeWithBuffer, alloc.startTime, alloc.bufferEndTime),
  );
  if (overlappingAllocation) return false;

  // Also check active trial appointments holding equipment cleanly
  const overlappingTrialEq = (state.trialAppointments ?? []).some((t) => {
    if (
      t.status !== 'SCHEDULED' &&
      t.status !== 'ARRIVED'
    ) {
      return false;
    }
    if (t.sessionId && t.sessionId === excludeSessionId) return false;
    if (t.allocatedEquipmentId !== item.id) return false;
    return intervalsOverlap(startTime, endTimeWithBuffer, t.startTime, t.endTime);
  });
  if (overlappingTrialEq) return false;

  // Also check other active sessions in same interval that explicitly hold this equipment
  const overlappingSession = state.sessions.some((s) => {
    if (s.id === excludeSessionId || s.status === 'CANCELLED') return false;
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
  const service = state.services.find((sv) => sv.id === session.serviceId);
  const discipline = state.disciplines.find((d) => d.id === session.disciplineId);
  const eqType = service?.requiresEquipmentType ?? discipline?.requiresSpecificEquipmentType;
  if (!eqType) return [];

  const sessionEndWithBuffer = addMinutesIso(session.endTime, session.cleaningBufferMinutes);
  return state.equipment.filter((item) => {
    if (item.areaId !== session.areaId || item.equipmentType !== eqType) return false;
    if (item.technicalStatus !== 'OPERATIONAL') return false;
    // Available if either already allocated to this session OR free across this interval
    const bookedElsewhere = state.sessions.some((other) => {
      if (other.id === session.id || other.status === 'CANCELLED') return false;
      const otherEnd = addMinutesIso(other.endTime, other.cleaningBufferMinutes);
      return (
        other.allocatedEquipmentIds.includes(item.id) &&
        intervalsOverlap(session.startTime, sessionEndWithBuffer, other.startTime, otherEnd)
      );
    });
    if (bookedElsewhere) return false;

    const trialHeldElsewhere = (state.trialAppointments ?? []).some((t) => {
      if (t.status !== 'SCHEDULED' && t.status !== 'ARRIVED') return false;
      if (t.sessionId === session.id) return false;
      return (
        t.allocatedEquipmentId === item.id &&
        intervalsOverlap(session.startTime, sessionEndWithBuffer, t.startTime, t.endTime)
      );
    });
    if (trialHeldElsewhere) return false;

    const guestHeldElsewhere = (state.guestPasses ?? []).some((gp) => {
      if (gp.status !== 'RESERVED' && gp.status !== 'USED') return false;
      if (!gp.sessionId || gp.sessionId === session.id || gp.allocatedEquipmentId !== item.id) return false;
      const gpSes = state.sessions.find((s) => s.id === gp.sessionId);
      if (!gpSes || gpSes.status === 'CANCELLED') return false;
      return intervalsOverlap(session.startTime, sessionEndWithBuffer, gpSes.startTime, gpSes.endTime);
    });
    return !guestHeldElsewhere;
  });
}

export function computeEffectiveSessionCapacity(
  state: KinetiqDatabaseState,
  session: ClassSession,
): {
  effectiveCapacity: number;
  confirmedBookings: number;
  activeHolds: number;
  trialAppointmentsCount: number;
  remainingSpots: number;
  rawRemainingSpots: number;
  operationalEquipmentCount: number | null;
} {
  const area = state.areas.find((a) => a.id === session.areaId);
  const roomCap = area?.capacity ?? session.configuredCapacity;
  const service = state.services.find((sv) => sv.id === session.serviceId);
  const discipline = state.disciplines.find((d) => d.id === session.disciplineId);
  const eqType = service?.requiresEquipmentType ?? discipline?.requiresSpecificEquipmentType;

  let operationalEquipmentCount: number | null = null;
  let effectiveCapacity = Math.min(roomCap, session.configuredCapacity);

  if (eqType) {
    const eligibleOperational = getOperationalEquipmentForSession(state, session);
    operationalEquipmentCount = eligibleOperational.length;
    effectiveCapacity = Math.min(effectiveCapacity, operationalEquipmentCount);
  }

  const confirmedBookings = state.bookings.filter(
    (b) =>
      b.sessionId === session.id &&
      (b.status === 'CONFIRMED' || b.status === 'ATTENDED'),
  ).length;

  const activeHolds = state.bookingHolds.filter(
    (h) => h.sessionId === session.id && h.status === 'ACTIVE',
  ).length;

  const trialAppointmentsCount = (state.trialAppointments ?? []).filter(
    (t) =>
      t.sessionId === session.id &&
      (t.status === 'SCHEDULED' || t.status === 'ARRIVED'),
  ).length;

  const guestPassesCount = (state.guestPasses ?? []).filter(
    (gp) =>
      gp.sessionId === session.id &&
      (gp.status === 'RESERVED' || gp.status === 'USED'),
  ).length;

  const rawRemainingSpots =
    effectiveCapacity - confirmedBookings - activeHolds - trialAppointmentsCount - guestPassesCount;
  const remainingSpots = Math.max(0, rawRemainingSpots);

  return {
    effectiveCapacity,
    confirmedBookings,
    activeHolds,
    trialAppointmentsCount,
    remainingSpots,
    rawRemainingSpots,
    operationalEquipmentCount,
  };
}

export function checkScheduleConflicts(
  state: KinetiqDatabaseState,
  input: ScheduleConflictCheckInput,
): ScheduleConflictResult {
  const conflicts: ScheduleConflictResult['conflicts'] = [];

  if (!isValidIso(input.startTime) || !isValidIso(input.endTime)) {
    return {
      hasConflict: true,
      conflicts: [
        {
          code: 'VALIDATION_ERROR',
          messageVi: 'Thời gian bắt đầu hoặc kết thúc buổi tập không hợp lệ.',
          messageEn: 'Malformed session start or end timestamp.',
        },
      ],
      eligibleEquipmentIds: [],
      effectiveCapacity: 0,
    };
  }

  if (parseMs(input.endTime) <= parseMs(input.startTime)) {
    return {
      hasConflict: true,
      conflicts: [
        {
          code: 'VALIDATION_ERROR',
          messageVi: 'Giờ kết thúc phải lớn hơn giờ bắt đầu buổi tập.',
          messageEn: 'Session end time must be strictly after start time.',
        },
      ],
      eligibleEquipmentIds: [],
      effectiveCapacity: 0,
    };
  }

  if (!Number.isInteger(input.configuredCapacity) || input.configuredCapacity <= 0) {
    return {
      hasConflict: true,
      conflicts: [
        {
          code: 'VALIDATION_ERROR',
          messageVi: 'Sức chứa buổi tập phải là số nguyên dương lớn hơn 0.',
          messageEn: 'Session configured capacity must be a positive integer.',
        },
      ],
      eligibleEquipmentIds: [],
      effectiveCapacity: 0,
    };
  }

  const endWithBuffer = addMinutesIso(input.endTime, Math.max(0, input.cleaningBufferMinutes));

  // Facility opening hours check (both start and end inside same operating day hours)
  const startDateKey = getVnDateKey(input.startTime);
  const endDateKey = getVnDateKey(input.endTime);
  const startHmGlobal = getVnTimeHm(input.startTime);
  const endHmGlobal = getVnTimeHm(input.endTime);
  if (
    startDateKey !== endDateKey ||
    startHmGlobal < state.settings.openHour ||
    endHmGlobal > state.settings.closeHour
  ) {
    conflicts.push({
      code: 'RESOURCE_UNAVAILABLE',
      messageVi: `Khung giờ ${startHmGlobal}–${endHmGlobal} nằm ngoài giờ hoạt động (${state.settings.openHour}–${state.settings.closeHour}).`,
      messageEn: `Interval ${startHmGlobal}–${endHmGlobal} exceeds facility hours (${state.settings.openHour}–${state.settings.closeHour}).`,
    });
  }

  const area: TrainingArea | undefined = state.areas.find((a) => a.id === input.areaId);
  if (!area) {
    conflicts.push({
      code: 'RESOURCE_UNAVAILABLE',
      messageVi: 'Không tìm thấy khu vực tập luyện.',
      messageEn: 'Training area not found.',
    });
  } else if (!area.supportedDisciplineIds.includes(input.disciplineId)) {
    conflicts.push({
      code: 'RESOURCE_UNAVAILABLE',
      messageVi: `Khu vực ${area.nameVi} không hỗ trợ bộ môn đã chọn.`,
      messageEn: `Area ${area.nameEn} does not support the selected discipline.`,
    });
  }

  // Facility closure check
  const closure = state.closures.find(
    (c) =>
      (!c.areaId || c.areaId === input.areaId) &&
      intervalsOverlap(input.startTime, endWithBuffer, c.startTime, c.endTime),
  );
  if (closure) {
    conflicts.push({
      code: 'RESOURCE_UNAVAILABLE',
      messageVi: `Trung tâm hoặc phòng tập đóng cửa trong khung giờ này: ${closure.titleVi}.`,
      messageEn: `Facility or room closed during this interval: ${closure.titleEn}.`,
    });
  }

  // Exclusive room overlap check (including buffer)
  if (area?.exclusiveForGroupClass) {
    const overlappingRoomSession = state.sessions.find((s) => {
      if (s.id === input.excludeSessionId || s.status === 'CANCELLED') return false;
      if (s.areaId !== input.areaId) return false;
      const sBufferEnd = addMinutesIso(s.endTime, s.cleaningBufferMinutes);
      return intervalsOverlap(input.startTime, endWithBuffer, s.startTime, sBufferEnd);
    });
    if (overlappingRoomSession) {
      conflicts.push({
        code: 'RESOURCE_UNAVAILABLE',
        messageVi: `Phòng ${area.nameVi} trùng lịch (bao gồm thời gian dọn phòng) với lớp "${overlappingRoomSession.titleVi}".`,
        messageEn: `Room ${area.nameEn} overlaps (including cleaning buffer) with "${overlappingRoomSession.titleEn}".`,
      });
    }
  }

  // Trainer qualification + overlap check
  const trainer = state.trainers.find((t) => t.id === input.trainerId);
  if (!trainer) {
    conflicts.push({
      code: 'TRAINER_UNAVAILABLE',
      messageVi: 'Không tìm thấy huấn luyện viên.',
      messageEn: 'Trainer not found.',
    });
  } else {
    if (!trainer.qualifiedDisciplineIds.includes(input.disciplineId)) {
      conflicts.push({
        code: 'TRAINER_UNAVAILABLE',
        messageVi: `HLV ${trainer.fullName} chưa được chứng nhận giảng dạy bộ môn này.`,
        messageEn: `Trainer ${trainer.fullName} is not qualified for this discipline.`,
      });
    }

    const overlappingTrainerSession = state.sessions.find((s) => {
      if (s.id === input.excludeSessionId || s.status === 'CANCELLED') return false;
      if (s.trainerId !== input.trainerId) return false;
      const sBufferEnd = addMinutesIso(s.endTime, Math.min(10, s.cleaningBufferMinutes));
      return intervalsOverlap(input.startTime, endWithBuffer, s.startTime, sBufferEnd);
    });
    if (overlappingTrainerSession) {
      conflicts.push({
        code: 'TRAINER_UNAVAILABLE',
        messageVi: `HLV ${trainer.fullName} đã có lịch dạy "${overlappingTrainerSession.titleVi}" trong khung giờ này.`,
        messageEn: `Trainer ${trainer.fullName} is already assigned to "${overlappingTrainerSession.titleEn}" in this slot.`,
      });
    }

    // Trainer working hours check (AUD-10: missing shift window means NOT available; enforces shift breaks & leave)
    const dow = getVnDayOfWeek(input.startTime);
    const startHm = getVnTimeHm(input.startTime);
    const endHm = getVnTimeHm(input.endTime);
    const availWindows = state.trainerAvailabilities.filter(
      (av) => av.trainerId === trainer.id && av.dayOfWeek === dow,
    );
    const fitsShiftAndNotOnBreak = availWindows.some((av) => {
      const insideShift = startHm >= av.startHour && endHm <= av.endHour;
      if (!insideShift) return false;
      if (av.breakStartHour && av.breakEndHour) {
        const overlapsBreak = startHm < av.breakEndHour && av.breakStartHour < endHm;
        if (overlapsBreak) return false;
      }
      return true;
    });
    if (availWindows.length === 0 || !fitsShiftAndNotOnBreak) {
      conflicts.push({
        code: 'TRAINER_UNAVAILABLE',
        messageVi:
          availWindows.length === 0
            ? `HLV ${trainer.fullName} không có ca làm việc vào ngày đã chọn.`
            : `Khung giờ ${startHm}–${endHm} nằm ngoài ca làm việc hoặc trùng giờ nghỉ của HLV ${trainer.fullName}.`,
        messageEn:
          availWindows.length === 0
            ? `Trainer ${trainer.fullName} has no scheduled shift on this weekday.`
            : `Slot ${startHm}–${endHm} falls outside shift or inside break hours for ${trainer.fullName}.`,
      });
    }

    const trainerLeave = (state.trainerUnavailabilities ?? []).find(
      (u) =>
        u.trainerId === trainer.id &&
        intervalsOverlap(input.startTime, endWithBuffer, u.startTime, u.endTime),
    );
    if (trainerLeave) {
      conflicts.push({
        code: 'TRAINER_UNAVAILABLE',
        messageVi: `HLV ${trainer.fullName} đã đăng ký nghỉ/bận (${trainerLeave.reason}).`,
        messageEn: `Trainer ${trainer.fullName} is marked unavailable (${trainerLeave.reason}).`,
      });
    }
  }

  // Equipment availability check
  let eligibleEquipmentIds: string[] = [];
  let effectiveCapacity = Math.min(area?.capacity ?? input.configuredCapacity, input.configuredCapacity);

  if (input.requiredEquipmentType) {
    const eligible = state.equipment.filter(
      (eq) =>
        eq.areaId === input.areaId &&
        eq.equipmentType === input.requiredEquipmentType &&
        isEquipmentOperationalAndAvailableInInterval(
          state,
          eq,
          input.startTime,
          endWithBuffer,
          input.excludeSessionId,
        ),
    );
    eligibleEquipmentIds = eligible.map((eq) => eq.id);
    if (eligibleEquipmentIds.length === 0) {
      conflicts.push({
        code: 'RESOURCE_UNAVAILABLE',
        messageVi: 'Không có thiết bị đạt chuẩn vận hành khả dụng trong khung giờ này.',
        messageEn: 'No operational equipment of required type is available during this interval.',
      });
    }
    effectiveCapacity = Math.min(effectiveCapacity, eligibleEquipmentIds.length);
  }

  return {
    hasConflict: conflicts.length > 0,
    conflicts,
    eligibleEquipmentIds,
    effectiveCapacity,
  };
}

export function assertNoScheduleConflicts(
  state: KinetiqDatabaseState,
  input: ScheduleConflictCheckInput,
): ScheduleConflictResult {
  const result = checkScheduleConflicts(state, input);
  if (result.hasConflict) {
    const first = result.conflicts[0];
    throw new KinetiqBusinessError(first.code, first.messageVi, {
      overrideVi: first.messageVi,
      overrideEn: first.messageEn,
      allConflicts: result.conflicts,
    });
  }
  return result;
}
