import React, { useState } from 'react';
import { ChevronDown, Lock, ShieldAlert, UserPlus } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { Role } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { translateRole } from '../../shared/i18n/translations';
import { KinetiqLogo } from '../../shared/ui/KinetiqLogo';
import { Button, ErrorState, Input, Surface, useToastStore } from '../../shared/ui/Primitives';

export function getHomeRouteForRole(role: string): string {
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
      return '/';
  }
}

export function isRouteAllowedForRole(role: Role, path: string): boolean {
  if (path.startsWith('/member')) return role === 'MEMBER';
  if (path.startsWith('/reception')) return role === 'RECEPTIONIST';
  if (path.startsWith('/trainer')) return role === 'TRAINER';
  if (path.startsWith('/finance')) return role === 'ACCOUNTANT';
  if (path.startsWith('/management')) return role === 'MANAGER';
  if (path.startsWith('/admin')) return role === 'SYSTEM_ADMIN';
  return true;
}

function resolvePostAuthDestination(role: Role, nextPath: string | null): string {
  if (nextPath && isRouteAllowedForRole(role, nextPath)) {
    return nextPath;
  }
  return getHomeRouteForRole(role);
}

export const LoginPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get('next');
  const { db, loginWithCredentials, loginAsDemoAccount } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [email, setEmail] = useState('member@kinetiq.demo');
  const [password, setPassword] = useState('KinetiqDemo#2026');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);

  const demoAccounts = db.accounts.filter((a) =>
    [
      'acc_member_01',
      'acc_reception',
      'acc_trainer_01',
      'acc_trainer_02',
      'acc_finance',
      'acc_manager',
      'acc_admin',
    ].includes(a.id),
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const acc = loginWithCredentials(email, password);
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? `Xin chào, ${acc.displayName}` : `Signed in as ${acc.displayName}`,
        detail: translateRole(acc.role, locale),
      });
      navigate(resolvePostAuthDestination(acc.role, nextPath));
    } catch (err) {
      soundEngine.play('action.error');
      setErrorMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const quickLogin = (accountId: string) => {
    const acc = loginAsDemoAccount(accountId);
    pushToast({
      kind: 'success',
      title: locale === 'vi' ? `Đã chuyển sang ${acc.displayName}` : `Switched to ${acc.displayName}`,
      detail: translateRole(acc.role, locale),
    });
    navigate(resolvePostAuthDestination(acc.role, nextPath));
  };

  return (
    <div className="min-h-[82vh] bg-[#F7F8FA] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-4">
        <Surface className="p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <KinetiqLogo size="md" />
            <h1 className="font-display font-extrabold text-2xl text-[#17181C] pt-2">
              {locale === 'vi' ? 'Đăng nhập hệ thống KINETIQ' : 'Sign in to KINETIQ'}
            </h1>
            <p className="text-xs text-[#686D76]">
              {locale === 'vi'
                ? 'Mỗi vai trò sẽ đi vào đúng không gian làm việc và phân quyền riêng biệt trên nền tảng KINETIQ.'
                : 'Each role enters its dedicated workspace under strict RBAC isolation.'}
            </p>
          </div>

          {errorMsg && <ErrorState message={errorMsg} />}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label={locale === 'vi' ? 'Mật khẩu' : 'Password'}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Button type="submit" variant="solar" className="w-full">
              <Lock className="w-4 h-4" />
              <span>{locale === 'vi' ? 'Đăng nhập' : 'Sign in'}</span>
            </Button>
          </form>

          <div className="flex items-center justify-between text-xs text-[#686D76] pt-2 border-t border-[#E9EAEE]">
            <Link to="/forgot-password" className="hover:text-[#17181C] underline">
              {locale === 'vi' ? 'Quên mật khẩu?' : 'Forgot password?'}
            </Link>
            <Link to="/register" className="font-semibold text-[#17181C] hover:underline">
              {locale === 'vi' ? 'Tạo tài khoản hội viên' : 'Create member account'}
            </Link>
          </div>
        </Surface>

        {/* Quick Demo Account Switcher */}
        <Surface className="overflow-hidden">
          <button
            type="button"
            aria-expanded={drawerOpen}
            onClick={() => {
              soundEngine.play('ui.toggle');
              setDrawerOpen((v) => !v);
            }}
            className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-[#17181C] hover:bg-[#F7F8FA] cursor-pointer"
          >
            <span>
              {locale === 'vi'
                ? 'Chọn nhanh tài khoản theo vai trò'
                : 'Quick Role Account Switcher'}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[#686D76] transition-transform ${
                drawerOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          {drawerOpen && (
            <div className="p-4 pt-2 border-t border-[#E9EAEE] space-y-2 bg-[#F7F8FA]">
              <p className="font-mono-tabular text-[11px] text-[#686D76] pb-1">
                Password: KinetiqDemo#2026
              </p>
              {demoAccounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => quickLogin(acc.id)}
                  className="w-full p-2.5 rounded-[10px] bg-white border border-[#E2E4E8] hover:border-[#17181C] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#17181C] truncate">
                      {acc.displayName}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[#686D76] truncate">
                      {acc.email} · {getHomeRouteForRole(acc.role)}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono-tabular font-semibold px-2 py-0.5 rounded bg-[#F0F1F3] text-[#17181C] shrink-0">
                    {translateRole(acc.role, locale)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { db, loginAsDemoAccount } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('KinetiqDemo#2026');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res = serviceGateway.registerMemberAccount({
        fullName,
        phone,
        email,
        password,
      });
      loginAsDemoAccount(res.account.id);
      soundEngine.play('action.success');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Tạo tài khoản hội viên thành công' : 'Member account created',
        detail: `${res.member.memberCode}`,
      });
      navigate('/member');
    } catch (err) {
      soundEngine.play('action.error');
      setErrorMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const selfRegEnabled = db.governanceConfig?.featureFlags?.selfRegistration !== false;

  return (
    <div className="min-h-[80vh] bg-[#F8F7F4] flex items-center justify-center px-4 py-12">
      <Surface className="w-full max-w-md p-6 sm:p-8 space-y-5">
        <div className="space-y-1.5">
          <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
            {locale === 'vi' ? 'Đăng ký tài khoản Hội viên' : 'Create Member Account'}
          </h1>
          <p className="text-xs text-[#686D76]">
            {locale === 'vi'
              ? 'Tạo hồ sơ hội viên KINETIQ và kích hoạt mã QR check-in ngay trên hệ thống.'
              : 'Create your KINETIQ member profile and digital QR check-in pass immediately.'}
          </p>
        </div>

        {!selfRegEnabled && (
          <ErrorState
            message={
              locale === 'vi'
                ? 'Cổng tự đăng ký hội viên trực tuyến hiện đang tạm đóng bởi Quản trị Hệ thống. Vui lòng đăng ký trực tiếp tại Quầy Lễ tân KINETIQ.'
                : 'Public online self-registration is currently paused by System Administration. Please register at KINETIQ Front Desk.'
            }
          />
        )}

        {errorMsg && <ErrorState message={errorMsg} />}

        <form onSubmit={handleRegister} className="space-y-3.5">
          <Input
            label={locale === 'vi' ? 'Họ và tên' : 'Full name'}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            disabled={!selfRegEnabled}
            required
          />
          <Input
            label={locale === 'vi' ? 'Số điện thoại' : 'Phone'}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            disabled={!selfRegEnabled}
            required
          />
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={!selfRegEnabled}
            required
          />
          <Input
            label={locale === 'vi' ? 'Mật khẩu' : 'Password'}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={!selfRegEnabled}
            required
          />
          <Button type="submit" variant="solar" className="w-full" disabled={!selfRegEnabled}>
            <UserPlus className="w-4 h-4" />
            <span>{locale === 'vi' ? 'Đăng ký & Vào Cổng Hội viên' : 'Register & Enter Portal'}</span>
          </Button>
        </form>

        <p className="text-xs text-[#686D76] text-center">
          <Link to="/login" className="text-[#17181C] font-semibold hover:underline">
            {locale === 'vi' ? 'Đã có tài khoản? Đăng nhập' : 'Already registered? Sign in'}
          </Link>
        </p>
      </Surface>
    </div>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const locale = useLocale();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  return (
    <div className="min-h-[75vh] bg-[#F7F8FA] flex items-center justify-center px-4 py-12">
      <Surface className="w-full max-w-md p-6 sm:p-8 space-y-5">
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? 'Khôi phục mật khẩu' : 'Password Recovery'}
        </h1>
        {sent ? (
          <div className="space-y-4">
            <p className="text-sm text-[#686D76]">
              {locale === 'vi'
                ? `Yêu cầu đặt lại mật khẩu cho ${email} đã được tiếp nhận. Vui lòng kiểm tra hộp thư hoặc liên hệ Quầy Lễ tân / Quản trị hệ thống để được cấp lại mật khẩu.`
                : `Your password recovery request for ${email} has been received. Please check your inbox or contact KINETIQ Front Desk / System Administration for immediate assistance.`}
            </p>
            <Link to="/login" className="text-sm font-semibold text-[#17181C] underline">
              {locale === 'vi' ? 'Quay lại đăng nhập' : 'Return to login'}
            </Link>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSent(true);
            }}
            className="space-y-4"
          >
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Button type="submit" variant="carbon" className="w-full">
              {locale === 'vi' ? 'Gửi yêu cầu khôi phục' : 'Send recovery request'}
            </Button>
          </form>
        )}
      </Surface>
    </div>
  );
};

export const UnauthorizedPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const navigate = useNavigate();

  return (
    <div className="min-h-[75vh] bg-[#F7F8FA] flex items-center justify-center px-4 py-12">
      <Surface className="w-full max-w-md p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-[#FDECE9] text-[#B42318] flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="font-display font-bold text-xl text-[#17181C]">
          {locale === 'vi' ? 'Không đủ quyền truy cập (403)' : 'Access Restricted (403)'}
        </h1>
        <p className="text-xs text-[#686D76] leading-relaxed">
          {locale === 'vi'
            ? `Vai trò hiện tại (${account ? translateRole(account.role, locale) : 'Khách'}) chỉ được phép hoạt động trong cổng phân hệ tương ứng. Cổng dịch vụ KINETIQ đã chặn truy cập chéo khu vực.`
            : `Your active role (${account ? translateRole(account.role, locale) : 'Guest'}) is restricted to its authorized workspace portal.`}
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <Button
            variant="solar"
            onClick={() => navigate(account ? getHomeRouteForRole(account.role) : '/login')}
          >
            {locale === 'vi' ? 'Về đúng không gian vai trò' : 'Return to my workspace'}
          </Button>
          <Button variant="outline" onClick={() => navigate('/login')}>
            {locale === 'vi' ? 'Đổi tài khoản khác' : 'Switch Account'}
          </Button>
        </div>
      </Surface>
    </div>
  );
};
