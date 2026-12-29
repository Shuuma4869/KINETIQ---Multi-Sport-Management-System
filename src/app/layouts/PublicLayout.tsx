import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { t, translateRole } from '../../shared/i18n/translations';
import { KinetiqLogo } from '../../shared/ui/KinetiqLogo';
import { LiveClockBadge } from '../../shared/ui/LiveClockBadge';
import { Button } from '../../shared/ui/Primitives';
import { SoundLocaleBar } from '../../shared/ui/SoundLocaleBar';
import { SystemAnnouncementBanner } from '../../shared/ui/SystemAnnouncementBanner';

function getWorkspaceHome(role?: string) {
  switch (role) {
    case 'MEMBER':
      return '/member';
    case 'RECEPTIONIST':
      return '/reception';
    case 'TRAINER':
      return '/trainer';
    case 'ACCOUNTANT':
      return '/finance';
    case 'MANAGER':
      return '/management';
    case 'SYSTEM_ADMIN':
      return '/admin';
    default:
      return '/login';
  }
}

export const PublicLayout: React.FC = () => {
  const locale = useLocale();
  const copy = t(locale);
  const { db } = useKinetiqStore();
  const currentAccount = useCurrentAccount();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const navItems = [
    { to: '/disciplines', label: copy.navDisciplines },
    { to: '/timetable', label: copy.navTimetable },
    { to: '/trainers', label: copy.navTrainers },
    { to: '/membership-plans', label: copy.navPlans },
    { to: '/membership-collection', label: locale === 'vi' ? 'Hạng thẻ' : 'Card Tiers' },
    { to: '/facility', label: copy.navFacility },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#17181C]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:px-4 focus:py-2 focus:rounded-[10px] focus:bg-[#17181C] focus:text-[#FFD43B] focus:text-xs focus:font-bold"
      >
        {locale === 'vi' ? 'Bỏ qua đến nội dung chính' : 'Skip to main content'}
      </a>
      {/* 3-Zone Adaptive Top Bar */}
      <header className="sticky top-0 z-40 glass-surface border-b border-[#E2E4E8]">
        <div className="kinetiq-container-editorial h-[72px] flex items-center justify-between gap-8">
          <Link to="/" aria-label="KINETIQ Home" className="shrink-0">
            <KinetiqLogo size="md" />
          </Link>

          <nav className="hidden lg:flex items-center gap-4 xl:gap-7" aria-label="Primary navigation">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `text-[14px] xl:text-[15px] font-semibold whitespace-nowrap shrink-0 transition-colors pb-1 border-b-2 ${
                    isActive
                      ? 'text-[#17181C] border-[#FFD43B]'
                      : 'text-[#686D76] hover:text-[#17181C] border-transparent'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-3">
              <SoundLocaleBar />
              <Link
                to={currentAccount ? getWorkspaceHome(currentAccount.role) : '/login'}
                className="text-sm font-semibold text-[#17181C] hover:text-[#686D76] whitespace-nowrap shrink-0 px-2.5"
              >
                {currentAccount
                  ? currentAccount.role === 'MEMBER'
                    ? copy.navPortal
                    : translateRole(currentAccount.role, locale)
                  : copy.navLogin}
              </Link>
              <Button variant="solar" size="sm" onClick={() => navigate('/trial')}>
                {copy.navTrial}
              </Button>
            </div>

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="lg:hidden w-10 h-10 rounded-[10px] border border-[#E2E4E8] bg-white flex items-center justify-center text-[#17181C]"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden bg-white border-b border-[#E2E4E8] px-4 py-4 space-y-3">
            <nav className="flex flex-col gap-1">
              <Link
                to="/"
                onClick={() => setMobileOpen(false)}
                className="py-2.5 px-3 rounded-[8px] text-sm font-medium hover:bg-[#F0F1F3]"
              >
                {copy.navHome}
              </Link>
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className="py-2.5 px-3 rounded-[8px] text-sm font-medium hover:bg-[#F0F1F3]"
                >
                  {item.label}
                </Link>
              ))}
              <Link
                to="/faq"
                onClick={() => setMobileOpen(false)}
                className="py-2.5 px-3 rounded-[8px] text-sm font-medium hover:bg-[#F0F1F3]"
              >
                FAQ
              </Link>
              <Link
                to="/policies"
                onClick={() => setMobileOpen(false)}
                className="py-2.5 px-3 rounded-[8px] text-sm font-medium hover:bg-[#F0F1F3]"
              >
                {locale === 'vi' ? 'Chính sách & Quy định' : 'Policies'}
              </Link>
              <Link
                to="/about"
                onClick={() => setMobileOpen(false)}
                className="py-2.5 px-3 rounded-[8px] text-sm font-medium hover:bg-[#F0F1F3]"
              >
                {locale === 'vi' ? 'Giới thiệu' : 'About'}
              </Link>
              <Link
                to="/contact"
                onClick={() => setMobileOpen(false)}
                className="py-2.5 px-3 rounded-[8px] text-sm font-medium hover:bg-[#F0F1F3]"
              >
                {locale === 'vi' ? 'Liên hệ' : 'Contact'}
              </Link>
            </nav>
            <div className="pt-3 border-t border-[#E9EAEE] flex items-center justify-between gap-2">
              <SoundLocaleBar compact />
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setMobileOpen(false);
                    navigate(currentAccount ? getWorkspaceHome(currentAccount.role) : '/login');
                  }}
                >
                  {currentAccount ? translateRole(currentAccount.role, locale) : copy.navLogin}
                </Button>
                <Button
                  variant="solar"
                  size="sm"
                  onClick={() => {
                    setMobileOpen(false);
                    navigate('/trial');
                  }}
                >
                  {copy.navTrial}
                </Button>
              </div>
            </div>
          </div>
        )}
      </header>

      <SystemAnnouncementBanner audience="PUBLIC" />

      <main id="main-content" className="flex-1">
        <Outlet />
      </main>

      {/* Selective Dark Carbon Footer */}
      <footer className="bg-[#17181C] text-white border-t border-[#25272C]">
        <div className="kinetiq-container-editorial py-16 grid grid-cols-1 md:grid-cols-12 gap-10">
          <div className="md:col-span-4 space-y-4">
            <KinetiqLogo inverted size="lg" />
            <p className="text-sm text-[#A6AAB3] max-w-sm leading-relaxed">
              {locale === 'vi'
                ? 'Tổ hợp thể thao đa bộ môn kiến trúc mở: Gym, Yoga, Pilates Reformer, Shuffle Dance & Personal Training trên một nền tảng thống nhất.'
                : 'Multi-discipline athletic sanctuary uniting Strength, Yoga, Pilates Reformer, Shuffle Dance, and Personal Training on one unified platform.'}
            </p>
            <p className="font-mono-tabular text-xs text-[#FFD43B]">
              {locale === 'vi'
                ? `${db.settings.addressVi} · ${db.settings.openHour} – ${db.settings.closeHour}`
                : `${db.settings.addressEn} · ${db.settings.openHour} – ${db.settings.closeHour}`}
            </p>
          </div>

          <div className="md:col-span-2 space-y-2.5 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#858A93]">
              {locale === 'vi' ? 'Khám phá' : 'Explore'}
            </p>
            <ul className="space-y-2 text-[#D2D5DC]">
              <li><Link to="/disciplines" className="hover:text-[#FFD43B]">{copy.navDisciplines}</Link></li>
              <li><Link to="/timetable" className="hover:text-[#FFD43B]">{copy.navTimetable}</Link></li>
              <li><Link to="/trainers" className="hover:text-[#FFD43B]">{copy.navTrainers}</Link></li>
              <li><Link to="/facility" className="hover:text-[#FFD43B]">{copy.navFacility}</Link></li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-2.5 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#858A93]">
              {locale === 'vi' ? 'Hội viên & Hỗ trợ' : 'Membership & Support'}
            </p>
            <ul className="space-y-2 text-[#D2D5DC]">
              <li><Link to="/membership-plans" className="hover:text-[#FFD43B]">{copy.navPlans}</Link></li>
              <li><Link to="/membership-collection" className="hover:text-[#FFD43B]">{locale === 'vi' ? 'Bộ sưu tập Thẻ 3D & Hạng đặc quyền' : '3D Card Tiers & Privileges'}</Link></li>
              <li><Link to="/trial" className="hover:text-[#FFD43B]">{copy.navTrial}</Link></li>
              <li><Link to="/about" className="hover:text-[#FFD43B]">{locale === 'vi' ? 'Về KINETIQ' : 'About KINETIQ'}</Link></li>
              <li><Link to="/faq" className="hover:text-[#FFD43B]">FAQ</Link></li>
              <li><Link to="/policies" className="hover:text-[#FFD43B]">{locale === 'vi' ? 'Chính sách & Quy định' : 'Policies'}</Link></li>
              <li><Link to="/contact" className="hover:text-[#FFD43B]">{locale === 'vi' ? 'Liên hệ' : 'Contact'}</Link></li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-2.5 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#858A93]">
              {locale === 'vi' ? 'Tài khoản & Cổng phân quyền' : 'Account & Role Portal'}
            </p>
            <ul className="space-y-2 text-[#D2D5DC]">
              <li><Link to="/login" className="hover:text-[#FFD43B]">{copy.navLogin}</Link></li>
              <li><Link to="/register" className="hover:text-[#FFD43B]">{locale === 'vi' ? 'Tạo tài khoản hội viên' : 'Member Sign Up'}</Link></li>
              {currentAccount ? (
                <li>
                  <Link
                    to={getWorkspaceHome(currentAccount.role)}
                    className="inline-flex items-center gap-1.5 text-[#FFD43B] font-semibold hover:underline"
                  >
                    <span>
                      {locale === 'vi'
                        ? `Vào cổng ${translateRole(currentAccount.role, locale)} →`
                        : `Enter ${translateRole(currentAccount.role, locale)} →`}
                    </span>
                  </Link>
                </li>
              ) : (
                <li className="text-xs text-[#858A93] leading-relaxed pt-1">
                  {locale === 'vi'
                    ? 'Sau khi đăng nhập, hệ thống chỉ mở đúng phân hệ theo vai trò được cấp quyền.'
                    : 'After sign-in, only your role-authorized portal is accessible.'}
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="border-t border-[#25272C]">
          <div className="kinetiq-container-editorial py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm text-[#858A93]">
            <span>
              © 2026 KINETIQ Solar Velocity Edition · {locale === 'vi' ? 'Tác giả' : 'Author'}:{' '}
              <a
                href="https://github.com/Shuuma4869"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#FFD43B] hover:underline"
              >
                Nguyen Trong Tuan
              </a>{' '}
              · {copy.demoNotice}
            </span>
            <LiveClockBadge locale={locale} dark />
          </div>
        </div>
      </footer>
    </div>
  );
};
