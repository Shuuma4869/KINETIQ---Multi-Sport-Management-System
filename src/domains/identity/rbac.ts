import { KinetiqBusinessError } from '../shared/errors';
import { ClassSession, Role, UserAccount } from '../shared/types';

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

/**
 * Enforces assignment scope for Trainers (DEMO-17):
 * A TRAINER can only inspect/mark attendance on sessions assigned to their trainerId.
 * MANAGER / SYSTEM_ADMIN may override.
 */
export function assertTrainerSessionScope(actor: UserAccount | null, session: ClassSession): void {
  if (!actor || actor.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Tài khoản huấn luyện viên không hoạt động hoặc đã bị khóa.',
      overrideEn: 'Active trainer account required.',
    });
  }
  if (actor.role === 'MANAGER' || actor.role === 'SYSTEM_ADMIN') {
    return;
  }
  if (actor.role === 'TRAINER') {
    if (!actor.trainerId || actor.trainerId !== session.trainerId) {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Huấn luyện viên không được phân công phụ trách lớp học này.',
        overrideEn: 'Trainer is not assigned to this class session.',
      });
    }
    return;
  }
  throw new KinetiqBusinessError('PERMISSION_DENIED');
}
