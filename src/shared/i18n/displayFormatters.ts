import { Capability } from '../../domains/identity/rbac';
import {
  DeliveryMode,
  EntitlementModel,
  KinetiqDatabaseState,
  Lead,
  LedgerTxType,
  Locale,
  NotificationItem,
  PaymentMethod,
  PaymentStatus,
  Role,
} from '../../domains/shared/types';
import { translateRole } from './translations';

const ENTITLEMENT_MODEL_LABELS: Record<EntitlementModel, { vi: string; en: string }> = {
  UNLIMITED: { vi: 'Không giới hạn lượt', en: 'Unlimited Access' },
  FIXED_CREDITS: { vi: 'Số lượt cố định', en: 'Fixed Credits' },
  SHARED_CREDITS: { vi: 'Quỹ lượt dùng chung', en: 'Shared Credit Pool' },
};

export function formatEntitlementModel(model: EntitlementModel | string, locale: Locale): string {
  return ENTITLEMENT_MODEL_LABELS[model as EntitlementModel]?.[locale] ?? model;
}

const DELIVERY_MODE_LABELS: Record<DeliveryMode, { vi: string; en: string }> = {
  OPEN_ACCESS: { vi: 'Tập tự do', en: 'Open Access' },
  GROUP_CLASS: { vi: 'Lớp nhóm', en: 'Group Class' },
  APPOINTMENT: { vi: 'Lịch hẹn 1-1', en: '1-on-1 PT' },
};

export function formatDeliveryMode(mode: DeliveryMode | string, locale: Locale): string {
  return DELIVERY_MODE_LABELS[mode as DeliveryMode]?.[locale] ?? mode;
}

export function formatDeliveryModes(modes: string[], locale: Locale): string {
  return modes.map((m) => formatDeliveryMode(m, locale)).join(' · ');
}

export function formatDisciplineNames(
  db: Pick<KinetiqDatabaseState, 'disciplines'>,
  disciplineIds: string[],
  locale: Locale,
): string {
  const names = disciplineIds.map((id) => {
    const found = db.disciplines.find((d) => d.id === id);
    if (found) return locale === 'vi' ? found.nameVi : found.nameEn;
    if (id === 'disc_gym') return locale === 'vi' ? 'Gym & Sức mạnh' : 'Gym & Strength';
    if (id === 'disc_yoga') return 'Yoga';
    if (id === 'disc_pilates_mat') return 'Pilates Mat';
    if (id === 'disc_pilates_reformer') return 'Pilates Reformer';
    if (id === 'disc_dance') return 'Shuffle Dance';
    return id;
  });
  return names.join(', ');
}

export function formatPlanVersionLabel(
  db: Pick<KinetiqDatabaseState, 'plans'>,
  planId: string,
  planVersionId: string,
  locale: Locale,
): string {
  const plan = db.plans.find((p) => p.id === planId);
  const version = plan?.versions.find((v) => v.id === planVersionId);
  if (version) {
    return locale === 'vi'
      ? `Phiên bản chính sách v${version.versionNumber}`
      : `Policy Version v${version.versionNumber}`;
  }
  const numMatch = /_v(\d+)$/i.exec(planVersionId);
  if (numMatch) {
    return locale === 'vi'
      ? `Phiên bản chính sách v${numMatch[1]}`
      : `Policy Version v${numMatch[1]}`;
  }
  return locale === 'vi' ? 'Phiên bản tiêu chuẩn' : 'Standard Version';
}

const LEAD_SOURCE_LABELS: Record<Lead['source'], { vi: string; en: string }> = {
  WEBSITE_TRIAL: { vi: 'Đăng ký qua Website', en: 'Website Trial Form' },
  WALK_IN: { vi: 'Khách đến trực tiếp', en: 'Walk-in Visitor' },
  PHONE: { vi: 'Tổng đài / Điện thoại', en: 'Phone Inquiry' },
  REFERRAL: { vi: 'Hội viên giới thiệu', en: 'Member Referral' },
};

export function formatLeadSource(source: Lead['source'] | string, locale: Locale): string {
  return LEAD_SOURCE_LABELS[source as Lead['source']]?.[locale] ?? source;
}

const PAYMENT_METHOD_LABELS: Record<string, { vi: string; en: string }> = {
  CASH: { vi: 'Tiền mặt tại quầy', en: 'Cash (Front Desk)' },
  BANK_TRANSFER: { vi: 'Chuyển khoản ngân hàng (VietQR)', en: 'Bank Transfer (VietQR)' },
  ONLINE_DEMO_SUCCESS: { vi: 'Thanh toán trực tuyến (Cổng điện tử)', en: 'Online Gateway Payment' },
  ONLINE_DEMO_FAIL: { vi: 'Thanh toán trực tuyến (Bị từ chối)', en: 'Online Payment (Declined)' },
  CARD_POS: { vi: 'Quẹt thẻ POS tại quầy', en: 'POS Card Terminal' },
};

export function formatPaymentMethod(method: PaymentMethod | string, locale: Locale): string {
  return PAYMENT_METHOD_LABELS[method]?.[locale] ?? method;
}

export function formatGatewayNote(
  failureReason: string | undefined,
  status: PaymentStatus | string,
  locale: Locale,
): string {
  if (failureReason) {
    const normalized = failureReason.trim().toUpperCase();
    if (normalized === 'VERIFIED_SETTLED') {
      return locale === 'vi' ? 'Đã đối soát & quyết toán' : 'Verified & Settled';
    }
    if (normalized.includes('DECLINED') || normalized.includes('FAIL') || normalized.includes('OTP')) {
      return locale === 'vi' ? 'Giao dịch bị ngân hàng từ chối' : 'Declined by issuer';
    }
    return failureReason;
  }
  if (status === 'SUCCEEDED') {
    return locale === 'vi' ? 'Đã đối soát & quyết toán' : 'Verified & Settled';
  }
  if (status === 'PARTIALLY_REFUNDED') {
    return locale === 'vi' ? 'Đã hoàn một phần, phần còn lại đã quyết toán' : 'Partially refunded & settled';
  }
  if (status === 'REFUNDED') {
    return locale === 'vi' ? 'Đã hoàn trả toàn bộ cho hội viên' : 'Fully refunded to member';
  }
  if (status === 'FAILED') {
    return locale === 'vi' ? 'Giao dịch chưa hoàn tất / Bị từ chối' : 'Failed / Declined';
  }
  return locale === 'vi' ? 'Đang chờ xác nhận' : 'Pending verification';
}

const CHECKIN_METHOD_LABELS: Record<string, { vi: string; en: string }> = {
  QR_SCAN: { vi: 'Quét mã QR', en: 'QR Scan' },
  MANUAL_CODE: { vi: 'Nhập mã thẻ / KNTQ', en: 'Card / Code Entry' },
  RECEPTION_SEARCH: { vi: 'Lễ tân tra cứu', en: 'Front-Desk Lookup' },
};

export function formatCheckInMethod(method: string, locale: Locale): string {
  return CHECKIN_METHOD_LABELS[method]?.[locale] ?? method;
}

export function formatEquipmentLabel(
  db: Pick<KinetiqDatabaseState, 'equipment'>,
  equipmentId: string | undefined,
  locale: Locale,
): string {
  if (!equipmentId) return locale === 'vi' ? 'Không chỉ định thiết bị' : 'No specific station';
  const eq = db.equipment.find((e) => e.id === equipmentId);
  if (eq) {
    return `${locale === 'vi' ? eq.nameVi : eq.nameEn} (${eq.code})`;
  }
  return equipmentId.toUpperCase();
}

const LEDGER_TX_LABELS: Record<LedgerTxType, { vi: string; en: string }> = {
  ISSUE: { vi: 'Cấp lượt mới', en: 'Issued' },
  RESERVE: { vi: 'Tạm giữ khi đặt chỗ', en: 'Reserved' },
  RELEASE: { vi: 'Hoàn trả lượt', en: 'Released' },
  CONSUME: { vi: 'Sử dụng lượt', en: 'Consumed' },
  FORFEIT: { vi: 'Khấu trừ vi phạm', en: 'Forfeited' },
  ADJUST: { vi: 'Điều chỉnh thủ công', en: 'Manual Adjustment' },
  EXPIRE: { vi: 'Hết hạn sử dụng', en: 'Expired' },
};

export function formatLedgerTxType(type: LedgerTxType | string, locale: Locale): string {
  return LEDGER_TX_LABELS[type as LedgerTxType]?.[locale] ?? type;
}

const NOTIFICATION_CATEGORY_LABELS: Record<NotificationItem['category'] | string, { vi: string; en: string }> = {
  BOOKING: { vi: 'Đặt lịch', en: 'Booking' },
  WAITLIST: { vi: 'Danh sách chờ', en: 'Waitlist' },
  MEMBERSHIP: { vi: 'Hội viên', en: 'Membership' },
  BILLING: { vi: 'Tài chính', en: 'Billing' },
  SCHEDULE: { vi: 'Lịch tập', en: 'Schedule' },
  MAINTENANCE: { vi: 'Bảo trì', en: 'Maintenance' },
  LEAD: { vi: 'Khách tập thử', en: 'Trial Leads' },
  SYSTEM: { vi: 'Hệ thống', en: 'System' },
};

export function formatNotificationCategory(category: string, locale: Locale): string {
  return NOTIFICATION_CATEGORY_LABELS[category]?.[locale] ?? category;
}

const AUDIT_ACTION_LABELS: Record<string, { vi: string; en: string }> = {
  EQUIPMENT_MAINTENANCE_OPENED: { vi: 'Mở phiếu bảo trì thiết bị', en: 'Opened equipment maintenance' },
  EQUIPMENT_MAINTENANCE_RESOLVED: { vi: 'Hoàn tất bảo trì thiết bị', en: 'Resolved equipment maintenance' },
  MAINTENANCE_IMPACT_RESOLVED: { vi: 'Xử lý tác động bảo trì', en: 'Resolved maintenance impact' },
  BOOKING_CREATED: { vi: 'Đặt chỗ lớp tập', en: 'Created booking' },
  BOOKING_CANCELLED: { vi: 'Hủy đặt chỗ', en: 'Cancelled booking' },
  BOOKING_RESCHEDULED: { vi: 'Đổi lịch đặt chỗ', en: 'Rescheduled booking' },
  ATTENDANCE_MARKED: { vi: 'Chốt điểm danh lớp', en: 'Marked attendance' },
  ATTENDANCE_CORRECTED: { vi: 'Hiệu chỉnh điểm danh', en: 'Corrected attendance' },
  MEMBERSHIP_PURCHASED: { vi: 'Phát hành gói hội viên', en: 'Purchased membership' },
  MEMBERSHIP_FROZEN: { vi: 'Bảo lưu gói hội viên', en: 'Frozen membership' },
  MEMBERSHIP_RESUMED: { vi: 'Kích hoạt lại gói bảo lưu', en: 'Resumed membership' },
  CREDIT_ADJUSTED: { vi: 'Điều chỉnh lượt tập', en: 'Adjusted credits' },
  REFUND_PROCESSED: { vi: 'Thực hiện hoàn tiền', en: 'Processed refund' },
  REFUND_APPROVED: { vi: 'Phê duyệt hoàn tiền', en: 'Approved refund' },
  CHECK_IN_MEMBER: { vi: 'Check-in hội viên vào cổng', en: 'Checked in member' },
  CHECK_OUT_MEMBER: { vi: 'Check-out hội viên rời trung tâm', en: 'Checked out member' },
  ZONE_ACCESS_GRANTED: { vi: 'Cấp quyền vào phân khu', en: 'Granted zone access' },
  LEAD_CREATED: { vi: 'Tiếp nhận khách tập thử', en: 'Created trial lead' },
  LEAD_CONVERTED: { vi: 'Chuyển đổi khách thành hội viên', en: 'Converted lead to member' },
  TRIAL_APPOINTMENT_SCHEDULED: { vi: 'Xếp lịch tập thử', en: 'Scheduled trial appointment' },
  TRIAL_APPOINTMENT_RESCHEDULED: { vi: 'Đổi lịch tập thử', en: 'Rescheduled trial appointment' },
  TRIAL_APPOINTMENT_CANCELLED: { vi: 'Hủy lịch tập thử', en: 'Cancelled trial appointment' },
  TRIAL_ATTENDANCE_MARKED: { vi: 'Điểm danh khách tập thử', en: 'Marked trial attendance' },
  TRIAL_ATTENDANCE_CORRECTED: { vi: 'Hiệu chỉnh điểm danh tập thử', en: 'Corrected trial attendance' },
  SESSION_CREATED: { vi: 'Tạo buổi tập mới', en: 'Created session' },
  SESSION_UPDATED: { vi: 'Cập nhật buổi tập', en: 'Updated session' },
  SESSION_CANCELLED_BY_CENTER: { vi: 'Trung tâm hủy buổi tập', en: 'Centre cancelled session' },
  PLAN_VERSION_PUBLISHED: { vi: 'Phát hành phiên bản gói mới', en: 'Published plan version' },
  CENTER_SETTINGS_UPDATED: { vi: 'Cập nhật cấu hình trung tâm', en: 'Updated center settings' },
  FACILITY_CLOSURE_CREATED: { vi: 'Tạo lịch đóng cửa cơ sở', en: 'Created facility closure' },
  FACILITY_CLOSURE_DELETED: { vi: 'Gỡ lịch đóng cửa cơ sở', en: 'Deleted facility closure' },
  ACCOUNT_ROLE_UPDATED: { vi: 'Thay đổi vai trò tài khoản', en: 'Updated account role' },
  ACCOUNT_STATUS_UPDATED: { vi: 'Thay đổi trạng thái tài khoản', en: 'Updated account status' },
  GUEST_PASS_ISSUED: { vi: 'Phát hành Vé khách mời', en: 'Issued guest pass' },
  GUEST_PASS_REDEEMED: { vi: 'Soát Vé khách mời vào cửa', en: 'Redeemed guest pass' },
  GUEST_PASS_REVOKED: { vi: 'Thu hồi Vé khách mời', en: 'Revoked guest pass' },
  DEMO_CLOCK_ADVANCED: { vi: 'Điều chỉnh đồng hồ mô phỏng', en: 'Advanced demo clock' },
  SHIFT_HANDOVER_LOGGED: { vi: 'Lập biên bản bàn giao ca trực', en: 'Logged shift handover' },
  MEMBER_DOCUMENT_UPDATED: { vi: 'Cập nhật hồ sơ & hợp đồng hội viên', en: 'Updated member dossier' },
  LOCKER_ASSIGNED: { vi: 'Cấp phát tủ đồ / khăn tập', en: 'Assigned locker & towel' },
  LOCKER_RETURNED: { vi: 'Thu hồi chìa khóa tủ đồ', en: 'Returned locker key' },
  VAT_INVOICE_ISSUED: { vi: 'Phát hành hóa đơn GTGT điện tử', en: 'Issued VAT e-invoice' },
  VAT_INVOICE_VOIDED: { vi: 'Hủy hóa đơn GTGT điện tử', en: 'Voided VAT e-invoice' },
  INVOICE_CANCELLED: { vi: 'Hủy hóa đơn công nợ chưa thanh toán', en: 'Cancelled unpaid invoice' },
  FINANCE_PERIOD_RECONCILED: { vi: 'Chốt sổ & đối soát kỳ kế toán', en: 'Closed accounting period' },
  TRAINER_ASSESSMENT_SAVED: { vi: 'Lưu hồ sơ thể chất InBody', en: 'Saved InBody assessment' },
  TRAINER_UNAVAILABILITY_LOGGED: { vi: 'Đăng ký nghỉ phép / báo bận HLV', en: 'Logged trainer leave' },
  ACCOUNT_UNLOCKED: { vi: 'Mở khóa tài khoản đăng nhập', en: 'Unlocked user account' },
  OPERATING_EXPENSE_RECORDED: { vi: 'Lập phiếu chi vận hành (02-TT)', en: 'Recorded operating expense' },
  OPERATING_EXPENSE_TRANSITIONED: { vi: 'Cập nhật trạng thái phiếu chi (02-TT)', en: 'Updated operating expense status' },
  RECEIVABLE_COLLECTED: { vi: 'Thu hồi công nợ phải thu', en: 'Collected receivable' },
  GOVERNANCE_CONFIG_UPDATED: { vi: 'Cập nhật cấu hình pháp lý & quản trị', en: 'Updated governance configuration' },
  FEATURE_FLAGS_UPDATED: { vi: 'Cập nhật cờ bật/tắt tính năng hệ thống', en: 'Updated system feature flags' },
  BROADCAST_CREATED: { vi: 'Phát hành thông báo toàn hệ thống', en: 'Published system broadcast' },
};

export function formatAuditAction(action: string, locale: Locale): string {
  return AUDIT_ACTION_LABELS[action]?.[locale] ?? action.replace(/_/g, ' ');
}

const ENTITY_TYPE_LABELS: Record<string, { vi: string; en: string }> = {
  EquipmentItem: { vi: 'Thiết bị', en: 'Equipment' },
  ClassSession: { vi: 'Buổi tập / Lớp học', en: 'Class Session' },
  Booking: { vi: 'Đặt chỗ', en: 'Booking' },
  Member: { vi: 'Hội viên', en: 'Member' },
  Membership: { vi: 'Gói hội viên', en: 'Membership' },
  MembershipPlan: { vi: 'Danh mục gói tập', en: 'Membership Plan' },
  CreditBucket: { vi: 'Quỹ lượt tập', en: 'Credit Wallet' },
  Invoice: { vi: 'Hóa đơn', en: 'Invoice' },
  PaymentTransaction: { vi: 'Giao dịch thu', en: 'Payment' },
  RefundTransaction: { vi: 'Phiếu hoàn tiền', en: 'Refund' },
  Lead: { vi: 'Khách tập thử', en: 'Trial Lead' },
  TrialAppointment: { vi: 'Lịch hẹn tập thử', en: 'Trial Appointment' },
  FacilityVisit: { vi: 'Lượt ra vào', en: 'Facility Visit' },
  ZoneAccess: { vi: 'Quyền vào phân khu', en: 'Zone Access' },
  CenterSettings: { vi: 'Cấu hình trung tâm', en: 'Center Settings' },
  FacilityClosure: { vi: 'Lịch đóng cửa', en: 'Facility Closure' },
  UserAccount: { vi: 'Tài khoản hệ thống', en: 'User Account' },
  MaintenanceWorkOrder: { vi: 'Phiếu bảo trì', en: 'Maintenance Order' },
  MaintenanceImpactCase: { vi: 'Hồ sơ tác động bảo trì', en: 'Impact Case' },
  GuestPass: { vi: 'Vé khách mời', en: 'Guest Pass' },
  MembershipCard: { vi: 'Thẻ hội viên 3D', en: 'Membership Card' },
  TierServiceRequest: { vi: 'Yêu cầu tư vấn đặc quyền', en: 'Tier Request' },
  ReceptionShiftHandover: { vi: 'Biên bản bàn giao ca', en: 'Shift Handover' },
  MemberDossierRecord: { vi: 'Hồ sơ hợp đồng & PAR-Q', en: 'Member Dossier' },
  LockerAssignment: { vi: 'Quản lý tủ đồ', en: 'Locker Assignment' },
  VatInvoiceRecord: { vi: 'Hóa đơn GTGT (VAT)', en: 'VAT E-Invoice' },
  AccountingPeriodClosing: { vi: 'Kỳ chốt sổ kế toán', en: 'Accounting Closing' },
  TrainerFitnessAssessment: { vi: 'Hồ sơ thể chất InBody', en: 'Fitness Assessment' },
};

export function formatEntityType(entityType: string, locale: Locale): string {
  return ENTITY_TYPE_LABELS[entityType]?.[locale] ?? entityType;
}

export function formatActorDisplay(
  db: Pick<KinetiqDatabaseState, 'accounts' | 'staff' | 'members'>,
  actorId: string,
  actorRole: Role | undefined,
  locale: Locale,
): string {
  if (actorId === 'PUBLIC') return locale === 'vi' ? 'Khách truy cập Website' : 'Public Visitor';
  if (actorId === 'SYSTEM') return locale === 'vi' ? 'Hệ thống tự động' : 'System Automation';
  const acc = db.accounts.find((a) => a.id === actorId);
  if (acc) return `${acc.displayName} (${translateRole(acc.role, locale)})`;
  const stf = db.staff.find((s) => s.id === actorId);
  if (stf) return stf.fullName;
  const mem = db.members.find((m) => m.id === actorId);
  if (mem) return mem.fullName;
  return actorRole ? translateRole(actorRole, locale) : actorId;
}

const CAPABILITY_LABELS: Record<Capability, { vi: string; en: string }> = {
  VIEW_PUBLIC: { vi: 'Xem website công khai', en: 'View public website' },
  MEMBER_PORTAL: { vi: 'Truy cập Cổng Hội viên', en: 'Access Member Portal' },
  VIEW_ALL_MEMBERS: { vi: 'Tra cứu toàn bộ hội viên', en: 'View all members' },
  MANAGE_MEMBERS: { vi: 'Tạo & cập nhật hồ sơ hội viên', en: 'Manage member profiles' },
  MANAGE_LEADS: { vi: 'Quản lý khách tập thử & CRM', en: 'Manage trial leads & CRM' },
  SELL_MEMBERSHIP: { vi: 'Bán gói & thu ngân tại quầy', en: 'Sell memberships (POS)' },
  EDIT_PLANS: { vi: 'Quản lý danh mục & phiên bản gói', en: 'Edit plans & versions' },
  FREEZE_MEMBERSHIP: { vi: 'Bảo lưu / mở lại gói hội viên', en: 'Freeze / resume memberships' },
  ADJUST_CREDITS: { vi: 'Điều chỉnh lượt tập trên sổ cái', en: 'Adjust credit balances' },
  MANAGE_SCHEDULE: { vi: 'Lập & điều phối lịch dạy', en: 'Manage schedules' },
  BOOK_FOR_MEMBER: { vi: 'Đặt hộ lịch tập cho hội viên', en: 'Book classes for members' },
  BOOK_SELF: { vi: 'Tự đặt chỗ lớp & lịch PT 1-1', en: 'Self-book classes & PT' },
  CHECK_IN_FACILITY: { vi: 'Check-in cổng, phân khu & tủ đồ', en: 'Facility check-in & lockers' },
  MARK_ATTENDANCE: { vi: 'Điểm danh lớp & ghi hồ sơ thể chất', en: 'Mark attendance & assessments' },
  REPORT_EQUIPMENT_ISSUE: { vi: 'Báo hỏng thiết bị nhanh', en: 'Report equipment issues' },
  MANAGE_MAINTENANCE: { vi: 'Quản lý bảo trì & xử lý tác động', en: 'Manage maintenance & impact' },
  VIEW_FINANCE: { vi: 'Xem sổ sách tài chính, VAT & đối soát', en: 'View finance books & VAT' },
  PROCESS_REFUND: { vi: 'Lập phiếu hoàn tiền', en: 'Process refunds' },
  APPROVE_REFUND: { vi: 'Phê duyệt hoàn tiền', en: 'Approve refunds' },
  MANAGE_CENTER_SETTINGS: { vi: 'Cấu hình trung tâm & đóng cửa', en: 'Manage center settings' },
  MANAGE_TIERS_AND_CARDS: { vi: 'Quản lý hạng thẻ & mẫu thẻ 3D', en: 'Manage tiers & 3D cards' },
  MANAGE_OFFERS: { vi: 'Quản lý chương trình ưu đãi', en: 'Manage promotional offers' },
  MANAGE_SYSTEM: { vi: 'Quản trị tài khoản & dữ liệu gốc', en: 'System administration' },
  CONTROL_DEMO_CLOCK: { vi: 'Điều khiển đồng hồ kiểm thử', en: 'Control simulation clock' },
};

export function formatCapability(cap: Capability | string, locale: Locale): string {
  return CAPABILITY_LABELS[cap as Capability]?.[locale] ?? cap;
}

export function formatWeekday(dayOfWeek: number, locale: Locale): string {
  const vi = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  const en = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return (locale === 'vi' ? vi : en)[dayOfWeek] ?? String(dayOfWeek);
}

export function formatWorkspaceModeBadge(
  mode: 'MANAGEMENT' | 'RECEPTION' | 'TRAINER' | 'FINANCE' | 'ADMIN',
  locale: Locale,
): string {
  const map: Record<typeof mode, { vi: string; en: string }> = {
    MANAGEMENT: { vi: 'QUẢN LÝ', en: 'MANAGER' },
    RECEPTION: { vi: 'LỄ TÂN', en: 'FRONT DESK' },
    TRAINER: { vi: 'HLV', en: 'TRAINER' },
    FINANCE: { vi: 'KẾ TOÁN', en: 'FINANCE' },
    ADMIN: { vi: 'QUẢN TRỊ', en: 'ADMIN' },
  };
  return map[mode][locale];
}
