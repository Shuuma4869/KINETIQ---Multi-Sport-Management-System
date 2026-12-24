import { KinetiqBusinessError } from '../shared/errors';
import { ClassSession, KinetiqDatabaseState, Role, TrialAppointment, UserAccount } from '../shared/types';

export type Capability =
  | 'VIEW_PUBLIC'
  | 'MEMBER_PORTAL'
  | 'VIEW_ALL_MEMBERS'
  | 'MANAGE_MEMBERS'
  | 'MANAGE_LEADS'
  | 'SELL_MEMBERSHIP'
  | 'EDIT_PLANS'
  | 'FREEZE_MEMBERSHIP'
  | 'ADJUST_CREDITS'
  | 'MANAGE_SCHEDULE'
  | 'BOOK_FOR_MEMBER'
  | 'BOOK_SELF'
  | 'CHECK_IN_FACILITY'
  | 'MARK_ATTENDANCE'
  | 'REPORT_EQUIPMENT_ISSUE'
  | 'MANAGE_MAINTENANCE'
  | 'VIEW_FINANCE'
  | 'PROCESS_REFUND'
  | 'APPROVE_REFUND'
  | 'MANAGE_CENTER_SETTINGS'
  | 'MANAGE_TIERS_AND_CARDS'
  | 'MANAGE_OFFERS'
  | 'MANAGE_SYSTEM'
  | 'CONTROL_DEMO_CLOCK';

export const ROLE_CAPABILITIES: Record<Role, Capability[]> = {
  PUBLIC: ['VIEW_PUBLIC'],
  MEMBER: ['VIEW_PUBLIC', 'MEMBER_PORTAL', 'BOOK_SELF'],
  RECEPTIONIST: [
    'VIEW_PUBLIC',
    'VIEW_ALL_MEMBERS',
    'MANAGE_MEMBERS',
    'MANAGE_LEADS',
    'SELL_MEMBERSHIP',
    'BOOK_FOR_MEMBER',
    'CHECK_IN_FACILITY',
    'REPORT_EQUIPMENT_ISSUE',
  ],
  TRAINER: [
    'VIEW_PUBLIC',
    'MARK_ATTENDANCE',
    'REPORT_EQUIPMENT_ISSUE',
  ],
  ACCOUNTANT: [
    'VIEW_PUBLIC',
    'VIEW_ALL_MEMBERS',
    'VIEW_FINANCE',
    'PROCESS_REFUND',
    'APPROVE_REFUND',
  ],
  MANAGER: [
    'VIEW_PUBLIC',
    'VIEW_ALL_MEMBERS',
    'MANAGE_MEMBERS',
    'MANAGE_LEADS',
    'SELL_MEMBERSHIP',
    'EDIT_PLANS',
    'FREEZE_MEMBERSHIP',
    'ADJUST_CREDITS',
    'MANAGE_SCHEDULE',
    'BOOK_FOR_MEMBER',
    'CHECK_IN_FACILITY',
    'MARK_ATTENDANCE',
    'REPORT_EQUIPMENT_ISSUE',
    'MANAGE_MAINTENANCE',
    'VIEW_FINANCE',
    'PROCESS_REFUND',
    'APPROVE_REFUND',
    'MANAGE_CENTER_SETTINGS',
    'MANAGE_TIERS_AND_CARDS',
    'MANAGE_OFFERS',
    'CONTROL_DEMO_CLOCK',
  ],
  SYSTEM_ADMIN: [
    'VIEW_PUBLIC',
    'VIEW_ALL_MEMBERS',
    'MANAGE_MEMBERS',
    'MANAGE_LEADS',
    'SELL_MEMBERSHIP',
    'EDIT_PLANS',
    'FREEZE_MEMBERSHIP',
    'ADJUST_CREDITS',
    'MANAGE_SCHEDULE',
    'BOOK_FOR_MEMBER',
    'CHECK_IN_FACILITY',
    'MARK_ATTENDANCE',
    'REPORT_EQUIPMENT_ISSUE',
    'MANAGE_MAINTENANCE',
    'VIEW_FINANCE',
    'PROCESS_REFUND',
    'APPROVE_REFUND',
    'MANAGE_CENTER_SETTINGS',
    'MANAGE_TIERS_AND_CARDS',
    'MANAGE_OFFERS',
    'MANAGE_SYSTEM',
    'CONTROL_DEMO_CLOCK',
  ],
};

export function hasCapability(role: Role, capability: Capability): boolean {
  return ROLE_CAPABILITIES[role]?.includes(capability) ?? false;
}

export function assertCapability(actor: UserAccount | null, capability: Capability): UserAccount {
  if (!actor || actor.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Phiên đăng nhập không hợp lệ hoặc tài khoản đã bị khóa.',
      overrideEn: 'Active authentication required to perform this action.',
    });
  }
  if (!hasCapability(actor.role, capability)) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      capability,
      role: actor.role,
    });
  }
  return actor;
}

/**
 * Enforces object-level ownership: a MEMBER can only read/mutate their own memberId;
 * operational staff with VIEW_ALL_MEMBERS or MANAGE_MEMBERS can access any member.
 */
export function assertMemberReadScope(actor: UserAccount | null, targetMemberId: string): void {
  if (!actor || actor.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Tài khoản chưa đăng nhập hoặc đã bị khóa, không có quyền truy cập.',
      overrideEn: 'Active authentication required to access member records.',
    });
  }
  if (actor.role === 'MEMBER') {
    if (actor.memberId !== targetMemberId) {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Hội viên không được phép truy cập hồ sơ cá nhân của hội viên khác.',
        overrideEn: 'Members cannot access private records of another member.',
      });
    }
    return;
  }
  if (!hasCapability(actor.role, 'VIEW_ALL_MEMBERS')) {
    throw new KinetiqBusinessError('PERMISSION_DENIED');
  }
}

export interface TrainerScopeOptions {
  state?: KinetiqDatabaseState;
  overrideReason?: string;
  requireManagerOverrideReason?: boolean;
}

export function isTrainerEmploymentAndAccountActive(
  state: KinetiqDatabaseState,
  trainerId: string,
): boolean {
  const trainer = state.trainers.find((t) => t.id === trainerId);
  if (!trainer) return false;
  if (trainer.status && trainer.status !== 'ACTIVE') return false;
  const staff = state.staff.find((s) => s.id === trainer.staffId);
  if (staff && staff.status !== 'ACTIVE') return false;
  const linkedAccounts = state.accounts.filter(
    (a) => a.trainerId === trainer.id || (trainer.staffId && a.staffId === trainer.staffId),
  );
  if (linkedAccounts.some((a) => a.status !== 'ACTIVE')) return false;
  return true;
}

/**
 * Enforces assignment scope for Trainers (DEMO-17 & Phase 9 §4.2):
 * A TRAINER can only inspect/mark attendance on sessions assigned to their trainerId,
 * with active employment and linked-account status.
 * MANAGER / SYSTEM_ADMIN overrides require a non-empty override reason when requested.
 */
export function assertTrainerSessionScope(
  actor: UserAccount | null,
  session: ClassSession,
  options?: TrainerScopeOptions,
): { isManagerOverride: boolean } {
  if (!actor || actor.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Tài khoản huấn luyện viên không hoạt động hoặc đã bị khóa.',
      overrideEn: 'Active trainer account required.',
    });
  }
  if (options?.state && actor.staffId) {
    const staffRec = options.state.staff.find((s) => s.id === actor.staffId);
    if (staffRec && staffRec.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Hồ sơ nhân sự của tài khoản hiện không ở trạng thái hoạt động.',
        overrideEn: 'Linked staff employment status is inactive or suspended.',
      });
    }
  }
  if (actor.role === 'MANAGER' || actor.role === 'SYSTEM_ADMIN') {
    if (options?.requireManagerOverrideReason && !options.overrideReason?.trim()) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Quản lý điểm danh thay HLV phụ trách bắt buộc phải ghi rõ lý do override vào nhật ký kiểm toán.',
        overrideEn: 'Manager attendance override requires a non-empty audit reason.',
      });
    }
    return { isManagerOverride: true };
  }
  if (actor.role === 'TRAINER') {
    if (!actor.trainerId || actor.trainerId !== session.trainerId) {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Huấn luyện viên không được phân công phụ trách lớp học này.',
        overrideEn: 'Trainer is not assigned to this class session.',
      });
    }
    if (options?.state && !isTrainerEmploymentAndAccountActive(options.state, actor.trainerId)) {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Hồ sơ huấn luyện viên hiện đang tạm ngưng hoặc ngừng hoạt động.',
        overrideEn: 'Trainer profile or linked employment status is not active.',
      });
    }
    return { isManagerOverride: false };
  }
  throw new KinetiqBusinessError('PERMISSION_DENIED');
}

/**
 * Enforces object-level authorization for TrialAppointment attendance:
 * Staff with MANAGE_LEADS (Receptionist, Manager, System Admin) OR the assigned TRAINER
 * (either directly on trial.trainerId or on the linked class session.trainerId).
 */
export function assertTrialAttendanceScope(
  actor: UserAccount | null,
  trial: TrialAppointment,
  state: KinetiqDatabaseState,
): UserAccount {
  if (!actor || actor.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Phiên đăng nhập không hợp lệ hoặc tài khoản đã bị khóa.',
      overrideEn: 'Active authentication required.',
    });
  }
  if (actor.staffId) {
    const staffRec = state.staff.find((s) => s.id === actor.staffId);
    if (staffRec && staffRec.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Hồ sơ nhân sự hiện không hoạt động.',
        overrideEn: 'Staff record is not active.',
      });
    }
  }
  if (hasCapability(actor.role, 'MANAGE_LEADS')) {
    return actor;
  }
  if (actor.role === 'TRAINER') {
    const linkedSession = trial.sessionId
      ? state.sessions.find((s) => s.id === trial.sessionId)
      : undefined;
    const assignedTrainerId = trial.trainerId ?? linkedSession?.trainerId;
    if (!actor.trainerId || !assignedTrainerId || actor.trainerId !== assignedTrainerId) {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Huấn luyện viên không được phân công phụ trách buổi tập thử này.',
        overrideEn: 'Trainer is not assigned to this trial appointment.',
      });
    }
    if (!isTrainerEmploymentAndAccountActive(state, actor.trainerId)) {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Hồ sơ huấn luyện viên hiện không ở trạng thái hoạt động.',
        overrideEn: 'Trainer employment record is inactive.',
      });
    }
    return actor;
  }
  throw new KinetiqBusinessError('PERMISSION_DENIED');
}
