import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Ban,
  CreditCard,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unlock,
} from 'lucide-react';
import {
  evaluateMemberIdentity,
  getTierRank,
  TIER_ORDER,
} from '../../domains/membership/tierDomain';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { formatDisplayDate, formatVnd } from '../../domains/shared/time';
import { MembershipTierCode, PaymentMethod } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { SelectField } from '../../shared/ui/Controls';
import {
  MembershipCardStatusBadge,
  MembershipTierBadge,
} from '../../shared/ui/MembershipIdentityBadges';
import {
  Button,
  Dialog,
  ErrorState,
  Input,
  Surface,
  useToastStore,
} from '../../shared/ui/Primitives';

interface MemberCardControlPanelProps {
  onCardUpdated?: (tierCode?: MembershipTierCode) => void;
}

export const MemberCardControlPanel: React.FC<MemberCardControlPanelProps> = ({
  onCardUpdated,
}) => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const member =
    account?.role === 'MEMBER' && account.memberId
      ? db.members.find((m) => m.id === account.memberId) ?? null
      : null;

  const identity = useMemo(
    () => (member ? evaluateMemberIdentity(db, member.id) : null),
    [db, member],
  );

  const currentCard = identity?.activeCard ?? null;
  const primaryCard = useMemo(
    () =>
      member
        ? (db.membershipCards ?? []).find((c) => c.memberId === member.id && c.status !== 'REPLACED') ??
          null
        : null,
    [db.membershipCards, member],
  );
  const displayCard = currentCard ?? primaryCard;
  const isSelfLocked = Boolean(
    displayCard?.status === 'SUSPENDED' &&
      displayCard.statusReason?.startsWith('MEMBER_SELF_LOCK:'),
  );
  const hasActiveContract = Boolean(
    identity && (identity.standing === 'ACTIVE' || identity.standing === 'EXPIRING_SOON') && identity.effectiveTier,
  );
  const selfServiceDisabled = db.governanceConfig?.featureFlags?.memberCardSelfService === false;

  // Action dialog state (LOCK / UNLOCK / REPLACE / CANCEL / ISSUE)
  const [actionMode, setActionMode] = useState<'ISSUE' | 'LOCK' | 'UNLOCK' | 'REPLACE' | 'CANCEL' | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [actionErr, setActionErr] = useState<string | null>(null);

  // Upgrade Wizard Dialog state
  const currentRank = identity?.effectiveTier ? getTierRank(identity.effectiveTier.code) : 0;
  const higherTiers = TIER_ORDER.filter((code) => getTierRank(code) > currentRank);
  const defaultTargetTier: MembershipTierCode = higherTiers[0] ?? 'APEX';

  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [targetTierCode, setTargetTierCode] = useState<MembershipTierCode>(defaultTargetTier);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('ONLINE_DEMO_SUCCESS');
  const [upgradeErr, setUpgradeErr] = useState<string | null>(null);

  const upgradePreview = useMemo(() => {
    if (!member || !upgradeOpen) return null;
    try {
      return serviceGateway.previewTierUpgrade(account, {
        memberId: member.id,
        targetTierCode,
        targetPlanId: selectedPlanId || undefined,
      });
    } catch {
      return null;
    }
  }, [member, upgradeOpen, account, targetTierCode, selectedPlanId]);

  if (!member || !identity) return null;

  const submitCardAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionMode) return;
    setActionErr(null);
    try {
      const updated = serviceGateway.memberSelfManageCard(account, {
        action: actionMode,
        reason:
          actionReason.trim() ||
          (actionMode === 'ISSUE'
            ? 'Hội viên tự đăng ký mở thẻ điện tử'
            : actionMode === 'UNLOCK'
              ? 'Hội viên tự mở khóa thẻ'
              : ''),
      });
      soundEngine.play(actionMode === 'CANCEL' || actionMode === 'LOCK' ? 'ui.toggle' : 'action.success');
      pushToast({
        kind: 'success',
        title:
          actionMode === 'ISSUE'
            ? locale === 'vi'
              ? 'Đã đăng ký mở thẻ thành công'
              : 'Membership card opened'
            : actionMode === 'LOCK'
              ? locale === 'vi'
                ? 'Đã tạm khóa thẻ hội viên'
                : 'Membership card locked'
              : actionMode === 'UNLOCK'
                ? locale === 'vi'
                  ? 'Đã mở khóa thẻ hội viên'
                  : 'Membership card unlocked'
                : actionMode === 'REPLACE'
                  ? locale === 'vi'
                    ? 'Đã cấp lại thẻ mới'
                    : 'Replacement card issued'
                  : locale === 'vi'
                    ? 'Đã hủy thẻ hội viên'
                    : 'Membership card cancelled',
        detail: updated.cardNumber,
      });
      setActionMode(null);
      setActionReason('');
      onCardUpdated?.(updated.tierCode);
    } catch (err) {
      soundEngine.play('action.error');
      setActionErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const submitUpgrade = (e: React.FormEvent) => {
    e.preventDefault();
    const targetPlan = upgradePreview?.chosenPlan;
    if (!targetPlan) return;
    setUpgradeErr(null);
    try {
      const res = serviceGateway.memberUpgradeTier(account, {
        targetPlanId: targetPlan.id,
        paymentMethod,
      });
      soundEngine.play('payment.success');
      pushToast({
        kind: 'success',
        title:
          locale === 'vi'
            ? `Nâng hạng thành công → ${res.identity.effectiveTier?.code ?? targetTierCode}`
            : `Upgraded successfully → ${res.identity.effectiveTier?.code ?? targetTierCode}`,
        detail: `${res.invoice.invoiceNumber} · ${formatVnd(res.invoice.amountVnd, locale)}`,
      });
      setUpgradeOpen(false);
      onCardUpdated?.(res.identity.effectiveTier?.code);
    } catch (err) {
      soundEngine.play('action.error');
      setUpgradeErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const actionMeta: Record<
    'ISSUE' | 'LOCK' | 'UNLOCK' | 'REPLACE' | 'CANCEL',
    { titleVi: string; titleEn: string; descVi: string; descEn: string; btnVi: string; btnEn: string; danger?: boolean }
  > = {
    ISSUE: {
      titleVi: 'Đăng ký mở thẻ hội viên',
      titleEn: 'Open Digital Membership Card',
      descVi: 'Phát hành ngay thẻ kim loại định danh gắn với hạng và hợp đồng hiệu lực hiện tại của bạn.',
      descEn: 'Issue your metallic digital identity card linked to your active contract and tier.',
      btnVi: 'Xác nhận mở thẻ',
      btnEn: 'Confirm Open Card',
    },
    LOCK: {
      titleVi: 'Tạm khóa thẻ hội viên',
      titleEn: 'Temporarily Lock Card',
      descVi: 'Dùng khi thất lạc thẻ vật lý hoặc muốn tạm ngưng quét thẻ. Bạn có thể tự mở khóa lại bất cứ lúc nào. Gói tập và số lượt vẫn giữ nguyên.',
      descEn: 'Use if misplaced. You can self-unlock later. Active memberships and credits remain intact.',
      btnVi: 'Tạm khóa ngay',
      btnEn: 'Lock Card',
    },
    UNLOCK: {
      titleVi: 'Mở khóa thẻ hội viên',
      titleEn: 'Unlock Membership Card',
      descVi: 'Khôi phục trạng thái hoạt động cho thẻ bạn đã tự tạm khóa trước đó.',
      descEn: 'Restore active status for your self-locked card.',
      btnVi: 'Mở khóa thẻ',
      btnEn: 'Unlock Card',
    },
    REPLACE: {
      titleVi: 'Cấp lại thẻ định danh mới',
      titleEn: 'Replace Membership Card',
      descVi: 'Vô hiệu hóa số serial thẻ cũ và phát hành ngay số serial mới theo hạng hiện tại của bạn.',
      descEn: 'Retire the previous card serial and issue a brand-new serial under your current tier.',
      btnVi: 'Xác nhận cấp lại',
      btnEn: 'Issue Replacement',
    },
    CANCEL: {
      titleVi: 'Hủy thẻ hội viên hiện tại',
      titleEn: 'Cancel Membership Card',
      descVi: 'Thu hồi vĩnh viễn số serial thẻ này. Hợp đồng gói tập đã thanh toán và số lượt còn lại vẫn được bảo toàn; bạn có thể đăng ký mở thẻ mới sau.',
      descEn: 'Permanently cancel this card serial. Your paid plans and remaining credits remain untouched.',
      btnVi: 'Xác nhận hủy thẻ',
      btnEn: 'Confirm Cancellation',
      danger: true,
    },
  };

  return (
    <Surface className="p-5 sm:p-6 space-y-4 border-[#17181C]/12 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#9A6700]" />
            <h3 className="font-display font-bold text-base sm:text-lg text-[#17181C]">
              {locale === 'vi'
                ? 'Quản lý Thẻ Hội viên (Tự phục vụ)'
                : 'Self-Service Membership Card Center'}
            </h3>
          </div>
          <p className="text-xs text-[#565B64]">
            {locale === 'vi'
              ? 'Đăng ký mở thẻ, nâng hạng lên bậc cao hơn, tạm khóa bảo vệ, cấp lại serial mới hoặc hủy thẻ an toàn.'
              : 'Open your card, upgrade tier standing, lock/unlock, replace serial, or safely cancel anytime.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {identity.effectiveTier && (
            <MembershipTierBadge tierCode={identity.effectiveTier.code} locale={locale} />
          )}
          {displayCard ? (
            <MembershipCardStatusBadge status={displayCard.status} locale={locale} />
          ) : (
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F0F1F3] text-[#565B64]">
              {locale === 'vi' ? 'Chưa phát hành thẻ' : 'No Card Issued'}
            </span>
          )}
        </div>
      </div>

      {/* Current Card Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-[12px] bg-[#F8F7F4] border border-[#E5E3DD] text-xs">
        <div>
          <p className="text-[#565B64]">{locale === 'vi' ? 'Số serial thẻ hiện hành' : 'Active Card Serial'}</p>
          <p className="font-mono-tabular font-bold text-sm text-[#17181C] mt-0.5">
            {displayCard?.cardNumber ?? '—'}
          </p>
        </div>
        <div>
          <p className="text-[#565B64]">{locale === 'vi' ? 'Hiệu lực thẻ' : 'Card Validity'}</p>
          <p className="font-mono-tabular font-bold text-sm text-[#17181C] mt-0.5">
            {displayCard?.validUntil ? formatDisplayDate(displayCard.validUntil, locale) : '—'}
          </p>
        </div>
        <div>
          <p className="text-[#565B64]">{locale === 'vi' ? 'Đặc quyền nâng/gia hạn' : 'Tier Privilege'}</p>
          <p className="font-mono-tabular font-bold text-sm text-[#15803D] mt-0.5">
            {identity.addonDiscountPercent > 0
              ? locale === 'vi'
                ? `Giảm ${identity.addonDiscountPercent}% · Đặt trước ${identity.bookingAdvanceDays} ngày`
                : `${identity.addonDiscountPercent}% Off · ${identity.bookingAdvanceDays}d Window`
              : locale === 'vi'
                ? `Đặt trước ${identity.bookingAdvanceDays} ngày`
                : `${identity.bookingAdvanceDays}d Window`}
          </p>
        </div>
      </div>

      {selfServiceDisabled && (
        <div className="p-3 rounded-[10px] bg-[#FFF7D6] border border-[#F5B700]/40 text-xs text-[#92400E]">
          {locale === 'vi'
            ? 'Tính năng tự thao tác thẻ đang được Quản trị Hệ thống tạm bảo trì. Vui lòng liên hệ quầy Lễ tân khi cần hỗ trợ.'
            : 'Self-service card controls are temporarily paused by system governance.'}
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2.5">
        {!displayCard || displayCard.status === 'REVOKED' || displayCard.status === 'EXPIRED' ? (
          hasActiveContract ? (
            <Button
              variant="solar"
              size="sm"
              disabled={selfServiceDisabled}
              onClick={() => {
                setActionErr(null);
                setActionReason('');
                setActionMode('ISSUE');
              }}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>{locale === 'vi' ? 'Đăng ký mở thẻ ngay' : 'Open Card Now'}</span>
            </Button>
          ) : (
            <Button
              variant="solar"
              size="sm"
              onClick={() => {
                setTargetTierCode('CORE');
                setSelectedPlanId('');
                setUpgradeErr(null);
                setUpgradeOpen(true);
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{locale === 'vi' ? 'Đăng ký gói & Mở thẻ' : 'Enroll & Open Card'}</span>
            </Button>
          )
        ) : null}

        {higherTiers.length > 0 && (
          <Button
            variant="carbon"
            size="sm"
            onClick={() => {
              setTargetTierCode(higherTiers[0]);
              setSelectedPlanId('');
              setUpgradeErr(null);
              setUpgradeOpen(true);
            }}
          >
            <ArrowUpRight className="w-3.5 h-3.5 text-[#FFD43B]" />
            <span>
              {currentRank === 0
                ? locale === 'vi'
                  ? 'Chọn hạng & Mở thẻ'
                  : 'Choose Tier & Activate'
                : locale === 'vi'
                  ? `Nâng hạng thẻ (→ ${higherTiers.join(' / ')})`
                  : `Upgrade Tier (→ ${higherTiers.join(' / ')})`}
            </span>
          </Button>
        )}

        {displayCard?.status === 'ACTIVE' && (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={selfServiceDisabled}
              onClick={() => {
                setActionErr(null);
                setActionReason('');
                setActionMode('LOCK');
              }}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{locale === 'vi' ? 'Tạm khóa thẻ' : 'Lock Card'}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={selfServiceDisabled}
              onClick={() => {
                setActionErr(null);
                setActionReason('');
                setActionMode('REPLACE');
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{locale === 'vi' ? 'Cấp lại thẻ mới' : 'Replace Card'}</span>
            </Button>
          </>
        )}

        {isSelfLocked && (
          <Button
            variant="solar"
            size="sm"
            disabled={selfServiceDisabled}
            onClick={() => {
              setActionErr(null);
              setActionReason('');
              setActionMode('UNLOCK');
            }}
          >
            <Unlock className="w-3.5 h-3.5" />
            <span>{locale === 'vi' ? 'Mở khóa thẻ' : 'Unlock Card'}</span>
          </Button>
        )}

        {displayCard && (displayCard.status === 'ACTIVE' || displayCard.status === 'SUSPENDED') && (
          <Button
            variant="danger"
            size="sm"
            disabled={selfServiceDisabled}
            onClick={() => {
              setActionErr(null);
              setActionReason('');
              setActionMode('CANCEL');
            }}
          >
            <Ban className="w-3.5 h-3.5" />
            <span>{locale === 'vi' ? 'Hủy thẻ' : 'Cancel Card'}</span>
          </Button>
        )}
      </div>

      {/* Card Lifecycle Action Dialog */}
      <Dialog
        open={Boolean(actionMode)}
        onClose={() => setActionMode(null)}
        title={actionMode ? (locale === 'vi' ? actionMeta[actionMode].titleVi : actionMeta[actionMode].titleEn) : ''}
        subtitle={displayCard?.cardNumber}
      >
        {actionMode && (
          <form onSubmit={submitCardAction} className="space-y-4 text-xs">
            <p className="text-[#494D56] leading-relaxed">
              {locale === 'vi' ? actionMeta[actionMode].descVi : actionMeta[actionMode].descEn}
            </p>
            {actionErr && <ErrorState message={actionErr} />}
            <Input
              label={
                locale === 'vi'
                  ? actionMode === 'ISSUE' || actionMode === 'UNLOCK'
                    ? 'Ghi chú (tùy chọn)'
                    : 'Lý do thực hiện (bắt buộc)'
                  : actionMode === 'ISSUE' || actionMode === 'UNLOCK'
                    ? 'Note (optional)'
                    : 'Reason (required)'
              }
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder={
                actionMode === 'LOCK'
                  ? 'Ví dụ: Để quên ví ở phòng tập'
                  : actionMode === 'CANCEL'
                    ? 'Ví dụ: Không còn nhu cầu sử dụng thẻ hiện tại'
                    : actionMode === 'REPLACE'
                      ? 'Ví dụ: Thẻ vật lý bị trầy xước'
                      : 'Ghi chú xác nhận...'
              }
              required={actionMode === 'LOCK' || actionMode === 'CANCEL' || actionMode === 'REPLACE'}
            />
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setActionMode(null)}>
                {locale === 'vi' ? 'Đóng' : 'Close'}
              </Button>
              <Button
                type="submit"
                variant={actionMeta[actionMode].danger ? 'danger' : 'solar'}
              >
                {locale === 'vi' ? actionMeta[actionMode].btnVi : actionMeta[actionMode].btnEn}
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Tier Upgrade & Registration Wizard Dialog */}
      <Dialog
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        title={
          currentRank === 0
            ? locale === 'vi'
              ? 'Đăng ký Hạng & Mở Thẻ Hội viên'
              : 'Select Tier & Activate Card'
            : locale === 'vi'
              ? 'Nâng hạng Thẻ Hội viên KINETIQ'
              : 'Upgrade Membership Tier'
        }
        subtitle={
          locale === 'vi'
            ? `Hạng hiện tại: ${identity.effectiveTier?.code ?? 'Chưa có'} → Hạng mục tiêu: ${targetTierCode}`
            : `Current: ${identity.effectiveTier?.code ?? 'None'} → Target: ${targetTierCode}`
        }
      >
        <form onSubmit={submitUpgrade} className="space-y-4 text-xs">
          {upgradeErr && <ErrorState message={upgradeErr} />}

          {/* Target Tier Picker */}
          <div className="space-y-1.5">
            <p className="font-semibold text-[#17181C]">
              {locale === 'vi' ? '1. Chọn hạng thẻ mục tiêu' : '1. Choose target tier'}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(higherTiers.length > 0 ? higherTiers : TIER_ORDER).map((code) => {
                const active = targetTierCode === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setTargetTierCode(code);
                      setSelectedPlanId('');
                    }}
                    className={`p-2.5 rounded-[10px] border text-center font-bold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#17181C] text-[#FFD43B] border-[#17181C]'
                        : 'bg-[#F8F7F4] text-[#17181C] border-[#E5E3DD] hover:border-[#17181C]'
                    }`}
                  >
                    {code}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Privilege Comparison Delta */}
          {upgradePreview && (
            <div className="grid grid-cols-3 gap-2.5 p-3.5 rounded-[12px] bg-[#F8F7F4] border border-[#E5E3DD]">
              <div>
                <p className="text-[#565B64]">{locale === 'vi' ? 'Đặt lịch trước' : 'Advance Window'}</p>
                <p className="font-mono-tabular font-bold text-sm text-[#17181C] mt-0.5">
                  {upgradePreview.targetPolicy.bookingAdvanceDays} {locale === 'vi' ? 'ngày' : 'd'}
                  {upgradePreview.deltas.bookingAdvanceDays > 0 && (
                    <span className="text-[#15803D] text-[11px] ml-1">
                      (+{upgradePreview.deltas.bookingAdvanceDays})
                    </span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[#565B64]">{locale === 'vi' ? 'Ưu đãi gia hạn' : 'Renewal Priv.'}</p>
                <p className="font-mono-tabular font-bold text-sm text-[#17181C] mt-0.5">
                  {upgradePreview.targetPolicy.addonDiscountPercent}%
                  {upgradePreview.deltas.addonDiscountPercent > 0 && (
                    <span className="text-[#15803D] text-[11px] ml-1">
                      (+{upgradePreview.deltas.addonDiscountPercent}%)
                    </span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[#565B64]">{locale === 'vi' ? 'Vé khách mời' : 'Guest Passes'}</p>
                <p className="font-mono-tabular font-bold text-sm text-[#17181C] mt-0.5">
                  {upgradePreview.targetPolicy.monthlyGuestPassAllowance}
                  {locale === 'vi' ? ' vé/tháng' : '/mo'}
                  {upgradePreview.deltas.monthlyGuestPassAllowance > 0 && (
                    <span className="text-[#15803D] text-[11px] ml-1">
                      (+{upgradePreview.deltas.monthlyGuestPassAllowance})
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Qualifying Plan Selection */}
          {upgradePreview && upgradePreview.qualifyingPlans.length > 0 && (
            <SelectField
              label={locale === 'vi' ? '2. Chọn gói kích hoạt hạng mới' : '2. Select qualifying plan'}
              value={upgradePreview.chosenPlan?.id ?? ''}
              onChange={setSelectedPlanId}
              options={upgradePreview.qualifyingPlans.map((p) => {
                const pv = p.versions.find((v) => v.id === p.currentVersionId) ?? p.versions[0];
                return {
                  value: p.id,
                  label: `${locale === 'vi' ? p.nameVi : p.nameEn} — ${formatVnd(pv.priceVnd, locale)} (${pv.durationDays} ${locale === 'vi' ? 'ngày' : 'days'})`,
                };
              })}
            />
          )}

          {/* Payment Channel (Online / VietQR only for self-service settlement) */}
          <SelectField
            label={locale === 'vi' ? '3. Phương thức thanh toán trực tuyến' : '3. Online payment method'}
            value={paymentMethod === 'CASH' ? 'ONLINE_DEMO_SUCCESS' : paymentMethod}
            onChange={(v) => setPaymentMethod(v as PaymentMethod)}
            options={[
              { value: 'ONLINE_DEMO_SUCCESS', label: locale === 'vi' ? 'Cổng VNPAY / Thẻ Quốc tế 3DS' : 'VNPAY / Card 3DS Gateway' },
              { value: 'BANK_TRANSFER', label: locale === 'vi' ? 'Chuyển khoản nhanh VietQR 24/7' : 'VietQR 24/7 Bank Transfer' },
            ]}
          />

          {/* Pricing Summary */}
          {upgradePreview?.pricing && (
            <div className="p-4 rounded-[12px] bg-[#17181C] text-white space-y-1.5">
              <div className="flex items-center justify-between text-[#C8CDD6]">
                <span>{locale === 'vi' ? 'Giá niêm yết gói' : 'Base plan price'}</span>
                <span className="font-mono-tabular">{formatVnd(upgradePreview.pricing.originalAmountVnd, locale)}</span>
              </div>
              {upgradePreview.pricing.discountAmountVnd > 0 && (
                <div className="flex items-center justify-between text-[#FFD43B]">
                  <span>
                    {locale === 'vi' ? 'Đặc quyền chiết khấu hạng hiện tại' : 'Current tier discount'}
                  </span>
                  <span className="font-mono-tabular">
                    -{formatVnd(upgradePreview.pricing.discountAmountVnd, locale)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-white/15 font-bold text-sm">
                <span>{locale === 'vi' ? 'Tổng thanh toán nâng hạng' : 'Total payable'}</span>
                <span className="font-mono-tabular text-[#FFD43B]">
                  {formatVnd(upgradePreview.pricing.finalAmountVnd, locale)}
                </span>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#565B64]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#15803D]" />
              {locale === 'vi' ? 'Thẻ kim loại 3D được nâng cấp tự động ngay sau khi thanh toán.' : '3D metallic card upgrades instantly after settlement.'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <Button type="button" variant="outline" onClick={() => setUpgradeOpen(false)}>
                {locale === 'vi' ? 'Hủy' : 'Cancel'}
              </Button>
              <Button type="submit" variant="solar" disabled={!upgradePreview?.chosenPlan}>
                {locale === 'vi' ? 'Xác nhận nâng hạng' : 'Confirm Upgrade'}
              </Button>
            </div>
          </div>
        </form>
      </Dialog>
    </Surface>
  );
};
