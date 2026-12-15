import { KinetiqBusinessError } from '../shared/errors';
import { addMinutesIso, getVnDayOfWeek, getVnTimeHm, intervalsOverlap } from '../shared/time';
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
    return !bookedElsewhere;
  });
}

export function computeEffectiveSessionCapacity(
  state: KinetiqDatabaseState,
  session: ClassSession,
): {
  effectiveCapacity: number;
  confirmedBookings: number;
  activeHolds: number;
  remainingSpots: number;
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

  const remainingSpots = Math.max(0, effectiveCapacity - confirmedBookings - activeHolds);

  return {
    effectiveCapacity,
    confirmedBookings,
    activeHolds,
    remainingSpots,
    operationalEquipmentCount,
  };
}

export function checkScheduleConflicts(
  state: KinetiqDatabaseState,
  input: ScheduleConflictCheckInput,
): ScheduleConflictResult {
  const conflicts: ScheduleConflictResult['conflicts'] = [];
  const endWithBuffer = addMinutesIso(input.endTime, input.cleaningBufferMinutes);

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

    // Trainer working hours check
    const dow = getVnDayOfWeek(input.startTime);
    const startHm = getVnTimeHm(input.startTime);
    const endHm = getVnTimeHm(input.endTime);
    const availWindows = state.trainerAvailabilities.filter(
      (av) => av.trainerId === trainer.id && av.dayOfWeek === dow,
    );
    if (
      availWindows.length > 0 &&
      !availWindows.some((av) => startHm >= av.startHour && endHm <= av.endHour)
    ) {
      conflicts.push({
        code: 'TRAINER_UNAVAILABLE',
        messageVi: `Khung giờ ${startHm}–${endHm} nằm ngoài ca làm việc của HLV ${trainer.fullName}.`,
        messageEn: `Slot ${startHm}–${endHm} is outside trainer ${trainer.fullName}'s configured availability.`,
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
