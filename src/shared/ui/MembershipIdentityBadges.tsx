import React from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  PauseCircle,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { EvaluatedMemberIdentity } from '../../domains/membership/tierDomain';
import { formatDisplayDate } from '../../domains/shared/time';
import {
  Locale,
  MembershipCardStatus,
  MembershipStanding,
  MembershipTierCode,
} from '../../domains/shared/types';

export const MembershipTierBadge: React.FC<{
  tierCode?: MembershipTierCode | null;
  locale: Locale;
  size?: 'sm' | 'md';
}> = ({ tierCode, locale, size = 'sm' }) => {
  if (!tierCode) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md border border-[#D5D8E0] bg-[#F4F5F8] text-[#686D76] font-mono-tabular font-semibold ${
          size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]'
        }`}
      >
        <span>{locale === 'vi' ? 'CHƯA PHÂN HẠNG' : 'UNTIERED'}</span>
      </span>
    );
  }

  const styles: Record<MembershipTierCode, { cls: string; dot: string; label: string }> = {
    CORE: {
      cls: 'bg-[#EEF1F5] text-[#25272C] border-[#C9CFD9]',
      dot: 'bg-[#7A828F]',
      label: 'CORE · PLATINUM',
    },
    PRO: {
      cls: 'bg-[#DFE5EE] text-[#17181C] border-[#9AA3B2]',
      dot: 'bg-[#3C4452]',
      label: 'PRO · PLATINUM',
    },
    ELITE: {
      cls: 'bg-[#1A1C22] text-[#E6C57B] border-[#C6A15B]/55',
      dot: 'bg-[#C6A15B]',
      label: 'ELITE · BLACK GOLD',
    },
    APEX: {
      cls: 'bg-[#0C0D10] text-[#F3D999] border-[#E2BE75]/75 shadow-2xs',
      dot: 'bg-[#F1D79C]',
      label: 'APEX · PRESTIGE',
    },
  };

  const st = styles[tierCode];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-mono-tabular font-bold tracking-wide whitespace-nowrap ${st.cls} ${
        size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[10.5px]'
      }`}
    >
      {tierCode === 'APEX' ? (
        <Sparkles className="w-3 h-3 text-[#F1D79C] shrink-0" />
      ) : (
        <Award className="w-3 h-3 shrink-0 opacity-85" />
      )}
      <span>{st.label}</span>
    </span>
  );
};

export const MembershipStandingBadge: React.FC<{
  standing: MembershipStanding;
  daysRemaining?: number | null;
  locale: Locale;
}> = ({ standing, daysRemaining, locale }) => {
  const map: Record<
    MembershipStanding,
    { vi: string; en: string; cls: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    REGISTERED: {
      vi: 'Chưa kích hoạt gói',
      en: 'Registered · No Active Plan',
      cls: 'bg-[#F0F1F4] text-[#494D56] border-[#D5D8E0]',
      Icon: UserCheck,
    },
    ACTIVE: {
      vi: 'Đang hoạt động',
      en: 'Active Standing',
      cls: 'bg-[#ECFDF3] text-[#15803D] border-[#15803D]/25',
      Icon: CheckCircle2,
    },
    EXPIRING_SOON: {
      vi: daysRemaining !== null && daysRemaining !== undefined ? `Sắp hết hạn (${daysRemaining} ngày)` : 'Sắp hết hạn',
      en: daysRemaining !== null && daysRemaining !== undefined ? `Expiring Soon (${daysRemaining}d)` : 'Expiring Soon',
      cls: 'bg-[#FFF7D6] text-[#9A6700] border-[#F5B700]/45',
      Icon: Clock,
    },
    FROZEN: {
      vi: 'Đang bảo lưu',
      en: 'Frozen',
      cls: 'bg-[#EEF4FF] text-[#1D4ED8] border-[#1D4ED8]/25',
      Icon: PauseCircle,
    },
    EXPIRED: {
      vi: 'Đã hết hạn',
      en: 'Expired',
      cls: 'bg-[#FDECE9] text-[#B42318] border-[#B42318]/25',
      Icon: AlertTriangle,
    },
    SUSPENDED: {
      vi: 'Tạm đình chỉ',
      en: 'Suspended',
      cls: 'bg-[#FEE4E2] text-[#912018] border-[#B42318]/40',
      Icon: ShieldAlert,
    },
    TERMINATED: {
      vi: 'Đã chấm dứt',
      en: 'Terminated',
      cls: 'bg-[#E9EAEE] text-[#494D56] border-[#C7CAD1]',
      Icon: Lock,
    },
  };

  const cfg = map[standing];
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cfg.cls}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{locale === 'vi' ? cfg.vi : cfg.en}</span>
    </span>
  );
};

export const MembershipCardStatusBadge: React.FC<{
  status?: MembershipCardStatus | null;
  locale: Locale;
}> = ({ status, locale }) => {
  if (!status) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#F0F1F3] text-[#686D76]">
        <CreditCard className="w-3 h-3" />
        <span>{locale === 'vi' ? 'Chưa cấp thẻ' : 'No Card Issued'}</span>
      </span>
    );
  }
  const labels: Record<MembershipCardStatus, { vi: string; en: string; cls: string }> = {
    PENDING_ISSUANCE: {
      vi: 'Chờ phát hành',
      en: 'Pending Issuance',
      cls: 'bg-[#FFF7D6] text-[#9A6700] border-[#F5B700]/35',
    },
    ACTIVE: {
      vi: 'Thẻ hiệu lực',
      en: 'Card Active',
      cls: 'bg-[#ECFDF3] text-[#15803D] border-[#15803D]/25',
    },
    SUSPENDED: {
      vi: 'Thẻ tạm khóa',
      en: 'Card Suspended',
      cls: 'bg-[#FEE4E2] text-[#B42318] border-[#B42318]/35',
    },
    EXPIRED: {
      vi: 'Thẻ hết hạn',
      en: 'Card Expired',
      cls: 'bg-[#F4F5F7] text-[#686D76] border-[#D5D8E0]',
    },
    REVOKED: {
      vi: 'Thẻ đã thu hồi',
      en: 'Card Revoked',
      cls: 'bg-[#FEE4E2] text-[#912018] border-[#B42318]/45',
    },
    REPLACED: {
      vi: 'Đã thay thế',
      en: 'Replaced',
      cls: 'bg-[#F0F1F3] text-[#686D76] border-[#D5D8E0]',
    },
  };
  const cfg = labels[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${cfg.cls}`}>
      <CreditCard className="w-3 h-3 shrink-0" />
      <span>{locale === 'vi' ? cfg.vi : cfg.en}</span>
    </span>
  );
};

export const MembershipStandingPanel: React.FC<{
  memberName: string;
  memberCode: string;
  joinedAt: string;
  identity: EvaluatedMemberIdentity;
  locale: Locale;
  onInspectCard?: () => void;
  compact?: boolean;
}> = ({ memberName, memberCode, joinedAt, identity, locale, onInspectCard, compact = false }) => {
  const isDarkCard =
    identity.effectiveTier?.code === 'ELITE' || identity.effectiveTier?.code === 'APEX';

  return (
    <div
      className={`rounded-[16px] border p-5 transition-colors ${
        isDarkCard
          ? 'bg-gradient-to-br from-[#15171D] via-[#1B1E25] to-[#111216] text-white border-[#C6A15B]/35'
          : 'bg-white text-[#17181C] border-[#E2E4E8]'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <MembershipTierBadge tierCode={identity.effectiveTier?.code} locale={locale} size="md" />
            <MembershipStandingBadge
              standing={identity.standing}
              daysRemaining={identity.daysRemaining}
              locale={locale}
            />
            <MembershipCardStatusBadge status={identity.activeCard?.status} locale={locale} />
          </div>
          <h3 className={`font-display font-extrabold ${compact ? 'text-lg' : 'text-xl'}`}>
            {memberName}{' '}
            <span className={`font-mono-tabular text-xs font-normal ${isDarkCard ? 'text-[#A8ADB8]' : 'text-[#686D76]'}`}>
              ({memberCode})
            </span>
          </h3>
        </div>

        {onInspectCard && (
          <button
            type="button"
            onClick={onInspectCard}
            className={`h-9 px-3.5 rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              isDarkCard
                ? 'bg-[#C6A15B] text-[#111216] hover:bg-[#D9B66E]'
                : 'bg-[#17181C] text-white hover:bg-[#25272C]'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>{locale === 'vi' ? 'Mở Card Studio 360°' : 'Open 360° Card Studio'}</span>
          </button>
        )}
      </div>

      <div className={`grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3.5 border-t text-xs ${isDarkCard ? 'border-white/10' : 'border-[#E9EAEE]'}`}>
        <div>
          <p className={isDarkCard ? 'text-[#9EA3AE]' : 'text-[#686D76]'}>
            {locale === 'vi' ? 'Số thẻ định danh' : 'Card Serial'}
          </p>
          <p className="font-mono-tabular font-bold mt-0.5 truncate">
            {identity.activeCard?.cardNumber ?? (locale === 'vi' ? 'Chưa phát hành' : 'Not issued')}
          </p>
        </div>
        <div>
          <p className={isDarkCard ? 'text-[#9EA3AE]' : 'text-[#686D76]'}>
            {locale === 'vi' ? 'Hiệu lực đến' : 'Valid Until'}
          </p>
          <p className="font-mono-tabular font-bold mt-0.5">
            {identity.validUntilIso
              ? `${formatDisplayDate(identity.validUntilIso, locale)}${
                  identity.daysRemaining !== null
                    ? locale === 'vi'
                      ? ` (${identity.daysRemaining} ngày)`
                      : ` (${identity.daysRemaining}d)`
                    : ''
                }`
              : formatDisplayDate(joinedAt, locale)}
          </p>
        </div>
        <div>
          <p className={isDarkCard ? 'text-[#9EA3AE]' : 'text-[#686D76]'}>
            {locale === 'vi' ? 'Đặc quyền đặt trước' : 'Advance Booking'}
          </p>
          <p className="font-mono-tabular font-bold mt-0.5">
            {identity.effectiveTier ? `${identity.bookingAdvanceDays} ${locale === 'vi' ? 'ngày' : 'days'}` : '—'}
          </p>
        </div>
        <div>
          <p className={isDarkCard ? 'text-[#9EA3AE]' : 'text-[#686D76]'}>
            {locale === 'vi' ? 'Chiết khấu / Vé khách mời' : 'Discount / Guest Passes'}
          </p>
          <p className="font-mono-tabular font-bold mt-0.5">
            {identity.effectiveTier
              ? `${identity.addonDiscountPercent}% · ${identity.guestPassesRemainingThisMonth}/${identity.monthlyGuestPassAllowance} ${locale === 'vi' ? 'vé' : 'passes'}`
              : locale === 'vi'
                ? 'Mua gói để kích hoạt'
                : 'Activate plan to unlock'}
          </p>
        </div>
      </div>
    </div>
  );
};
