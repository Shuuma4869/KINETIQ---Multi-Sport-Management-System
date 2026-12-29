import React, { useState } from 'react';
import { BookOpen, Activity, Award, BarChart3, Bell, Building2, Calendar, CheckSquare, ChevronLeft, ChevronRight, ClipboardCheck, Clock, CreditCard, Dumbbell, FileSpreadsheet, FileText, KeyRound, Layers, LayoutDashboard, ListChecks, LogOut, Menu, PanelLeft, Receipt, RefreshCcw, ScanLine, Settings, ShieldCheck, SlidersHorizontal, UserCheck, UserCog, UserPlus, Users, Wrench, X } from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { formatDisplayDateTime } from '../../domains/shared/time';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { formatNotificationCategory, formatWorkspaceModeBadge } from '../../shared/i18n/displayFormatters';
import { translateRole } from '../../shared/i18n/translations';
import { KinetiqLogo } from '../../shared/ui/KinetiqLogo';
import { LiveClockBadge } from '../../shared/ui/LiveClockBadge';
import { Drawer } from '../../shared/ui/Primitives';
import { SoundLocaleBar } from '../../shared/ui/SoundLocaleBar';
import { SystemAnnouncementBanner } from '../../shared/ui/SystemAnnouncementBanner';

export type WorkspaceMode = 'MANAGEMENT' | 'RECEPTION' | 'TRAINER' | 'FINANCE' | 'ADMIN';

type NavGroupId =
  | 'OVERVIEW'
  | 'CUSTOMERS'
  | 'OPERATIONS'
  | 'FACILITY'
  | 'PEOPLE'
  | 'FINANCE'
  | 'REPORTS'
  | 'SYSTEM';

interface NavEntry {
  to: string;
  labelVi: string;
  labelEn: string;
  group: NavGroupId;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  countKey?: 'MEMBERS' | 'LEADS' | 'ACTIVE_LOCKERS';
}

const GROUP_LABELS: Record<NavGroupId, { vi: string; en: string }> = {
  OVERVIEW: { vi: 'Tổng quan', en: 'Overview' },
  CUSTOMERS: { vi: 'Khách hàng', en: 'Customers' },
  OPERATIONS: { vi: 'Vận hành & Lịch', en: 'Operations' },
  FACILITY: { vi: 'Cơ sở & Thiết bị', en: 'Facility & Equipment' },
  PEOPLE: { vi: 'Nhân sự & Danh mục', en: 'People & Catalog' },
  FINANCE: { vi: 'Tài chính', en: 'Finance' },
  REPORTS: { vi: 'Báo cáo', en: 'Reports' },
  SYSTEM: { vi: 'Hệ thống', en: 'System' },
};

const WORKSPACE_NAV: Record<WorkspaceMode, NavEntry[]> = {
  MANAGEMENT: [
    { to: '/management', labelVi: 'Tổng quan vận hành', labelEn: 'Command Center', group: 'OVERVIEW', icon: LayoutDashboard, end: true },
    { to: '/management/tasks', labelVi: 'Trung tâm tác vụ', labelEn: 'Tasks', group: 'OVERVIEW', icon: ListChecks },
    { to: '/management/leads', labelVi: 'CRM & Tập thử', labelEn: 'CRM Leads', group: 'CUSTOMERS', icon: UserPlus, countKey: 'LEADS' },
    { to: '/management/members', labelVi: 'Hội viên', labelEn: 'Members', group: 'CUSTOMERS', icon: Users, countKey: 'MEMBERS' },
    { to: '/management/memberships', labelVi: 'Thẻ hội viên', labelEn: 'Memberships', group: 'CUSTOMERS', icon: CreditCard },
    { to: '/management/membership-identity', labelVi: 'Hạng thẻ & Đặc quyền 3D', labelEn: 'Tiers & 3D Cards', group: 'CUSTOMERS', icon: Award },
    { to: '/management/schedule', labelVi: 'Lịch đa tài nguyên', labelEn: 'Scheduling', group: 'OPERATIONS', icon: Calendar },
    { to: '/management/bookings', labelVi: 'Đặt chỗ', labelEn: 'Bookings', group: 'OPERATIONS', icon: CheckSquare },
    { to: '/management/waitlist', labelVi: 'Danh sách chờ', labelEn: 'Waitlist', group: 'OPERATIONS', icon: Clock },
    { to: '/management/attendance', labelVi: 'Điểm danh', labelEn: 'Attendance', group: 'OPERATIONS', icon: ClipboardCheck },
    { to: '/management/facility', labelVi: 'Không gian 3D/2D', labelEn: 'Spatial 3D/2D', group: 'FACILITY', icon: Building2 },
    { to: '/management/rooms', labelVi: 'Phòng tập', labelEn: 'Rooms', group: 'FACILITY', icon: Building2 },
    { to: '/management/equipment', labelVi: 'Thiết bị', labelEn: 'Equipment', group: 'FACILITY', icon: Dumbbell },
    { to: '/management/maintenance', labelVi: 'Bảo trì & Tác động', labelEn: 'Maintenance', group: 'FACILITY', icon: Wrench },
    { to: '/management/plans', labelVi: 'Gói & Phiên bản', labelEn: 'Plans & Versions', group: 'PEOPLE', icon: Layers },
    { to: '/management/disciplines', labelVi: 'Bộ môn', labelEn: 'Disciplines', group: 'PEOPLE', icon: Award },
    { to: '/management/services', labelVi: 'Dịch vụ', labelEn: 'Services', group: 'PEOPLE', icon: Activity },
    { to: '/management/trainers', labelVi: 'Huấn luyện viên', labelEn: 'Trainers', group: 'PEOPLE', icon: UserCheck },
    { to: '/management/hr-kpi', labelVi: 'Bảng công & Giữ chân', labelEn: 'Payroll & Retention', group: 'PEOPLE', icon: FileSpreadsheet },
    { to: '/management/staff', labelVi: 'Nhân sự', labelEn: 'Staff', group: 'PEOPLE', icon: Users },
    { to: '/management/finance', labelVi: 'Tổng hợp tài chính', labelEn: 'Finance Summary', group: 'FINANCE', icon: Receipt },
    { to: '/management/invoices', labelVi: 'Hóa đơn', labelEn: 'Invoices', group: 'FINANCE', icon: FileText },
    { to: '/management/payments', labelVi: 'Giao dịch thu', labelEn: 'Collections', group: 'FINANCE', icon: Receipt },
    { to: '/management/refunds', labelVi: 'Hoàn tiền & Duyệt', labelEn: 'Refunds & Approvals', group: 'FINANCE', icon: RefreshCcw },
    { to: '/management/finance-books', labelVi: 'Sổ quỹ & Đối soát', labelEn: 'Cash & Bank Books', group: 'FINANCE', icon: BookOpen },
    { to: '/management/tax-deferred', labelVi: 'HĐ VAT & Phân bổ DT', labelEn: 'VAT & Deferred Rev', group: 'FINANCE', icon: FileSpreadsheet },
    { to: '/management/finance-pnl', labelVi: 'Lãi/Lỗ (P&L) & Công nợ', labelEn: 'P&L & Receivables', group: 'FINANCE', icon: BarChart3 },
    { to: '/management/reports', labelVi: 'Báo cáo vận hành', labelEn: 'Operational Reports', group: 'REPORTS', icon: BarChart3 },
    { to: '/management/notifications', labelVi: 'Thông báo', labelEn: 'Notifications', group: 'SYSTEM', icon: Bell },
    { to: '/management/audit', labelVi: 'Nhật ký kiểm toán', labelEn: 'Audit Log', group: 'SYSTEM', icon: FileText },
    { to: '/management/settings', labelVi: 'Cấu hình trung tâm', labelEn: 'Center Settings', group: 'SYSTEM', icon: Settings },
    { to: '/management/account', labelVi: 'Hồ sơ & Mật khẩu', labelEn: 'Account & Password', group: 'SYSTEM', icon: UserCog },
  ],
  RECEPTION: [
    { to: '/reception', labelVi: 'Bàn lễ tân nhanh', labelEn: 'Front Desk', group: 'OVERVIEW', icon: LayoutDashboard, end: true },
    { to: '/reception/check-in', labelVi: 'Check-in / Phân khu', labelEn: 'Check-in & Zones', group: 'OPERATIONS', icon: ScanLine },
    { to: '/reception/leads', labelVi: 'Khách tập thử', labelEn: 'Trial Leads', group: 'CUSTOMERS', icon: UserPlus, countKey: 'LEADS' },
    { to: '/reception/members', labelVi: 'Tra cứu hội viên', labelEn: 'Member Lookup', group: 'CUSTOMERS', icon: Users, countKey: 'MEMBERS' },
    { to: '/reception/documents', labelVi: 'Hợp đồng & Tủ đồ', labelEn: 'Contracts & Lockers', group: 'CUSTOMERS', icon: KeyRound, countKey: 'ACTIVE_LOCKERS' },
    { to: '/reception/sales', labelVi: 'Bán gói mới (POS)', labelEn: 'POS Sales', group: 'FINANCE', icon: CreditCard },
    { to: '/reception/shift-handover', labelVi: 'Bàn giao ca & Kiểm quỹ', labelEn: 'Shift Handover', group: 'FINANCE', icon: FileText },
    { to: '/reception/bookings', labelVi: 'Đặt hộ lịch tập', labelEn: 'Assisted Booking', group: 'OPERATIONS', icon: Calendar },
    { to: '/reception/account', labelVi: 'Hồ sơ & Mật khẩu', labelEn: 'Account & Password', group: 'SYSTEM', icon: UserCog },
  ],
  TRAINER: [
    { to: '/trainer', labelVi: 'Lịch dạy hôm nay', labelEn: "Today's Roster", group: 'OVERVIEW', icon: LayoutDashboard, end: true },
    { to: '/trainer/schedule', labelVi: 'Lịch tuần của tôi', labelEn: 'My Schedule', group: 'OPERATIONS', icon: Calendar },
    { to: '/trainer/attendance', labelVi: 'Điểm danh lớp', labelEn: 'Attendance', group: 'OPERATIONS', icon: ClipboardCheck },
    { to: '/trainer/appointments', labelVi: 'Lịch hẹn PT 1-1', labelEn: 'PT Appointments', group: 'OPERATIONS', icon: UserCheck },
    { to: '/trainer/assessments', labelVi: 'InBody & Bảng công', labelEn: 'InBody & Hours', group: 'CUSTOMERS', icon: Activity },
    { to: '/trainer/profile', labelVi: 'Hồ sơ & Báo hỏng', labelEn: 'Profile & Issues', group: 'FACILITY', icon: Wrench },
    { to: '/trainer/account', labelVi: 'Tài khoản & Mật khẩu', labelEn: 'Account & Password', group: 'SYSTEM', icon: UserCog },
  ],
  FINANCE: [
    { to: '/finance', labelVi: 'Tổng quan tài chính', labelEn: 'Finance Overview', group: 'OVERVIEW', icon: LayoutDashboard, end: true },
    { to: '/finance/invoices', labelVi: 'Hóa đơn', labelEn: 'Invoices', group: 'FINANCE', icon: FileText },
    { to: '/finance/payments', labelVi: 'Giao dịch thu', labelEn: 'Collections', group: 'FINANCE', icon: Receipt },
    { to: '/finance/refunds', labelVi: 'Hoàn tiền & Duyệt', labelEn: 'Refunds & Approvals', group: 'FINANCE', icon: RefreshCcw },
    { to: '/finance/books', labelVi: 'Sổ quỹ S07 / S08', labelEn: 'Cash & Bank Books', group: 'REPORTS', icon: BookOpen },
    { to: '/finance/tax-deferred', labelVi: 'HĐ VAT & Phân bổ DT', labelEn: 'VAT & Deferred Rev', group: 'REPORTS', icon: FileSpreadsheet },
    { to: '/finance/pnl', labelVi: 'Lãi/Lỗ (P&L) & Công nợ', labelEn: 'P&L & Receivables', group: 'REPORTS', icon: BarChart3 },
    { to: '/finance/reports', labelVi: 'Đối soát & Xuất CSV', labelEn: 'Reports & CSV', group: 'REPORTS', icon: BarChart3 },
    { to: '/finance/account', labelVi: 'Hồ sơ & Mật khẩu', labelEn: 'Account & Password', group: 'SYSTEM', icon: UserCog },
  ],
  ADMIN: [
    { to: '/admin', labelVi: 'Quản trị & Demo Runner', labelEn: 'System & Scenarios', group: 'SYSTEM', icon: ShieldCheck, end: true },
    { to: '/admin/staff', labelVi: 'Nhân sự & Tài khoản', labelEn: 'Staff & Accounts', group: 'PEOPLE', icon: Users },
    { to: '/admin/governance', labelVi: 'Bảo mật, Pháp nhân & TB', labelEn: 'Security & Governance', group: 'SYSTEM', icon: ShieldCheck },
    { to: '/admin/audit', labelVi: 'Nhật ký kiểm toán', labelEn: 'Audit Trail', group: 'SYSTEM', icon: FileText },
    { to: '/admin/settings', labelVi: 'Cấu hình & Snapshot', labelEn: 'Settings & Snapshots', group: 'SYSTEM', icon: Settings },
    { to: '/admin/account', labelVi: 'Hồ sơ & Mật khẩu', labelEn: 'Account & Password', group: 'SYSTEM', icon: UserCog },
  ],
};

const SIDEBAR_COLLAPSE_KEY = 'kinetiq_sidebar_collapsed';
const DENSITY_KEY = 'kinetiq_ui_density';

export const WorkspaceLayout: React.FC<{ mode: WorkspaceMode }> = ({ mode }) => {
  const locale = useLocale();
  const currentAccount = useCurrentAccount();
  const { db, logout, persistenceStatus } = useKinetiqStore();
  const navigate = useNavigate();

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const prefsRef = React.useRef<HTMLDivElement | null>(null);
  const [audioPrefs, setAudioPrefs] = useState(() => soundEngine.getPrefs());
  React.useEffect(() => soundEngine.subscribe(setAudioPrefs), []);
  React.useEffect(() => {
    if (!prefsOpen && !mobileSidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPrefsOpen(false);
        setMobileSidebarOpen(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (prefsOpen && prefsRef.current && !prefsRef.current.contains(e.target as Node)) {
        setPrefsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [prefsOpen, mobileSidebarOpen]);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === 'true';
    }
    return false;
  });
  const [density, setDensity] = useState<'comfortable' | 'compact'>(() => {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(DENSITY_KEY) === 'compact') {
      return 'compact';
    }
    return 'comfortable';
  });

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
    }
    soundEngine.play('ui.toggle');
  };

  const toggleDensity = () => {
    const next = density === 'comfortable' ? 'compact' : 'comfortable';
    setDensity(next);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DENSITY_KEY, next);
    }
    soundEngine.play('ui.toggle');
  };

  const navItems = WORKSPACE_NAV[mode];
  const groupedNav = navItems.reduce<Array<{ group: NavGroupId; items: NavEntry[] }>>((acc, item) => {
    const existing = acc.find((g) => g.group === item.group);
    if (existing) existing.items.push(item);
    else acc.push({ group: item.group, items: [item] });
    return acc;
  }, []);

  const myNotifs = db.notifications.filter(
    (n) =>
      n.recipientActorId === currentAccount?.id ||
      n.recipientActorId === 'ALL' ||
      (mode === 'MANAGEMENT' && n.recipientActorId === 'acc_manager') ||
      (mode === 'RECEPTION' && n.recipientActorId === 'acc_reception') ||
      (mode === 'FINANCE' && n.recipientActorId === 'acc_finance') ||
      (mode === 'ADMIN' && n.recipientActorId === 'acc_admin'),
  );
  const unreadCount = myNotifs.filter((n) => !n.isRead).length;

  const showPersistenceWarning =
    persistenceStatus === 'SAVE_FAILED' ||
    persistenceStatus === 'SAVING' ||
    persistenceStatus === 'RECOVERY_REQUIRED' ||
    persistenceStatus === 'MEMORY_ONLY';

  const persistenceBadge =
    persistenceStatus === 'SAVE_FAILED'
      ? { labelVi: 'Lỗi lưu dữ liệu', labelEn: 'Save Failed', cls: 'bg-[#FDECE9] text-[#B42318] border-[#B42318]/25' }
      : persistenceStatus === 'RECOVERY_REQUIRED'
        ? { labelVi: 'Khôi phục cần thiết', labelEn: 'Recovery Needed', cls: 'bg-[#FDECE9] text-[#B42318] border-[#B42318]/25' }
        : persistenceStatus === 'SAVING'
          ? { labelVi: 'Đang lưu...', labelEn: 'Saving...', cls: 'bg-[#FFF4D5] text-[#A16207] border-[#A16207]/25' }
          : { labelVi: 'Tạm trên RAM', labelEn: 'Memory Only', cls: 'bg-[#F0F1F3] text-[#686D76] border-[#E2E4E8]' };

  const renderSidebar = (isMobileDrawer = false) => {
    const isNarrow = collapsed && !isMobileDrawer;
    return (
      <div className="flex flex-col h-full bg-white border-r border-[#E2E4E8]">
        <div className="h-[68px] px-4 border-b border-[#E9EAEE] flex items-center justify-between shrink-0 gap-2">
          {!isNarrow && (
            <Link to="/" className="shrink-0">
              <KinetiqLogo size="sm" />
            </Link>
          )}
          {!isNarrow && (
            <span className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-[#F0F1F3] text-[#17181C] whitespace-nowrap">
              {formatWorkspaceModeBadge(mode, locale)}
            </span>
          )}
          {!isMobileDrawer && (
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={isNarrow ? 'Expand sidebar' : 'Collapse sidebar'}
              title={isNarrow ? (locale === 'vi' ? 'Mở rộng thanh bên' : 'Expand sidebar') : (locale === 'vi' ? 'Thu gọn thanh bên' : 'Collapse sidebar')}
              className="w-8 h-8 rounded-[8px] border border-[#E2E4E8] bg-[#F7F8FA] hover:bg-[#E9EAEE] flex items-center justify-center text-[#17181C] mx-auto lg:mx-0 shrink-0 cursor-pointer"
            >
              {isNarrow ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-4" aria-label={`${mode} navigation`}>
          {groupedNav.map(({ group, items }) => (
            <div key={group} className="space-y-1">
              {!isNarrow && (
                <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-[#565B64]">
                  {locale === 'vi' ? GROUP_LABELS[group].vi : GROUP_LABELS[group].en}
                </p>
              )}
              {items.map((item) => {
                const Icon = item.icon;
                const label = locale === 'vi' ? item.labelVi : item.labelEn;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={isNarrow ? label : undefined}
                    onClick={() => setMobileSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center ${isNarrow ? 'justify-center px-2' : 'gap-3 px-3'} py-2.5 rounded-[10px] text-sm transition-colors ${
                        isActive
                          ? 'bg-[#17181C] text-white font-semibold'
                          : 'text-[#686D76] hover:bg-[#F0F1F3] hover:text-[#17181C] font-medium'
                      }`
                    }
                  >
                    {({ isActive }) => {
                      const badgeCount =
                        item.countKey === 'MEMBERS'
                          ? db.members.length
                          : item.countKey === 'LEADS'
                            ? db.leads.length
                            : item.countKey === 'ACTIVE_LOCKERS'
                              ? (db.lockerAssignments ?? []).filter((l) => l.status === 'IN_USE').length
                              : undefined;
                      return (
                        <>
                          <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#FFD43B]' : 'text-[#686D76]'}`} />
                          {!isNarrow && <span className="truncate flex-1">{label}</span>}
                          {!isNarrow && badgeCount !== undefined && (
                            <span
                              className={`font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                                isActive
                                  ? 'bg-[#FFD43B] text-[#17181C]'
                                  : 'bg-[#F0F1F3] text-[#494D56]'
                              }`}
                            >
                              {badgeCount}
                            </span>
                          )}
                        </>
                      );
                    }}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Current Actor Footer */}
        <div className="p-3.5 border-t border-[#E9EAEE] bg-[#F7F8FA] shrink-0 space-y-2.5">
          {isMobileDrawer && (
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E2E4E8]">
              <SoundLocaleBar compact />
              <Link
                to="/"
                onClick={() => setMobileSidebarOpen(false)}
                className="inline-flex items-center px-2.5 h-8 rounded-[8px] border border-[#E2E4E8] bg-white text-xs font-semibold text-[#17181C]"
              >
                {locale === 'vi' ? 'Trang chủ' : 'Public Site'}
              </Link>
            </div>
          )}
          <div className={`flex items-center ${isNarrow ? 'justify-center' : 'justify-between'} gap-2`}>
            {!isNarrow && (
              <Link
                to={
                  mode === 'RECEPTION'
                    ? '/reception/account'
                    : mode === 'TRAINER'
                      ? '/trainer/account'
                      : mode === 'FINANCE'
                        ? '/finance/account'
                        : mode === 'MANAGEMENT'
                          ? '/management/account'
                          : '/admin/account'
                }
                onClick={() => setMobileSidebarOpen(false)}
                className="min-w-0 flex-1 rounded-[8px] px-1.5 py-1 -mx-1.5 hover:bg-[#E9EAEE]/70 transition-colors"
              >
                <p className="text-sm font-semibold text-[#17181C] truncate">
                  {currentAccount?.displayName ?? 'Guest'}
                </p>
                <p className="text-xs text-[#686D76] truncate">
                  {currentAccount ? translateRole(currentAccount.role, locale) : ''} · {locale === 'vi' ? 'Đổi mật khẩu' : 'Account'}
                </p>
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.play('ui.close');
                logout();
                navigate('/login');
              }}
              aria-label={locale === 'vi' ? 'Đăng xuất tài khoản' : 'Sign out of workspace'}
              title={locale === 'vi' ? 'Đăng xuất' : 'Sign out'}
              className="w-9 h-9 rounded-[10px] border border-[#E2E4E8] bg-white hover:bg-[#F0F1F3] flex items-center justify-center text-[#565B64] hover:text-[#17181C] shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#17181C] flex" data-density={density}>
      {/* Collapsible Desktop Sidebar (272px expanded ↔ 80px collapsed) */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${
          collapsed ? 'w-[80px]' : 'w-[272px]'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileSidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[280px] h-full">{renderSidebar(true)}</div>
          <button
            type="button"
            aria-label="Close sidebar"
            onClick={() => setMobileSidebarOpen(false)}
            className="flex-1 bg-[#17181C]/40"
          />
        </div>
      )}

      {/* Fluid Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-[68px] bg-white/95 backdrop-blur-md border-b border-[#E2E4E8] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((v) => !v)}
              aria-expanded={mobileSidebarOpen}
              aria-label="Toggle workspace sidebar"
              className="lg:hidden w-10 h-10 rounded-[10px] border border-[#E2E4E8] bg-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              {mobileSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#686D76] min-w-0">
              <span className="font-display font-bold text-[#17181C] sm:hidden whitespace-nowrap">
                KINETIQ
              </span>
              <span className="hidden sm:inline font-semibold text-[#17181C] whitespace-nowrap truncate max-w-[220px] xl:max-w-none">
                {db.settings.centerName}
              </span>
              <span aria-hidden="true" className="hidden sm:inline shrink-0 text-[#C7CAD1]">·</span>
              <span
                className="font-mono-tabular text-xs sm:text-[13px] font-medium text-[#494D56] hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                title={
                  mode === 'ADMIN'
                    ? locale === 'vi'
                      ? 'Đồng hồ vận hành mô phỏng (DemoClock)'
                      : 'Simulated Operational Clock (DemoClock)'
                    : locale === 'vi'
                      ? 'Thời gian lịch vận hành trung tâm'
                      : 'Operational Schedule Time'
                }
              >
                <Clock className="w-3.5 h-3.5 text-[#858A93]" />
                {mode === 'ADMIN' ? `DemoClock: ${formatDisplayDateTime(db.demoClockIso, locale)}` : formatDisplayDateTime(db.demoClockIso, locale)}
              </span>
              {showPersistenceWarning && (
                <span
                  className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-[6px] border whitespace-nowrap ${persistenceBadge.cls}`}
                >
                  {locale === 'vi' ? persistenceBadge.labelVi : persistenceBadge.labelEn}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <div className="hidden sm:flex items-center">
              <SoundLocaleBar compact />
            </div>

            <div className="relative" ref={prefsRef}>
              <button
                type="button"
                onClick={() => setPrefsOpen((v) => !v)}
                aria-expanded={prefsOpen}
                aria-label={locale === 'vi' ? 'Cài đặt hiển thị và âm thanh' : 'Display and sound preferences'}
                title={locale === 'vi' ? 'Hiển thị & Âm thanh' : 'Display & Audio'}
                className={`w-9 h-9 rounded-[10px] border flex items-center justify-center cursor-pointer transition-colors ${
                  prefsOpen ? 'border-[#17181C] bg-[#F7F8FA]' : 'border-[#E2E4E8] bg-white hover:bg-[#F0F1F3]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 text-[#17181C]" />
              </button>

              {prefsOpen && (
                <div className="absolute right-0 top-11 z-50 w-72 p-4 rounded-[14px] bg-white border border-[#E2E4E8] shadow-[0_18px_40px_rgba(23,24,28,0.14)] space-y-3.5 text-xs">
                  <div className="flex items-center justify-between border-b border-[#E9EAEE] pb-2">
                    <span className="font-bold text-[#17181C]">
                      {locale === 'vi' ? 'Hiển thị & Âm thanh' : 'Display & Audio'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPrefsOpen(false)}
                      aria-label="Close preferences"
                      className="text-[#858A93] hover:text-[#17181C] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#494D56] font-medium">
                      {locale === 'vi' ? 'Mật độ bảng dữ liệu' : 'Table Density'}
                    </span>
                    <button
                      type="button"
                      onClick={toggleDensity}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border border-[#E2E4E8] bg-[#F7F8FA] hover:bg-[#E9EAEE] font-semibold text-[#17181C] cursor-pointer"
                    >
                      <PanelLeft className="w-3.5 h-3.5 text-[#686D76]" />
                      <span>
                        {density === 'comfortable'
                          ? locale === 'vi'
                            ? 'Thoải mái'
                            : 'Comfortable'
                          : locale === 'vi'
                            ? 'Gọn'
                            : 'Compact'}
                      </span>
                    </button>
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-[#E9EAEE]">
                    <div className="flex items-center justify-between">
                      <span className="text-[#494D56] font-medium">
                        {locale === 'vi' ? 'Âm lượng phản hồi' : 'UI Sound Volume'}
                      </span>
                      <span className="font-mono-tabular font-semibold text-[#17181C]">
                        {audioPrefs.enabled ? `${Math.round(audioPrefs.volume * 100)}%` : locale === 'vi' ? 'Đã tắt' : 'Muted'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      disabled={!audioPrefs.enabled}
                      value={audioPrefs.volume}
                      aria-label="Sound volume"
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        soundEngine.setVolume(val);
                        setAudioPrefs(soundEngine.getPrefs());
                      }}
                      onMouseUp={() => soundEngine.play('ui.toggle')}
                      className="w-full accent-[#17181C] cursor-pointer disabled:opacity-40"
                    />
                    <button
                      type="button"
                      disabled={!audioPrefs.enabled}
                      onClick={() => soundEngine.playTestSequence()}
                      className="w-full py-1.5 rounded-[8px] border border-[#E2E4E8] bg-white hover:bg-[#F7F8FA] font-medium text-[#17181C] disabled:opacity-40 cursor-pointer"
                    >
                      {locale === 'vi' ? 'Nghe thử âm thanh thao tác' : 'Preview Action Chimes'}
                    </button>
                  </div>

                  <div className="pt-1 border-t border-[#E9EAEE] flex items-center justify-between">
                    <span className="text-[#686D76]">{locale === 'vi' ? 'Giờ hệ thống' : 'System Clock'}</span>
                    <LiveClockBadge locale={locale} compact />
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Open notifications"
              className="relative w-9 h-9 rounded-[10px] border border-[#E2E4E8] bg-white hover:bg-[#F0F1F3] flex items-center justify-center cursor-pointer"
            >
              <Bell className="w-4 h-4 text-[#17181C]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1 min-w-[18px] h-[18px] rounded-full bg-[#FFD43B] text-[#17181C] text-[10px] font-bold font-mono-tabular flex items-center justify-center border border-[#17181C]/20">
                  {unreadCount}
                </span>
              )}
            </button>
            <Link
              to="/"
              className="hidden sm:inline-flex items-center px-3 h-9 rounded-[10px] border border-[#E2E4E8] text-xs sm:text-sm font-medium text-[#17181C] hover:bg-[#F0F1F3]"
            >
              {locale === 'vi' ? 'Trang chủ' : 'Public Site'}
            </Link>
          </div>
        </header>

        <SystemAnnouncementBanner audience="STAFF" />

        <main id="main-content" className="flex-1 p-5 sm:p-6 lg:p-8 2xl:px-10 kinetiq-container-workspace">
          <Outlet />
        </main>
      </div>

      {/* Shared Notification Drawer */}
      <Drawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        title={locale === 'vi' ? 'Trung tâm thông báo' : 'Notification Center'}
        subtitle={
          locale === 'vi'
            ? `${unreadCount} thông báo chưa đọc`
            : `${unreadCount} unread alerts`
        }
      >
        <div className="space-y-3">
          {myNotifs.length > 0 && unreadCount > 0 && (
            <button
              type="button"
              onClick={() => serviceGateway.markAllNotificationsRead(currentAccount)}
              className="text-xs font-semibold text-[#17181C] underline cursor-pointer"
            >
              {locale === 'vi' ? 'Đánh dấu tất cả đã đọc' : 'Mark all as read'}
            </button>
          )}
          {myNotifs.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-[12px] border border-dashed border-[#E2E4E8] text-xs text-[#565B64]">
              {locale === 'vi'
                ? 'Hiện chưa có thông báo hệ thống nào.'
                : 'No system notifications yet.'}
            </div>
          ) : (
            myNotifs.slice(0, 30).map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  serviceGateway.markNotificationRead(currentAccount, n.id);
                  setNotifOpen(false);
                  if (
                    (mode === 'ADMIN' && n.linkTo.startsWith('/admin')) ||
                    (mode === 'MANAGEMENT' && n.linkTo.startsWith('/management')) ||
                    (mode === 'RECEPTION' && n.linkTo.startsWith('/reception')) ||
                    (mode === 'TRAINER' && n.linkTo.startsWith('/trainer')) ||
                    (mode === 'FINANCE' && n.linkTo.startsWith('/finance'))
                  ) {
                    navigate(n.linkTo);
                  }
                }}
                className={`w-full text-left p-3.5 rounded-[12px] border cursor-pointer transition-colors ${
                  n.isRead
                    ? 'bg-white border-[#E9EAEE]'
                    : 'bg-[#FFF7D6]/45 border-[#FFD43B]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-[#565B64]">
                  <span>{formatNotificationCategory(n.category, locale)}</span>
                  <span className="font-mono-tabular">{formatDisplayDateTime(n.createdAt, locale)}</span>
                </div>
                <p className="text-sm font-semibold text-[#17181C] mt-1">
                  {locale === 'vi' ? n.titleVi : n.titleEn}
                </p>
                <p className="text-xs sm:text-sm text-[#565B64] mt-0.5">
                  {locale === 'vi' ? n.bodyVi : n.bodyEn}
                </p>
              </button>
            ))
          )}
        </div>
      </Drawer>
    </div>
  );
};
