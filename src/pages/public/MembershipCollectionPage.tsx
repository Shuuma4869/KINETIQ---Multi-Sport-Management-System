import React, { Suspense, lazy, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Gift,
  History,
  Info,
  Layers,
  ShieldCheck,
  Sparkles,
  Ticket,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  createDefaultMembershipIdentityCatalog,
  evaluateMemberIdentity,
  evaluatePurchaseBenefitDiscount,
  formatCardSerial,
} from '../../domains/membership/tierDomain';
import { deriveEffectiveGuestPassStatus } from '../../domains/scheduling/allocation';
import { computeEffectiveSessionCapacity } from '../../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatVnd,
  parseMs,
} from '../../domains/shared/time';
import { MembershipTierCode } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { SelectField } from '../../shared/ui/Controls';
import {
  MembershipCardStatusBadge,
  MembershipStandingPanel,
  MembershipTierBadge,
} from '../../shared/ui/MembershipIdentityBadges';
import {
  Button,
  Dialog,
  ErrorState,
  Input,
  StatusBadge,
  Surface,
  useToastStore,
} from '../../shared/ui/Primitives';
import { MemberCardControlPanel } from '../../features/membership/MemberCardControlPanel';
import { MembershipCoverflow } from '../../widgets/membership-card/MembershipCoverflow';

const CardStudio360 = lazy(() =>
  import('../../widgets/membership-card/CardStudio360').then((m) => ({
    default: m.CardStudio360,
  })),
);

export const MembershipCollectionPage: React.FC<{ memberPortalMode?: boolean }> = ({
  memberPortalMode = false,
}) => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { db } = useKinetiqStore();
  const currentAccount = useCurrentAccount();
  const pushToast = useToastStore((s) => s.push);

  const catalog = useMemo(() => createDefaultMembershipIdentityCatalog(), []);
  const tiers = db.membershipTiers?.length ? db.membershipTiers : catalog.membershipTiers;
  const policies = db.tierPolicies?.length ? db.tierPolicies : catalog.tierPolicies;
  const artworks = db.cardArtworks?.length ? db.cardArtworks : catalog.cardArtworks;
  const offers = db.promotionalOffers?.length ? db.promotionalOffers : catalog.promotionalOffers;

  const loggedInMember =
    currentAccount?.role === 'MEMBER' && currentAccount.memberId
      ? db.members.find((m) => m.id === currentAccount.memberId) ?? null
      : null;

  const memberIdentity = useMemo(
    () => (loggedInMember ? evaluateMemberIdentity(db, loggedInMember.id) : null),
    [db, loggedInMember],
  );

  const [selectedTierCode, setSelectedTierCode] = useState<MembershipTierCode>(
    () => memberIdentity?.effectiveTier?.code ?? 'APEX',
  );
  const [studioModalOpen, setStudioModalOpen] = useState(false);

  // Guest Pass Issuance & Reschedule Dialog + Tier Service Consultation Request state for logged-in members
  const [guestDialogOpen, setGuestDialogOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestSessionId, setGuestSessionId] = useState('OPEN_FLOOR');
  const [guestErr, setGuestErr] = useState<string | null>(null);
  const [reschedulePassId, setReschedulePassId] = useState<string | null>(null);
  const [rescheduleTargetSessionId, setRescheduleTargetSessionId] = useState('');
  const [rescheduleErr, setRescheduleErr] = useState<string | null>(null);

  const [serviceTopic, setServiceTopic] = useState('');
  const [serviceCategory, setServiceCategory] = useState<'CONSULTATION' | 'CONCIERGE_SUPPORT'>('CONSULTATION');
  const [serviceErr, setServiceErr] = useState<string | null>(null);

  const myServiceRequests = useMemo(
    () =>
      loggedInMember
        ? (db.tierServiceRequests ?? []).filter((r) => r.memberId === loggedInMember.id)
        : [],
    [db.tierServiceRequests, loggedInMember],
  );

  const studioRef = React.useRef<HTMLDivElement | null>(null);

  const selectedTier = tiers.find((t) => t.code === selectedTierCode) ?? tiers[0];
  const selectedPolicy =
    policies.find((p) => p.tierCode === selectedTier.code && p.isCurrent) ??
    policies.find((p) => p.tierCode === selectedTier.code)!;
  const selectedArtwork =
    artworks.find((a) => a.id === selectedTier.activeArtworkVersionId) ??
    artworks.find((a) => a.tierCode === selectedTier.code)!;

  // Personalization: strictly specimen on public site or when viewing non-member context; real member data only for authenticated own member!
  const isMemberOwnTier = Boolean(
    loggedInMember && memberIdentity?.effectiveTier?.code === selectedTier.code,
  );

  const personalization = useMemo(() => {
    if (loggedInMember && memberIdentity) {
      const ownCard =
        memberIdentity.activeCard?.tierCode === selectedTier.code
          ? memberIdentity.activeCard
          : null;
      return {
        holderName: loggedInMember.fullName,
        memberCodeDisplay: loggedInMember.memberCode,
        cardNumber:
          ownCard?.cardNumber ??
          formatCardSerial(selectedTier.code, loggedInMember.memberCode, 1),
        issuedLabel: formatDisplayDate(ownCard?.issuedAt ?? loggedInMember.joinedAt, locale),
        validUntilLabel: memberIdentity.validUntilIso
          ? formatDisplayDate(memberIdentity.validUntilIso, locale)
          : undefined,
        qrSeed: loggedInMember.qrToken,
        isSpecimen: !isMemberOwnTier,
      };
    }
    return {
      holderName: 'KINETIQ MEMBER',
      memberCodeDisplay: `KNTQ-000${selectedTier.rank}`,
      cardNumber: formatCardSerial(selectedTier.code, `000${selectedTier.rank}`, 1),
      issuedLabel: '01/2026',
      validUntilLabel: '12/2026',
      qrSeed: `PREVIEW-KNTQ-${selectedTier.code}`,
      isSpecimen: true,
    };
  }, [loggedInMember, memberIdentity, selectedTier, locale, isMemberOwnTier]);

  const nowMs = parseMs(db.demoClockIso);
  const activePlanCount = useMemo(
    () => db.plans.filter((p) => p.isActive).length,
    [db.plans],
  );
  const advanceDaysBounds = useMemo(() => {
    const vals = policies.filter((p) => p.isCurrent).map((p) => p.bookingAdvanceDays);
    if (vals.length === 0) return { min: 7, max: 21 };
    return { min: Math.min(...vals), max: Math.max(...vals) };
  }, [policies]);

  const activeValidOffers = useMemo(
    () =>
      offers.filter(
        (o) =>
          o.status === 'ACTIVE' &&
          parseMs(o.validFrom) <= nowMs &&
          parseMs(o.validUntil) >= nowMs &&
          o.eligibleTierCodes.includes(selectedTier.code),
      ),
    [offers, nowMs, selectedTier.code],
  );

  const eligiblePlans = useMemo(
    () =>
      db.plans.filter(
        (p) => p.isActive && selectedPolicy.eligiblePlanIds.includes(p.id),
      ),
    [db.plans, selectedPolicy],
  );

  const upcomingGuestSessions = useMemo(
    () =>
      db.sessions
        .filter((s) => s.status === 'PUBLISHED' && parseMs(s.startTime) > nowMs)
        .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime))
        .slice(0, 12),
    [db.sessions, nowMs],
  );

  const memberUsages = useMemo(
    () =>
      loggedInMember
        ? (db.benefitUsages ?? []).filter((u) => u.memberId === loggedInMember.id)
        : [],
    [db.benefitUsages, loggedInMember],
  );

  const memberTierHistory = useMemo(
    () =>
      loggedInMember
        ? (db.tierAssignments ?? []).filter((a) => a.memberId === loggedInMember.id)
        : [],
    [db.tierAssignments, loggedInMember],
  );

  const memberGuestPasses = useMemo(
    () =>
      loggedInMember
        ? (db.guestPasses ?? []).filter((gp) => gp.sponsorMemberId === loggedInMember.id)
        : [],
    [db.guestPasses, loggedInMember],
  );

  const handleIssueGuestPass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!loggedInMember) return;
    setGuestErr(null);
    try {
      const gp = serviceGateway.issueGuestPass(currentAccount, {
        sponsorMemberId: loggedInMember.id,
        guestFullName: guestName,
        guestPhone: guestPhone,
        sessionId: guestSessionId === 'OPEN_FLOOR' ? undefined : guestSessionId,
      });
      soundEngine.play('membership.benefit.applied');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã phát hành Vé khách mời' : 'Guest Pass Issued',
        detail: `${gp.passCode} · ${gp.guestFullName}`,
        silent: true,
      });
      setGuestName('');
      setGuestPhone('');
      setGuestSessionId('OPEN_FLOOR');
      setGuestDialogOpen(false);
    } catch (err) {
      soundEngine.play('membership.offer.rejected');
      setGuestErr(
        err instanceof KinetiqBusinessError
          ? err.getLocalized(locale)
          : String(err),
      );
    }
  };

  return (
    <div className={memberPortalMode ? 'space-y-8' : 'kinetiq-container-wide py-8 sm:py-12 space-y-10'}>
      {/* Page Intro Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <p className="font-mono-tabular text-xs font-bold uppercase tracking-[0.18em] text-[#9A6700]">
            {locale === 'vi'
              ? 'HỆ THỐNG ĐỊNH DANH & ĐẶC QUYỀN HỘI VIÊN'
              : 'MEMBERSHIP IDENTITY & TIER ARCHITECTURE'}
          </p>
          <h1 className="font-display font-black text-3xl sm:text-4xl text-[#17181C] tracking-tight">
            {locale === 'vi'
              ? 'Bộ sưu tập Thẻ hội viên & Hạng đặc quyền'
              : 'KINETIQ Membership Prestige Collection'}
          </h1>
          <p className="text-sm sm:text-base text-[#494D56] leading-relaxed">
            {locale === 'vi'
              ? 'Bốn cấp bậc thẻ kim loại chế tác chuẩn xác (CORE, PRO, ELITE, APEX) được xác định minh bạch từ hợp đồng gói tập hiệu lực — kết hợp đặc quyền mở lịch sớm, ưu đãi mở rộng bộ môn và vé khách mời.'
              : 'Four precision-crafted metal tiers (CORE, PRO, ELITE, APEX) earned deterministically through eligible active contracts — unlocking early booking windows, portfolio privileges, and guest passes.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to={loggedInMember ? '/member/memberships' : '/membership-plans'}>
            <Button variant="outline">
              {locale === 'vi'
                ? `Xem ${activePlanCount} gói hội viên`
                : `Explore ${activePlanCount} Plans`}
            </Button>
          </Link>
          {!loggedInMember && (
            <Link to="/trial">
              <Button variant="solar">
                {locale === 'vi' ? 'Đăng ký tập thử' : 'Book Free Trial'}
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Section B — Authenticated Member Live Standing Panel */}
      {loggedInMember && memberIdentity && (
        <div className="space-y-3">
          <MembershipStandingPanel
            memberName={loggedInMember.fullName}
            memberCode={loggedInMember.memberCode}
            joinedAt={loggedInMember.joinedAt}
            identity={memberIdentity}
            locale={locale}
            onInspectCard={() => {
              if (memberIdentity.effectiveTier) {
                setSelectedTierCode(memberIdentity.effectiveTier.code);
              }
              studioRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
          />
          {memberIdentity.guestPassesRemainingThisMonth > 0 &&
            db.governanceConfig?.featureFlags?.guestPasses !== false && (
            <div className="px-4 py-3 rounded-[12px] bg-[#FFF7D6] border border-[#F5B700]/40 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2 text-[#17181C]">
                <Ticket className="w-4 h-4 text-[#9A6700] shrink-0" />
                <span>
                  {locale === 'vi'
                    ? `Bạn còn ${memberIdentity.guestPassesRemainingThisMonth}/${memberIdentity.monthlyGuestPassAllowance} Vé khách mời khả dụng trong tháng này.`
                    : `You have ${memberIdentity.guestPassesRemainingThisMonth}/${memberIdentity.monthlyGuestPassAllowance} monthly Guest Pass(es) available.`}
                </span>
              </div>
              <Button size="sm" variant="carbon" onClick={() => setGuestDialogOpen(true)}>
                {locale === 'vi' ? 'Cấp vé khách mời' : 'Issue Guest Pass'}
              </Button>
            </div>
          )}
          <MemberCardControlPanel
            onCardUpdated={(tierCode) => {
              if (tierCode) setSelectedTierCode(tierCode);
            }}
          />
        </div>
      )}

      {/* Stage 9 — Immersive 3D Perspective Coverflow Showcase */}
      <MembershipCoverflow
        tiers={tiers}
        policies={policies}
        artworks={artworks}
        selectedTierCode={selectedTier.code}
        currentMemberTierCode={memberIdentity?.effectiveTier?.code}
        holderDisplayName={personalization.holderName}
        cardSerialByTier={
          loggedInMember && memberIdentity?.activeCard
            ? { [memberIdentity.activeCard.tierCode]: memberIdentity.activeCard.cardNumber }
            : undefined
        }
        onSelectTier={(code) => setSelectedTierCode(code)}
        onOpenStudio={(code) => {
          setSelectedTierCode(code);
          if (db.governanceConfig?.featureFlags?.cardStudio3D !== false) {
            setStudioModalOpen(true);
          } else {
            pushToast({
              kind: 'info',
              title:
                locale === 'vi'
                  ? 'Card Studio 3D hiện đang tạm bảo trì theo cấu hình Quản trị Hệ thống.'
                  : '3D Card Studio is temporarily paused by System Administration.',
            });
          }
        }}
        locale={locale}
      />

      {/* Section A & C — Embedded 360° 3D Card Studio + Active Tier Identity & Benefits */}
      <div ref={studioRef} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7">
          {db.governanceConfig?.featureFlags?.cardStudio3D === false ? (
            <Surface className="h-[420px] p-8 flex flex-col items-center justify-center text-center space-y-2">
              <p className="font-display font-bold text-lg text-[#17181C]">
                {locale === 'vi' ? 'Phân hệ Card Studio 360° đang tạm bảo trì' : '3D Card Studio Temporarily Paused'}
              </p>
              <p className="text-xs text-[#686D76] max-w-md">
                {locale === 'vi'
                  ? 'Quản trị Hệ thống đang tạm ẩn trình xem thẻ 3D. Toàn bộ đặc quyền, lịch sử và thông tin hạng thẻ của bạn vẫn hoạt động bình thường.'
                  : 'System Administration has temporarily paused the 3D card viewer. Your tier privileges and membership standing remain active.'}
              </p>
            </Surface>
          ) : (
            <Suspense
              fallback={
                <div className="h-[460px] rounded-[16px] bg-[#111319] border border-[#2B2F3A] flex items-center justify-center text-sm text-[#A8ADB8]">
                  {locale === 'vi' ? 'Đang khởi tạo Card Studio 3D...' : 'Initializing 3D Card Studio...'}
                </div>
              }
            >
              <CardStudio360
                tierCode={selectedTier.code}
                artwork={selectedArtwork}
                personalization={personalization}
                locale={locale}
              />
            </Suspense>
          )}
        </div>

        <Surface className="lg:col-span-5 p-6 space-y-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <MembershipTierBadge tierCode={selectedTier.code} locale={locale} size="md" />
              <span className="font-mono-tabular text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#F0F1F4] text-[#494D56]">
                {isMemberOwnTier
                  ? locale === 'vi'
                    ? 'Thẻ hiện tại của bạn'
                    : 'Your Current Active Tier'
                  : locale === 'vi'
                    ? 'Chế độ xem tham khảo'
                    : 'Reference Preview'}
              </span>
            </div>
            <h2 className="font-display font-extrabold text-2xl text-[#17181C]">
              {locale === 'vi' ? selectedTier.nameVi : selectedTier.nameEn}
            </h2>
            <p className="text-sm text-[#494D56] leading-relaxed">
              {locale === 'vi' ? selectedTier.descriptionVi : selectedTier.descriptionEn}
            </p>
          </div>

          {/* Section C — Active Policy Privileges */}
          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E9EAEE]">
            <div className="p-3.5 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8]">
              <div className="flex items-center gap-1.5 text-xs text-[#686D76]">
                <Calendar className="w-3.5 h-3.5 text-[#17181C]" />
                <span>{locale === 'vi' ? 'Mở đặt lịch trước' : 'Advance Booking'}</span>
              </div>
              <p className="font-mono-tabular font-extrabold text-lg text-[#17181C] mt-1">
                {selectedPolicy.bookingAdvanceDays} {locale === 'vi' ? 'ngày' : 'days'}
              </p>
            </div>
            <div className="p-3.5 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8]">
              <div className="flex items-center gap-1.5 text-xs text-[#686D76]">
                <Sparkles className="w-3.5 h-3.5 text-[#9A6700]" />
                <span>{locale === 'vi' ? 'Chiết khấu tái tục / thêm gói' : 'Add-on / Renewal Priv'}</span>
              </div>
              <p className="font-mono-tabular font-extrabold text-lg text-[#17181C] mt-1">
                {selectedPolicy.addonDiscountPercent > 0
                  ? `${selectedPolicy.addonDiscountPercent}%`
                  : locale === 'vi'
                    ? 'Theo chiến dịch'
                    : 'Campaign-based'}
              </p>
            </div>
            <div className="p-3.5 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8]">
              <div className="flex items-center gap-1.5 text-xs text-[#686D76]">
                <Ticket className="w-3.5 h-3.5 text-[#17181C]" />
                <span>{locale === 'vi' ? 'Vé khách mời / tháng' : 'Monthly Guest Passes'}</span>
              </div>
              <p className="font-mono-tabular font-extrabold text-lg text-[#17181C] mt-1">
                {selectedPolicy.monthlyGuestPassAllowance}{' '}
                <span className="text-xs font-normal text-[#686D76]">
                  {locale === 'vi' ? 'vé/tháng' : '/month'}
                </span>
              </p>
            </div>
            <div className="p-3.5 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8]">
              <div className="flex items-center gap-1.5 text-xs text-[#686D76]">
                <Award className="w-3.5 h-3.5 text-[#17181C]" />
                <span>{locale === 'vi' ? 'Chế tác vật liệu' : 'Metal Finish'}</span>
              </div>
              <p className="font-mono-tabular font-bold text-xs text-[#17181C] mt-1.5">
                {selectedArtwork.finishPreset.replace(/_/g, ' ')}
              </p>
            </div>
          </div>

          <div className="space-y-2 text-xs text-[#494D56] bg-[#F7F8FA] p-3.5 rounded-[12px] border border-[#E2E4E8]">
            <p className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
              <span>
                <strong>{locale === 'vi' ? 'Tư vấn chuyên môn:' : 'Consultation:'}</strong>{' '}
                {locale === 'vi' ? selectedPolicy.consultationVi : selectedPolicy.consultationEn}
              </span>
            </p>
            <p className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
              <span>
                <strong>{locale === 'vi' ? 'Hỗ trợ dịch vụ:' : 'Concierge:'}</strong>{' '}
                {locale === 'vi' ? selectedPolicy.supportVi : selectedPolicy.supportEn}
              </span>
            </p>
            {selectedPolicy.requiresMultiContractCount && (
              <p className="flex items-start gap-2">
                <Info className="w-4 h-4 text-[#9A6700] shrink-0 mt-0.5" />
                <span>
                  {locale === 'vi'
                    ? `Cơ chế đa hợp đồng: Sở hữu đồng thời từ ${selectedPolicy.requiresMultiContractCount} gói tập hoạt động khác nhau (trong đó có tối thiểu 1 gói hạng ${selectedPolicy.requiresMultiContractMinTierCode ?? 'ELITE'}) cũng đạt chuẩn nâng lên hạng ${selectedTier.code}.`
                    : `Portfolio qualification: Holding ${selectedPolicy.requiresMultiContractCount}+ distinct concurrent active packages (including at least one ${selectedPolicy.requiresMultiContractMinTierCode ?? 'ELITE'} plan) also qualifies for ${selectedTier.code}.`}
                </span>
              </p>
            )}
          </div>

          {/* Authoritative Fixed Contract Governance Policies (Freeze, Renewal, Upgrade, Cancellation) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#E9EAEE] text-[11.5px] text-[#494D56]">
            {selectedPolicy.freezePolicyVi && (
              <div className="p-2.5 rounded-[10px] bg-white border border-[#E9EAEE]">
                <p className="font-bold text-[#17181C]">
                  {locale === 'vi' ? 'Chính sách tạm ngưng (Freeze)' : 'Freeze Policy'}
                </p>
                <p className="mt-0.5 leading-relaxed">
                  {locale === 'vi' ? selectedPolicy.freezePolicyVi : selectedPolicy.freezePolicyEn}
                </p>
              </div>
            )}
            {selectedPolicy.renewalPolicyVi && (
              <div className="p-2.5 rounded-[10px] bg-white border border-[#E9EAEE]">
                <p className="font-bold text-[#17181C]">
                  {locale === 'vi' ? 'Chính sách gia hạn (Renewal)' : 'Renewal Policy'}
                </p>
                <p className="mt-0.5 leading-relaxed">
                  {locale === 'vi' ? selectedPolicy.renewalPolicyVi : selectedPolicy.renewalPolicyEn}
                </p>
              </div>
            )}
            {selectedPolicy.upgradePolicyVi && (
              <div className="p-2.5 rounded-[10px] bg-white border border-[#E9EAEE]">
                <p className="font-bold text-[#17181C]">
                  {locale === 'vi' ? 'Nâng hạng (Upgrade)' : 'Upgrade Policy'}
                </p>
                <p className="mt-0.5 leading-relaxed">
                  {locale === 'vi' ? selectedPolicy.upgradePolicyVi : selectedPolicy.upgradePolicyEn}
                </p>
              </div>
            )}
            {selectedPolicy.cancellationPolicyVi && (
              <div className="p-2.5 rounded-[10px] bg-white border border-[#E9EAEE]">
                <p className="font-bold text-[#17181C]">
                  {locale === 'vi' ? 'Chính sách hủy lịch' : 'Cancellation Policy'}
                </p>
                <p className="mt-0.5 leading-relaxed">
                  {locale === 'vi' ? selectedPolicy.cancellationPolicyVi : selectedPolicy.cancellationPolicyEn}
                </p>
              </div>
            )}
          </div>
        </Surface>
      </div>

      {/* Section D & F — Active Promotional Offers & Qualifying Membership Plans */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Section D — Promotional Offers */}
        <Surface className="lg:col-span-6 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gift className="w-5 h-5 text-[#9A6700]" />
              <h3 className="font-display font-bold text-lg text-[#17181C]">
                {locale === 'vi'
                  ? `Ưu đãi đang mở cho hạng ${selectedTier.code}`
                  : `Active Offers for ${selectedTier.code}`}
              </h3>
            </div>
            <span className="font-mono-tabular text-xs text-[#686D76]">
              {activeValidOffers.length} {locale === 'vi' ? 'chương trình' : 'active'}
            </span>
          </div>

          {activeValidOffers.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] text-xs text-[#686D76]">
              {locale === 'vi'
                ? 'Hiện chưa có chiến dịch khuyến mãi bổ sung riêng cho hạng này. Quyền lợi hợp đồng và cửa sổ đặt lịch vẫn áp dụng đầy đủ.'
                : 'No separate promotional vouchers active for this tier right now. Standard tier privileges remain in full effect.'}
            </div>
          ) : (
            <div className="space-y-3">
              {activeValidOffers.map((off) => {
                const targetPlanId = off.applicablePlanIds[0];
                const targetPlan = db.plans.find((p) => p.id === targetPlanId);
                const pv = targetPlan?.versions.find((v) => v.id === targetPlan.currentVersionId);
                const memberEval =
                  loggedInMember && pv
                    ? evaluatePurchaseBenefitDiscount(db, {
                        memberId: loggedInMember.id,
                        planId: targetPlanId,
                        basePriceVnd: pv.priceVnd,
                        offerId: off.id,
                      })
                    : null;

                return (
                  <div
                    key={off.id}
                    className="p-4 rounded-[12px] border border-[#E2E4E8] bg-[#F7F8FA] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded bg-[#17181C] text-[#FFD43B]">
                        {off.code}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-[#686D76]">
                        {locale === 'vi' ? 'Đến' : 'Until'} {formatDisplayDate(off.validUntil, locale)} ·{' '}
                        {locale === 'vi' ? `Tối đa ${off.usageLimitPerMember} lượt` : `Max ${off.usageLimitPerMember}x`}
                      </span>
                    </div>
                    <p className="font-display font-bold text-sm text-[#17181C]">
                      {locale === 'vi' ? off.titleVi : off.titleEn}
                    </p>
                    <p className="text-xs text-[#494D56]">
                      {locale === 'vi' ? off.descriptionVi : off.descriptionEn}
                    </p>
                    {memberEval && (
                      <p
                        className={`text-xs font-medium ${
                          memberEval.eligible ? 'text-[#15803D]' : 'text-[#9A6700]'
                        }`}
                      >
                        {locale === 'vi' ? memberEval.explanationVi : memberEval.explanationEn}
                      </p>
                    )}
                    {targetPlan && (
                      <div className="pt-1">
                        <Button
                          size="sm"
                          variant={memberEval?.eligible ? 'solar' : 'outline'}
                          onClick={() => {
                              if (loggedInMember) {
                                navigate(`/member/checkout?planId=${targetPlan.id}&offerId=${off.id}`);
                              } else {
                                navigate(`/login?next=${encodeURIComponent(`/member/checkout?planId=${targetPlan.id}&offerId=${off.id}`)}`);
                              }
                          }}
                        >
                          <span>
                            {loggedInMember
                              ? locale === 'vi'
                                ? `Áp dụng cho gói ${targetPlan.nameVi}`
                                : `Apply on ${targetPlan.nameEn}`
                              : locale === 'vi'
                                ? 'Đăng nhập để kiểm tra điều kiện'
                                : 'Sign in to check eligibility'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Surface>

        {/* Section F — Qualifying Membership Plans */}
        <Surface className="lg:col-span-6 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-[#17181C]" />
              <h3 className="font-display font-bold text-lg text-[#17181C]">
                {locale === 'vi'
                  ? `Gói hội viên đạt chuẩn hạng ${selectedTier.code}`
                  : `Qualifying Plans for ${selectedTier.code}`}
              </h3>
            </div>
            <span className="text-xs text-[#686D76]">
              {locale === 'vi' ? 'Thẻ được cấp tự động theo gói' : 'Card issued with active plan'}
            </span>
          </div>

          <div className="space-y-3">
            {eligiblePlans.map((plan) => {
              const pv =
                plan.versions.find((v) => v.id === plan.currentVersionId) ?? plan.versions[0];
              return (
                <div
                  key={plan.id}
                  className="p-4 rounded-[12px] border border-[#E2E4E8] bg-white flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-display font-bold text-sm text-[#17181C]">
                        {locale === 'vi' ? plan.nameVi : plan.nameEn}
                      </p>
                      <span className="font-mono-tabular text-[11px] text-[#686D76]">
                        {pv.durationDays} {locale === 'vi' ? 'ngày' : 'days'}
                      </span>
                    </div>
                    <p className="text-xs text-[#686D76] line-clamp-2">
                      {locale === 'vi' ? plan.summaryVi : plan.summaryEn}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-1.5">
                    <p className="font-mono-tabular font-extrabold text-sm text-[#17181C]">
                      {formatVnd(pv.priceVnd, locale)}
                    </p>
                    <Button
                      size="sm"
                      variant="carbon"
                      onClick={() =>
                        navigate(
                          loggedInMember
                            ? `/member/checkout?planId=${plan.id}`
                            : '/membership-plans',
                        )
                      }
                    >
                      {loggedInMember
                        ? locale === 'vi'
                          ? 'Chọn mua gói'
                          : 'Select Plan'
                        : locale === 'vi'
                          ? 'Xem chi tiết'
                          : 'View Details'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Surface>
      </div>

      {/* Section G — 4-Tier Comparison Matrix */}
      <Surface className="p-6 space-y-4 overflow-x-auto">
        <div>
          <h3 className="font-display font-bold text-lg text-[#17181C]">
            {locale === 'vi'
              ? 'Bảng đối chiếu Quyền lợi & Chính sách 4 Hạng Thẻ'
              : 'Four-Tier Privileges & Governance Comparison'}
          </h3>
          <p className="text-xs text-[#686D76] mt-0.5">
            {locale === 'vi'
              ? 'Quyền tập bộ môn tuân theo hợp đồng gói đã mua; hạng thẻ bổ sung đặc quyền dịch vụ và thời gian mở đặt lịch.'
              : 'Training credits follow purchased plan contracts; tier standing adds service privileges and booking advance windows.'}
          </p>
        </div>

        {/* Mobile Card Stack Comparison (< md) */}
        <div className="md:hidden grid grid-cols-1 gap-3">
          {tiers.map((t) => {
            const pol = policies.find((p) => p.tierCode === t.code && p.isCurrent);
            return (
              <div
                key={`mob_tier_${t.id}`}
                className="p-4 rounded-[12px] border border-[#E2E4E8] bg-[#F7F8FA] space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <MembershipTierBadge tierCode={t.code} locale={locale} />
                  <span className="font-mono-tabular text-[11px] font-semibold text-[#565B64]">
                    {t.collection === 'BLACK_GOLD_COLLECTION' ? 'Black Gold' : 'Platinum'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 font-mono-tabular">
                  <div className="p-2 rounded bg-white border border-[#E9EAEE]">
                    <div className="text-[10px] text-[#686D76]">{locale === 'vi' ? 'Đặt sớm' : 'Advance'}</div>
                    <div className="font-bold text-[#17181C]">
                      {pol?.bookingAdvanceDays} {locale === 'vi' ? 'ngày' : 'd'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white border border-[#E9EAEE]">
                    <div className="text-[10px] text-[#686D76]">{locale === 'vi' ? 'Ưu đãi' : 'Discount'}</div>
                    <div className="font-bold text-[#17181C]">
                      {pol && pol.addonDiscountPercent > 0 ? `${pol.addonDiscountPercent}%` : '—'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white border border-[#E9EAEE]">
                    <div className="text-[10px] text-[#686D76]">{locale === 'vi' ? 'Vé mời' : 'Guest'}</div>
                    <div className="font-bold text-[#17181C]">
                      {pol?.monthlyGuestPassAllowance}/{locale === 'vi' ? 'th' : 'mo'}
                    </div>
                  </div>
                </div>
                <p className="text-[#494D56] pt-0.5">
                  <strong className="text-[#17181C]">{locale === 'vi' ? 'Tư vấn:' : 'Coaching:'}</strong>{' '}
                  {locale === 'vi' ? pol?.consultationVi : pol?.consultationEn}
                </p>
              </div>
            );
          })}
        </div>

        <table className="hidden md:table w-full text-left text-xs border-collapse min-w-[640px]">
          <thead>
            <tr className="border-b border-[#E2E4E8] text-[#686D76]">
              <th className="py-3 pr-4 font-semibold">{locale === 'vi' ? 'Tiêu chí đặc quyền' : 'Privilege Dimension'}</th>
              {tiers.map((t) => (
                <th key={t.id} className="py-3 px-3">
                  <MembershipTierBadge tierCode={t.code} locale={locale} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9EAEE] text-[#17181C]">
            <tr>
              <td className="py-3 pr-4 font-semibold">{locale === 'vi' ? 'Bộ sưu tập chế tác' : 'Metal Collection'}</td>
              {tiers.map((t) => (
                <td key={t.id} className="py-3 px-3 font-mono-tabular">
                  {t.collection === 'BLACK_GOLD_COLLECTION' ? 'Black Gold' : 'Platinum'}
                </td>
              ))}
            </tr>
            <tr>
              <td className="py-3 pr-4 font-semibold">{locale === 'vi' ? 'Mở đặt lịch trước' : 'Booking Advance Window'}</td>
              {tiers.map((t) => {
                const pol = policies.find((p) => p.tierCode === t.code && p.isCurrent);
                return (
                  <td key={t.id} className="py-3 px-3 font-mono-tabular font-bold">
                    {pol?.bookingAdvanceDays} {locale === 'vi' ? 'ngày' : 'days'}
                  </td>
                );
              })}
            </tr>
            <tr>
              <td className="py-3 pr-4 font-semibold">{locale === 'vi' ? 'Ưu đãi mua thêm / gia hạn' : 'Eligible Add-on / Renewal'}</td>
              {tiers.map((t) => {
                const pol = policies.find((p) => p.tierCode === t.code && p.isCurrent);
                return (
                  <td key={t.id} className="py-3 px-3 font-mono-tabular font-bold">
                    {pol && pol.addonDiscountPercent > 0
                      ? `${pol.addonDiscountPercent}%`
                      : locale === 'vi'
                        ? 'Theo chương trình'
                        : 'Promo-based'}
                  </td>
                );
              })}
            </tr>
            <tr>
              <td className="py-3 pr-4 font-semibold">{locale === 'vi' ? 'Vé khách mời (Guest Pass)' : 'Guest Pass Allowance'}</td>
              {tiers.map((t) => {
                const pol = policies.find((p) => p.tierCode === t.code && p.isCurrent);
                return (
                  <td key={t.id} className="py-3 px-3 font-mono-tabular">
                    {pol?.monthlyGuestPassAllowance} / {locale === 'vi' ? 'tháng' : 'mo'}
                  </td>
                );
              })}
            </tr>
            <tr>
              <td className="py-3 pr-4 font-semibold">{locale === 'vi' ? 'Tư vấn huấn luyện' : 'Coaching Consultation'}</td>
              {tiers.map((t) => {
                const pol = policies.find((p) => p.tierCode === t.code && p.isCurrent);
                return (
                  <td key={t.id} className="py-3 px-3 text-[#494D56]">
                    {locale === 'vi' ? pol?.consultationVi : pol?.consultationEn}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </Surface>

      {/* Section E — Transparent Service & Governance Policies */}
      <Surface className="p-6 space-y-3 bg-[#F7F8FA]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#17181C]" />
          <h3 className="font-display font-bold text-base text-[#17181C]">
            {locale === 'vi' ? 'Chính sách Dịch vụ & Nguyên tắc Minh bạch' : 'Service Governance & Fair-Access Rules'}
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[#494D56] leading-relaxed">
          <div>
            <p className="font-bold text-[#17181C] mb-1">
              {locale === 'vi' ? '1. Đặt lịch sớm công bằng' : '1. Fair Priority Booking'}
            </p>
            <p>
              {locale === 'vi'
                ? `Đặc quyền hạng mở rộng số ngày được đặt lịch trước (${advanceDaysBounds.min}–${advanceDaysBounds.max} ngày), tuyệt đối không chiếm chỗ đã xác nhận, không vượt sức chứa máy và giữ nguyên thứ tự FIFO danh sách chờ.`
                : `Tier priority extends your advance booking horizon (${advanceDaysBounds.min}–${advanceDaysBounds.max} days); it never displaces confirmed seats, overrides machine capacity, or skips FIFO waitlists.`}
            </p>
          </div>
          <div>
            <p className="font-bold text-[#17181C] mb-1">
              {locale === 'vi' ? '2. Ưu đãi & Hoàn tiền chuẩn xác' : '2. Discounts & Historical Refunds'}
            </p>
            <p>
              {locale === 'vi'
                ? 'Mặc định không cộng dồn nhiều mã giảm giá trên cùng một đơn hàng. Hóa đơn lưu cố định giá thực thu tại thời điểm thanh toán; mọi giao dịch hoàn tiền đều giới hạn theo số tiền thực tế đã thu.'
                : 'Offers are non-stackable unless explicitly marked. Invoices snapshot actual net VND paid, and refunds strictly cap against historical collected amounts.'}
            </p>
          </div>
          <div>
            <p className="font-bold text-[#17181C] mb-1">
              {locale === 'vi' ? '3. Vé khách mời có kiểm soát sức chứa' : '3. Capacity-Checked Guest Passes'}
            </p>
            <p>
              {locale === 'vi'
                ? 'Khách mời đi cùng phải đăng ký định danh, chỉ sử dụng một lần và chiếm suất phòng/máy thực tế như hội viên khi tham gia lớp nhóm.'
                : 'Sponsored guests are registered by name, single-use, and reserve an actual room/equipment slot when joining group sessions.'}
            </p>
          </div>
        </div>
      </Surface>

      {/* Section H — Authenticated Member Card, Tier & Benefit Usage History */}
      {loggedInMember && memberIdentity && (
        <Surface className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-[#17181C]" />
            <h3 className="font-display font-bold text-lg text-[#17181C]">
              {locale === 'vi'
                ? 'Lịch sử Phát hành Thẻ, Phân hạng & Sử dụng Đặc quyền'
                : 'Your Card Issuance, Tier & Privilege History'}
            </h3>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-2">
              <p className="font-bold text-[#17181C]">
                {locale === 'vi' ? 'Thẻ định danh đã cấp' : 'Issued Digital Cards'}
              </p>
              {memberIdentity.cardHistory.length === 0 ? (
                <p className="text-[#686D76]">
                  {locale === 'vi' ? 'Chưa phát hành thẻ.' : 'No cards issued yet.'}
                </p>
              ) : (
                memberIdentity.cardHistory.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 py-1 border-b border-[#E9EAEE] last:border-0">
                    <div>
                      <p className="font-mono-tabular font-bold text-[#17181C]">{c.cardNumber}</p>
                      <p className="text-[11px] text-[#686D76]">{formatDisplayDate(c.issuedAt, locale)}</p>
                    </div>
                    <MembershipCardStatusBadge status={c.status} locale={locale} />
                  </div>
                ))
              )}
            </div>

            <div className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-2">
              <p className="font-bold text-[#17181C]">
                {locale === 'vi' ? 'Lịch sử xét hạng' : 'Tier Assignment Log'}
              </p>
              {memberTierHistory.length === 0 ? (
                <p className="text-[#686D76]">
                  {locale === 'vi' ? 'Chưa có lịch sử phân hạng.' : 'No tier assignments yet.'}
                </p>
              ) : (
                memberTierHistory.slice(0, 5).map((a) => (
                  <div key={a.id} className="py-1 border-b border-[#E9EAEE] last:border-0">
                    <div className="flex items-center justify-between">
                      <MembershipTierBadge tierCode={a.tierCode} locale={locale} />
                      <span className="font-mono-tabular text-[11px] text-[#686D76]">
                        {formatDisplayDate(a.effectiveFrom, locale)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#686D76] mt-0.5">{a.reason}</p>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-2">
              <p className="font-bold text-[#17181C]">
                {locale === 'vi' ? 'Đặc quyền, Guest Pass & Tư vấn hạng' : 'Privileges, Guest Passes & Consultations'}
              </p>
              {memberGuestPasses.slice(0, 6).map((gp) => {
                const gpSes = gp.sessionId ? db.sessions.find((s) => s.id === gp.sessionId) : null;
                const effStatus = deriveEffectiveGuestPassStatus(db, gp);
                return (
                  <div key={gp.id} className="py-1.5 border-b border-[#E9EAEE] flex items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-semibold text-[#17181C] truncate">
                          {gp.passCode} · {gp.guestFullName}
                        </p>
                        <StatusBadge status={effStatus} locale={locale} />
                      </div>
                      <p className="font-mono-tabular text-[11px] text-[#686D76] truncate">
                        {gpSes ? `${locale === 'vi' ? gpSes.titleVi : gpSes.titleEn} · ${formatDisplayDateTime(gpSes.startTime, locale)}` : locale === 'vi' ? 'Sàn Gym Mở (Open Floor)' : 'Open Gym Floor'}
                        {gp.allocatedEquipmentId ? ` · ${gp.allocatedEquipmentId.toUpperCase()}` : ''}
                      </p>
                    </div>
                    {(effStatus === 'ISSUED' || effStatus === 'RESERVED') && (
                      <div className="flex items-center gap-1 shrink-0">
                        {upcomingGuestSessions.length > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRescheduleErr(null);
                              setReschedulePassId(gp.id);
                              setRescheduleTargetSessionId(
                                upcomingGuestSessions.find((s) => s.id !== gp.sessionId)?.id ??
                                  upcomingGuestSessions[0]?.id ??
                                  '',
                              );
                            }}
                          >
                            {locale === 'vi' ? 'Đổi buổi' : 'Reschedule'}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            try {
                              serviceGateway.cancelGuestPass(currentAccount, gp.id, 'Member cancelled guest pass');
                              soundEngine.play('ui.toggle');
                              pushToast({
                                kind: 'info',
                                title: locale === 'vi' ? 'Đã hủy Guest Pass & hoàn hạn mức tháng' : 'Guest Pass Cancelled',
                                detail: gp.passCode,
                              });
                            } catch (err) {
                              pushToast({
                                kind: 'error',
                                title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                              });
                            }
                          }}
                        >
                          {locale === 'vi' ? 'Hủy' : 'Cancel'}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}

              {memberUsages.slice(0, 3).map((u) => (
                <div key={u.id} className="py-1 border-b border-[#E9EAEE] last:border-0">
                  <p className="font-semibold text-[#17181C]">
                    {locale === 'vi' ? u.summaryVi : u.summaryEn}
                  </p>
                  <p className="font-mono-tabular text-[11px] text-[#686D76]">
                    {formatDisplayDateTime(u.usedAt, locale)}
                  </p>
                </div>
              ))}

              {memberUsages.length === 0 && memberGuestPasses.length === 0 && (
                <p className="text-[#686D76]">
                  {locale === 'vi' ? 'Chưa sử dụng ưu đãi hoặc vé khách mời nào.' : 'No redeemed offers or guest passes yet.'}
                </p>
              )}

              {/* Actionable Tier Consultation & Concierge Service Request (R7-11) */}
              {(memberIdentity.standing === 'ACTIVE' || memberIdentity.standing === 'EXPIRING_SOON') && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setServiceErr(null);
                    try {
                      const created = serviceGateway.requestTierService(currentAccount, {
                        memberId: loggedInMember.id,
                        category: serviceCategory,
                        topicVi: serviceTopic,
                        topicEn: serviceTopic,
                      });
                      soundEngine.play('membership.benefit.applied');
                      setServiceTopic('');
                      pushToast({
                        kind: 'success',
                        title: locale === 'vi' ? 'Đã gửi yêu cầu tư vấn đặc quyền' : 'Tier Service Request Submitted',
                        detail: created.topicVi,
                      });
                    } catch (err) {
                      setServiceErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
                    }
                  }}
                  className="pt-2 border-t border-[#E2E4E8] space-y-2"
                >
                  <p className="font-bold text-[#17181C]">
                    {locale === 'vi' ? 'Đặt lịch Tư vấn / Đặc quyền hạng' : 'Request Tier Consultation / Concierge'}
                  </p>
                  {serviceErr && <ErrorState message={serviceErr} />}
                  <SelectField
                    ariaLabel="Tier service category"
                    value={serviceCategory}
                    onChange={(v) => setServiceCategory(v as 'CONSULTATION' | 'CONCIERGE_SUPPORT')}
                    options={[
                      {
                        value: 'CONSULTATION',
                        label: locale === 'vi' ? 'Tư vấn thể chất & giáo án hạng thẻ' : 'Body Assessment & Training Consultation',
                      },
                      {
                        value: 'CONCIERGE_SUPPORT',
                        label: locale === 'vi' ? 'Hỗ trợ đặc quyền & ưu tiên lịch' : 'Tier Concierge & Scheduling Support',
                      },
                    ]}
                  />
                  <Input
                    label={locale === 'vi' ? 'Nội dung cần hỗ trợ' : 'Topic / Request Notes'}
                    value={serviceTopic}
                    onChange={(e) => setServiceTopic(e.target.value)}
                    placeholder={locale === 'vi' ? 'VD: Đặt buổi đánh giá thể chất quý...' : 'e.g., Schedule 1-on-1 studio check...'}
                    required
                  />
                  <Button type="submit" size="sm" variant="carbon" className="w-full">
                    {locale === 'vi' ? 'Gửi yêu cầu đặc quyền' : 'Submit Service Request'}
                  </Button>
                </form>
              )}

              {myServiceRequests.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  {myServiceRequests.slice(0, 3).map((sr) => (
                    <div key={sr.id} className="p-2 rounded bg-white border border-[#E9EAEE] flex items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-semibold text-[#17181C] truncate">{locale === 'vi' ? sr.topicVi : sr.topicEn}</p>
                          <StatusBadge status={sr.status} locale={locale} />
                        </div>
                        {sr.resolutionNote && (
                          <p className="text-[11px] text-[#686D76] truncate">{sr.resolutionNote}</p>
                        )}
                      </div>
                      {sr.status === 'REQUESTED' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            try {
                              serviceGateway.updateTierServiceRequest(currentAccount, {
                                requestId: sr.id,
                                status: 'CANCELLED',
                                resolutionNote: 'Cancelled by member',
                              });
                              soundEngine.play('ui.toggle');
                              pushToast({
                                kind: 'info',
                                title: locale === 'vi' ? 'Đã hủy yêu cầu tư vấn' : 'Consultation request cancelled',
                              });
                            } catch (err) {
                              soundEngine.play('action.error');
                              pushToast({
                                kind: 'error',
                                title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                              });
                            }
                          }}
                        >
                          {locale === 'vi' ? 'Hủy' : 'Cancel'}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Surface>
      )}

      {/* Expanded 360° Studio Modal when opened directly from Coverflow */}
      <Dialog
        open={studioModalOpen}
        onClose={() => setStudioModalOpen(false)}
        title={`KINETIQ CARD STUDIO 360° · ${selectedTier.code}`}
        subtitle={locale === 'vi' ? selectedTier.subtitleVi : selectedTier.subtitleEn}
      >
        <Suspense
          fallback={
            <div className="h-[380px] rounded-[12px] bg-[#111319] flex items-center justify-center text-xs text-white">
              Loading 3D Metal Card...
            </div>
          }
        >
          <CardStudio360
            tierCode={selectedTier.code}
            artwork={selectedArtwork}
            personalization={personalization}
            locale={locale}
            initialPreset="ANGLE_45"
            compactHeight
          />
        </Suspense>
      </Dialog>

      {/* Reschedule Guest Pass Dialog */}
      <Dialog
        open={Boolean(reschedulePassId)}
        onClose={() => setReschedulePassId(null)}
        title={locale === 'vi' ? 'Đổi buổi tập cho Guest Pass' : 'Reschedule Guest Pass Session'}
        subtitle={
          locale === 'vi'
            ? 'Tự động kiểm tra sức chứa phòng & thiết bị khả dụng trước khi chuyển lịch.'
            : 'Validates live room capacity and operational equipment before transferring slot.'
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!reschedulePassId || !rescheduleTargetSessionId) return;
            setRescheduleErr(null);
            try {
              const moved = serviceGateway.rescheduleGuestPass(
                currentAccount,
                reschedulePassId,
                rescheduleTargetSessionId,
              );
              soundEngine.play('booking.confirmed');
              pushToast({
                kind: 'success',
                title: locale === 'vi' ? 'Đã đổi buổi Guest Pass thành công' : 'Guest Pass Rescheduled',
                detail: moved.passCode,
              });
              setReschedulePassId(null);
            } catch (err) {
              soundEngine.play('action.error');
              setRescheduleErr(
                err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
              );
            }
          }}
          className="space-y-4"
        >
          {rescheduleErr && <ErrorState message={rescheduleErr} />}
          <SelectField
            label={locale === 'vi' ? 'Chọn buổi tập đích' : 'Select Target Session'}
            ariaLabel={locale === 'vi' ? 'Chọn buổi tập đích' : 'Select Target Session'}
            value={rescheduleTargetSessionId}
            onChange={setRescheduleTargetSessionId}
            options={upcomingGuestSessions.map((s) => {
              const cap = computeEffectiveSessionCapacity(db, s);
              return {
                value: s.id,
                label: `${locale === 'vi' ? s.titleVi : s.titleEn} · ${formatDisplayDateTime(s.startTime, locale)} (${cap.remainingSpots} chỗ trống)`,
              };
            })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReschedulePassId(null)}>
              {locale === 'vi' ? 'Đóng' : 'Close'}
            </Button>
            <Button type="submit" variant="solar">
              {locale === 'vi' ? 'Xác nhận đổi buổi' : 'Confirm Reschedule'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Guest Pass Issuance Dialog */}
      <Dialog
        open={guestDialogOpen}
        onClose={() => setGuestDialogOpen(false)}
        title={locale === 'vi' ? 'Phát hành Vé khách mời (Guest Pass)' : 'Issue Member Guest Pass'}
        subtitle={
          memberIdentity?.effectiveTier
            ? `${memberIdentity.effectiveTier.code} · ${memberIdentity.guestPassesRemainingThisMonth} remaining this month`
            : undefined
        }
      >
        <form onSubmit={handleIssueGuestPass} className="space-y-4">
          {guestErr && <ErrorState message={guestErr} />}
          <Input
            label={locale === 'vi' ? 'Họ tên khách mời' : 'Guest Full Name'}
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            required
          />
          <Input
            label={locale === 'vi' ? 'Số điện thoại khách mời' : 'Guest Phone Number'}
            value={guestPhone}
            onChange={(e) => setGuestPhone(e.target.value)}
            required
          />
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#17181C]">
              {locale === 'vi' ? 'Phạm vi tham gia (kiểm tra sức chứa thực tế)' : 'Access Scope (capacity-checked)'}
            </label>
            <SelectField
              ariaLabel={locale === 'vi' ? 'Chọn buổi tập cho khách mời' : 'Select session for guest pass'}
              value={guestSessionId}
              onChange={setGuestSessionId}
              options={[
                {
                  value: 'OPEN_FLOOR',
                  label: locale === 'vi' ? 'Tập sàn Gym mở (Open Floor)' : 'Open Gym Floor Visit',
                },
                ...upcomingGuestSessions.map((s) => {
                  const cap = computeEffectiveSessionCapacity(db, s);
                  return {
                    value: s.id,
                    label: `${locale === 'vi' ? s.titleVi : s.titleEn} · ${formatDisplayDateTime(s.startTime, locale)} (${cap.remainingSpots} chỗ trống)`,
                  };
                }),
              ]}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setGuestDialogOpen(false)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button type="submit" variant="solar">
              {locale === 'vi' ? 'Xác nhận cấp Guest Pass' : 'Confirm Guest Pass'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
