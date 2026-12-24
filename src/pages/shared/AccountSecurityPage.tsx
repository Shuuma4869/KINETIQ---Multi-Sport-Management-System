import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  User,
} from 'lucide-react';
import { validatePasswordAgainstPolicy } from '../../application/identity/identityHandlers';
import { ROLE_CAPABILITIES } from '../../domains/identity/rbac';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { formatDisplayDateTime } from '../../domains/shared/time';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { formatCapability } from '../../shared/i18n/displayFormatters';
import { translateRole } from '../../shared/i18n/translations';
import { PageHeader } from '../../shared/ui/Controls';
import {
  Button,
  ErrorState,
  Input,
  StatusBadge,
  Surface,
  useToastStore,
} from '../../shared/ui/Primitives';

export const AccountSecurityPage: React.FC<{ extraFooter?: React.ReactNode }> = ({
  extraFooter,
}) => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const member = account?.memberId ? db.members.find((m) => m.id === account.memberId) : undefined;
  const staff = account?.staffId ? db.staff.find((s) => s.id === account.staffId) : undefined;
  const trainer = account?.trainerId ? db.trainers.find((t) => t.id === account.trainerId) : undefined;

  const [displayName, setDisplayName] = useState(account?.displayName ?? '');
  const [phone, setPhone] = useState(member?.phone ?? staff?.phone ?? trainer?.phone ?? '');
  const [address, setAddress] = useState(member?.address ?? '');
  const [emergencyContact, setEmergencyContact] = useState(member?.emergencyContact ?? '');
  const [bioVi, setBioVi] = useState(trainer?.bioVi ?? '');
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const pwPolicyEval = useMemo(
    () => validatePasswordAgainstPolicy(newPassword, db.governanceConfig),
    [newPassword, db.governanceConfig],
  );

  const myCapabilities = account ? ROLE_CAPABILITIES[account.role] ?? [] : [];
  const mySecurityEvents = useMemo(
    () =>
      (db.securityEvents ?? [])
        .filter((ev) => ev.actorId === account?.id || ev.actorEmail === account?.email)
        .slice(0, 8),
    [db.securityEvents, account],
  );

  if (!account) {
    return (
      <ErrorState
        message={locale === 'vi' ? 'Vui lòng đăng nhập để quản lý hồ sơ tài khoản.' : 'Please sign in first.'}
      />
    );
  }

  const initials = account.displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErr(null);
    try {
      serviceGateway.updateOwnProfile(account, {
        displayName,
        phone,
        address: member ? address : undefined,
        emergencyContact: member ? emergencyContact : undefined,
        bioVi: trainer ? bioVi : undefined,
      });
      soundEngine.play('action.success');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã cập nhật hồ sơ cá nhân' : 'Profile updated successfully',
      });
    } catch (err) {
      soundEngine.play('action.error');
      setProfileErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr(null);
    try {
      serviceGateway.changeOwnPassword(account, {
        currentPassword,
        newPassword,
        confirmPassword,
      });
      soundEngine.play('action.success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đổi mật khẩu thành công' : 'Password updated successfully',
        detail:
          locale === 'vi'
            ? 'Mật khẩu mới sẽ được áp dụng ngay ở lần đăng nhập kế tiếp.'
            : 'Use your new password on your next sign-in.',
      });
    } catch (err) {
      soundEngine.play('action.error');
      setPwErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const linkedCode = member?.memberCode ?? staff?.id ?? trainer?.avatarCode ?? account.id;
  const subDept = staff
    ? locale === 'vi'
      ? staff.departmentVi
      : staff.departmentEn
    : member
      ? locale === 'vi'
        ? 'Hội viên KINETIQ'
        : 'KINETIQ Member'
      : '';

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'TÀI KHOẢN & BẢO MẬT' : 'ACCOUNT & SECURITY'}
        title={locale === 'vi' ? 'Hồ sơ Cá nhân & Đổi Mật khẩu' : 'Profile & Password Management'}
        subtitle={
          locale === 'vi'
            ? 'Quản lý thông tin định danh, mật khẩu đăng nhập và theo dõi nhật ký bảo mật tài khoản của bạn.'
            : 'Manage your identity details, login password, role permissions, and personal security history.'
        }
      />

      {/* Identity Overview Banner */}
      <Surface className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-[#17181C] text-[#FFD43B] font-display font-black text-xl flex items-center justify-center shrink-0">
            {initials || 'KQ'}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display font-extrabold text-xl text-[#17181C] truncate">
                {account.displayName}
              </h2>
              <StatusBadge status={account.status} locale={locale} />
            </div>
            <p className="text-xs text-[#565B64] font-mono-tabular truncate">
              {account.email} · {linkedCode}
            </p>
            <p className="text-xs font-semibold text-[#17181C]">
              {translateRole(account.role, locale)}
              {subDept ? ` · ${subDept}` : ''}
            </p>
          </div>
        </div>
        <div className="text-right text-xs text-[#565B64] space-y-0.5">
          <p>
            {locale === 'vi' ? 'Đổi mật khẩu gần nhất:' : 'Password updated:'}{' '}
            <span className="font-mono-tabular font-semibold text-[#17181C]">
              {account.passwordUpdatedAt
                ? formatDisplayDateTime(account.passwordUpdatedAt, locale)
                : locale === 'vi'
                  ? 'Mặc định hệ thống'
                  : 'Initial default'}
            </span>
          </p>
          {account.lastLoginAt && (
            <p>
              {locale === 'vi' ? 'Đăng nhập gần nhất:' : 'Last login:'}{' '}
              <span className="font-mono-tabular font-semibold text-[#17181C]">
                {formatDisplayDateTime(account.lastLoginAt, locale)}
              </span>
            </p>
          )}
        </div>
      </Surface>

      {/* Main 2-Column Management Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Column 1: Personal Profile Form */}
        <Surface className="lg:col-span-6 p-6 space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-[#E9EAEE]">
            <User className="w-4 h-4 text-[#17181C]" />
            <h3 className="font-display font-bold text-base text-[#17181C]">
              {locale === 'vi' ? 'Thông tin Hồ sơ Cá nhân' : 'Personal Profile Details'}
            </h3>
          </div>
          {profileErr && <ErrorState message={profileErr} />}
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <Input
              label={locale === 'vi' ? 'Họ và tên hiển thị' : 'Full display name'}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
            <Input
              label="Email (tài khoản đăng nhập)"
              value={account.email}
              disabled
            />
            <Input
              label={locale === 'vi' ? 'Số điện thoại liên hệ' : 'Phone number'}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            {member && (
              <>
                <Input
                  label={locale === 'vi' ? 'Địa chỉ liên hệ' : 'Address'}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
                <Input
                  label={locale === 'vi' ? 'Số liên hệ khẩn cấp' : 'Emergency contact'}
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                />
              </>
            )}
            {trainer && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#17181C]">
                  {locale === 'vi' ? 'Giới thiệu chuyên môn (Tiếng Việt)' : 'Coaching bio (Vietnamese)'}
                </label>
                <textarea
                  rows={3}
                  value={bioVi}
                  onChange={(e) => setBioVi(e.target.value)}
                  className="w-full rounded-[10px] border border-[#D8DBE2] bg-white px-3 py-2 text-xs text-[#17181C] focus:border-[#17181C] focus:outline-none"
                />
              </div>
            )}
            <Button type="submit" variant="solar" className="w-full sm:w-auto">
              <CheckCircle2 className="w-4 h-4" />
              <span>{locale === 'vi' ? 'Lưu thông tin hồ sơ' : 'Save profile changes'}</span>
            </Button>
          </form>
        </Surface>

        {/* Column 2: Change Password Form */}
        <Surface className="lg:col-span-6 p-6 space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-[#E9EAEE]">
            <KeyRound className="w-4 h-4 text-[#9A6700]" />
            <h3 className="font-display font-bold text-base text-[#17181C]">
              {locale === 'vi' ? 'Đổi Mật khẩu Đăng nhập' : 'Change Login Password'}
            </h3>
          </div>
          {pwErr && <ErrorState message={pwErr} />}
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="relative">
              <Input
                label={locale === 'vi' ? 'Mật khẩu hiện tại' : 'Current password'}
                type={showCurrent ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
              <button
                type="button"
                aria-label="Toggle current password visibility"
                onClick={() => setShowCurrent((v) => !v)}
                className="absolute right-3 top-8 text-[#686D76] hover:text-[#17181C] cursor-pointer"
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <div className="relative">
              <Input
                label={locale === 'vi' ? 'Mật khẩu mới' : 'New password'}
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <button
                type="button"
                aria-label="Toggle new password visibility"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-3 top-8 text-[#686D76] hover:text-[#17181C] cursor-pointer"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {/* Live Policy Checklist */}
            <div className="p-3.5 rounded-[12px] bg-[#F8F7F4] border border-[#E5E3DD] space-y-1.5 text-xs">
              <p className="font-semibold text-[#17181C]">
                {locale === 'vi' ? 'Tiêu chuẩn bảo mật mật khẩu:' : 'Password requirements:'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {pwPolicyEval.checks.map((c) => (
                  <p
                    key={c.key}
                    className={`flex items-center gap-1.5 ${
                      newPassword.length === 0
                        ? 'text-[#686D76]'
                        : c.ok
                          ? 'text-[#15803D] font-semibold'
                          : 'text-[#B42318]'
                    }`}
                  >
                    <span>{newPassword.length === 0 ? '○' : c.ok ? '✓' : '×'}</span>
                    <span>{locale === 'vi' ? c.labelVi : c.labelEn}</span>
                  </p>
                ))}
              </div>
            </div>

            <Input
              label={locale === 'vi' ? 'Xác nhận mật khẩu mới' : 'Confirm new password'}
              type={showNew ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />

            <Button
              type="submit"
              variant="carbon"
              className="w-full sm:w-auto"
              disabled={!currentPassword || !pwPolicyEval.valid || newPassword !== confirmPassword}
            >
              <Lock className="w-4 h-4 text-[#FFD43B]" />
              <span>{locale === 'vi' ? 'Cập nhật mật khẩu mới' : 'Update password'}</span>
            </Button>
          </form>
        </Surface>
      </div>

      {/* Role Capabilities & Security Events */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Surface className="lg:col-span-6 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#17181C]" />
            <h3 className="font-display font-bold text-sm text-[#17181C]">
              {locale === 'vi'
                ? `Quyền hạn được cấp (${myCapabilities.length})`
                : `Assigned Role Permissions (${myCapabilities.length})`}
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {myCapabilities.map((cap) => (
              <span
                key={cap}
                className="px-2.5 py-1 rounded-full bg-[#F2F1ED] border border-[#E5E3DD] text-[11px] font-medium text-[#17181C]"
              >
                {formatCapability(cap, locale)}
              </span>
            ))}
          </div>
        </Surface>

        <Surface className="lg:col-span-6 p-5 space-y-3">
          <h3 className="font-display font-bold text-sm text-[#17181C]">
            {locale === 'vi' ? 'Nhật ký Bảo mật Gần đây' : 'Recent Account Security Log'}
          </h3>
          {mySecurityEvents.length === 0 ? (
            <p className="text-xs text-[#686D76]">
              {locale === 'vi'
                ? 'Chưa có sự kiện bảo mật mới nào được ghi nhận cho tài khoản này.'
                : 'No security events logged yet for this account.'}
            </p>
          ) : (
            <div className="divide-y divide-[#E9EAEE] text-xs">
              {mySecurityEvents.map((ev) => (
                <div key={ev.id} className="py-2 flex items-start justify-between gap-3">
                  <span className="text-[#17181C]">{ev.summaryVi}</span>
                  <span className="font-mono-tabular text-[11px] text-[#686D76] shrink-0">
                    {formatDisplayDateTime(ev.createdAt, locale)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {extraFooter}
    </div>
  );
};
