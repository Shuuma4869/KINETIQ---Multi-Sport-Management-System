import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  CreditCard,
  ExternalLink,
  Home,
  Layers,
  LogOut,
  Menu,
  PanelLeft,
  QrCode,
  Receipt,
  User,
  UserCheck,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { evaluateMemberIdentity } from '../../domains/membership/tierDomain';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { KinetiqLogo } from '../../shared/ui/KinetiqLogo';
import { LiveClockBadge } from '../../shared/ui/LiveClockBadge';
import { MembershipTierBadge } from '../../shared/ui/MembershipIdentityBadges';
import { Drawer } from '../../shared/ui/Primitives';
import { SoundLocaleBar } from '../../shared/ui/SoundLocaleBar';

type MemberNavGroupId = 'TRAINING' | 'IDENTITY' | 'ACCOUNT';

interface MemberNavItem {
  to: string;
  labelVi: string;
  labelEn: string;
  shortVi: string;
  shortEn: string;
  group: MemberNavGroupId;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const MEMBER_GROUP_LABELS: Record<MemberNavGroupId, { vi: string; en: string }> = {
  TRAINING: { vi: 'Tổng quan & Tập luyện', en: 'Training' },
  IDENTITY: { vi: 'Hội viên & Thẻ 3D', en: 'Membership & 3D' },
  ACCOUNT: { vi: 'Tài khoản & Tài chính', en: 'Account & Billing' },
};

const MEMBER_NAV_ITEMS: MemberNavItem[] = [
  { to: '/member', labelVi: 'Tổng quan', labelEn: 'Overview', shortVi: 'Tổng quan', shortEn: 'Home', group: 'TRAINING', icon: Home, end: true },
  { to: '/member/explore', labelVi: 'Khám phá lớp', labelEn: 'Explore Classes', shortVi: 'Khám phá', shortEn: 'Explore', group: 'TRAINING', icon: Compass },
  { to: '/member/bookings', labelVi: 'Lịch tập của tôi', labelEn: 'My Bookings', shortVi: 'Lịch tập', shortEn: 'Bookings', group: 'TRAINING', icon: CalendarDays },
  { to: '/member/appointments', labelVi: 'Lịch PT 1-1', labelEn: 'PT 1-on-1', shortVi: 'PT 1-1', shortEn: 'PT 1-1', group: 'TRAINING', icon: UserCheck },
  { to: '/member/waitlist', labelVi: 'Danh sách chờ', labelEn: 'Waitlist', shortVi: 'Chờ lớp', shortEn: 'Waitlist', group: 'TRAINING', icon: Clock },
  { to: '/member/collection', labelVi: 'Hạng thẻ 3D', labelEn: '3D Card Studio', shortVi: 'Thẻ 3D', shortEn: '3D Card', group: 'IDENTITY', icon: Award },
  { to: '/member/check-in', labelVi: 'Thẻ QR Check-in', labelEn: 'QR Pass', shortVi: 'Thẻ QR', shortEn: 'QR Pass', group: 'IDENTITY', icon: QrCode },
  { to: '/member/memberships', labelVi: 'Gói hội viên', labelEn: 'Memberships', shortVi: 'Gói tập', shortEn: 'Plans', group: 'IDENTITY', icon: Layers },
  { to: '/member/payments', labelVi: 'Giao dịch & Hóa đơn', labelEn: 'Payments & Invoices', shortVi: 'Giao dịch', shortEn: 'Payments', group: 'ACCOUNT', icon: Receipt },
  { to: '/member/profile', labelVi: 'Hồ sơ & Cài đặt', labelEn: 'Profile & Settings', shortVi: 'Tài khoản', shortEn: 'Account', group: 'ACCOUNT', icon: User },
];

const MOBILE_BOTTOM_ROUTES = ['/member', '/member/explore', '/member/bookings', '/member/collection', '/member/check-in'];
const MEMBER_SIDEBAR_KEY = 'kinetiq_member_sidebar_collapsed';

export const MemberLayout: React.FC = () => {
  const locale = useLocale();
  const location = useLocation();
  const currentAccount = useCurrentAccount();
  const { db, logout } = useKinetiqStore();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MEMBER_SIDEBAR_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);

  const railRef = useRef<HTMLDivElement | null>(null);
  const activeRailItemRef = useRef<HTMLAnchorElement | null>(null);
  const dragStateRef = useRef<{ active: boolean; startX: number; scrollLeft: number; moved: boolean }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });

  const memberId = currentAccount?.memberId ?? 'mem_001';
  const member = db.members.find((m) => m.id === memberId) ?? db.members[0];
  const memberIdentity = useMemo(
    () => (member ? evaluateMemberIdentity(db, member.id) : null),
    [db, member],
  );

  const unreadCount = db.notifications.filter(
    (n) => !n.isRead && (n.recipientActorId === currentAccount?.id || n.recipientActorId === 'ALL'),
  ).length;

  const groupedNav = useMemo(() => {
    const order: MemberNavGroupId[] = ['TRAINING', 'IDENTITY', 'ACCOUNT'];
    return order.map((g) => ({
      group: g,
      label: locale === 'vi' ? MEMBER_GROUP_LABELS[g].vi : MEMBER_GROUP_LABELS[g].en,
      items: MEMBER_NAV_ITEMS.filter((i) => i.group === g),
    }));
  }, [locale]);

  const activeNavItem = useMemo(() => {
    const exact = MEMBER_NAV_ITEMS.find((i) =>
      i.end ? location.pathname === i.to : location.pathname.startsWith(i.to),
    );
    return exact ?? MEMBER_NAV_ITEMS[0];
  }, [location.pathname]);

  const bottomItems = useMemo(
    () =>
      MOBILE_BOTTOM_ROUTES.map((route) => MEMBER_NAV_ITEMS.find((i) => i.to === route)!).filter(Boolean),
    [],
  );

  useEffect(() => {
    activeRailItemRef.current?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [location.pathname]);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MEMBER_SIDEBAR_KEY, next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  const scrollRail = (delta: number) => {
    railRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const onRailPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = railRef.current;
    if (!el || e.pointerType === 'touch') return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const onRailPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    const el = railRef.current;
    if (!st.active || !el) return;
    const dx = e.clientX - st.startX;
    if (Math.abs(dx) > 6) {
      st.moved = true;
    }
    if (st.moved) {
      el.scrollLeft = st.scrollLeft - dx;
    }
  };

  const onRailPointerEnd = () => {
    dragStateRef.current.active = false;
    window.setTimeout(() => {
      dragStateRef.current.moved = false;
    }, 60);
  };

  const handleSignOut = () => {
    soundEngine.play('ui.close');
    logout();
    navigate('/');
  };

  const isRouteActive = (item: MemberNavItem) =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to);

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#17181C] flex pb-16 lg:pb-0">
      {/* Desktop Collapsible Left Sidebar (lg+) */}
      <aside
        aria-label={locale === 'vi' ? 'Điều hướng Hội viên' : 'Member navigation'}
        className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-screen bg-white border-r border-[#E5E3DD] transition-[width] duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[260px]'
        }`}
      >
        {/* Sidebar Header */}
        <div className={`h-16 px-3.5 border-b border-[#ECEAE4] flex items-center ${collapsed ? 'justify-center' : 'justify-between'}`}>
          {!collapsed && (
            <Link to="/" aria-label="KINETIQ Public Home" className="shrink-0">
              <KinetiqLogo size="sm" />
            </Link>
          )}
          <button
            type="button"
            onClick={toggleCollapse}
            aria-label={
              collapsed
                ? locale === 'vi'
                  ? 'Mở rộng thanh bên'
                  : 'Expand sidebar'
                : locale === 'vi'
                  ? 'Thu gọn thanh bên'
                  : 'Collapse sidebar'
            }
            title={
              collapsed
                ? locale === 'vi'
                  ? 'Mở rộng menu'
                  : 'Expand menu'
                : locale === 'vi'
                  ? 'Thu gọn menu'
                  : 'Collapse menu'
            }
            className="w-8 h-8 rounded-[8px] border border-[#E5E3DD] bg-[#F8F7F4] hover:bg-[#ECEAE4] inline-flex items-center justify-center text-[#565B64] hover:text-[#17181C] cursor-pointer shrink-0"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Categorized Navigation Items */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {groupedNav.map((section) => (
            <div key={section.group} className="space-y-1">
              {!collapsed && (
                <p className="px-2.5 pb-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#5C616B]">
                  {section.label}
                </p>
              )}
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={collapsed ? (locale === 'vi' ? item.labelVi : item.labelEn) : undefined}
                    className={`group relative flex items-center gap-3 rounded-[10px] text-[13.5px] font-semibold transition-colors ${
                      collapsed ? 'justify-center h-10 w-10 mx-auto' : 'px-3 py-2.5'
                    } ${
                      active
                        ? 'bg-[#17181C] text-white shadow-xs'
                        : 'text-[#565B64] hover:bg-[#F2F1ED] hover:text-[#17181C]'
                    }`}
                  >
                    {active && !collapsed && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-[#FFD43B]"
                      />
                    )}
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#FFD43B]' : 'text-[#5C616B] group-hover:text-[#17181C]'
                      }`}
                    />
                    {!collapsed && (
                      <span className="truncate">
                        {locale === 'vi' ? item.labelVi : item.labelEn}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Sidebar Member Identity Footer */}
        <div className="p-3 border-t border-[#ECEAE4] space-y-2">
          {!collapsed && member && (
            <Link
              to="/member/collection"
              className="block p-3 rounded-[12px] bg-[#17181C] text-white hover:bg-[#22242B] transition-colors space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold truncate">{member.fullName}</span>
                <span className="font-mono-tabular text-[10px] text-[#FFD43B] shrink-0">
                  {member.memberCode}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <MembershipTierBadge
                  tierCode={memberIdentity?.effectiveTier?.code ?? null}
                  locale={locale}
                />
                <span className="text-[10.5px] font-semibold text-[#C8CDD6]">
                  {locale === 'vi' ? 'Studio 3D →' : '3D Studio →'}
                </span>
              </div>
            </Link>
          )}
          <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between px-1'}`}>
            {!collapsed && (
              <Link
                to="/member/checkout"
                className="text-xs font-semibold text-[#565B64] hover:text-[#17181C] inline-flex items-center gap-1.5"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{locale === 'vi' ? 'Mua / Gia hạn' : 'Checkout'}</span>
              </Link>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              aria-label={locale === 'vi' ? 'Đăng xuất' : 'Sign out'}
              title={locale === 'vi' ? 'Đăng xuất' : 'Sign out'}
              className="h-8 w-8 rounded-[8px] border border-[#E5E3DD] bg-white hover:bg-[#F2F1ED] inline-flex items-center justify-center text-[#565B64] hover:text-[#17181C] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Sticky Top Header */}
        <header className="sticky top-0 z-40 bg-white/96 backdrop-blur-md border-b border-[#E5E3DD]">
          <div className="h-16 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
            {/* Left: Mobile Drawer Trigger + Logo (below lg) OR Current Route Breadcrumb (lg+) */}
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label={locale === 'vi' ? 'Mở danh mục Hội viên' : 'Open member menu'}
                className="lg:hidden w-9 h-9 rounded-[10px] border border-[#E5E3DD] bg-white hover:bg-[#F2F1ED] inline-flex items-center justify-center text-[#17181C] shrink-0 cursor-pointer"
              >
                <Menu className="w-4 h-4" />
              </button>

              <Link to="/" aria-label="KINETIQ Public Home" className="lg:hidden shrink-0">
                <KinetiqLogo size="sm" />
              </Link>

              <div className="hidden lg:flex items-center gap-2.5 min-w-0">
                <span className="text-[11px] font-mono-tabular uppercase tracking-wider px-2 py-0.5 rounded bg-[#F2F1ED] text-[#565B64] shrink-0">
                  MEMBER
                </span>
                <span className="text-sm font-bold text-[#17181C] truncate">
                  {locale === 'vi' ? activeNavItem.labelVi : activeNavItem.labelEn}
                </span>
              </div>
            </div>

            {/* Right Utility Controls */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden xl:block">
                <LiveClockBadge locale={locale} compact />
              </div>
              <div className="hidden sm:block">
                <SoundLocaleBar />
              </div>
              <div className="sm:hidden">
                <SoundLocaleBar compact />
              </div>
              <Link
                to="/member/notifications"
                aria-label={locale === 'vi' ? 'Thông báo' : 'Notifications'}
                className="relative w-9 h-9 rounded-[10px] border border-[#E5E3DD] bg-white hover:bg-[#F2F1ED] flex items-center justify-center shrink-0"
              >
                <Bell className="w-4 h-4 text-[#17181C]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 px-1 min-w-[17px] h-[17px] rounded-full bg-[#FFD43B] text-[#17181C] text-[10px] font-bold font-mono-tabular flex items-center justify-center border border-[#17181C]/15">
                    {unreadCount}
                  </span>
                )}
              </Link>
              <Link
                to="/"
                aria-label={locale === 'vi' ? 'Trang chủ công khai' : 'Public home'}
                title={locale === 'vi' ? 'Trang chủ công khai' : 'Public home'}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-[10px] border border-[#E5E3DD] bg-white hover:bg-[#F2F1ED] text-xs font-semibold text-[#17181C] shrink-0"
              >
                <span>{locale === 'vi' ? 'Trang chủ' : 'Home'}</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#565B64]" />
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                aria-label={locale === 'vi' ? 'Đăng xuất' : 'Sign out'}
                className="hidden sm:flex lg:hidden w-9 h-9 rounded-[10px] border border-[#E5E3DD] bg-white hover:bg-[#F2F1ED] items-center justify-center text-[#565B64] hover:text-[#17181C] shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mobile & Tablet Pointer-Draggable Horizontal Feature Rail (< lg) */}
          <div className="lg:hidden relative border-t border-[#ECEAE4] bg-[#F8F7F4] flex items-center">
            <button
              type="button"
              data-rail-scroll="left"
              onClick={() => scrollRail(-220)}
              aria-label={locale === 'vi' ? 'Cuộn thanh tác vụ sang trái' : 'Scroll features left'}
              className="hidden sm:inline-flex h-10 w-8 shrink-0 items-center justify-center bg-gradient-to-r from-[#F8F7F4] to-transparent text-[#565B64] hover:text-[#17181C] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div
              ref={railRef}
              data-member-scroll-rail="true"
              onPointerDown={onRailPointerDown}
              onPointerMove={onRailPointerMove}
              onPointerUp={onRailPointerEnd}
              onPointerLeave={onRailPointerEnd}
              onPointerCancel={onRailPointerEnd}
              className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3 py-2 cursor-grab active:cursor-grabbing select-none"
              style={{ touchAction: 'pan-x' }}
            >
              {MEMBER_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item);
                return (
                  <NavLink
                    key={item.to}
                    ref={active ? activeRailItemRef : undefined}
                    to={item.to}
                    end={item.end}
                    draggable={false}
                    onClick={(e) => {
                      if (dragStateRef.current.moved) {
                        e.preventDefault();
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                      active
                        ? 'bg-[#17181C] text-white border-[#17181C]'
                        : 'bg-white text-[#565B64] border-[#E5E3DD] hover:text-[#17181C]'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#FFD43B]' : 'text-[#5C616B]'}`} />
                    <span>{locale === 'vi' ? item.shortVi : item.shortEn}</span>
                  </NavLink>
                );
              })}
            </div>
            <button
              type="button"
              data-rail-scroll="right"
              onClick={() => scrollRail(220)}
              aria-label={locale === 'vi' ? 'Cuộn thanh tác vụ sang phải' : 'Scroll features right'}
              className="hidden sm:inline-flex h-10 w-8 shrink-0 items-center justify-center bg-gradient-to-l from-[#F8F7F4] to-transparent text-[#565B64] hover:text-[#17181C] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 kinetiq-container-workspace px-4 sm:px-6 lg:px-8 py-6 sm:py-7">
          <Outlet />
        </main>
      </div>

      {/* Mobile & Tablet Full Menu Slide-Over Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={locale === 'vi' ? 'Danh mục Hội viên KINETIQ' : 'KINETIQ Member Menu'}
      >
        <div className="space-y-5">
          {member && (
            <div className="p-3.5 rounded-[12px] bg-[#17181C] text-white space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-sm truncate">{member.fullName}</p>
                <span className="font-mono-tabular text-[11px] text-[#FFD43B]">{member.memberCode}</span>
              </div>
              <MembershipTierBadge
                tierCode={memberIdentity?.effectiveTier?.code ?? null}
                locale={locale}
              />
            </div>
          )}

          {groupedNav.map((section) => (
            <div key={section.group} className="space-y-1">
              <p className="px-2 pb-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#5C616B]">
                {section.label}
              </p>
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-[#17181C] text-white'
                        : 'text-[#565B64] hover:bg-[#F2F1ED] hover:text-[#17181C]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#FFD43B]' : 'text-[#5C616B]'}`} />
                    <span>{locale === 'vi' ? item.labelVi : item.labelEn}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}

          <div className="pt-3 border-t border-[#ECEAE4] flex flex-col gap-2">
            <Link
              to="/member/checkout"
              onClick={() => setDrawerOpen(false)}
              className="h-10 px-4 rounded-[10px] bg-[#FFD43B] hover:bg-[#F5B700] text-[#17181C] text-sm font-bold inline-flex items-center justify-center gap-2"
            >
              <CreditCard className="w-4 h-4" />
              <span>{locale === 'vi' ? 'Mua / Gia hạn gói' : 'Checkout / Renew'}</span>
            </Link>
            <Link
              to="/"
              onClick={() => setDrawerOpen(false)}
              className="h-10 px-4 rounded-[10px] border border-[#E5E3DD] text-sm font-semibold text-[#17181C] inline-flex items-center justify-center gap-2"
            >
              <span>{locale === 'vi' ? 'Về trang chủ công khai' : 'Public Website'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                handleSignOut();
              }}
              className="h-10 px-4 rounded-[10px] border border-[#B42318]/25 bg-[#FDECE9] text-sm font-semibold text-[#B42318] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{locale === 'vi' ? 'Đăng xuất' : 'Sign out'}</span>
            </button>
          </div>
        </div>
      </Drawer>

      {/* Mobile Bottom Thumb Bar (lg:hidden, high-frequency actions) */}
      <nav
        aria-label={locale === 'vi' ? 'Thanh thao tác nhanh di động' : 'Member mobile quick navigation'}
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/96 backdrop-blur-md border-t border-[#E5E3DD] grid grid-cols-5 h-16"
      >
        {bottomItems.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(item);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-semibold ${
                active ? 'text-[#17181C]' : 'text-[#5C616B]'
              }`}
            >
              <span
                className={`px-3 py-0.5 rounded-full transition-colors ${
                  active ? 'bg-[#FFD43B] text-[#17181C]' : ''
                }`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <span className="truncate max-w-[66px]">
                {locale === 'vi' ? item.shortVi : item.shortEn}
              </span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};
