import { hasCapability } from '../identity/rbac';
import { evaluateMemberIdentity } from '../membership/tierDomain';
import {
  addMinutesIso,
  formatVnIso,
  intervalsOverlap,
  isPointInHalfOpenInterval,
  isWithinAccessWindow,
  parseMs,
} from '../shared/time';
import {
  BusinessErrorCode,
  ClassSession,
  EquipmentItem,
  FacilityClosure,
  GuestPass,
  GuestPassMode,
  GuestPassStatus,
  KinetiqDatabaseState,
  TrainingArea,
  UserAccount,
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
      (gp.status === 'RESERVED' || gp.status === 'ARRIVED' || gp.status === 'PARTIALLY_USED' || gp.status === 'USED') &&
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

  const targetStartMs = parseMs(startTime);
  const targetEndMs = parseMs(endTimeWithBuffer);
  const overlappingSession = state.sessions.some((s) => {
    if (
      s.id === exclusion.excludeSessionId ||
      s.status === 'CANCELLED' ||
      s.allocatedEquipmentIds.length === 0 ||
      !s.allocatedEquipmentIds.includes(item.id)
    ) {
      return false;
    }
    const sStartMs = parseMs(s.startTime);
    const sEndWithBufferMs = parseMs(s.endTime) + s.cleaningBufferMinutes * 60_000;
    return targetStartMs < sEndWithBufferMs && sStartMs < targetEndMs;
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

/**
 * Deterministic derived Guest Pass status from time boundaries [validFrom, expiresAt),
 * usage counters (usedCount / maxUses), session status, and revocation/cancellation events (Phase 9 §4.3).
 * Guarantees identical status display across Member Portal, Reception, Trainer, and Management views.
 */
export function deriveEffectiveGuestPassStatus(
  state: KinetiqDatabaseState,
  pass: GuestPass,
  atIso?: string,
): GuestPassStatus {
  if (
    pass.status === 'REVOKED' ||
    pass.status === 'CANCELLED' ||
    pass.status === 'COMPLETED' ||
    pass.status === 'NO_SHOW'
  ) {
    return pass.status;
  }

  const maxUses = Math.max(1, pass.maxUses ?? 1);
  const usedCount = Math.max(
    0,
    pass.usedCount ?? (pass.status === 'USED' ? maxUses : 0),
  );

  if (pass.status === 'USED' || usedCount >= maxUses) {
    return pass.sessionId && pass.completedAt ? 'COMPLETED' : 'USED';
  }

  if (pass.status === 'ARRIVED') {
    return 'ARRIVED';
  }

  const nowMs = parseMs(atIso ?? state.demoClockIso);
  if (pass.validFrom && nowMs < parseMs(pass.validFrom)) {
    return 'UNACTIVATED';
  }

  // Exact half-open expiry boundary [issuedAt/validFrom, expiresAt): at or after expiresAt -> EXPIRED
  if (nowMs >= parseMs(pass.expiresAt) || pass.status === 'EXPIRED') {
    return 'EXPIRED';
  }

  if (pass.sessionId) {
    const ses = state.sessions.find((s) => s.id === pass.sessionId);
    if (ses && (ses.status === 'COMPLETED' || parseMs(ses.endTime) <= nowMs)) {
      return 'EXPIRED';
    }
  }

  if (usedCount > 0 && usedCount < maxUses) {
    return 'PARTIALLY_USED';
  }

  return pass.sessionId ? 'RESERVED' : pass.status === 'UNACTIVATED' ? 'UNACTIVATED' : 'ISSUED';
}

export interface GuestPassCheckInEvaluation {
  eligible: boolean;
  pass?: GuestPass;
  effectiveStatus?: GuestPassStatus;
  mode?: GuestPassMode;
  targetSession?: ClassSession;
  targetArea?: TrainingArea;
  resolvedEquipmentId?: string;
  remainingUsesBefore?: number;
  errorCode?: BusinessErrorCode;
  messageVi?: string;
  messageEn?: string;
  remediationVi?: string;
  remediationEn?: string;
}

/**
 * Single centralized allocation & check-in policy for Guest Passes (Phase 9 §4.1).
 * Validates all 14 mandatory business & physical resource preconditions without mutating state.
 */
export function evaluateGuestPassCheckInEligibility(
  state: KinetiqDatabaseState,
  actor: UserAccount | null,
  input: {
    passIdOrCode: string;
    targetSessionId?: string;
    targetAreaId?: string;
  },
): GuestPassCheckInEvaluation {
  if (!actor || actor.status !== 'ACTIVE' || !hasCapability(actor.role, 'CHECK_IN_FACILITY')) {
    return {
      eligible: false,
      errorCode: 'PERMISSION_DENIED',
      messageVi: 'Nhân sự thực hiện không có quyền check-in khách mời tại quầy.',
      messageEn: 'Staff actor lacks CHECK_IN_FACILITY permission.',
      remediationVi: 'Đăng nhập bằng tài khoản Lễ tân hoặc Quản lý đang hoạt động.',
      remediationEn: 'Sign in with an active Receptionist or Manager account.',
    };
  }
  if (actor.staffId) {
    const staffRec = state.staff.find((s) => s.id === actor.staffId);
    if (staffRec && staffRec.status !== 'ACTIVE') {
      return {
        eligible: false,
        errorCode: 'PERMISSION_DENIED',
        messageVi: 'Hồ sơ nhân sự thực hiện check-in hiện đang bị tạm khóa.',
        messageEn: 'Staff employment status is not active.',
      };
    }
  }

  const needle = input.passIdOrCode.trim().toLowerCase();
  const pass = (state.guestPasses ?? []).find(
    (p) => p.id.toLowerCase() === needle || p.passCode.toLowerCase() === needle,
  );
  if (!pass) {
    return {
      eligible: false,
      errorCode: 'NOT_FOUND',
      messageVi: 'Không tìm thấy mã Vé khách mời (Guest Pass).',
      messageEn: 'Guest Pass code not found.',
      remediationVi: 'Kiểm tra lại mã GP-XXXX trên cổng hội viên bảo lãnh.',
      remediationEn: 'Verify the GP-XXXX pass code from the sponsoring member portal.',
    };
  }

  const nowIso = state.demoClockIso;
  const nowMs = parseMs(nowIso);
  const effectiveStatus = deriveEffectiveGuestPassStatus(state, pass, nowIso);
  const maxUses = Math.max(1, pass.maxUses ?? 1);
  const usedCount = Math.max(
    0,
    pass.usedCount ?? (pass.status === 'USED' ? maxUses : 0),
  );
  const remainingUsesBefore = Math.max(0, maxUses - usedCount);

  if (
    effectiveStatus === 'ARRIVED' ||
    effectiveStatus === 'USED' ||
    effectiveStatus === 'COMPLETED' ||
    remainingUsesBefore <= 0
  ) {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      remainingUsesBefore: 0,
      errorCode: 'DUPLICATE_CHECK_IN',
      messageVi: 'Vé khách mời này đã được sử dụng hết lượt hoặc đã check-in trước đó.',
      messageEn: 'This Guest Pass has already been checked in or exhausted its allowed uses.',
      remediationVi: 'Phát hành vé khách mời mới nếu hội viên bảo lãnh còn hạn mức tháng.',
      remediationEn: 'Issue a new Guest Pass if the sponsoring member has remaining monthly allowance.',
    };
  }

  if (effectiveStatus === 'UNACTIVATED') {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      remainingUsesBefore,
      errorCode: 'VALIDATION_ERROR',
      messageVi: 'Vé khách mời chưa đến thời điểm kích hoạt hiệu lực.',
      messageEn: 'Guest Pass has not reached its valid activation start timestamp yet.',
      remediationVi: 'Quay lại check-in khi vé bắt đầu có hiệu lực.',
      remediationEn: 'Check in once the pass enters its valid time window.',
    };
  }

  if (
    effectiveStatus === 'EXPIRED' ||
    effectiveStatus === 'CANCELLED' ||
    effectiveStatus === 'REVOKED' ||
    effectiveStatus === 'NO_SHOW'
  ) {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      remainingUsesBefore,
      errorCode: 'VALIDATION_ERROR',
      messageVi: `Vé khách mời không còn hiệu lực sử dụng (trạng thái: ${effectiveStatus}).`,
      messageEn: `Guest Pass is not valid for check-in (status: ${effectiveStatus}).`,
      remediationVi: 'Kiểm tra hạn sử dụng hoặc phát hành vé mới từ hồ sơ hội viên.',
      remediationEn: 'Verify expiration status or issue a replacement pass if eligible.',
    };
  }

  // Sponsoring member & linked account active check
  const sponsorIdentity = evaluateMemberIdentity(state, pass.sponsorMemberId);
  if (
    sponsorIdentity.accountStatus !== 'ACTIVE' ||
    (sponsorIdentity.standing !== 'ACTIVE' && sponsorIdentity.standing !== 'EXPIRING_SOON')
  ) {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      remainingUsesBefore,
      errorCode: 'PERMISSION_DENIED',
      messageVi: 'Tài khoản hoặc hợp đồng của hội viên bảo lãnh hiện không còn hoạt động.',
      messageEn: 'Sponsoring member account or contract standing is no longer active.',
      remediationVi: 'Kích hoạt hoặc gia hạn hợp đồng của hội viên bảo lãnh trước khi tiếp nhận khách mời.',
      remediationEn: 'Reactivate or renew the sponsoring member contract before checking in the guest.',
    };
  }

  // Facility operating hours check
  const probeEndIso = formatVnIso(nowMs + 1000);
  if (
    !isWithinAccessWindow(nowIso, probeEndIso, {
      allowedStartHm: state.settings.openHour,
      allowedEndHm: state.settings.closeHour,
    })
  ) {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      remainingUsesBefore,
      errorCode: 'RESOURCE_UNAVAILABLE',
      messageVi: `Trung tâm chỉ tiếp nhận check-in trong giờ hoạt động ${state.settings.openHour}–${state.settings.closeHour}.`,
      messageEn: `Facility check-in is restricted to operating hours ${state.settings.openHour}–${state.settings.closeHour}.`,
      remediationVi: 'Thực hiện check-in trong khung giờ mở cửa của trung tâm.',
      remediationEn: 'Perform check-in during facility operating hours.',
    };
  }

  // Global facility closure check
  const globalClosure = findClosureCoveringPoint(state, nowIso);
  if (globalClosure) {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      remainingUsesBefore,
      errorCode: 'RESOURCE_UNAVAILABLE',
      messageVi: `Toàn trung tâm đang tạm đóng cửa (${globalClosure.titleVi}).`,
      messageEn: `Facility is closed (${globalClosure.titleEn}).`,
      remediationVi: 'Đổi lịch vé khách mời sang khung giờ sau khi trung tâm mở cửa trở lại.',
      remediationEn: 'Reschedule the Guest Pass to a time after the closure ends.',
    };
  }

  const resolvedSessionId = input.targetSessionId ?? pass.sessionId;
  if (pass.sessionId && input.targetSessionId && pass.sessionId !== input.targetSessionId) {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      remainingUsesBefore,
      errorCode: 'VALIDATION_ERROR',
      messageVi: 'Vé khách mời này đang được giữ chỗ cho một buổi tập khác; vui lòng đổi lịch vé trước khi check-in.',
      messageEn: 'This Guest Pass is reserved for a different session; reschedule the pass first.',
      remediationVi: 'Sử dụng chức năng Đổi buổi Guest Pass sang lớp học mong muốn.',
      remediationEn: 'Use Reschedule Guest Pass to switch to the target session first.',
    };
  }

  if (resolvedSessionId) {
    const ses = state.sessions.find((s) => s.id === resolvedSessionId);
    if (!ses || ses.status !== 'PUBLISHED') {
      return {
        eligible: false,
        pass,
        effectiveStatus,
        mode: 'SESSION_PASS',
        remainingUsesBefore,
        errorCode: 'RESOURCE_UNAVAILABLE',
        messageVi: 'Buổi tập gắn với vé khách mời không tồn tại hoặc không còn mở.',
        messageEn: 'Target session does not exist or is no longer published.',
        remediationVi: 'Đổi vé khách mời sang một buổi tập khác đang mở lịch.',
        remediationEn: 'Reschedule the Guest Pass to another published session.',
      };
    }

    const disc = state.disciplines.find((d) => d.id === ses.disciplineId);
    if (!disc || !disc.isActive) {
      return {
        eligible: false,
        pass,
        effectiveStatus,
        mode: 'SESSION_PASS',
        targetSession: ses,
        remainingUsesBefore,
        errorCode: 'DISCIPLINE_NOT_ALLOWED',
        messageVi: 'Bộ môn của buổi tập hiện đang tạm ngừng hoạt động.',
        messageEn: 'Session discipline is currently inactive.',
      };
    }

    if (pass.allowedDisciplineIds?.length && !pass.allowedDisciplineIds.includes(ses.disciplineId)) {
      return {
        eligible: false,
        pass,
        effectiveStatus,
        mode: 'SESSION_PASS',
        targetSession: ses,
        remainingUsesBefore,
        errorCode: 'DISCIPLINE_NOT_ALLOWED',
        messageVi: `Vé khách mời này không bao gồm quyền tham gia bộ môn ${disc.nameVi}.`,
        messageEn: `This Guest Pass does not authorize access to ${disc.nameEn}.`,
        remediationVi: 'Chọn lớp thuộc bộ môn được cấp phép trên vé khách mời.',
        remediationEn: 'Select a session within the pass allowed disciplines.',
      };
    }

    if (pass.targetAreaId && pass.targetAreaId !== ses.areaId) {
      return {
        eligible: false,
        pass,
        effectiveStatus,
        mode: 'SESSION_PASS',
        targetSession: ses,
        remainingUsesBefore,
        errorCode: 'RESOURCE_UNAVAILABLE',
        messageVi: 'Khu vực của lớp học không nằm trong phạm vi phân khu của vé khách mời.',
        messageEn: 'Session studio is outside the permitted zone of this Guest Pass.',
      };
    }

    const targetArea = state.areas.find((a) => a.id === ses.areaId);
    const zoneClosure =
      findClosureCoveringPoint(state, nowIso, ses.areaId) ??
      findClosureOverlappingInterval(state, ses.startTime, ses.endTime, ses.areaId);
    if (zoneClosure) {
      return {
        eligible: false,
        pass,
        effectiveStatus,
        mode: 'SESSION_PASS',
        targetSession: ses,
        targetArea,
        remainingUsesBefore,
        errorCode: 'RESOURCE_UNAVAILABLE',
        messageVi: `Phân khu lớp học đang đóng cửa hoặc bảo trì (${zoneClosure.titleVi}).`,
        messageEn: `Studio zone is closed or under maintenance (${zoneClosure.titleEn}).`,
        remediationVi: 'Đổi vé khách mời sang khung giờ hoặc phân khu đang hoạt động.',
        remediationEn: 'Reschedule the Guest Pass to an open studio window.',
      };
    }

    const arrivalWindowMin = Number.isFinite(state.settings.classArrivalOpenBeforeMinutes)
      ? Math.max(5, state.settings.classArrivalOpenBeforeMinutes)
      : 45;
    const windowOpenMs = parseMs(addMinutesIso(ses.startTime, -arrivalWindowMin));
    if (nowMs < windowOpenMs || nowMs >= parseMs(ses.endTime)) {
      return {
        eligible: false,
        pass,
        effectiveStatus,
        mode: 'SESSION_PASS',
        targetSession: ses,
        targetArea,
        remainingUsesBefore,
        errorCode: 'ATTENDANCE_WINDOW_CLOSED',
        messageVi: `Khách mời chỉ được check-in trong khung [${arrivalWindowMin} phút trước giờ mở lớp đến trước giờ kết thúc).`,
        messageEn: `Guest arrival window is [${arrivalWindowMin}m before session start, session end).`,
        remediationVi: 'Thực hiện check-in đúng khung giờ tiếp nhận của lớp hoặc đổi sang buổi khác.',
        remediationEn: 'Check in within the arrival window or reschedule to a later class.',
      };
    }

    // Effective session capacity check (accounting for Bookings, Holds, Trials, GuestPasses & Operational Equipment)
    const operationalEq = getOperationalEquipmentForSession(state, ses);
    const reqEqType = getRequiredEquipmentType(state, ses);
    const effectiveCap = reqEqType
      ? Math.min(ses.configuredCapacity, targetArea?.capacity ?? ses.configuredCapacity, operationalEq.length)
      : Math.min(ses.configuredCapacity, targetArea?.capacity ?? ses.configuredCapacity);

    const otherBookings = state.bookings.filter(
      (b) => b.sessionId === ses.id && (b.status === 'CONFIRMED' || b.status === 'ATTENDED'),
    ).length;
    const otherHolds = state.bookingHolds.filter(
      (h) => h.sessionId === ses.id && h.status === 'ACTIVE' && parseMs(h.expiresAt) > nowMs,
    ).length;
    const otherTrials = (state.trialAppointments ?? []).filter(
      (t) => t.sessionId === ses.id && (t.status === 'SCHEDULED' || t.status === 'ARRIVED'),
    ).length;
    const otherGuestPasses = (state.guestPasses ?? []).filter(
      (gp) =>
        gp.sessionId === ses.id &&
        gp.id !== pass.id &&
        (gp.status === 'RESERVED' || gp.status === 'ARRIVED'),
    ).length;
    const occupiedWithoutThisPass = otherBookings + otherHolds + otherTrials + otherGuestPasses;

    if (occupiedWithoutThisPass + 1 > effectiveCap) {
      return {
        eligible: false,
        pass,
        effectiveStatus,
        mode: 'SESSION_PASS',
        targetSession: ses,
        targetArea,
        remainingUsesBefore,
        errorCode: reqEqType && operationalEq.length < ses.configuredCapacity ? 'RESOURCE_UNAVAILABLE' : 'SESSION_FULL',
        messageVi:
          reqEqType && operationalEq.length < ses.configuredCapacity
            ? `Không đủ thiết bị hoạt động (${operationalEq.length}/${ses.configuredCapacity} máy khả dụng do bảo trì) để tiếp nhận check-in Guest Pass.`
            : `Lớp học đã đạt tối đa sức chứa (${occupiedWithoutThisPass}/${effectiveCap} chỗ).`,
        messageEn:
          reqEqType && operationalEq.length < ses.configuredCapacity
            ? `Insufficient operational equipment (${operationalEq.length}/${ses.configuredCapacity} units operational) to check in Guest Pass.`
            : `Session has reached maximum capacity (${occupiedWithoutThisPass}/${effectiveCap}).`,
        remediationVi: 'Đổi lịch vé khách mời sang ca tập khác còn máy/chỗ trống hoặc hoàn tất bảo trì thiết bị dự phòng.',
        remediationEn: 'Reschedule Guest Pass to an open session with available equipment or resolve equipment maintenance.',
      };
    }

    let resolvedEquipmentId: string | undefined;
    if (reqEqType) {
      const reservedByOthers = collectSessionReservedEquipmentIds(state, ses.id, {
        excludeGuestPassId: pass.id,
      });
      const existingUnitValid =
        pass.sessionId === ses.id &&
        pass.allocatedEquipmentId &&
        operationalEq.some((u) => u.id === pass.allocatedEquipmentId) &&
        !reservedByOthers.has(pass.allocatedEquipmentId);

      if (existingUnitValid) {
        resolvedEquipmentId = pass.allocatedEquipmentId;
      } else {
        const spareUnit = operationalEq.find((u) => !reservedByOthers.has(u.id));
        if (!spareUnit) {
          return {
            eligible: false,
            pass,
            effectiveStatus,
            mode: 'SESSION_PASS',
            targetSession: ses,
            targetArea,
            remainingUsesBefore,
            errorCode: 'RESOURCE_UNAVAILABLE',
            messageVi:
              'Thiết bị bắt buộc của lớp hiện đã được đặt hết hoặc đang bảo trì; không còn máy khả dụng cho Guest Pass.',
            messageEn:
              'Mandatory class equipment is fully allocated or under maintenance; no operational station available for Guest Pass.',
            remediationVi: 'Chuyển khách mời sang buổi tập khác còn máy hoạt động hoặc chọn khu tập mở không yêu cầu máy riêng.',
            remediationEn: 'Move guest to another session with free operational machines or an open-access zone.',
          };
        }
        resolvedEquipmentId = spareUnit.id;
      }
    }

    return {
      eligible: true,
      pass,
      effectiveStatus,
      mode: 'SESSION_PASS',
      targetSession: ses,
      targetArea,
      resolvedEquipmentId,
      remainingUsesBefore,
    };
  }

  // Open-floor FACILITY_VISIT check-in validation
  const areaId = input.targetAreaId ?? pass.targetAreaId ?? 'area_gym';
  const targetArea = state.areas.find((a) => a.id === areaId);
  if (!targetArea) {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      mode: 'FACILITY_VISIT',
      remainingUsesBefore,
      errorCode: 'NOT_FOUND',
      messageVi: 'Không tìm thấy phân khu tập luyện được chọn để check-in.',
      messageEn: 'Target training zone was not found.',
    };
  }

  const areaZoneClosure = findClosureCoveringPoint(state, nowIso, targetArea.id);
  if (areaZoneClosure) {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      mode: 'FACILITY_VISIT',
      targetArea,
      remainingUsesBefore,
      errorCode: 'RESOURCE_UNAVAILABLE',
      messageVi: `Khu vực ${targetArea.nameVi} hiện đang đóng cửa hoặc bảo trì (${areaZoneClosure.titleVi}).`,
      messageEn: `Zone ${targetArea.nameEn} is currently closed (${areaZoneClosure.titleEn}).`,
      remediationVi: 'Chọn phân khu mở khác hoặc quay lại sau khi hết thời gian đóng cửa.',
      remediationEn: 'Select another open zone or check in after the closure window.',
    };
  }

  // Discipline permission check on open-floor visit
  const activeSupportedDiscs = state.disciplines.filter(
    (d) =>
      d.isActive &&
      targetArea.supportedDisciplineIds.includes(d.id) &&
      d.supportedModes.includes('OPEN_ACCESS'),
  );
  if (activeSupportedDiscs.length === 0) {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      mode: 'FACILITY_VISIT',
      targetArea,
      remainingUsesBefore,
      errorCode: 'DISCIPLINE_NOT_ALLOWED',
      messageVi: `Phân khu ${targetArea.nameVi} chỉ phục vụ lớp có đặt lịch/thiết bị chuyên biệt, không nhận Guest Pass tập tự do không đặt chỗ.`,
      messageEn: `Zone ${targetArea.nameEn} requires a scheduled class/equipment reservation and does not accept unbooked open-floor walk-ins.`,
      remediationVi: 'Chọn khu Gym & Sức mạnh hoặc gắn vé khách mời vào một buổi tập cụ thể còn chỗ.',
      remediationEn: 'Select the Open Gym zone or reserve the Guest Pass into a specific scheduled session.',
    };
  }

  if (
    pass.allowedDisciplineIds?.length &&
    !activeSupportedDiscs.some((d) => pass.allowedDisciplineIds!.includes(d.id))
  ) {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      mode: 'FACILITY_VISIT',
      targetArea,
      remainingUsesBefore,
      errorCode: 'DISCIPLINE_NOT_ALLOWED',
      messageVi: `Vé khách mời không có quyền truy cập bộ môn tại ${targetArea.nameVi}.`,
      messageEn: `Guest Pass does not include discipline access for ${targetArea.nameEn}.`,
    };
  }

  if (targetArea.exclusiveForGroupClass) {
    const activeExclusiveSession = state.sessions.find(
      (s) =>
        s.status === 'PUBLISHED' &&
        s.areaId === targetArea.id &&
        isPointInHalfOpenInterval(nowIso, s.startTime, addMinutesIso(s.endTime, s.cleaningBufferMinutes)),
    );
    if (activeExclusiveSession) {
      return {
        eligible: false,
        pass,
        effectiveStatus,
        mode: 'FACILITY_VISIT',
        targetArea,
        remainingUsesBefore,
        errorCode: 'RESOURCE_UNAVAILABLE',
        messageVi: `Phòng ${targetArea.nameVi} đang diễn ra lớp độc quyền "${activeExclusiveSession.titleVi}".`,
        messageEn: `Studio ${targetArea.nameEn} is currently reserved for exclusive class "${activeExclusiveSession.titleEn}".`,
      };
    }
  }

  // Live physical occupancy + operational equipment availability in target zone
  const activeZoneMembers = state.zoneAccesses.filter(
    (z) => z.areaId === targetArea.id && !z.exitedAt && z.status !== 'EXITED',
  ).length;
  const activeRecentFloorGuests = (state.guestPasses ?? []).filter(
    (gp) =>
      gp.id !== pass.id &&
      (gp.passMode ?? 'FACILITY_VISIT') === 'FACILITY_VISIT' &&
      (gp.targetAreaId ?? 'area_gym') === targetArea.id &&
      gp.usedAt &&
      nowMs - parseMs(gp.usedAt) < 90 * 60_000,
  ).length;
  if (activeZoneMembers + activeRecentFloorGuests >= targetArea.capacity) {
    return {
      eligible: false,
      pass,
      effectiveStatus,
      mode: 'FACILITY_VISIT',
      targetArea,
      remainingUsesBefore,
      errorCode: 'SESSION_FULL',
      messageVi: `Khu vực ${targetArea.nameVi} đã đầy sức chứa thực tế (${targetArea.capacity}/${targetArea.capacity}).`,
      messageEn: `Zone ${targetArea.nameEn} has reached physical capacity (${targetArea.capacity}/${targetArea.capacity}).`,
      remediationVi: 'Chờ hội viên rời khu vực hoặc quay lại ở khung giờ thấp điểm.',
      remediationEn: 'Wait for active occupants to check out or visit during off-peak hours.',
    };
  }

  return {
    eligible: true,
    pass,
    effectiveStatus,
    mode: 'FACILITY_VISIT',
    targetArea,
    remainingUsesBefore,
  };
}
