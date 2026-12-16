import React from 'react';
import { Bell, CalendarDays, Compass, Home, LogOut, QrCode, User } from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { KinetiqLogo } from '../../shared/ui/KinetiqLogo';
import { LiveClockBadge } from '../../shared/ui/LiveClockBadge';
import { SoundLocaleBar } from '../../shared/ui/SoundLocaleBar';

export const MemberLayout: React.FC = () => {
  const locale = useLocale();
  const currentAccount = useCurrentAccount();
  const { db, logout } = useKinetiqStore();
  const navigate = useNavigate();

  const unreadCount = db.notifications.filter(
    (n) => !n.isRead && (n.recipientActorId === currentAccount?.id || n.recipientActorId === 'ALL'),
  ).length;

  const navItems = [
    { to: '/member', label: locale === 'vi' ? 'Tổng quan' : 'Home', icon: Home, end: true },
    { to: '/member/explore', label: locale === 'vi' ? 'Khám phá' : 'Explore', icon: Compass, end: false },
    { to: '/member/bookings', label: locale === 'vi' ? 'Lịch tập' : 'Bookings', icon: CalendarDays, end: false },
    { to: '/member/check-in', label: locale === 'vi' ? 'Thẻ QR' : 'QR Pass', icon: QrCode, end: false },
    { to: '/member/profile', label: locale === 'vi' ? 'Tài khoản' : 'Account', icon: User, end: false },
  ];

  const secondaryLinks = [
    { to: '/member/appointments', label: locale === 'vi' ? 'Lịch PT 1-1' : 'PT 1-on-1' },
    { to: '/member/waitlist', label: locale === 'vi' ? 'Danh sách chờ' : 'Waitlist' },
    { to: '/member/memberships', label: locale === 'vi' ? 'Gói hội viên' : 'Memberships' },
    { to: '/member/payments', label: locale === 'vi' ? 'Giao dịch' : 'Payments' },
  ];

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#17181C] flex flex-col pb-20 md:pb-0">
      {/* Consumer Top Header */}
      <header className="sticky top-0 z-40 glass-surface border-b border-[#E2E4E8]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <Link to="/" aria-label="Public Home" className="shrink-0">
              <KinetiqLogo size="sm" />
            </Link>
            <nav className="hidden md:flex items-center gap-3.5 xl:gap-4 min-w-0">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `text-xs font-semibold whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                      isActive
                        ? 'text-[#17181C] border-[#FFD43B]'
                        : 'text-[#686D76] hover:text-[#17181C] border-transparent'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              {secondaryLinks.map((s) => (
                <NavLink
                  key={s.to}
                  to={s.to}
                  className={({ isActive }) =>
                    `hidden xl:inline-block text-xs font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                      isActive
                        ? 'text-[#17181C] border-[#FFD43B]'
                        : 'text-[#686D76] hover:text-[#17181C] border-transparent'
                    }`
                  }
                >
                  {s.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden xl:block">
              <LiveClockBadge locale={locale} compact />
            </div>
            <SoundLocaleBar compact />
            <Link
              to="/member/notifications"
              aria-label="Notifications"
              className="relative w-9 h-9 rounded-[9px] border border-[#E2E4E8] bg-white hover:bg-[#F0F1F3] flex items-center justify-center"
            >
              <Bell className="w-4 h-4 text-[#17181C]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1 min-w-[16px] h-4 rounded-full bg-[#FFD43B] text-[#17181C] text-[10px] font-bold font-mono-tabular flex items-center justify-center border border-[#17181C]/15">
                  {unreadCount}
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('ui.close');
                logout();
                navigate('/');
              }}
              aria-label="Sign out"
              className="w-9 h-9 rounded-[9px] border border-[#E2E4E8] bg-white hover:bg-[#F0F1F3] flex items-center justify-center text-[#686D76] hover:text-[#17181C] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
        {/* Tablet secondary bar (visible md..xl so all 9 member sections stay accessible without overflow) */}
        <div className="hidden md:flex xl:hidden border-t border-[#E9EAEE] bg-[#F7F8FA]/80">
          <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 h-9 flex items-center gap-5 overflow-x-auto">
            {secondaryLinks.map((s) => (
              <NavLink
                key={s.to}
                to={s.to}
                className={({ isActive }) =>
                  `text-[11px] font-semibold whitespace-nowrap shrink-0 py-0.5 border-b-2 transition-colors ${
                    isActive
                      ? 'text-[#17181C] border-[#FFD43B]'
                      : 'text-[#686D76] hover:text-[#17181C] border-transparent'
                  }`
                }
              >
                {s.label}
              </NavLink>
            ))}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-6">
        <Outlet />
      </main>

      {/* Mobile Bottom Thumb Navigation (<=15% mobile height) */}
      <nav
        aria-label="Member mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2E4E8] grid grid-cols-5 h-16"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10px] font-medium ${
                  isActive ? 'text-[#17181C] font-semibold' : 'text-[#686D76]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`px-3 py-0.5 rounded-full ${
                      isActive ? 'bg-[#FFD43B] text-[#17181C]' : ''
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="truncate max-w-[68px]">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};
