import React, { useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Building2,
  Calendar,
  CheckSquare,
  ClipboardCheck,
  Clock,
  CreditCard,
  Dumbbell,
  FileText,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Receipt,
  RefreshCcw,
  ScanLine,
  Settings,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { formatDisplayDateTime } from '../../domains/shared/time';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { translateRole } from '../../shared/i18n/translations';
import { KinetiqLogo } from '../../shared/ui/KinetiqLogo';
import { LiveClockBadge } from '../../shared/ui/LiveClockBadge';
import { Drawer } from '../../shared/ui/Primitives';
import { SoundLocaleBar } from '../../shared/ui/SoundLocaleBar';

export type WorkspaceMode = 'MANAGEMENT' | 'RECEPTION' | 'TRAINER' | 'FINANCE' | 'ADMIN';

interface NavEntry {
  to: string;
  labelVi: string;
  labelEn: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const WORKSPACE_NAV: Record<WorkspaceMode, NavEntry[]> = {
  MANAGEMENT: [
    { to: '/management', labelVi: 'Tổng quan vận hành', labelEn: 'Command Center', icon: LayoutDashboard, end: true },
    { to: '/management/tasks', labelVi: 'Trung tâm tác vụ', labelEn: 'Tasks', icon: ListChecks },
    { to: '/management/schedule', labelVi: 'Lịch đa tài nguyên', labelEn: 'Scheduling', icon: Calendar },
    { to: '/management/bookings', labelVi: 'Đặt chỗ', labelEn: 'Bookings', icon: CheckSquare },
    { to: '/management/waitlist', labelVi: 'Danh sách chờ', labelEn: 'Waitlist', icon: Clock },
    { to: '/management/members', labelVi: 'Hội viên (360)', labelEn: 'Members 360', icon: Users },
    { to: '/management/leads', labelVi: 'CRM & Tập thử', labelEn: 'CRM Leads', icon: UserPlus },
    { to: '/management/plans', labelVi: 'Gói & Phiên bản', labelEn: 'Plans & Versions', icon: Layers },
    { to: '/management/memberships', labelVi: 'Thẻ hội viên', labelEn: 'Memberships', icon: CreditCard },
    { to: '/management/disciplines', labelVi: 'Bộ môn', labelEn: 'Disciplines', icon: Award },
    { to: '/management/services', labelVi: 'Dịch vụ', labelEn: 'Services', icon: Activity },
    { to: '/management/trainers', labelVi: 'Huấn luyện viên', labelEn: 'Trainers', icon: UserCheck },
    { to: '/management/staff', labelVi: 'Nhân sự', labelEn: 'Staff', icon: Users },
    { to: '/management/facility', labelVi: 'Không gian 3D/2D', labelEn: 'Spatial 3D/2D', icon: Building2 },
    { to: '/management/rooms', labelVi: 'Phòng tập', labelEn: 'Rooms', icon: Building2 },
    { to: '/management/equipment', labelVi: 'Thiết bị', labelEn: 'Equipment', icon: Dumbbell },
    { to: '/management/maintenance', labelVi: 'Bảo trì & Tác động', labelEn: 'Maintenance', icon: Wrench },
    { to: '/management/attendance', labelVi: 'Điểm danh', labelEn: 'Attendance', icon: ClipboardCheck },
    { to: '/management/finance', labelVi: 'Tổng hợp tài chính', labelEn: 'Finance Summary', icon: Receipt },
    { to: '/management/reports', labelVi: 'Báo cáo vận hành', labelEn: 'Operational Reports', icon: BarChart3 },
    { to: '/management/notifications', labelVi: 'Thông báo', labelEn: 'Notifications', icon: Bell },
    { to: '/management/audit', labelVi: 'Nhật ký kiểm toán', labelEn: 'Audit Log', icon: FileText },
    { to: '/management/settings', labelVi: 'Cấu hình trung tâm', labelEn: 'Center Settings', icon: Settings },
  ],
  RECEPTION: [
    { to: '/reception', labelVi: 'Bàn lễ tân nhanh', labelEn: 'Front Desk', icon: LayoutDashboard, end: true },
    { to: '/reception/check-in', labelVi: 'Check-in / QR', labelEn: 'Check-in / QR', icon: ScanLine },
    { to: '/reception/members', labelVi: 'Tra cứu hội viên', labelEn: 'Member Lookup', icon: Users },
    { to: '/reception/leads', labelVi: 'Khách tập thử', labelEn: 'Trial Leads', icon: UserPlus },
    { to: '/reception/sales', labelVi: 'Bán gói mới (POS)', labelEn: 'POS Sales', icon: CreditCard },
    { to: '/reception/bookings', labelVi: 'Đặt hộ lịch tập', labelEn: 'Assisted Booking', icon: Calendar },
  ],
  TRAINER: [
    { to: '/trainer', labelVi: 'Lịch dạy hôm nay', labelEn: "Today's Roster", icon: LayoutDashboard, end: true },
    { to: '/trainer/schedule', labelVi: 'Lịch tuần của tôi', labelEn: 'My Schedule', icon: Calendar },
    { to: '/trainer/attendance', labelVi: 'Điểm danh lớp', labelEn: 'Attendance', icon: ClipboardCheck },
    { to: '/trainer/appointments', labelVi: 'Lịch hẹn PT 1-1', labelEn: 'PT Appointments', icon: UserCheck },
    { to: '/trainer/profile', labelVi: 'Hồ sơ & Báo hỏng', labelEn: 'Profile & Issues', icon: Wrench },
  ],
  FINANCE: [
    { to: '/finance', labelVi: 'Tổng quan tài chính', labelEn: 'Finance Overview', icon: LayoutDashboard, end: true },
    { to: '/finance/invoices', labelVi: 'Hóa đơn', labelEn: 'Invoices', icon: FileText },
    { to: '/finance/payments', labelVi: 'Giao dịch thu', labelEn: 'Collections', icon: Receipt },
    { to: '/finance/refunds', labelVi: 'Hoàn tiền & Duyệt', labelEn: 'Refunds & Approvals', icon: RefreshCcw },
    { to: '/finance/reports', labelVi: 'Đối soát & Xuất CSV', labelEn: 'Reports & CSV', icon: BarChart3 },
  ],
  ADMIN: [
    { to: '/admin', labelVi: 'Quản trị & Demo Runner', labelEn: 'System & Scenarios', icon: ShieldCheck, end: true },
    { to: '/admin/staff', labelVi: 'Nhân sự & Tài khoản', labelEn: 'Staff & Accounts', icon: Users },
    { to: '/admin/audit', labelVi: 'Nhật ký kiểm toán', labelEn: 'Audit Trail', icon: FileText },
    { to: '/admin/settings', labelVi: 'Cấu hình trung tâm', labelEn: 'Center Settings', icon: Settings },
  ],
};

export const WorkspaceLayout: React.FC<{ mode: WorkspaceMode }> = ({ mode }) => {
  const locale = useLocale();
  const currentAccount = useCurrentAccount();
  const { db, logout } = useKinetiqStore();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const navItems = WORKSPACE_NAV[mode];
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

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E4E8]">
      <div className="h-14 px-4 border-b border-[#E9EAEE] flex items-center justify-between shrink-0">
        <Link to="/" className="shrink-0">
          <KinetiqLogo size="sm" />
        </Link>
        <span className="font-mono-tabular text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F0F1F3] text-[#17181C]">
          {mode}
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto p-2.5 space-y-0.5" aria-label={`${mode} navigation`}>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-[8px] text-[13px] transition-colors ${
                  isActive
                    ? 'bg-[#17181C] text-white font-semibold'
                    : 'text-[#686D76] hover:bg-[#F0F1F3] hover:text-[#17181C] font-medium'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#FFD43B]' : 'text-[#686D76]'}`} />
                  <span className="truncate">{locale === 'vi' ? item.labelVi : item.labelEn}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Current Actor Footer */}
      <div className="p-3 border-t border-[#E9EAEE] bg-[#F7F8FA] shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#17181C] truncate">
              {currentAccount?.displayName ?? 'Guest'}
            </p>
            <p className="text-[11px] text-[#686D76] truncate">
              {currentAccount ? translateRole(currentAccount.role, locale) : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.play('ui.close');
              logout();
              navigate('/login');
            }}
            title={locale === 'vi' ? 'Đăng xuất' : 'Sign out'}
            className="w-8 h-8 rounded-[8px] border border-[#E2E4E8] bg-white hover:bg-[#F0F1F3] flex items-center justify-center text-[#686D76] hover:text-[#17181C] shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#17181C] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[260px] h-full">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close sidebar"
            onClick={() => setSidebarOpen(false)}
            className="flex-1 bg-[#17181C]/40"
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-[#E2E4E8] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle workspace sidebar"
              className="lg:hidden w-9 h-9 rounded-[8px] border border-[#E2E4E8] bg-white flex items-center justify-center shrink-0"
            >
              {sidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <div className="flex items-center gap-2 text-xs text-[#686D76] min-w-0">
              <span className="font-semibold text-[#17181C] whitespace-nowrap truncate max-w-[180px] xl:max-w-none">
                {db.settings.centerName}
              </span>
              <span aria-hidden="true" className="hidden sm:inline shrink-0">·</span>
              <span
                className="font-mono-tabular text-[#17181C] hidden sm:inline whitespace-nowrap shrink-0"
                title={locale === 'vi' ? 'Đồng hồ nghiệp vụ mô phỏng (DemoClock)' : 'Simulated Business DemoClock'}
              >
                DemoClock: {formatDisplayDateTime(db.demoClockIso, locale)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:block">
              <LiveClockBadge locale={locale} compact />
            </div>
            <SoundLocaleBar compact />
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Open notifications"
              className="relative w-8 h-8 rounded-[8px] border border-[#E2E4E8] bg-white hover:bg-[#F0F1F3] flex items-center justify-center cursor-pointer"
            >
              <Bell className="w-4 h-4 text-[#17181C]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1 min-w-[16px] h-4 rounded-full bg-[#FFD43B] text-[#17181C] text-[10px] font-bold font-mono-tabular flex items-center justify-center border border-[#17181C]/20">
                  {unreadCount}
                </span>
              )}
            </button>
            <Link
              to="/"
              className="hidden sm:inline-flex items-center px-2.5 h-8 rounded-[8px] border border-[#E2E4E8] text-xs font-medium text-[#17181C] hover:bg-[#F0F1F3]"
            >
              {locale === 'vi' ? 'Trang chủ Public' : 'Public Site'}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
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
              onClick={() => serviceGateway.markAllNotificationsRead(currentAccount?.id ?? 'ALL')}
              className="text-xs font-semibold text-[#17181C] underline cursor-pointer"
            >
              {locale === 'vi' ? 'Đánh dấu tất cả đã đọc' : 'Mark all as read'}
            </button>
          )}
          {myNotifs.slice(0, 30).map((n) => (
            <div
              key={n.id}
              onClick={() => {
                serviceGateway.markNotificationRead(n.id);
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
              className={`p-3 rounded-[10px] border cursor-pointer transition-colors ${
                n.isRead
                  ? 'bg-white border-[#E9EAEE]'
                  : 'bg-[#FFF7D6]/45 border-[#FFD43B]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#686D76]">
                <span className="font-mono-tabular">{n.category}</span>
                <span className="font-mono-tabular">{formatDisplayDateTime(n.createdAt, locale)}</span>
              </div>
              <p className="text-xs font-semibold text-[#17181C] mt-1">
                {locale === 'vi' ? n.titleVi : n.titleEn}
              </p>
              <p className="text-xs text-[#686D76] mt-0.5">
                {locale === 'vi' ? n.bodyVi : n.bodyEn}
              </p>
            </div>
          ))}
        </div>
      </Drawer>
    </div>
  );
};
