import { getClassArrivalWindowMinutes } from '../../domains/bookings/specifications';
import {
  assertCapability,
  assertMemberReadScope,
  assertTrialAttendanceScope,
} from '../../domains/identity/rbac';
import { syncMemberTierAndCardInDraft } from '../../domains/membership/tierDomain';
import {
  collectSessionReservedEquipmentIds,
  findAvailableEquipmentUnitForInterval,
  findAvailableEquipmentUnitForSession,
  findClosureOverlappingInterval,
  isEquipmentOperationalAndAvailableInInterval,
} from '../../domains/scheduling/allocation';
import {
  checkScheduleConflicts,
  computeEffectiveSessionCapacity,
  getOperationalEquipmentForSession,
} from '../../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  addMinutesIso,
  intervalsOverlap,
  isValidIso,
  isWithinAccessWindow,
  parseMs,
} from '../../domains/shared/time';
import {
  KinetiqDatabaseState,
  Lead,
  LeadStatus,
  Member,
  Role,
  SystemGovernanceConfig,
  TrialAppointment,
  UserAccount,
} from '../../domains/shared/types';
import {
  assertOrReplayIdempotency,
  recordCommandIdempotency,
} from '../shared/idempotency';
import {
  addAudit,
  addNotification,
  cloneState,
  MutationContext,
  uid,
} from '../shared/transactionBoundary';

export const ALLOWED_LEAD_TRANSITIONS: Record<LeadStatus, LeadStatus[]> = {
  NEW: ['CONTACTED', 'TRIAL_SCHEDULED', 'CONVERTED', 'NOT_INTERESTED', 'CLOSED', 'CANCELLED'],
  CONTACTED: ['TRIAL_SCHEDULED', 'TRIAL_COMPLETED', 'CONVERTED', 'NOT_INTERESTED', 'CLOSED', 'CANCELLED'],
  TRIAL_SCHEDULED: ['CONTACTED', 'TRIAL_COMPLETED', 'CONVERTED', 'NOT_INTERESTED', 'CLOSED', 'CANCELLED'],
  TRIAL_COMPLETED: ['CONVERTED', 'NOT_INTERESTED', 'CLOSED', 'CANCELLED'],
  CONVERTED: [],
  NOT_INTERESTED: ['CONTACTED', 'TRIAL_SCHEDULED', 'CLOSED'],
  CLOSED: [],
  CANCELLED: [],
};

export function validatePasswordAgainstPolicy(
  password: string,
  config?: SystemGovernanceConfig,
): { valid: boolean; checks: Array<{ key: string; ok: boolean; labelVi: string; labelEn: string }> } {
  const minLen = config?.passwordMinLength ?? 8;
  const reqUpper = config?.passwordRequireUppercase ?? true;
  const reqNum = config?.passwordRequireNumber ?? true;
  const reqSpecial = config?.passwordRequireSpecial ?? true;

  const checks = [
    {
      key: 'length',
      ok: password.length >= minLen,
      labelVi: `Tối thiểu ${minLen} ký tự`,
      labelEn: `At least ${minLen} characters`,
    },
    ...(reqUpper
      ? [
          {
            key: 'upper',
            ok: /[A-Z]/.test(password),
            labelVi: 'Có ít nhất 1 chữ in hoa (A–Z)',
            labelEn: 'At least 1 uppercase letter (A–Z)',
          },
        ]
      : []),
    {
      key: 'lower',
      ok: /[a-z]/.test(password),
      labelVi: 'Có ít nhất 1 chữ thường (a–z)',
      labelEn: 'At least 1 lowercase letter (a–z)',
    },
    ...(reqNum
      ? [
          {
            key: 'number',
            ok: /\d/.test(password),
            labelVi: 'Có ít nhất 1 chữ số (0–9)',
            labelEn: 'At least 1 digit (0–9)',
          },
        ]
      : []),
    ...(reqSpecial
      ? [
          {
            key: 'special',
            ok: /[^A-Za-z0-9]/.test(password),
            labelVi: 'Có ít nhất 1 ký tự đặc biệt (!@#$...)',
            labelEn: 'At least 1 special character (!@#$...)',
          },
        ]
      : []),
  ];

  return { valid: checks.every((c) => c.ok), checks };
}

export function authenticateAccount(
  state: KinetiqDatabaseState,
  email: string,
  password: string,
): UserAccount {
  const normalized = email.trim().toLowerCase();
  const acc = state.accounts.find((a) => a.email.toLowerCase() === normalized);
  if (!acc || acc.passwordDemo !== password) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Email hoặc mật khẩu không chính xác.',
      overrideEn: 'Invalid email or password.',
    });
  }
  if (acc.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED');
  }
  if (state.governanceConfig?.maintenanceModeEnabled && acc.role !== 'SYSTEM_ADMIN') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi:
        state.governanceConfig.maintenanceBannerVi ||
        'Hệ thống đang trong chế độ bảo trì định kỳ. Chỉ Quản trị viên hệ thống được phép đăng nhập.',
      overrideEn: 'System is in scheduled maintenance mode. Only System Administrators may sign in.',
    });
  }
  return acc;
}

export function authenticateAccountWithLoggingCmd(
  ctx: MutationContext,
  email: string,
  password: string,
): UserAccount {
  const draft = cloneState(ctx.getState());
  const normalized = email.trim().toLowerCase();
  const nowIso = draft.demoClockIso;
  const maxAttempts = draft.governanceConfig?.maxFailedLoginAttempts ?? 5;
  if (!Array.isArray(draft.securityEvents)) draft.securityEvents = [];

  const acc = draft.accounts.find((a) => a.email.toLowerCase() === normalized);
  if (!acc) {
    draft.securityEvents.unshift({
      id: uid('sec'),
      actorEmail: normalized || 'unknown',
      eventType: 'LOGIN_FAILED',
      summaryVi: 'Đăng nhập thất bại: email không tồn tại trong hệ thống.',
      createdAt: nowIso,
    });
    ctx.commit(draft);
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Email hoặc mật khẩu không chính xác.',
      overrideEn: 'Invalid email or password.',
    });
  }

  if (acc.status !== 'ACTIVE') {
    draft.securityEvents.unshift({
      id: uid('sec'),
      actorId: acc.id,
      actorEmail: acc.email,
      actorRole: acc.role,
      eventType: 'LOGIN_FAILED',
      summaryVi: 'Từ chối đăng nhập: tài khoản đang tạm khóa hoặc ngưng hoạt động.',
      createdAt: nowIso,
    });
    ctx.commit(draft);
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Tài khoản hiện đang bị khóa hoặc ngưng hoạt động. Vui lòng liên hệ Quản trị Hệ thống.',
      overrideEn: 'Account is suspended or inactive. Contact System Admin.',
    });
  }

  if (draft.governanceConfig?.maintenanceModeEnabled && acc.role !== 'SYSTEM_ADMIN') {
    draft.securityEvents.unshift({
      id: uid('sec'),
      actorId: acc.id,
      actorEmail: acc.email,
      actorRole: acc.role,
      eventType: 'LOGIN_FAILED',
      summaryVi: 'Từ chối đăng nhập: hệ thống đang bật Chế độ Bảo trì (Maintenance Mode).',
      createdAt: nowIso,
    });
    ctx.commit(draft);
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi:
        draft.governanceConfig.maintenanceBannerVi ||
        'Hệ thống đang trong chế độ bảo trì định kỳ. Chỉ Quản trị viên hệ thống được phép đăng nhập.',
      overrideEn: 'System is in scheduled maintenance mode. Only System Administrators may sign in.',
    });
  }

  if (acc.lockedUntil && parseMs(acc.lockedUntil) > parseMs(nowIso)) {
    const minsLeft = Math.max(1, Math.ceil((parseMs(acc.lockedUntil) - parseMs(nowIso)) / 60_000));
    draft.securityEvents.unshift({
      id: uid('sec'),
      actorId: acc.id,
      actorEmail: acc.email,
      actorRole: acc.role,
      eventType: 'LOGIN_FAILED',
      summaryVi: `Từ chối đăng nhập do tài khoản đang tạm khóa bảo mật (còn ${minsLeft} phút).`,
      createdAt: nowIso,
    });
    ctx.commit(draft);
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: `Tài khoản đang tạm khóa bảo mật sau nhiều lần nhập sai (mở lại sau khoảng ${minsLeft} phút hoặc liên hệ Quản trị Hệ thống).`,
      overrideEn: `Account is temporarily locked due to failed sign-in attempts (try again in ${minsLeft} min or contact System Admin).`,
    });
  }

  if (acc.passwordDemo !== password) {
    const nextFails = (acc.failedLoginAttempts ?? 0) + 1;
    acc.failedLoginAttempts = nextFails;
    if (nextFails >= maxAttempts) {
      acc.lockedUntil = addMinutesIso(nowIso, 15);
      draft.securityEvents.unshift({
        id: uid('sec'),
        actorId: acc.id,
        actorEmail: acc.email,
        actorRole: acc.role,
        eventType: 'ACCOUNT_LOCKED',
        summaryVi: `Cảnh báo bảo mật: nhập sai mật khẩu ${nextFails}/${maxAttempts} lần liên tiếp.`,
        createdAt: nowIso,
      });
    } else {
      draft.securityEvents.unshift({
        id: uid('sec'),
        actorId: acc.id,
        actorEmail: acc.email,
        actorRole: acc.role,
        eventType: 'LOGIN_FAILED',
        summaryVi: `Sai mật khẩu (lần ${nextFails}/${maxAttempts}).`,
        createdAt: nowIso,
      });
    }
    ctx.commit(draft);
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi:
        nextFails >= maxAttempts
          ? `Bạn đã nhập sai mật khẩu ${nextFails} lần. Vui lòng kiểm tra lại hoặc liên hệ Quản trị viên đặt lại mật khẩu.`
          : `Email hoặc mật khẩu không chính xác (còn ${Math.max(0, maxAttempts - nextFails)} lần thử theo chính sách bảo mật).`,
      overrideEn: 'Invalid email or password.',
    });
  }

  acc.failedLoginAttempts = 0;
  acc.lockedUntil = undefined;
  acc.lastLoginAt = nowIso;
  draft.securityEvents.unshift({
    id: uid('sec'),
    actorId: acc.id,
    actorEmail: acc.email,
    actorRole: acc.role,
    eventType: 'LOGIN_SUCCESS',
    summaryVi: 'Đăng nhập thành công vào hệ thống.',
    createdAt: nowIso,
  });
  ctx.commit(draft);
  return acc;
}

export function registerMemberAccountCmd(
  ctx: MutationContext,
  input: { fullName: string; email: string; phone: string; password: string },
): { account: UserAccount; member: Member } {
  const draft = cloneState(ctx.getState());
  if (draft.governanceConfig?.featureFlags?.selfRegistration === false) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Cổng tự đăng ký hội viên hiện đang tạm đóng bởi Quản trị Hệ thống.',
      overrideEn: 'Public self-registration is currently disabled by system governance.',
    });
  }
  const emailNorm = input.email.trim().toLowerCase();
  const phoneNorm = input.phone.trim();

  if (
    draft.accounts.some((a) => a.email.toLowerCase() === emailNorm) ||
    draft.members.some((m) => m.email.toLowerCase() === emailNorm || m.phone === phoneNorm)
  ) {
    throw new KinetiqBusinessError('DUPLICATE_CONTACT');
  }

  const memberIndex = draft.members.length + 1;
  const memberId = uid('mem');
  const memberCode = `KNTQ-${String(memberIndex).padStart(4, '0')}`;
  const member: Member = {
    id: memberId,
    memberCode,
    fullName: input.fullName.trim(),
    phone: phoneNorm,
    email: emailNorm,
    gender: 'OTHER',
    dateOfBirth: '1996-01-01',
    address: 'TP. Hồ Chí Minh',
    status: 'ACTIVE',
    joinedAt: draft.demoClockIso,
    qrToken: `QR-${memberCode}`,
    emergencyContact: phoneNorm,
    preferredDisciplineIds: ['disc_gym'],
    notes: [],
    version: 1,
  };
  const account: UserAccount = {
    id: uid('acc'),
    email: emailNorm,
    passwordDemo: input.password,
    role: 'MEMBER',
    displayName: member.fullName,
    memberId,
    status: 'ACTIVE',
  };

  draft.members.unshift(member);
  draft.accounts.push(account);
  addAudit(draft, account, 'MEMBER_SELF_REGISTERED', 'Member', memberId, undefined, 'ACTIVE');
  ctx.commit(draft);
  return { account, member };
}

export function submitTrialLeadCmd(
  ctx: MutationContext,
  input: {
    fullName: string;
    phone: string;
    email: string;
    interestedDisciplineId: string;
    preferredTimeSlot: string;
    message?: string;
    consentAccepted: boolean;
    source?: Lead['source'];
  },
): Lead {
  if (!input.consentAccepted) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng đồng ý chính sách bảo mật thông tin.',
      overrideEn: 'Please accept the privacy consent checkbox.',
    });
  }
  const draft = cloneState(ctx.getState());
  if (draft.governanceConfig?.featureFlags?.trialLeadPortal === false) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Cổng đăng ký tập thử hiện đang tạm đóng bởi Quản trị Hệ thống.',
      overrideEn: 'Public trial registration is currently paused by System Administration.',
    });
  }
  const disc = draft.disciplines.find((d) => d.id === input.interestedDisciplineId);
  if (!disc || !disc.isActive) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Bộ môn tập thử được chọn hiện không còn hoạt động.',
      overrideEn: 'Selected trial discipline is currently inactive.',
    });
  }
  const emailNorm = input.email.trim().toLowerCase();
  const phoneNorm = input.phone.trim();

  const dupLead = draft.leads.find(
    (l) =>
      (l.email.toLowerCase() === emailNorm || l.phone === phoneNorm) &&
      l.status !== 'CLOSED' &&
      l.status !== 'CANCELLED',
  );
  if (dupLead) {
    throw new KinetiqBusinessError('DUPLICATE_CONTACT');
  }

  const lead: Lead = {
    id: uid('lead'),
    fullName: input.fullName.trim(),
    phone: phoneNorm,
    email: emailNorm,
    interestedDisciplineId: input.interestedDisciplineId,
    preferredTimeSlot: input.preferredTimeSlot,
    message: input.message?.trim(),
    consentAccepted: true,
    status: 'NEW',
    source: input.source ?? 'WEBSITE_TRIAL',
    assignedStaffId: 'stf_02',
    createdAt: draft.demoClockIso,
    updatedAt: draft.demoClockIso,
    activities: [
      {
        id: uid('lact'),
        actorId: 'PUBLIC',
        note: 'Đăng ký tập thử từ website KINETIQ.',
        toStatus: 'NEW',
        createdAt: draft.demoClockIso,
      },
    ],
  };

  draft.leads.unshift(lead);
  addNotification(draft, {
    recipientActorId: 'acc_reception',
    category: 'SYSTEM',
    titleVi: 'Yêu cầu tập thử mới',
    titleEn: 'New Trial Registration',
    bodyVi: `${lead.fullName} (${lead.phone}) đăng ký trải nghiệm.`,
    bodyEn: `${lead.fullName} (${lead.phone}) submitted a trial request.`,
    linkTo: '/reception/leads',
  });
  addAudit(draft, null, 'LEAD_CREATED', 'Lead', lead.id, undefined, 'NEW');
  ctx.commit(draft);
  return lead;
}

function allocateTrialEquipmentInDraft(
  draft: KinetiqDatabaseState,
  sessionId: string | undefined,
  areaId: string,
  eqType: string | undefined,
  startTime: string,
  endTime: string,
): string | undefined {
  if (!eqType) return undefined;
  if (sessionId) {
    const ses = draft.sessions.find((s) => s.id === sessionId);
    if (!ses) return undefined;
    const freeEq = findAvailableEquipmentUnitForSession(draft, ses);
    if (!freeEq) {
      throw new KinetiqBusinessError('SESSION_FULL', undefined, {
        overrideVi: 'Không còn máy đạt chuẩn trống cho khách tập thử ở buổi học này.',
        overrideEn: 'No operational equipment unit available for this trial appointment.',
      });
    }
    return freeEq.id;
  }

  const candidateEq = findAvailableEquipmentUnitForInterval(draft, areaId, eqType, startTime, endTime);
  if (!candidateEq) {
    throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
      overrideVi: 'Không còn thiết bị đạt chuẩn trống trong khung giờ hẹn tập thử.',
      overrideEn: 'No operational equipment available for the proposed trial slot.',
    });
  }
  return candidateEq.id;
}

function buildTrialAppointmentInDraft(
  draft: KinetiqDatabaseState,
  auth: UserAccount,
  lead: Lead,
  input: {
    sessionId?: string;
    startTime?: string;
    trainerId?: string;
    areaId?: string;
    note?: string;
    reschedulePreviousId?: string;
  },
): TrialAppointment {
  const nowIso = draft.demoClockIso;
  if (!input.sessionId && !input.startTime) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng chọn buổi tập thử hoặc ngày giờ hẹn cụ thể để xếp lịch.',
      overrideEn: 'A published trial session or scheduled trial date/time is required.',
    });
  }

  if (!Array.isArray(draft.trialAppointments)) {
    draft.trialAppointments = [];
  }

  // Mark any existing active trial appointment as RESCHEDULED cleanly inside atomic draft
  const prevOpenTrials = draft.trialAppointments.filter(
    (t) => t.leadId === lead.id && (t.status === 'SCHEDULED' || t.status === 'REQUESTED'),
  );

  let sesId: string | undefined;
  let serviceId: string | undefined;
  let disciplineId = lead.interestedDisciplineId;
  let areaId: string | undefined = input.areaId;
  let trainerId: string | undefined = input.trainerId;
  let startTime: string;
  let endTime: string;
  let allocatedEquipmentId: string | undefined;

  if (input.sessionId) {
    const ses = draft.sessions.find((s) => s.id === input.sessionId && s.status === 'PUBLISHED');
    if (!ses) {
      throw new KinetiqBusinessError('NOT_FOUND', undefined, {
        overrideVi: 'Không tìm thấy buổi tập thử hợp lệ.',
        overrideEn: 'Selected trial session is unavailable.',
      });
    }
    if (!ses.isTrialEligible) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Buổi tập được chọn không mở cho khách tập thử.',
        overrideEn: 'Selected session does not allow trial visitors.',
      });
    }
    if (parseMs(ses.startTime) <= parseMs(nowIso)) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Không thể xếp lịch tập thử vào buổi tập đã bắt đầu hoặc đã qua.',
        overrideEn: 'Cannot schedule a trial appointment into a past or started session.',
      });
    }

    const srv = draft.services.find((s) => s.id === ses.serviceId);
    const disc = draft.disciplines.find((d) => d.id === ses.disciplineId);
    if (!srv?.isActive || !disc?.isActive) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Dịch vụ hoặc bộ môn của lớp tập thử đang tạm ngừng.',
        overrideEn: 'Service or discipline for this trial session is inactive.',
      });
    }

    const closure = findClosureOverlappingInterval(draft, ses.startTime, ses.endTime, ses.areaId);
    if (closure) {
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
        overrideVi: `Trung tâm hoặc khu vực đóng cửa: ${closure.titleVi}.`,
        overrideEn: `Facility or zone closed: ${closure.titleEn}.`,
      });
    }

    // Temporarily vacate prior active appointment for this lead on same session if rescheduling
    for (const prevT of prevOpenTrials) {
      prevT.status = 'RESCHEDULED';
      prevT.updatedAt = nowIso;
    }

    const cap = computeEffectiveSessionCapacity(draft, ses);
    if (cap.remainingSpots <= 0) {
      throw new KinetiqBusinessError('SESSION_FULL', undefined, {
        overrideVi: `Lớp tập đã đủ ${cap.effectiveCapacity}/${cap.effectiveCapacity} chỗ (gồm học viên & khách thử).`,
        overrideEn: `Session is at full capacity (${cap.effectiveCapacity}/${cap.effectiveCapacity}).`,
      });
    }

    const reqEqType = srv?.requiresEquipmentType ?? disc?.requiresSpecificEquipmentType;
    allocatedEquipmentId = allocateTrialEquipmentInDraft(
      draft,
      ses.id,
      ses.areaId,
      reqEqType,
      ses.startTime,
      ses.endTime,
    );

    sesId = ses.id;
    serviceId = ses.serviceId;
    disciplineId = ses.disciplineId;
    areaId = ses.areaId;
    trainerId = ses.trainerId;
    startTime = ses.startTime;
    endTime = ses.endTime;
  } else {
    const startIso = input.startTime!;
    if (!isValidIso(startIso)) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Thời gian hẹn tập thử không hợp lệ.',
        overrideEn: 'Invalid trial schedule timestamp.',
      });
    }
    if (parseMs(startIso) <= parseMs(nowIso)) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Thời gian hẹn tập thử phải nằm trong tương lai.',
        overrideEn: 'Trial appointment start time must be in the future.',
      });
    }
    const trialEnd = addMinutesIso(startIso, 45);
    if (
      !isWithinAccessWindow(startIso, trialEnd, {
        allowedStartHm: draft.settings.openHour,
        allowedEndHm: draft.settings.closeHour,
      })
    ) {
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
        overrideVi: `Khung giờ hẹn tập thử nằm ngoài giờ mở cửa (${draft.settings.openHour}–${draft.settings.closeHour}).`,
        overrideEn: `Trial slot exceeds opening hours (${draft.settings.openHour}–${draft.settings.closeHour}).`,
      });
    }

    const disc = draft.disciplines.find((d) => d.id === disciplineId);
    if (!disc || !disc.isActive) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Bộ môn tập thử đang tạm ngừng hoạt động.',
        overrideEn: 'Trial discipline is currently inactive.',
      });
    }

    const targetArea =
      (areaId ? draft.areas.find((a) => a.id === areaId) : undefined) ??
      draft.areas.find((a) => a.supportedDisciplineIds.includes(disciplineId));
    if (!targetArea) {
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE');
    }
    areaId = targetArea.id;

    const closure = draft.closures.find(
      (c) =>
        (!c.areaId || c.areaId === targetArea.id) &&
        intervalsOverlap(startIso, trialEnd, c.startTime, c.endTime),
    );
    if (closure) {
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
        overrideVi: `Trung tâm hoặc khu vực đóng cửa trong khung giờ hẹn thử: ${closure.titleVi}.`,
        overrideEn: `Facility or zone closed during trial slot: ${closure.titleEn}.`,
      });
    }

    for (const prevT of prevOpenTrials) {
      prevT.status = 'RESCHEDULED';
      prevT.updatedAt = nowIso;
    }

    if (trainerId) {
      const conflict = checkScheduleConflicts(draft, {
        disciplineId,
        areaId: targetArea.id,
        trainerId,
        startTime: startIso,
        endTime: trialEnd,
        cleaningBufferMinutes: 0,
        configuredCapacity: 1,
        requiredEquipmentType: disc.requiresSpecificEquipmentType,
      });
      if (conflict.hasConflict) {
        const first = conflict.conflicts[0];
        throw new KinetiqBusinessError(first.code, first.messageVi, {
          overrideVi: first.messageVi,
          overrideEn: first.messageEn,
        });
      }
      // Also ensure trainer doesn't collide with another scheduled custom trial
      const overlappingTrial = draft.trialAppointments.find(
        (t) =>
          t.trainerId === trainerId &&
          (t.status === 'SCHEDULED' || t.status === 'ARRIVED') &&
          intervalsOverlap(startIso, trialEnd, t.startTime, t.endTime),
      );
      if (overlappingTrial) {
        throw new KinetiqBusinessError('TRAINER_UNAVAILABLE', undefined, {
          overrideVi: 'Huấn luyện viên đã có lịch hẹn tập thử khác trong khung giờ này.',
          overrideEn: 'Coach already has another scheduled trial appointment in this slot.',
        });
      }
      allocatedEquipmentId = conflict.eligibleEquipmentIds[0];
    } else if (disc.requiresSpecificEquipmentType) {
      allocatedEquipmentId = allocateTrialEquipmentInDraft(
        draft,
        undefined,
        targetArea.id,
        disc.requiresSpecificEquipmentType,
        startIso,
        trialEnd,
      );
    }

    startTime = startIso;
    endTime = trialEnd;
  }

  const appointment: TrialAppointment = {
    id: uid('trl'),
    leadId: lead.id,
    sessionId: sesId,
    serviceId,
    disciplineId,
    areaId,
    trainerId,
    allocatedEquipmentId,
    historicalEquipmentId: allocatedEquipmentId,
    startTime,
    endTime,
    status: 'SCHEDULED',
    createdByActorId: auth.id,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  draft.trialAppointments.unshift(appointment);

  for (const prevT of prevOpenTrials) {
    prevT.rescheduledToId = appointment.id;
  }
  if (input.reschedulePreviousId) {
    const targetPrev = draft.trialAppointments.find((t) => t.id === input.reschedulePreviousId);
    if (targetPrev) {
      targetPrev.status = 'RESCHEDULED';
      targetPrev.rescheduledToId = appointment.id;
      targetPrev.updatedAt = nowIso;
    }
  }

  const prevLeadStatus = lead.status;
  lead.status = 'TRIAL_SCHEDULED';
  lead.trialSessionId = sesId;
  lead.trialScheduledAt = startTime;
  lead.trialAssignedTrainerId = trainerId;
  lead.updatedAt = nowIso;
  lead.activities.unshift({
    id: uid('lact'),
    actorId: auth.id,
    note: input.note?.trim() || `Xếp lịch tập thử (${startTime.slice(0, 16)})`,
    fromStatus: prevLeadStatus,
    toStatus: 'TRIAL_SCHEDULED',
    createdAt: nowIso,
  });

  return appointment;
}

export function scheduleTrialAppointmentCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    leadId: string;
    sessionId?: string;
    startTime?: string;
    trainerId?: string;
    areaId?: string;
    note?: string;
    idempotencyKey?: string;
  },
): TrialAppointment {
  const auth = assertCapability(actor, 'MANAGE_LEADS');
  const existingRecord = assertOrReplayIdempotency(
    ctx.getState(),
    auth,
    'SCHEDULE_TRIAL_APPOINTMENT',
    input.idempotencyKey,
    {
      leadId: input.leadId,
      sessionId: input.sessionId,
      startTime: input.startTime,
      trainerId: input.trainerId,
      areaId: input.areaId,
    },
  );
  if (existingRecord?.resultSummary?.entityId) {
    const existing = (ctx.getState().trialAppointments ?? []).find(
      (t) => t.id === existingRecord.resultSummary?.entityId,
    );
    if (existing) return existing;
  }

  const draft = cloneState(ctx.getState());
  const lead = draft.leads.find((l) => l.id === input.leadId);
  if (!lead) throw new KinetiqBusinessError('NOT_FOUND');

  if (lead.status === 'CONVERTED' || lead.status === 'CLOSED' || lead.status === 'CANCELLED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Không thể xếp lịch tập thử cho Lead ở trạng thái ${lead.status}.`,
      overrideEn: `Cannot schedule trial for lead in status ${lead.status}.`,
    });
  }

  const prevLeadStatus = lead.status;
  const appointment = buildTrialAppointmentInDraft(draft, auth, lead, input);
  recordCommandIdempotency(draft, {
    key: input.idempotencyKey,
    command: 'SCHEDULE_TRIAL_APPOINTMENT',
    actor: auth,
    canonicalPayload: {
      leadId: input.leadId,
      sessionId: input.sessionId,
      startTime: input.startTime,
      trainerId: input.trainerId,
      areaId: input.areaId,
    },
    status: 'SUCCEEDED',
    entityId: appointment.id,
  });
  addAudit(draft, auth, 'TRIAL_APPOINTMENT_SCHEDULED', 'TrialAppointment', appointment.id, prevLeadStatus, 'SCHEDULED', lead.id);
  ctx.commit(draft);
  return appointment;
}

export function rescheduleTrialAppointmentCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  trialAppointmentId: string,
  input: {
    sessionId?: string;
    startTime?: string;
    trainerId?: string;
    areaId?: string;
    note?: string;
  },
): { cancelledAppointment: TrialAppointment; newAppointment: TrialAppointment } {
  const auth = assertCapability(actor, 'MANAGE_LEADS');
  const draft = cloneState(ctx.getState());
  const existing = (draft.trialAppointments ?? []).find((t) => t.id === trialAppointmentId);
  if (!existing) throw new KinetiqBusinessError('NOT_FOUND');
  if (existing.status !== 'SCHEDULED' && existing.status !== 'REQUESTED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chỉ có thể đổi lịch hẹn tập thử đang ở trạng thái đã xếp lịch.',
      overrideEn: 'Only scheduled trial appointments can be rescheduled.',
    });
  }
  const lead = draft.leads.find((l) => l.id === existing.leadId);
  if (!lead) throw new KinetiqBusinessError('NOT_FOUND');

  const newAppointment = buildTrialAppointmentInDraft(draft, auth, lead, {
    ...input,
    reschedulePreviousId: existing.id,
    note: input.note ?? 'Đổi lịch hẹn tập thử',
  });
  addAudit(draft, auth, 'TRIAL_APPOINTMENT_RESCHEDULED', 'TrialAppointment', newAppointment.id, existing.id, 'SCHEDULED');
  ctx.commit(draft);
  return { cancelledAppointment: existing, newAppointment };
}

export function cancelTrialAppointmentCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  trialAppointmentId: string,
  reason: string,
  onAfterSessionSlotFreed?: (draft: KinetiqDatabaseState, sessionId: string) => void,
): TrialAppointment {
  const auth = assertCapability(actor, 'MANAGE_LEADS');
  const draft = cloneState(ctx.getState());
  const appt = (draft.trialAppointments ?? []).find((t) => t.id === trialAppointmentId);
  if (!appt) throw new KinetiqBusinessError('NOT_FOUND');
  if (appt.status === 'CANCELLED' || appt.status === 'COMPLETED') {
    return appt;
  }

  const prev = appt.status;
  appt.status = 'CANCELLED';
  appt.cancellationReason = reason.trim() || 'Cancelled by staff';
  appt.allocatedEquipmentId = undefined;
  appt.updatedAt = draft.demoClockIso;

  const lead = draft.leads.find((l) => l.id === appt.leadId);
  if (lead && lead.status === 'TRIAL_SCHEDULED') {
    lead.status = 'CONTACTED';
    lead.trialSessionId = undefined;
    lead.trialScheduledAt = undefined;
    lead.updatedAt = draft.demoClockIso;
    lead.activities.unshift({
      id: uid('lact'),
      actorId: auth.id,
      note: `Hủy lịch tập thử: ${appt.cancellationReason}`,
      fromStatus: 'TRIAL_SCHEDULED',
      toStatus: 'CONTACTED',
      createdAt: draft.demoClockIso,
    });
  }

  if (appt.sessionId && onAfterSessionSlotFreed) {
    onAfterSessionSlotFreed(draft, appt.sessionId);
  }

  addAudit(draft, auth, 'TRIAL_APPOINTMENT_CANCELLED', 'TrialAppointment', appt.id, prev, 'CANCELLED', appt.cancellationReason);
  ctx.commit(draft);
  return appt;
}

export function markTrialAttendanceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  trialAppointmentId: string,
  outcome: 'ARRIVED' | 'COMPLETED' | 'NO_SHOW',
  note?: string,
  onAfterSessionSlotFreed?: (draft: KinetiqDatabaseState, sessionId: string) => void,
): TrialAppointment {
  const draft = cloneState(ctx.getState());
  const appt = (draft.trialAppointments ?? []).find((t) => t.id === trialAppointmentId);
  if (!appt) throw new KinetiqBusinessError('NOT_FOUND');
  const auth = assertTrialAttendanceScope(actor, appt, draft);

  if (appt.status === outcome) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Lịch tập thử đã ở trạng thái ${outcome}.`,
      overrideEn: `Trial appointment is already marked ${outcome}.`,
    });
  }

  const allowedTransitions: Record<TrialAppointment['status'], Array<'ARRIVED' | 'COMPLETED' | 'NO_SHOW'>> = {
    REQUESTED: ['ARRIVED'],
    SCHEDULED: ['ARRIVED', 'COMPLETED', 'NO_SHOW'],
    ARRIVED: ['COMPLETED'],
    COMPLETED: [],
    NO_SHOW: [],
    CANCELLED: [],
    RESCHEDULED: [],
  };

  if (!allowedTransitions[appt.status].includes(outcome)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Không thể chuyển trạng thái tập thử từ ${appt.status} sang ${outcome}.`,
      overrideEn: `Invalid trial state transition from ${appt.status} to ${outcome}.`,
    });
  }

  const nowMs = parseMs(draft.demoClockIso);
  const arrivalWindowMin = getClassArrivalWindowMinutes(draft);
  const arrivalOpenMs = parseMs(addMinutesIso(appt.startTime, -arrivalWindowMin));
  const startMs = parseMs(appt.startTime);
  const noShowCutoffMs = parseMs(
    addMinutesIso(appt.startTime, draft.settings.noShowFinalizeAfterMinutes),
  );

  if (outcome === 'ARRIVED' && nowMs < arrivalOpenMs) {
    throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
      overrideVi: `Chưa đến cửa sổ tiếp nhận tập thử (${arrivalWindowMin} phút trước giờ hẹn).`,
      overrideEn: `Trial arrival window opens ${arrivalWindowMin} minutes before start time.`,
    });
  }
  if (outcome === 'COMPLETED' && nowMs < startMs) {
    throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
      overrideVi: 'Không thể hoàn tất buổi tập thử trước giờ bắt đầu.',
      overrideEn: 'Cannot mark trial completed before its scheduled start time.',
    });
  }
  if (outcome === 'NO_SHOW' && nowMs < noShowCutoffMs) {
    throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
      overrideVi: `Chỉ có thể chốt vắng mặt (NO_SHOW) sau ${draft.settings.noShowFinalizeAfterMinutes} phút kể từ giờ hẹn.`,
      overrideEn: `Cannot mark NO_SHOW until ${draft.settings.noShowFinalizeAfterMinutes} minutes after start time.`,
    });
  }

  const prev = appt.status;
  appt.status = outcome;
  appt.attendanceOutcome = outcome;
  if (appt.allocatedEquipmentId && !appt.historicalEquipmentId) {
    appt.historicalEquipmentId = appt.allocatedEquipmentId;
  }
  if (outcome === 'ARRIVED') {
    appt.arrivedAt = draft.demoClockIso;
  } else if (outcome === 'COMPLETED') {
    appt.completedAt = draft.demoClockIso;
    appt.allocatedEquipmentId = undefined;
  } else if (outcome === 'NO_SHOW') {
    appt.noShowMarkedAt = draft.demoClockIso;
    appt.allocatedEquipmentId = undefined;
  }
  appt.updatedAt = draft.demoClockIso;

  const lead = draft.leads.find((l) => l.id === appt.leadId);
  if (lead) {
    const prevLead = lead.status;
    if (outcome === 'COMPLETED' && lead.status !== 'CONVERTED') {
      lead.status = 'TRIAL_COMPLETED';
    }
    lead.updatedAt = draft.demoClockIso;
    lead.activities.unshift({
      id: uid('lact'),
      actorId: auth.id,
      note: note?.trim() || `Trạng thái buổi tập thử: ${outcome}`,
      fromStatus: prevLead,
      toStatus: lead.status,
      createdAt: draft.demoClockIso,
    });
  }

  if (outcome === 'NO_SHOW' && appt.sessionId && onAfterSessionSlotFreed) {
    onAfterSessionSlotFreed(draft, appt.sessionId);
  }

  addAudit(draft, auth, 'TRIAL_ATTENDANCE_MARKED', 'TrialAppointment', appt.id, prev, outcome, note);
  ctx.commit(draft);
  return appt;
}

export function correctTrialAttendanceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    trialAppointmentId: string;
    targetOutcome: 'ARRIVED' | 'COMPLETED';
    reason: string;
    idempotencyKey?: string;
  },
): TrialAppointment {
  const auth = assertCapability(actor, 'MANAGE_LEADS');
  if (!input.reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Cần nhập lý do bắt buộc khi hiệu chỉnh trạng thái buổi tập thử.',
      overrideEn: 'Reason is required to correct trial attendance.',
    });
  }

  const canonicalPayload = {
    trialAppointmentId: input.trialAppointmentId,
    targetOutcome: input.targetOutcome,
    reason: input.reason.trim(),
  };
  const idem = assertOrReplayIdempotency(
    ctx.getState(),
    auth,
    'CORRECT_TRIAL_ATTENDANCE',
    input.idempotencyKey,
    canonicalPayload,
  );
  if (idem?.status === 'SUCCEEDED' && idem.resultSummary?.entityId) {
    const found = (ctx.getState().trialAppointments ?? []).find((t) => t.id === idem.resultSummary?.entityId);
    if (found) return found;
  }

  const draft = cloneState(ctx.getState());
  const appt = (draft.trialAppointments ?? []).find((t) => t.id === input.trialAppointmentId);
  if (!appt) throw new KinetiqBusinessError('NOT_FOUND');

  if (appt.status !== 'NO_SHOW' && appt.status !== 'ARRIVED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Không thể hiệu chỉnh từ trạng thái ${appt.status} bằng quy trình sửa điểm danh.`,
      overrideEn: `Trial appointment in status ${appt.status} cannot be corrected to ${input.targetOutcome}.`,
    });
  }

  // Revalidate capacity & equipment when reopening from NO_SHOW
  if (appt.status === 'NO_SHOW') {
    if (appt.sessionId) {
      const ses = draft.sessions.find((s) => s.id === appt.sessionId && s.status === 'PUBLISHED');
      if (!ses) {
        throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
          overrideVi: 'Buổi tập gắn với lịch thử không còn mở để phục hồi.',
          overrideEn: 'Session linked to trial appointment is no longer open.',
        });
      }
      const cap = computeEffectiveSessionCapacity(draft, ses);
      if (cap.remainingSpots <= 0) {
        throw new KinetiqBusinessError('SESSION_FULL', undefined, {
          overrideVi: 'Chỗ tập đã được cấp cho học viên khác sau khi chốt vắng mặt.',
          overrideEn: 'Seat was already allocated to another athlete after NO_SHOW.',
        });
      }
      if (appt.historicalEquipmentId) {
        const eq = draft.equipment.find((e) => e.id === appt.historicalEquipmentId);
        const eqAvail = eq
          ? isEquipmentOperationalAndAvailableInInterval(draft, eq, ses.startTime, ses.endTime, ses.id)
          : false;
        const usedInSes = collectSessionReservedEquipmentIds(draft, ses.id, {
          excludeTrialId: appt.id,
        });
        if (eq && eqAvail && !usedInSes.has(eq.id)) {
          appt.allocatedEquipmentId = eq.id;
        } else {
          const ops = getOperationalEquipmentForSession(draft, ses);
          const spare = ops.find((e) => !usedInSes.has(e.id));
          if (!spare) {
            throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
              overrideVi: 'Thiết bị cũ đã được cấp cho người khác và không còn máy trống.',
              overrideEn: 'Original equipment was reassigned and no spare unit remains.',
            });
          }
          appt.allocatedEquipmentId = spare.id;
        }
      }
    }
  }

  const prev = appt.status;
  appt.status = input.targetOutcome;
  appt.attendanceOutcome = input.targetOutcome;
  if (input.targetOutcome === 'ARRIVED') {
    appt.arrivedAt = draft.demoClockIso;
  } else {
    appt.completedAt = draft.demoClockIso;
    appt.allocatedEquipmentId = undefined;
  }
  appt.updatedAt = draft.demoClockIso;

  const lead = draft.leads.find((l) => l.id === appt.leadId);
  if (lead && input.targetOutcome === 'COMPLETED' && lead.status !== 'CONVERTED') {
    const prevLead = lead.status;
    lead.status = 'TRIAL_COMPLETED';
    lead.updatedAt = draft.demoClockIso;
    lead.activities.unshift({
      id: uid('lact'),
      actorId: auth.id,
      note: `Hiệu chỉnh kết quả tập thử (${input.reason.trim()})`,
      fromStatus: prevLead,
      toStatus: 'TRIAL_COMPLETED',
      createdAt: draft.demoClockIso,
    });
  }

  recordCommandIdempotency(draft, {
    key: input.idempotencyKey,
    command: 'CORRECT_TRIAL_ATTENDANCE',
    actor: auth,
    canonicalPayload,
    status: 'SUCCEEDED',
    entityId: appt.id,
  });
  addAudit(draft, auth, 'TRIAL_ATTENDANCE_CORRECTED', 'TrialAppointment', appt.id, prev, input.targetOutcome, input.reason.trim());
  ctx.commit(draft);
  return appt;
}

export function updateLeadStatusCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  leadId: string,
  nextStatus: LeadStatus,
  note: string,
  trialSessionId?: string,
  trialScheduledAt?: string,
  trialAssignedTrainerId?: string,
  onAfterSessionSlotFreed?: (draft: KinetiqDatabaseState, sessionId: string) => void,
): Lead {
  const auth = assertCapability(actor, 'MANAGE_LEADS');
  const draft = cloneState(ctx.getState());
  const lead = draft.leads.find((l) => l.id === leadId);
  if (!lead) throw new KinetiqBusinessError('NOT_FOUND');

  const prev = lead.status;
  if (prev !== nextStatus && !ALLOWED_LEAD_TRANSITIONS[prev].includes(nextStatus)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Không thể chuyển trạng thái Lead từ ${prev} sang ${nextStatus}.`,
      overrideEn: `Invalid lead status transition from ${prev} to ${nextStatus}.`,
    });
  }

  if (nextStatus === 'TRIAL_SCHEDULED') {
    buildTrialAppointmentInDraft(draft, auth, lead, {
      sessionId: trialSessionId,
      startTime: trialScheduledAt,
      trainerId: trialAssignedTrainerId,
      note,
    });
  } else {
    if (!Array.isArray(draft.trialAppointments)) {
      draft.trialAppointments = [];
    }
    const openTrials = draft.trialAppointments.filter(
      (t) => t.leadId === lead.id && (t.status === 'SCHEDULED' || t.status === 'ARRIVED'),
    );
    if (nextStatus === 'TRIAL_COMPLETED') {
      const nowMs = parseMs(draft.demoClockIso);
      const leadTrials = draft.trialAppointments.filter((t) => t.leadId === lead.id);
      const hasCompletedTrial = leadTrials.some((t) => t.status === 'COMPLETED');
      if ((lead.status === 'TRIAL_SCHEDULED' || leadTrials.length > 0) && openTrials.length === 0 && !hasCompletedTrial) {
        throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
          overrideVi: 'Không thể chuyển sang Hoàn tất tập thử khi lịch hẹn trước đó đã vắng mặt (NO_SHOW) hoặc bị hủy.',
          overrideEn: 'Cannot mark lead as TRIAL_COMPLETED when scheduled trial was NO_SHOW or CANCELLED.',
        });
      }
      const pastOrStarted = openTrials.every((t) => parseMs(t.startTime) <= nowMs);
      if (openTrials.length > 0 && !pastOrStarted) {
        throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
          overrideVi: 'Không thể đánh dấu hoàn tất tập thử trước khi lịch hẹn bắt đầu.',
          overrideEn: 'Cannot complete trial before scheduled trial start time.',
        });
      }
      openTrials.forEach((t) => {
        t.status = 'COMPLETED';
        t.attendanceOutcome = 'COMPLETED';
        t.completedAt = draft.demoClockIso;
        if (t.allocatedEquipmentId && !t.historicalEquipmentId) {
          t.historicalEquipmentId = t.allocatedEquipmentId;
        }
        t.allocatedEquipmentId = undefined;
        t.updatedAt = draft.demoClockIso;
      });
    } else if (nextStatus === 'CANCELLED' || nextStatus === 'CLOSED' || nextStatus === 'NOT_INTERESTED') {
      openTrials.forEach((t) => {
        t.status = 'CANCELLED';
        t.cancellationReason = note.trim() || `Lead transitioned to ${nextStatus}`;
        t.allocatedEquipmentId = undefined;
        t.updatedAt = draft.demoClockIso;
        if (t.sessionId && onAfterSessionSlotFreed) {
          onAfterSessionSlotFreed(draft, t.sessionId);
        }
      });
    }
    lead.status = nextStatus;
    lead.updatedAt = draft.demoClockIso;
    lead.activities.unshift({
      id: uid('lact'),
      actorId: auth.id,
      note: note.trim() || `Chuyển trạng thái sang ${nextStatus}`,
      fromStatus: prev,
      toStatus: nextStatus,
      createdAt: draft.demoClockIso,
    });
  }

  addAudit(draft, auth, 'LEAD_STATUS_UPDATED', 'Lead', lead.id, prev, nextStatus, note);
  ctx.commit(draft);
  return lead;
}

export function updateLeadConsultationCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    leadId: string;
    fullName?: string;
    phone?: string;
    email?: string;
    interestedDisciplineId?: string;
    preferredTimeSlot?: string;
    assignedStaffId?: string;
    note: string;
  },
): Lead {
  const auth = assertCapability(actor, 'MANAGE_LEADS');
  if (!input.note.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập ghi chú tư vấn khi cập nhật hồ sơ khách tiềm năng.',
      overrideEn: 'A consultation note is required when updating lead details.',
    });
  }
  const draft = cloneState(ctx.getState());
  const lead = draft.leads.find((l) => l.id === input.leadId);
  if (!lead) throw new KinetiqBusinessError('NOT_FOUND');

  if (lead.status === 'CONVERTED' || lead.status === 'CLOSED' || lead.status === 'CANCELLED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Hồ sơ tư vấn khách hàng đã kết thúc (${lead.status}) và được khóa để bảo toàn lịch sử.`,
      overrideEn: `Lead consultation record is finalized (${lead.status}) and locked against direct edits.`,
    });
  }

  if (input.fullName !== undefined && input.fullName.trim()) {
    lead.fullName = input.fullName.trim();
  }
  if (input.phone !== undefined && input.phone.trim()) {
    lead.phone = input.phone.trim();
  }
  if (input.email !== undefined && input.email.trim()) {
    lead.email = input.email.trim().toLowerCase();
  }
  if (input.interestedDisciplineId) {
    const disc = draft.disciplines.find((d) => d.id === input.interestedDisciplineId && d.isActive);
    if (!disc) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Bộ môn quan tâm không hợp lệ hoặc đã tạm ngưng.',
        overrideEn: 'Selected discipline is invalid or inactive.',
      });
    }
    lead.interestedDisciplineId = disc.id;
  }
  if (input.preferredTimeSlot !== undefined && input.preferredTimeSlot.trim()) {
    lead.preferredTimeSlot = input.preferredTimeSlot.trim();
  }
  if (input.assignedStaffId !== undefined) {
    if (input.assignedStaffId) {
      const stf = draft.staff.find((s) => s.id === input.assignedStaffId && s.status === 'ACTIVE');
      if (!stf) {
        throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
          overrideVi: 'Nhân sự phụ trách không hợp lệ hoặc không hoạt động.',
          overrideEn: 'Assigned staff record is invalid or inactive.',
        });
      }
      lead.assignedStaffId = stf.id;
    } else {
      lead.assignedStaffId = undefined;
    }
  }

  lead.updatedAt = draft.demoClockIso;
  lead.activities.unshift({
    id: uid('lact'),
    actorId: auth.id,
    note: input.note.trim(),
    fromStatus: lead.status,
    toStatus: lead.status,
    createdAt: draft.demoClockIso,
  });

  addAudit(draft, auth, 'LEAD_CONSULTATION_UPDATED', 'Lead', lead.id, lead.status, lead.status, input.note.trim());
  ctx.commit(draft);
  return lead;
}

export function convertLeadToMemberCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  leadId: string,
  options?: { linkExistingMemberId?: string },
): { lead: Lead; member: Member; linkedExisting: boolean } {
  const auth = assertCapability(actor, 'MANAGE_LEADS');
  const draft = cloneState(ctx.getState());
  const lead = draft.leads.find((l) => l.id === leadId);
  if (!lead) throw new KinetiqBusinessError('NOT_FOUND');

  if (lead.status === 'CONVERTED') {
    throw new KinetiqBusinessError('DUPLICATE_CONTACT', undefined, {
      overrideVi: 'Lead này đã được chuyển đổi thành hội viên trước đó.',
      overrideEn: 'This lead has already been converted to a member.',
    });
  }
  if (lead.status === 'CLOSED' || lead.status === 'CANCELLED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể chuyển đổi Lead đã đóng hoặc đã hủy.',
      overrideEn: `Cannot convert lead from terminal state ${lead.status}.`,
    });
  }

  const existingMatch = draft.members.find(
    (m) => m.phone === lead.phone || m.email.toLowerCase() === lead.email.toLowerCase(),
  );

  if (existingMatch && !options?.linkExistingMemberId) {
    throw new KinetiqBusinessError('DUPLICATE_CONTACT', undefined, {
      overrideVi: `Phát hiện hội viên trùng thông tin (${existingMatch.memberCode} - ${existingMatch.fullName}). Vui lòng chọn liên kết hồ sơ hiện có.`,
      overrideEn: `Existing member match found (${existingMatch.memberCode} - ${existingMatch.fullName}). Link to existing profile instead of creating duplicate.`,
      existingMemberId: existingMatch.id,
    });
  }

  let member: Member;
  let linkedExisting = false;

  if (options?.linkExistingMemberId) {
    const target = draft.members.find((m) => m.id === options.linkExistingMemberId);
    if (!target) throw new KinetiqBusinessError('NOT_FOUND');
    member = target;
    linkedExisting = true;
  } else {
    const memberCode = `KNTQ-${String(draft.members.length + 1).padStart(4, '0')}`;
    member = {
      id: uid('mem'),
      memberCode,
      fullName: lead.fullName,
      phone: lead.phone,
      email: lead.email,
      gender: 'OTHER',
      dateOfBirth: '1995-05-15',
      address: 'TP. Hồ Chí Minh',
      status: 'ACTIVE',
      joinedAt: draft.demoClockIso,
      qrToken: `QR-${memberCode}`,
      emergencyContact: lead.phone,
      preferredDisciplineIds: [lead.interestedDisciplineId],
      leadOriginId: lead.id,
      notes: [
        {
          id: uid('note'),
          authorStaffId: auth.staffId ?? auth.id,
          content: `Chuyển đổi từ Lead #${lead.id} (${lead.source}).`,
          createdAt: draft.demoClockIso,
        },
      ],
      version: 1,
    };
    draft.members.unshift(member);
    draft.accounts.push({
      id: uid('acc'),
      email: member.email,
      passwordDemo: 'KinetiqDemo#2026',
      role: 'MEMBER',
      displayName: member.fullName,
      memberId: member.id,
      status: 'ACTIVE',
    });
  }

  // Link all prior TrialAppointment history cleanly without mutating credits
  (draft.trialAppointments ?? [])
    .filter((t) => t.leadId === lead.id)
    .forEach((t) => {
      t.convertedMemberId = member.id;
      t.updatedAt = draft.demoClockIso;
    });

  const prevStatus = lead.status;
  lead.status = 'CONVERTED';
  lead.convertedMemberId = member.id;
  lead.updatedAt = draft.demoClockIso;
  lead.activities.unshift({
    id: uid('lact'),
    actorId: auth.id,
    note: linkedExisting
      ? `Liên kết vào hội viên hiện có ${member.memberCode}.`
      : `Chuyển đổi thành hội viên mới ${member.memberCode}.`,
    fromStatus: prevStatus,
    toStatus: 'CONVERTED',
    createdAt: draft.demoClockIso,
  });

  addAudit(draft, auth, 'LEAD_CONVERTED', 'Lead', lead.id, prevStatus, 'CONVERTED', member.memberCode);
  ctx.commit(draft);
  return { lead, member, linkedExisting };
}

export function getMemberOverviewQuery(state: KinetiqDatabaseState, actor: UserAccount | null, memberId: string) {
  assertMemberReadScope(actor, memberId);
  const member = state.members.find((m) => m.id === memberId);
  if (!member) throw new KinetiqBusinessError('NOT_FOUND');
  const linkedAcc = state.accounts.find((a) => a.memberId === memberId);
  // Block self-portal access when the MEMBER or linked account is non-active,
  // while permitting authorized staff (Receptionist, Manager, Accountant, Admin) to inspect 360° profile & reactivate!
  if (actor?.role === 'MEMBER' && (member.status !== 'ACTIVE' || (linkedAcc && linkedAcc.status !== 'ACTIVE'))) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Tài khoản hội viên đang bị khóa hoặc tạm ngưng, không thể truy cập.',
      overrideEn: 'Member account is suspended or inactive.',
    });
  }

  return {
    member,
    memberships: state.memberships.filter((ms) => ms.memberId === memberId),
    buckets: state.creditBuckets.filter((b) => b.memberId === memberId),
    bookings: state.bookings.filter((b) => b.memberId === memberId),
    waitlist: state.waitlistEntries.filter((w) => w.memberId === memberId),
    invoices: state.invoices.filter((i) => i.memberId === memberId),
    payments: state.payments.filter((p) => p.memberId === memberId),
    visits: state.visits.filter((v) => v.memberId === memberId),
    transactions: state.entitlementTransactions.filter((t) => t.memberId === memberId),
  };
}

export function createMemberCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    fullName: string;
    phone: string;
    email: string;
    gender: Member['gender'];
    dateOfBirth: string;
    address: string;
    preferredDisciplineIds: string[];
  },
): Member {
  const auth = assertCapability(actor, 'MANAGE_MEMBERS');
  const draft = cloneState(ctx.getState());
  const emailNorm = input.email.trim().toLowerCase();
  const phoneNorm = input.phone.trim();
  if (draft.members.some((m) => m.phone === phoneNorm || m.email.toLowerCase() === emailNorm)) {
    throw new KinetiqBusinessError('DUPLICATE_CONTACT');
  }
  const memberCode = `KNTQ-${String(draft.members.length + 1).padStart(4, '0')}`;
  const member: Member = {
    id: uid('mem'),
    memberCode,
    fullName: input.fullName.trim(),
    phone: phoneNorm,
    email: emailNorm,
    gender: input.gender,
    dateOfBirth: input.dateOfBirth,
    address: input.address,
    status: 'ACTIVE',
    joinedAt: draft.demoClockIso,
    qrToken: `QR-${memberCode}`,
    emergencyContact: phoneNorm,
    preferredDisciplineIds: input.preferredDisciplineIds,
    notes: [],
    version: 1,
  };
  draft.members.unshift(member);
  draft.accounts.push({
    id: uid('acc'),
    email: emailNorm,
    passwordDemo: 'KinetiqDemo#2026',
    role: 'MEMBER',
    displayName: member.fullName,
    memberId: member.id,
    status: 'ACTIVE',
  });
  addAudit(draft, auth, 'MEMBER_CREATED', 'Member', member.id, undefined, 'ACTIVE');
  ctx.commit(draft);
  return member;
}

export function updateMemberProfileCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  memberId: string,
  patch: Partial<Pick<Member, 'fullName' | 'phone' | 'address' | 'status' | 'emergencyContact'>>,
): Member {
  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, memberId);
    if (patch.status) throw new KinetiqBusinessError('PERMISSION_DENIED');
  } else {
    assertCapability(actor, 'MANAGE_MEMBERS');
  }
  const draft = cloneState(ctx.getState());
  const member = draft.members.find((m) => m.id === memberId);
  if (!member) throw new KinetiqBusinessError('NOT_FOUND');
  if (member.status !== 'ACTIVE' && patch.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Tài khoản hội viên đang bị khóa hoặc tạm ngưng.',
      overrideEn: 'Member account is suspended or inactive.',
    });
  }

  const prevStatus = member.status;
  Object.assign(member, patch);
  member.version += 1;
  if (patch.status && patch.status !== prevStatus) {
    syncMemberTierAndCardInDraft(
      draft,
      memberId,
      actor?.id ?? 'system',
      `Account status changed ${prevStatus} -> ${patch.status}`,
    );
    addAudit(draft, actor, 'MEMBER_STATUS_CHANGED', 'Member', memberId, prevStatus, patch.status);
  }
  ctx.commit(draft);
  return member;
}

export function addMemberNoteCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  memberId: string,
  content: string,
): Member {
  const auth = assertCapability(actor, 'MANAGE_MEMBERS');
  const draft = cloneState(ctx.getState());
  const member = draft.members.find((m) => m.id === memberId);
  if (!member) throw new KinetiqBusinessError('NOT_FOUND');
  if (member.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Tài khoản hội viên đang bị khóa hoặc tạm ngưng.',
      overrideEn: 'Member account is suspended or inactive.',
    });
  }
  member.notes.unshift({
    id: uid('note'),
    authorStaffId: auth.staffId ?? auth.id,
    content: content.trim(),
    createdAt: draft.demoClockIso,
  });
  ctx.commit(draft);
  return member;
}

export function previewAccountRoleChangeImpactQuery(
  state: KinetiqDatabaseState,
  actor: UserAccount | null,
  accountId: string,
  newRole: Role,
): {
  allowed: boolean;
  blockingReasonVi?: string;
  blockingReasonEn?: string;
  activeTrainerSessionsCount: number;
  linkedTrainerName?: string;
  linkedMemberCode?: string;
  currentRole: Role;
  targetRole: Role;
} {
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) {
    return {
      allowed: false,
      blockingReasonVi: 'Không tìm thấy tài khoản.',
      blockingReasonEn: 'Account not found.',
      activeTrainerSessionsCount: 0,
      currentRole: 'PUBLIC',
      targetRole: newRole,
    };
  }
  const nowMs = parseMs(state.demoClockIso);
  const activeTrainerSessionsCount = acc.trainerId
    ? state.sessions.filter(
        (s) =>
          s.trainerId === acc.trainerId &&
          s.status === 'PUBLISHED' &&
          parseMs(s.endTime) >= nowMs,
      ).length
    : 0;
  const linkedTrainer = acc.trainerId ? state.trainers.find((t) => t.id === acc.trainerId) : undefined;
  const linkedMember = acc.memberId ? state.members.find((m) => m.id === acc.memberId) : undefined;

  let blockingReasonVi: string | undefined;
  let blockingReasonEn: string | undefined;

  if (actor && acc.id === actor.id && newRole !== 'SYSTEM_ADMIN') {
    blockingReasonVi = 'Không thể tự hạ quyền Quản trị viên đang đăng nhập.';
    blockingReasonEn = 'Cannot demote your own currently active SYSTEM_ADMIN account.';
  } else if (acc.role === 'SYSTEM_ADMIN' && newRole !== 'SYSTEM_ADMIN') {
    const activeAdmins = state.accounts.filter((a) => a.role === 'SYSTEM_ADMIN' && a.status === 'ACTIVE');
    if (activeAdmins.length <= 1 && activeAdmins.some((a) => a.id === acc.id)) {
      blockingReasonVi = 'Không thể hạ quyền Quản trị viên hệ thống hoạt động cuối cùng.';
      blockingReasonEn = 'Cannot demote the last active SYSTEM_ADMIN account.';
    }
  } else if (newRole === 'MEMBER' && !acc.memberId) {
    blockingReasonVi = 'Tài khoản chưa gắn với hồ sơ hội viên (memberId).';
    blockingReasonEn = 'Account has no linked memberId profile for MEMBER role.';
  } else if (newRole === 'TRAINER' && !acc.trainerId) {
    blockingReasonVi = 'Tài khoản nhân sự chưa gắn hồ sơ huấn luyện viên (trainerId).';
    blockingReasonEn = 'Account has no linked trainerId profile for TRAINER role.';
  } else if (newRole === 'PUBLIC') {
    blockingReasonVi = 'Không thể gán vai trò PUBLIC cho tài khoản nội bộ.';
    blockingReasonEn = 'Cannot assign PUBLIC role to a user account.';
  } else if (acc.role === 'TRAINER' && newRole !== 'TRAINER' && activeTrainerSessionsCount > 0) {
    blockingReasonVi = `HLV ${linkedTrainer?.fullName ?? acc.displayName} còn ${activeTrainerSessionsCount} buổi dạy đang mở lịch; cần điều phối lại HLV trước khi đổi vai trò.`;
    blockingReasonEn = `Trainer still has ${activeTrainerSessionsCount} upcoming published sessions that require reassignment first.`;
  }

  return {
    allowed: !blockingReasonVi,
    blockingReasonVi,
    blockingReasonEn,
    activeTrainerSessionsCount,
    linkedTrainerName: linkedTrainer?.fullName,
    linkedMemberCode: linkedMember?.memberCode,
    currentRole: acc.role,
    targetRole: newRole,
  };
}

export function updateAccountRoleCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  accountId: string,
  newRole: Role,
  reason?: string,
): UserAccount {
  const auth = assertCapability(actor, 'MANAGE_SYSTEM');
  const draft = cloneState(ctx.getState());
  const acc = draft.accounts.find((a) => a.id === accountId);
  if (!acc) throw new KinetiqBusinessError('NOT_FOUND');

  const preview = previewAccountRoleChangeImpactQuery(draft, auth, accountId, newRole);
  if (!preview.allowed) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: preview.blockingReasonVi,
      overrideEn: preview.blockingReasonEn,
    });
  }

  const prev = acc.role;
  acc.role = newRole;
  if (acc.staffId && newRole !== 'MEMBER' && newRole !== 'PUBLIC') {
    const st = draft.staff.find((s) => s.id === acc.staffId);
    if (st) st.role = newRole;
  }
  addAudit(draft, auth, 'ACCOUNT_ROLE_UPDATED', 'UserAccount', acc.id, prev, newRole, reason);
  ctx.commit(draft);
  return acc;
}

export function updateAccountStatusCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  accountId: string,
  status: UserAccount['status'],
): UserAccount {
  const auth = assertCapability(actor, 'MANAGE_SYSTEM');
  const draft = cloneState(ctx.getState());
  const acc = draft.accounts.find((a) => a.id === accountId);
  if (!acc) throw new KinetiqBusinessError('NOT_FOUND');

  if (status !== 'ACTIVE' && acc.id === auth.id) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể tự khóa tài khoản quản trị đang đăng nhập.',
      overrideEn: 'Cannot suspend or deactivate your own currently active account.',
    });
  }
  if (acc.role === 'SYSTEM_ADMIN' && acc.status === 'ACTIVE' && status !== 'ACTIVE') {
    const activeAdmins = draft.accounts.filter((a) => a.role === 'SYSTEM_ADMIN' && a.status === 'ACTIVE');
    if (activeAdmins.length <= 1) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Không thể tạm khóa Quản trị viên hệ thống hoạt động cuối cùng.',
        overrideEn: 'Cannot suspend the last active SYSTEM_ADMIN account.',
      });
    }
  }

  const prev = acc.status;
  acc.status = status;
  if (acc.staffId) {
    const st = draft.staff.find((s) => s.id === acc.staffId);
    if (st) st.status = status;
  }
  if (acc.memberId) {
    syncMemberTierAndCardInDraft(
      draft,
      acc.memberId,
      auth.id,
      `UserAccount status changed ${prev} -> ${status}`,
    );
  }
  addAudit(draft, auth, 'ACCOUNT_STATUS_UPDATED', 'UserAccount', acc.id, prev, status);
  ctx.commit(draft);
  return acc;
}

export function updateOwnProfileCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  patch: {
    displayName?: string;
    phone?: string;
    address?: string;
    emergencyContact?: string;
    bioVi?: string;
    bioEn?: string;
  },
): UserAccount {
  if (!actor || actor.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Vui lòng đăng nhập tài khoản đang hoạt động để cập nhật hồ sơ.',
      overrideEn: 'Active authentication required to update your profile.',
    });
  }
  const draft = cloneState(ctx.getState());
  const acc = draft.accounts.find((a) => a.id === actor.id);
  if (!acc) throw new KinetiqBusinessError('NOT_FOUND');

  const cleanName = patch.displayName?.trim();
  const cleanPhone = patch.phone?.trim();
  if (patch.displayName !== undefined && (!cleanName || cleanName.length < 2)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Họ và tên hiển thị phải có tối thiểu 2 ký tự.',
      overrideEn: 'Display name must be at least 2 characters.',
    });
  }
  if (cleanPhone && !/^[0-9+\-\s]{9,15}$/.test(cleanPhone)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Số điện thoại không đúng định dạng (9–15 chữ số).',
      overrideEn: 'Invalid phone number format (9–15 digits).',
    });
  }

  const prevName = acc.displayName;
  if (cleanName) acc.displayName = cleanName;

  if (acc.memberId) {
    const member = draft.members.find((m) => m.id === acc.memberId);
    if (member) {
      if (cleanPhone && draft.members.some((m) => m.id !== member.id && m.phone === cleanPhone)) {
        throw new KinetiqBusinessError('DUPLICATE_CONTACT', undefined, {
          overrideVi: 'Số điện thoại này đã được sử dụng bởi hồ sơ hội viên khác.',
          overrideEn: 'Phone number is already registered by another member.',
        });
      }
      if (cleanName) member.fullName = cleanName;
      if (cleanPhone) member.phone = cleanPhone;
      if (patch.address !== undefined && patch.address.trim()) {
        member.address = patch.address.trim();
      }
      if (patch.emergencyContact !== undefined && patch.emergencyContact.trim()) {
        member.emergencyContact = patch.emergencyContact.trim();
      }
      member.version += 1;
    }
  }

  if (acc.staffId) {
    const st = draft.staff.find((s) => s.id === acc.staffId);
    if (st) {
      if (cleanName) st.fullName = cleanName;
      if (cleanPhone) st.phone = cleanPhone;
    }
  }

  if (acc.trainerId) {
    const tr = draft.trainers.find((t) => t.id === acc.trainerId);
    if (tr) {
      if (cleanName) tr.fullName = cleanName;
      if (cleanPhone) tr.phone = cleanPhone;
      if (patch.bioVi !== undefined) tr.bioVi = patch.bioVi.trim();
      if (patch.bioEn !== undefined) tr.bioEn = patch.bioEn.trim();
    }
  }

  addAudit(
    draft,
    acc,
    'ACCOUNT_PROFILE_UPDATED',
    'UserAccount',
    acc.id,
    prevName,
    acc.displayName,
    'Cập nhật hồ sơ cá nhân tự phục vụ',
  );
  ctx.commit(draft);
  return acc;
}

export function changeOwnPasswordCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  },
): UserAccount {
  if (!actor || actor.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Phiên đăng nhập không hợp lệ.',
      overrideEn: 'Active authentication required.',
    });
  }
  const draft = cloneState(ctx.getState());
  const acc = draft.accounts.find((a) => a.id === actor.id);
  if (!acc) throw new KinetiqBusinessError('NOT_FOUND');

  if (acc.passwordDemo !== input.currentPassword) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Mật khẩu hiện tại không chính xác.',
      overrideEn: 'Current password is incorrect.',
    });
  }
  if (input.newPassword !== input.confirmPassword) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Mật khẩu mới và xác nhận mật khẩu không khớp.',
      overrideEn: 'New password and confirmation do not match.',
    });
  }
  if (input.newPassword === input.currentPassword) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Mật khẩu mới không được trùng với mật khẩu hiện tại.',
      overrideEn: 'New password must be different from your current password.',
    });
  }

  const check = validatePasswordAgainstPolicy(input.newPassword, draft.governanceConfig);
  if (!check.valid) {
    const failed = check.checks.filter((c) => !c.ok).map((c) => c.labelVi).join(', ');
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Mật khẩu mới chưa đạt tiêu chuẩn bảo mật: ${failed}.`,
      overrideEn: 'New password does not meet security policy requirements.',
    });
  }

  acc.passwordDemo = input.newPassword;
  acc.passwordUpdatedAt = draft.demoClockIso;
  acc.failedLoginAttempts = 0;
  acc.lockedUntil = undefined;

  if (!Array.isArray(draft.securityEvents)) draft.securityEvents = [];
  draft.securityEvents.unshift({
    id: uid('sec'),
    actorId: acc.id,
    actorEmail: acc.email,
    actorRole: acc.role,
    eventType: 'PASSWORD_CHANGED',
    summaryVi: 'Tài khoản đã tự đổi mật khẩu thành công.',
    createdAt: draft.demoClockIso,
  });

  addNotification(draft, {
    recipientActorId: acc.id,
    category: 'SYSTEM',
    titleVi: 'Mật khẩu đã được cập nhật',
    titleEn: 'Password Updated',
    bodyVi: 'Mật khẩu đăng nhập tài khoản KINETIQ của bạn vừa được thay đổi thành công.',
    bodyEn: 'Your KINETIQ account password has been changed successfully.',
    linkTo:
      acc.role === 'MEMBER'
        ? '/member/profile'
        : acc.role === 'RECEPTIONIST'
          ? '/reception/account'
          : acc.role === 'TRAINER'
            ? '/trainer/account'
            : acc.role === 'ACCOUNTANT'
              ? '/finance/account'
              : acc.role === 'MANAGER'
                ? '/management/account'
                : '/admin/account',
  });
  addAudit(draft, acc, 'ACCOUNT_PASSWORD_CHANGED', 'UserAccount', acc.id, undefined, 'UPDATED', 'Self-service password change');
  ctx.commit(draft);
  return acc;
}
