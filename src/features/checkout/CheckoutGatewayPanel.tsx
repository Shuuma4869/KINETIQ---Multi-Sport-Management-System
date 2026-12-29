import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  Lock,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  evaluateMemberIdentity,
  evaluatePurchaseBenefitDiscount,
} from '../../domains/membership/tierDomain';
import { formatDisplayDateTime, formatVnd, getVnDateKey } from '../../domains/shared/time';
import {
  Invoice,
  Membership,
  MembershipPlan,
  PaymentMethod,
  PaymentTransaction,
} from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import {
  formatDeliveryModes,
  formatEntitlementModel,
  formatPaymentMethod,
} from '../../shared/i18n/displayFormatters';
import { SelectField } from '../../shared/ui/Controls';
import {
  MembershipStandingBadge,
  MembershipTierBadge,
} from '../../shared/ui/MembershipIdentityBadges';
import {
  buildCashReceiptHtml,
  openPrintableHtmlDocument,
} from '../../shared/utils/printDocuments';
import { Button, ErrorState, Input, StatusBadge, Surface, useToastStore } from '../../shared/ui/Primitives';

type GatewayTab = 'VIETQR' | 'CARD_VNPAY' | 'CASH_POS';

interface CheckoutGatewayPanelProps {
  memberId: string;
  initialPlanId?: string;
  initialOfferId?: string;
  startsAt?: string;
  posMode?: boolean;
  allowPlanSwitch?: boolean;
  onCompleted?: (res: { membership: Membership; invoice: Invoice; payment: PaymentTransaction }) => void;
  onDoneNavigate?: (membership: Membership) => void;
  onCancel?: () => void;
}

export const CheckoutGatewayPanel: React.FC<CheckoutGatewayPanelProps> = ({
  memberId,
  initialPlanId,
  initialOfferId,
  startsAt,
  posMode = false,
  allowPlanSwitch = true,
  onCompleted,
  onDoneNavigate,
  onCancel,
}) => {
  const locale = useLocale();
  const currentAccount = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const activePlans = useMemo(() => db.plans.filter((p) => p.isActive), [db.plans]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    initialPlanId && activePlans.some((p) => p.id === initialPlanId)
      ? initialPlanId
      : activePlans[2]?.id ?? activePlans[0]?.id ?? '',
  );

  const resolvedPlanId =
    selectedPlanId && activePlans.some((p) => p.id === selectedPlanId)
      ? selectedPlanId
      : initialPlanId && activePlans.some((p) => p.id === initialPlanId)
        ? initialPlanId
        : activePlans[0]?.id ?? '';

  const member = db.members.find((m) => m.id === memberId);
  const plan: MembershipPlan | undefined =
    activePlans.find((p) => p.id === resolvedPlanId) ?? activePlans[0];
  const pv = plan
    ? plan.versions.find((v) => v.id === plan.currentVersionId) ?? plan.versions[plan.versions.length - 1]
    : undefined;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [gatewayTab, setGatewayTab] = useState<GatewayTab>(posMode ? 'CASH_POS' : 'VIETQR');
  const selectionScopeKey = `${memberId}:${resolvedPlanId}:${initialOfferId ?? ''}`;
  const [benefitOverride, setBenefitOverride] = useState<{ key: string; value: string } | null>(null);

  // Stable attempt identity (AUD-21): NEVER generate Date.now() on retries of the same attempt!
  const [orderToken, setOrderToken] = useState(
    () => `KNTQ-PAY-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
  );
  const [attemptSeq, setAttemptSeq] = useState(1);
  const [secondsLeft, setSecondsLeft] = useState(600);
  const [processing, setProcessing] = useState(false);
  const processingLockRef = React.useRef(false);

  // Card / VNPAY state
  const [cardNumber, setCardNumber] = useState('4532 8910 2234 8819');
  const cardHolder = member?.fullName.toUpperCase() || 'HOANG GIA LINH';
  const [cardExpiry, setCardExpiry] = useState('08/29');
  const [cardCvv, setCardCvv] = useState('842');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('123456');

  const memberIdentity = useMemo(
    () => (member ? evaluateMemberIdentity(db, member.id) : null),
    [db, member],
  );

  // Auto-apply eligible tier privilege discount on member/plan change (pure derived default, zero cascading effects)
  const defaultBenefitSelection = initialOfferId
    ? `OFFER:${initialOfferId}`
    : memberIdentity && memberIdentity.addonDiscountPercent > 0
      ? 'TIER_RENEWAL'
      : 'NONE';
  const benefitSelection =
    benefitOverride && benefitOverride.key === selectionScopeKey
      ? benefitOverride.value
      : defaultBenefitSelection;
  const setBenefitSelection = (value: string) =>
    setBenefitOverride({ key: selectionScopeKey, value });

  const selectedOfferId = benefitSelection.startsWith('OFFER:')
    ? benefitSelection.slice('OFFER:'.length)
    : undefined;
  const applyTierRenewalPrivilege = benefitSelection === 'TIER_RENEWAL';

  const discountEval = useMemo(() => {
    if (!member || !plan || !pv) {
      return {
        eligible: false,
        explanationVi: '',
        explanationEn: '',
        originalAmountVnd: 0,
        discountAmountVnd: 0,
        finalAmountVnd: 0,
      };
    }
    return evaluatePurchaseBenefitDiscount(db, {
      memberId: member.id,
      planId: plan.id,
      basePriceVnd: pv.priceVnd,
      offerId: selectedOfferId,
      applyTierRenewalPrivilege,
    });
  }, [db, member, plan, pv, selectedOfferId, applyTierRenewalPrivilege]);

  const finalPayableVnd = discountEval.eligible ? discountEval.finalAmountVnd : (pv?.priceVnd ?? 0);

  // POS Cash state (auto-resets cleanly when member or plan changes)
  const [cashOverride, setCashOverride] = useState<{ key: string; value: number } | null>(null);
  const cashTendered =
    cashOverride && cashOverride.key === selectionScopeKey ? cashOverride.value : finalPayableVnd;
  const setCashTendered = (value: number) => setCashOverride({ key: selectionScopeKey, value });

  // Outcome state
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    membership: Membership;
    invoice: Invoice;
    payment: PaymentTransaction;
  } | null>(null);

  // Live 10-minute payment window countdown on Step 2
  useEffect(() => {
    if (step !== 2) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  // Deterministic pseudo-QR matrix SVG from orderToken
  const qrCells = useMemo(() => {
    const cells: boolean[] = [];
    let seed = 0;
    for (let i = 0; i < orderToken.length; i++) seed += orderToken.charCodeAt(i) * (i + 7);
    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        const inFinder =
          (r < 4 && c < 4) || (r < 4 && c >= 11) || (r >= 11 && c < 4);
        if (inFinder) {
          const border =
            r === 0 || r === 3 || r === 11 || r === 14 || c === 0 || c === 3 || c === 11 || c === 14;
          const center = (r === 1 || r === 2 || r === 12 || r === 13) && (c === 1 || c === 2 || c === 12 || c === 13);
          cells.push(border || center);
        } else {
          const v = ((r * 31 + c * 17 + seed) * 13) % 7;
          cells.push(v < 3);
        }
      }
    }
    return cells;
  }, [orderToken]);

  if (!member || !plan || !pv) {
    return (
      <ErrorState
        message={
          locale === 'vi'
            ? 'Không tìm thấy thông tin hội viên hoặc gói tập để thanh toán.'
            : 'Member or membership plan record not found.'
        }
      />
    );
  }

  const subtotalBeforeVat = Math.round(finalPayableVnd / 1.08);
  const vatAmount = finalPayableVnd - subtotalBeforeVat;
  const countdownText = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(
    secondsLeft % 60,
  ).padStart(2, '0')}`;

  const proceedToGateway = () => {
    if (!termsAccepted) return;
    setGatewayError(null);
    setSecondsLeft(600);
    setOrderToken(`KNTQ-PAY-${Math.random().toString(36).slice(2, 7).toUpperCase()}`);
    setAttemptSeq(1);
    soundEngine.play('checkout.open');
    setStep(2);
  };

  const resetPaymentAttempt = () => {
    setGatewayError(null);
    setOrderToken(`KNTQ-PAY-${Math.random().toString(36).slice(2, 7).toUpperCase()}`);
    setAttemptSeq((n) => n + 1);
    soundEngine.play('ui.toggle');
  };

  const executePayment = (method: PaymentMethod) => {
    if (processingLockRef.current) return;
    processingLockRef.current = true;
    setGatewayError(null);
    setProcessing(true);

    const stableAttemptKey = `${orderToken}_ATT_${attemptSeq}`;

    window.setTimeout(() => {
      try {
        const res = serviceGateway.purchaseMembership(currentAccount, {
          memberId: member.id,
          planId: plan.id,
          paymentMethod: method,
          startsAt,
          offerId: discountEval.eligible ? selectedOfferId : undefined,
          applyTierRenewalPrivilege: discountEval.eligible ? applyTierRenewalPrivilege : false,
          idempotencyKey: stableAttemptKey,
        });
        soundEngine.play('payment.success');
        setReceipt(res);
        setProcessing(false);
        processingLockRef.current = false;
        setStep(3);
        pushToast({
          kind: 'success',
          silent: true,
          title: locale === 'vi' ? 'Thanh toán & Kích hoạt thành công' : 'Payment & Activation Confirmed',
          detail: `${res.invoice.invoiceNumber} · ${formatVnd(res.payment.amountVnd)}`,
        });
        onCompleted?.(res);
      } catch (err) {
        soundEngine.play('payment.failed');
        setProcessing(false);
        processingLockRef.current = false;
        const msg = err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err);
        setGatewayError(msg);
        pushToast({
          kind: 'error',
          silent: true,
          title: locale === 'vi' ? 'Cổng thanh toán từ chối giao dịch' : 'Gateway Declined Transaction',
          detail: msg,
        });
      }
    }, 550);
  };

  const changeDue = Math.max(0, cashTendered - finalPayableVnd);

  return (
    <div className="space-y-5">
      {/* Stepper Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E2E4E8] rounded-[14px] p-4">
        <div className="flex items-center gap-2 sm:gap-4 text-xs">
          {[
            { num: 1, vi: '1. Kiểm tra đơn hàng', en: '1. Order Review' },
            { num: 2, vi: '2. Cổng thanh toán', en: '2. Payment Gateway' },
            { num: 3, vi: '3. Hóa đơn & Kích hoạt', en: '3. Receipt & Active' },
          ].map((item) => {
            const active = step === item.num;
            const done = step > item.num;
            return (
              <div
                key={item.num}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] font-medium ${
                  active
                    ? 'bg-[#17181C] text-white'
                    : done
                      ? 'bg-[#E8F5EB] text-[#15803D]'
                      : 'bg-[#F0F1F3] text-[#686D76]'
                }`}
              >
                {done && <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>{locale === 'vi' ? item.vi : item.en}</span>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs text-[#686D76]">
          <Lock className="w-3.5 h-3.5 text-[#15803D]" />
          <span className="font-mono-tabular">{orderToken}</span>
        </div>
      </div>

      {/* STEP 1: ORDER REVIEW & TERMS */}
      {step === 1 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Surface className="lg:col-span-7 p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E9EAEE] pb-4">
              <div>
                <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#686D76]">
                  {locale === 'vi' ? 'Đơn đăng ký gói hội viên' : 'Membership Checkout Order'}
                </p>
                <h2 className="font-display font-bold text-xl text-[#17181C] mt-1">
                  {locale === 'vi' ? plan.nameVi : plan.nameEn}
                </h2>
                <p className="text-xs text-[#686D76] mt-0.5">
                  {locale === 'vi' ? plan.summaryVi : plan.summaryEn}
                </p>
              </div>
              <span className="font-mono-tabular text-[11px] px-2.5 py-1 rounded-[8px] bg-[#F0F1F3] font-semibold">
                {plan.code} · v{pv.versionNumber}
              </span>
            </div>

            {allowPlanSwitch && (
              <SelectField
                label={locale === 'vi' ? 'Đổi gói muốn thanh toán' : 'Change selected plan'}
                value={plan.id}
                onChange={setSelectedPlanId}
                options={activePlans.map((p) => {
                  const v = p.versions.find((x) => x.id === p.currentVersionId) ?? p.versions[0];
                  return {
                    value: p.id,
                    label: `${locale === 'vi' ? p.nameVi : p.nameEn} — ${formatVnd(v.priceVnd)} (${v.durationDays} ${locale === 'vi' ? 'ngày' : 'days'})`,
                    badge: p.code,
                  };
                })}
              />
            )}

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#17181C]">
                {locale === 'vi'
                  ? `Quyền lợi khóa vĩnh viễn theo phiên bản v${pv.versionNumber}:`
                  : `Immutable Entitlements Locked on v${pv.versionNumber}:`}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {pv.entitlements.map((e) => (
                  <div
                    key={e.id}
                    className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E9EAEE] text-xs space-y-1"
                  >
                    <p className="font-semibold text-[#17181C]">
                      {locale === 'vi' ? e.labelVi : e.labelEn}
                    </p>
                    <p className="text-[11px] text-[#686D76]">
                      {formatEntitlementModel(e.model, locale)} · {formatDeliveryModes(e.deliveryModes, locale)}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-2 text-xs">
              <p className="font-semibold text-[#17181C]">
                {locale === 'vi' ? 'Chính sách áp dụng cho gói' : 'Bound Membership Policy'}
              </p>
              <ul className="space-y-1 text-[#686D76]">
                <li>
                  • {locale === 'vi' ? 'Thời hạn sử dụng:' : 'Validity duration:'}{' '}
                  <strong className="text-[#17181C] font-mono-tabular">{pv.durationDays} ngày</strong>
                </li>
                <li>
                  • {locale === 'vi' ? 'Hủy lịch hoàn 100% lượt:' : 'Timely cancellation cutoff:'}{' '}
                  <strong className="text-[#17181C] font-mono-tabular">
                    ≥ {pv.policy.cancellationDeadlineHours}h
                  </strong>
                </li>
                <li>
                  • {locale === 'vi' ? 'Bảo lưu gói (Freeze):' : 'Freeze allowance:'}{' '}
                  <strong className="text-[#17181C]">
                    {pv.policy.allowFreeze
                      ? locale === 'vi'
                        ? `Cho phép (tối đa ${pv.policy.maxFreezeDays} ngày)`
                        : `Allowed (up to ${pv.policy.maxFreezeDays} days)`
                      : locale === 'vi'
                        ? 'Không áp dụng'
                        : 'Not eligible'}
                  </strong>
                </li>
              </ul>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#17181C] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 accent-[#17181C]"
              />
              <span>
                {locale === 'vi'
                  ? 'Tôi xác nhận thông tin hội viên, quyền lợi gói tập và đồng ý với chính sách hủy/bảo lưu của KINETIQ.'
                  : 'I verify the member profile, plan entitlements, and agree to KINETIQ cancellation & freeze policies.'}
              </span>
            </label>
          </Surface>

          <Surface className="lg:col-span-5 p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <h3 className="font-display font-bold text-base text-[#17181C]">
                {locale === 'vi' ? 'Tóm tắt thanh toán' : 'Order Summary'}
              </h3>
              <div className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E9EAEE] text-xs space-y-1.5">
                <p className="text-[#686D76]">{locale === 'vi' ? 'Hội viên thụ hưởng' : 'Beneficiary Member'}</p>
                <p className="font-semibold text-[#17181C]">
                  {member.fullName} · <span className="font-mono-tabular">{member.memberCode}</span>
                </p>
                <p className="font-mono-tabular text-[11px] text-[#686D76]">{member.email} · {member.phone}</p>
                {memberIdentity && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <MembershipTierBadge tierCode={memberIdentity.effectiveTier?.code} locale={locale} />
                    <MembershipStandingBadge
                      standing={memberIdentity.standing}
                      daysRemaining={memberIdentity.daysRemaining}
                      locale={locale}
                    />
                  </div>
                )}
              </div>

              {/* Tier Privilege & Promotional Offer Selector */}
              <div className="space-y-1.5">
                <SelectField
                  label={
                    locale === 'vi'
                      ? 'Đặc quyền hạng thẻ / Ưu đãi khuyến mãi'
                      : 'Tier Privilege / Promotional Offer'
                  }
                  value={benefitSelection}
                  onChange={setBenefitSelection}
                  options={[
                    {
                      value: 'NONE',
                      label: locale === 'vi' ? 'Không áp dụng ưu đãi' : 'Standard List Price',
                    },
                    ...(memberIdentity && memberIdentity.addonDiscountPercent > 0
                      ? [
                          {
                            value: 'TIER_RENEWAL',
                            label:
                              locale === 'vi'
                                ? `Đặc quyền hạng ${memberIdentity.effectiveTier?.code} (-${memberIdentity.addonDiscountPercent}%)`
                                : `${memberIdentity.effectiveTier?.code} Tier Privilege (-${memberIdentity.addonDiscountPercent}%)`,
                          },
                        ]
                      : []),
                    ...(db.promotionalOffers ?? [])
                      .filter((o) => o.status === 'ACTIVE')
                      .map((o) => ({
                        value: `OFFER:${o.id}`,
                        label: `${o.code} — ${locale === 'vi' ? o.titleVi : o.titleEn}`,
                      })),
                  ]}
                />
                {benefitSelection !== 'NONE' && !discountEval.eligible && (
                  <p className="text-[11px] text-[#B42318] font-medium">
                    {locale === 'vi' ? discountEval.explanationVi : discountEval.explanationEn}
                  </p>
                )}
                {benefitSelection !== 'NONE' && discountEval.eligible && discountEval.discountAmountVnd > 0 && (
                  <p className="text-[11px] text-[#15803D] font-medium">
                    {locale === 'vi' ? discountEval.explanationVi : discountEval.explanationEn}
                  </p>
                )}
              </div>

              <div className="space-y-2 text-xs pt-2">
                <div className="flex justify-between">
                  <span className="text-[#686D76]">{locale === 'vi' ? 'Giá niêm yết gói' : 'Original Plan Price'}</span>
                  <span className="font-mono-tabular text-[#17181C]">{formatVnd(pv.priceVnd)}</span>
                </div>
                {discountEval.eligible && discountEval.discountAmountVnd > 0 && (
                  <div className="flex justify-between text-[#15803D] font-semibold">
                    <span>{locale === 'vi' ? 'Chiết khấu đặc quyền hạng' : 'Privilege Discount'}</span>
                    <span className="font-mono-tabular">-{formatVnd(discountEval.discountAmountVnd)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#686D76]">{locale === 'vi' ? 'Giá trước thuế (ước tính)' : 'Subtotal (excl. VAT)'}</span>
                  <span className="font-mono-tabular text-[#17181C]">{formatVnd(subtotalBeforeVat)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#686D76]">{locale === 'vi' ? 'Thuế GTGT (VAT 8%)' : 'VAT (8% included)'}</span>
                  <span className="font-mono-tabular text-[#17181C]">{formatVnd(vatAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#686D76]">{locale === 'vi' ? 'Phí kích hoạt thẻ QR & 3D' : 'Card & QR issuance fee'}</span>
                  <span className="font-mono-tabular text-[#15803D] font-semibold">
                    {locale === 'vi' ? 'Miễn phí (0 ₫)' : 'Free (0 ₫)'}
                  </span>
                </div>
                <div className="pt-3 border-t border-[#E9EAEE] flex items-baseline justify-between">
                  <span className="font-semibold text-sm text-[#17181C]">
                    {locale === 'vi' ? 'Tổng thanh toán' : 'Total Due'}
                  </span>
                  <span className="font-mono-tabular text-2xl font-extrabold text-[#17181C]">
                    {formatVnd(finalPayableVnd)}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-[#E9EAEE]">
              <Button
                variant="solar"
                size="lg"
                className="w-full"
                disabled={!termsAccepted}
                onClick={proceedToGateway}
              >
                <span>{locale === 'vi' ? 'Mở Cổng Thanh Toán' : 'Proceed to Payment Gateway'}</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
              {onCancel && (
                <Button variant="ghost" size="sm" className="w-full" onClick={onCancel}>
                  {locale === 'vi' ? 'Hủy & quay lại' : 'Cancel'}
                </Button>
              )}
            </div>
          </Surface>
        </div>
      )}

      {/* STEP 2: REALISTIC PAYMENT GATEWAY */}
      {step === 2 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Surface className="lg:col-span-8 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9EAEE] pb-4">
              <div>
                <h2 className="font-display font-bold text-lg text-[#17181C]">
                  {locale === 'vi' ? 'Cổng Thanh Toán Trực Tuyến KINETIQ Pay' : 'KINETIQ Pay Checkout Gateway'}
                </h2>
                <p className="text-xs text-[#686D76]">
                  {locale === 'vi'
                    ? 'Chỉ kích hoạt thẻ hội viên và cộng lượt tập ngay khi cổng thanh toán xác nhận thành công.'
                    : 'Membership and training credits activate strictly after verified gateway confirmation.'}
                </p>
              </div>
              <div className="px-3 py-1.5 rounded-[8px] bg-[#FFF4D5] border border-[#A16207]/25 text-xs font-mono-tabular font-semibold text-[#A16207]">
                {locale === 'vi' ? 'Phiên giữ giá:' : 'Session TTL:'} {countdownText}
              </div>
            </div>

            {/* Payment Channel Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('ui.toggle');
                  setGatewayTab('VIETQR');
                }}
                className={`p-3 rounded-[10px] border text-left transition-all cursor-pointer ${
                  gatewayTab === 'VIETQR'
                    ? 'border-[#17181C] bg-[#17181C] text-white'
                    : 'border-[#E2E4E8] bg-white hover:bg-[#F7F8FA] text-[#17181C]'
                }`}
              >
                <QrCode className={`w-4 h-4 mb-1.5 ${gatewayTab === 'VIETQR' ? 'text-[#FFD43B]' : ''}`} />
                <p className="text-xs font-semibold">VietQR 24/7</p>
                <p className={`text-[11px] ${gatewayTab === 'VIETQR' ? 'text-[#D0D3D8]' : 'text-[#686D76]'}`}>
                  {locale === 'vi' ? 'Quét mã Ngân hàng' : 'Instant Bank QR'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.play('ui.toggle');
                  setGatewayTab('CARD_VNPAY');
                }}
                className={`p-3 rounded-[10px] border text-left transition-all cursor-pointer ${
                  gatewayTab === 'CARD_VNPAY'
                    ? 'border-[#17181C] bg-[#17181C] text-white'
                    : 'border-[#E2E4E8] bg-white hover:bg-[#F7F8FA] text-[#17181C]'
                }`}
              >
                <CreditCard className={`w-4 h-4 mb-1.5 ${gatewayTab === 'CARD_VNPAY' ? 'text-[#FFD43B]' : ''}`} />
                <p className="text-xs font-semibold">VNPAY / Visa / Master</p>
                <p className={`text-[11px] ${gatewayTab === 'CARD_VNPAY' ? 'text-[#D0D3D8]' : 'text-[#686D76]'}`}>
                  {locale === 'vi' ? 'Thẻ quốc tế + OTP' : 'Card + 3DS OTP'}
                </p>
              </button>

              {posMode && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('ui.toggle');
                    setGatewayTab('CASH_POS');
                  }}
                  className={`p-3 rounded-[10px] border text-left transition-all cursor-pointer ${
                    gatewayTab === 'CASH_POS'
                      ? 'border-[#17181C] bg-[#17181C] text-white'
                      : 'border-[#E2E4E8] bg-white hover:bg-[#F7F8FA] text-[#17181C]'
                  }`}
                >
                  <Banknote className={`w-4 h-4 mb-1.5 ${gatewayTab === 'CASH_POS' ? 'text-[#FFD43B]' : ''}`} />
                  <p className="text-xs font-semibold">{locale === 'vi' ? 'Tiền mặt Quầy POS' : 'Counter Cash POS'}</p>
                  <p className={`text-[11px] ${gatewayTab === 'CASH_POS' ? 'text-[#D0D3D8]' : 'text-[#686D76]'}`}>
                    {locale === 'vi' ? 'Thu trực tiếp tại quầy' : 'Front desk drawer'}
                  </p>
                </button>
              )}
            </div>

            {gatewayError && (
              <div className="p-4 rounded-[12px] bg-[#FDECE9] border border-[#B42318]/30 space-y-2">
                <div className="flex items-start gap-2.5 text-xs text-[#B42318]">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-bold">
                      {locale === 'vi' ? 'Thanh toán thất bại — Giao dịch bị từ chối' : 'Payment Declined'}
                    </p>
                    <p className="mt-0.5">{gatewayError}</p>
                    <p className="mt-1 text-[11px] text-[#7A271A]">
                      {locale === 'vi'
                        ? 'Giao dịch chưa được trừ tiền; gói hội viên vẫn ở trạng thái chờ thanh toán và chưa phát sinh lượt tập.'
                        : 'No funds were captured; your membership remains pending payment and no credits were issued.'}
                    </p>
                    <div className="mt-2.5">
                      <Button size="sm" variant="outline" onClick={resetPaymentAttempt}>
                        {locale === 'vi' ? 'Tạo lần thử thanh toán mới' : 'Create New Payment Attempt'}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* CHANNEL A: VIETQR */}
            {gatewayTab === 'VIETQR' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8]">
                <div className="md:col-span-5 flex flex-col items-center justify-center bg-white p-4 rounded-[12px] border border-[#E2E4E8]">
                  <svg
                    viewBox="0 0 150 150"
                    className="w-40 h-40"
                    aria-label={`VietQR ${orderToken}`}
                  >
                    <rect width="150" height="150" fill="#FFFFFF" />
                    {qrCells.map((filled, idx) =>
                      filled ? (
                        <rect
                          key={idx}
                          x={(idx % 15) * 10}
                          y={Math.floor(idx / 15) * 10}
                          width="9"
                          height="9"
                          rx="1"
                          fill="#17181C"
                        />
                      ) : null,
                    )}
                    <rect x="61" y="61" width="28" height="28" rx="4" fill="#FFD43B" />
                    <text
                      x="75"
                      y="79"
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="800"
                      fill="#17181C"
                      fontFamily="monospace"
                    >
                      KQ
                    </text>
                  </svg>
                  <p className="text-[11px] font-mono-tabular text-[#686D76] mt-2">
                    NAPAS 247 · VietQR
                  </p>
                </div>

                <div className="md:col-span-7 space-y-3 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-[#17181C]">
                    <Building2 className="w-4 h-4" />
                    <span>
                      {db.governanceConfig?.bankName || 'MB Bank — CN Sài Gòn'} —{' '}
                      {db.governanceConfig?.bankAccountName || 'CT TNHH THE THAO KINETIQ VIET NAM'}
                    </span>
                  </div>
                  <div className="space-y-2 bg-white p-3.5 rounded-[10px] border border-[#E2E4E8]">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#686D76]">{locale === 'vi' ? 'Số tài khoản' : 'Account No.'}</span>
                      <span className="font-mono-tabular font-bold text-[#17181C]">
                        {db.governanceConfig?.bankAccountNumber || '8888 6868 9999'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#686D76]">{locale === 'vi' ? 'Số tiền chính xác' : 'Exact Amount'}</span>
                      <span className="font-mono-tabular font-bold text-[#17181C]">{formatVnd(finalPayableVnd)}</span>
                    </div>
                    <div className="flex justify-between items-center gap-2 pt-1 border-t border-[#E9EAEE]">
                      <span className="text-[#686D76]">{locale === 'vi' ? 'Nội dung CK' : 'Transfer Memo'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(orderToken);
                          pushToast({
                            kind: 'info',
                            title: locale === 'vi' ? `Đã sao chép ${orderToken}` : `Copied ${orderToken}`,
                          });
                        }}
                        className="inline-flex items-center gap-1 font-mono-tabular font-bold text-[#17181C] bg-[#FFF4D5] px-2 py-0.5 rounded cursor-pointer"
                      >
                        <span>{orderToken}</span>
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="solar"
                      className="flex-1"
                      disabled={processing || secondsLeft === 0}
                      onClick={() => executePayment('BANK_TRANSFER')}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {processing
                          ? locale === 'vi'
                            ? 'Đang đối soát giao dịch...'
                            : 'Verifying transfer...'
                          : locale === 'vi'
                            ? 'Tôi đã chuyển khoản — Xác thực'
                            : 'I Have Transferred — Verify'}
                      </span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={processing}
                      onClick={() => executePayment('ONLINE_DEMO_FAIL')}
                    >
                      {locale === 'vi' ? 'Giả lập lỗi / hết hạn' : 'Simulate Declined'}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* CHANNEL B: CARD / VNPAY WITH 3DS OTP */}
            {gatewayTab === 'CARD_VNPAY' && (
              <div className="space-y-4 p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8]">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-5 bg-[#17181C] text-white rounded-[12px] p-4 space-y-4 border border-[#2D3036]">
                    <div className="flex justify-between items-center text-[11px] text-[#FFD43B] font-mono-tabular">
                      <span>VNPAY 3DS</span>
                      <span>VISA</span>
                    </div>
                    <p className="font-mono-tabular text-base tracking-widest font-semibold pt-2">
                      {cardNumber || '•••• •••• •••• ••••'}
                    </p>
                    <div className="flex justify-between text-[11px] text-[#A6AAB3] font-mono-tabular">
                      <span className="truncate max-w-[140px]">{cardHolder}</span>
                      <span>EXP {cardExpiry}</span>
                    </div>
                  </div>

                  <div className="md:col-span-7 space-y-3">
                    <Input
                      label={locale === 'vi' ? 'Số thẻ' : 'Card Number'}
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label={locale === 'vi' ? 'Hết hạn (MM/YY)' : 'Expiry'}
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(e.target.value)}
                      />
                      <Input
                        label="CVV"
                        type="password"
                        value={cardCvv}
                        onChange={(e) => setCardCvv(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                {/* 3D Secure OTP Challenge */}
                <div className="p-3.5 rounded-[10px] bg-white border border-[#E2E4E8] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#17181C]">
                      <ShieldCheck className="w-4 h-4 text-[#15803D]" />
                      <span>
                        {locale === 'vi'
                          ? 'Xác thực bảo mật 3D-Secure OTP (mã xác nhận SMS 6 chữ số)'
                          : '3D-Secure OTP Verification (6-digit SMS verification code)'}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setOtpSent(true);
                        pushToast({
                          kind: 'info',
                          title: locale === 'vi' ? 'Đã gửi mã OTP: 123456' : 'OTP dispatched: 123456',
                        });
                      }}
                    >
                      {otpSent
                        ? locale === 'vi'
                          ? 'Gửi lại OTP'
                          : 'Resend OTP'
                        : locale === 'vi'
                          ? 'Gửi mã OTP'
                          : 'Request OTP'}
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <div className="w-40">
                      <Input
                        label={locale === 'vi' ? 'Nhập mã OTP' : 'Enter OTP'}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        className="font-mono-tabular"
                      />
                    </div>
                    <Button
                      variant="solar"
                      disabled={
                        processing ||
                        secondsLeft === 0 ||
                        !cardNumber.trim() ||
                        !cardExpiry.trim() ||
                        !cardCvv.trim()
                      }
                      onClick={() =>
                        executePayment(otpCode.trim() === '123456' ? 'ONLINE_DEMO_SUCCESS' : 'ONLINE_DEMO_FAIL')
                      }
                    >
                      <span>
                        {processing
                          ? locale === 'vi'
                            ? 'Đang xử lý giao dịch...'
                            : 'Processing...'
                          : locale === 'vi'
                            ? `Thanh toán ${formatVnd(finalPayableVnd)}`
                            : `Authorize ${formatVnd(finalPayableVnd)}`}
                      </span>
                    </Button>
                    <Button
                      variant="outline"
                      disabled={processing || secondsLeft === 0}
                      onClick={() => executePayment('ONLINE_DEMO_FAIL')}
                    >
                      {locale === 'vi' ? 'Giả lập thẻ bị từ chối' : 'Simulate Card Decline'}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* CHANNEL C: POS CASH COUNTER */}
            {gatewayTab === 'CASH_POS' && posMode && (
              <div className="space-y-4 p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label={locale === 'vi' ? 'Tiền khách đưa (VND)' : 'Cash Tendered (VND)'}
                    type="number"
                    value={cashTendered}
                    onChange={(e) => setCashTendered(Number(e.target.value))}
                  />
                  <div className="p-3 rounded-[10px] bg-white border border-[#E2E4E8]">
                    <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tiền thối lại' : 'Change Due'}</p>
                    <p className="font-mono-tabular text-lg font-extrabold text-[#17181C] mt-0.5">
                      {formatVnd(changeDue)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {Array.from(new Set([finalPayableVnd, 2000000, 3000000, 5000000])).map((amt) => (
                    <Button
                      key={amt}
                      size="sm"
                      variant="outline"
                      onClick={() => setCashTendered(amt)}
                    >
                      {formatVnd(amt)}
                    </Button>
                  ))}
                </div>

                <Button
                  variant="solar"
                  disabled={processing || secondsLeft === 0 || cashTendered < finalPayableVnd}
                  onClick={() => executePayment('CASH')}
                >
                  <Banknote className="w-4 h-4" />
                  <span>
                    {processing
                      ? locale === 'vi'
                        ? 'Đang xuất biên lai POS...'
                        : 'Issuing POS receipt...'
                      : locale === 'vi'
                        ? 'Xác nhận Thu Tiền Mặt & Kích hoạt Gói'
                        : 'Confirm Cash Collected & Activate'}
                  </span>
                </Button>
              </div>
            )}

            <div className="pt-2">
              <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{locale === 'vi' ? 'Quay lại kiểm tra đơn hàng' : 'Back to order summary'}</span>
              </Button>
            </div>
          </Surface>

          <Surface className="lg:col-span-4 p-5 space-y-4 h-fit">
            <h3 className="font-display font-bold text-sm text-[#17181C]">
              {locale === 'vi' ? 'Thông tin đơn đang chờ thanh toán' : 'Pending Order Detail'}
            </h3>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#686D76]">{locale === 'vi' ? 'Gói tập' : 'Plan'}</span>
                <span className="font-semibold text-[#17181C] text-right">
                  {locale === 'vi' ? plan.nameVi : plan.nameEn}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#686D76]">{locale === 'vi' ? 'Phiên bản' : 'Version'}</span>
                <span className="font-mono-tabular">v{pv.versionNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#686D76]">{locale === 'vi' ? 'Hội viên' : 'Member'}</span>
                <span className="font-mono-tabular">{member.memberCode}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E9EAEE]">
                <span className="font-semibold">{locale === 'vi' ? 'Số tiền cần thu' : 'Amount Due'}</span>
                <span className="font-mono-tabular text-base font-extrabold text-[#17181C]">
                  {formatVnd(finalPayableVnd)}
                </span>
              </div>
            </div>
          </Surface>
        </div>
      )}

      {/* STEP 3: RECEIPT & CREDIT ACTIVATION */}
      {step === 3 && receipt && (
        <Surface className="p-6 sm:p-8 space-y-6 border-[#15803D]/30">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E9EAEE] pb-5">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-[12px] bg-[#E8F5EB] text-[#15803D] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#15803D] font-semibold">
                  {locale === 'vi' ? 'Thanh toán thành công · Đã cấp quyền lợi' : 'Payment Verified · Entitlements Issued'}
                </p>
                <h2 className="font-display font-extrabold text-2xl text-[#17181C] mt-0.5">
                  {receipt.invoice.invoiceNumber}
                </h2>
                <p className="text-xs text-[#686D76] mt-0.5">
                  {formatDisplayDateTime(receipt.payment.createdAt, locale)} · {formatPaymentMethod(receipt.payment.method, locale)}
                </p>
              </div>
            </div>
            <StatusBadge status={receipt.invoice.status} locale={locale} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E9EAEE] space-y-1">
              <p className="text-[#686D76]">{locale === 'vi' ? 'Số tiền đã thu' : 'Collected Amount'}</p>
              <p className="font-mono-tabular text-xl font-extrabold text-[#17181C]">
                {formatVnd(receipt.payment.amountVnd)}
              </p>
              <p className="font-mono-tabular text-[11px] text-[#686D76]">
                {locale === 'vi' ? 'Mã GD:' : 'Tx:'} {receipt.payment.id}
              </p>
            </div>
            <div className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E9EAEE] space-y-1">
              <p className="text-[#686D76]">{locale === 'vi' ? 'Gói hội viên kích hoạt' : 'Activated Membership'}</p>
              <p className="font-semibold text-sm text-[#17181C]">
                {locale === 'vi'
                  ? receipt.membership.planNameSnapshotVi
                  : receipt.membership.planNameSnapshotEn}
              </p>
              <p className="font-mono-tabular text-[11px] text-[#686D76]">
                {getVnDateKey(receipt.membership.startsAt)} → {getVnDateKey(receipt.membership.endsAt)}
              </p>
            </div>
            <div className="p-4 rounded-[12px] bg-[#FFF4D5]/55 border border-[#FFD43B] space-y-1">
              <div className="flex items-center gap-1.5 text-[#17181C] font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{locale === 'vi' ? 'Sổ cái lượt tập đã ghi nhận' : 'Entitlement Ledger Issued'}</span>
              </div>
              {db.creditBuckets
                .filter((b) => b.membershipId === receipt.membership.id)
                .map((b) => (
                  <p key={b.id} className="font-mono-tabular text-xs font-bold text-[#17181C]">
                    {b.model === 'UNLIMITED'
                      ? locale === 'vi'
                        ? '∞ Không giới hạn lượt'
                        : '∞ Unlimited access'
                      : locale === 'vi'
                        ? `+${b.initialCredits} lượt (${formatDeliveryModes(b.deliveryModes, locale)})`
                        : `+${b.initialCredits} credits (${formatDeliveryModes(b.deliveryModes, locale)})`}
                  </p>
                ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E9EAEE]">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const html = buildCashReceiptHtml({
                  voucherNo: receipt.invoice.invoiceNumber,
                  issuedAt: formatDisplayDateTime(receipt.payment.createdAt ?? db.demoClockIso, locale),
                  payerName: member?.fullName ?? '',
                  memberCode: member?.memberCode ?? '',
                  reason: receipt.invoice.descriptionVi,
                  methodLabel: formatPaymentMethod(receipt.payment.method, locale),
                  amountVnd: receipt.payment.amountVnd,
                  cashierName: currentAccount?.displayName ?? 'Bộ phận Thu ngân KINETIQ',
                });
                openPrintableHtmlDocument(
                  `Phieu-thu-${receipt.invoice.invoiceNumber}`,
                  html,
                  db.governanceConfig,
                );
              }}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{locale === 'vi' ? 'In biên lai 01-TT' : 'Print Receipt 01-TT'}</span>
            </Button>

            <div className="flex flex-wrap gap-2">
              {onDoneNavigate && (
                <Button variant="solar" onClick={() => onDoneNavigate(receipt.membership)}>
                  <span>{locale === 'vi' ? 'Xem gói đã kích hoạt' : 'View Active Membership'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => {
                  setReceipt(null);
                  setGatewayError(null);
                  setStep(1);
                }}
              >
                {locale === 'vi' ? 'Giao dịch mới' : 'New Checkout'}
              </Button>
            </div>
          </div>
        </Surface>
      )}
    </div>
  );
};
