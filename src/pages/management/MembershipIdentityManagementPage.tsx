import React, { Suspense, lazy, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Gift,
  Lock,
  Palette,
  Plus,
  RefreshCcw,
  Sparkles,
} from 'lucide-react';
import {
  createDefaultMembershipIdentityCatalog,
  evaluateMemberIdentity,
  formatCardSerial,
} from '../../domains/membership/tierDomain';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  addDaysIso,
  formatDisplayDate,
  formatVnd,
} from '../../domains/shared/time';
import {
  CardEmblemVariant,
  CardEngravingPattern,
  CardFinishPreset,
  MembershipTierCode,
} from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { PageHeader, SelectField } from '../../shared/ui/Controls';
import {
  MembershipCardStatusBadge,
  MembershipStandingBadge,
  MembershipTierBadge,
} from '../../shared/ui/MembershipIdentityBadges';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  SearchField,
  StatusBadge,
  Surface,
  Tabs,
  useToastStore,
} from '../../shared/ui/Primitives';

const CardStudio360 = lazy(() =>
  import('../../widgets/membership-card/CardStudio360').then((m) => ({
    default: m.CardStudio360,
  })),
);

export const MembershipIdentityManagementPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const actor = useCurrentAccount();
  const pushToast = useToastStore((s) => s.push);

  const [activeTab, setActiveTab] = useState('OVERVIEW');
  const [tierFilter, setTierFilter] = useState<string>('ALL');
  const [standingFilter, setStandingFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const catalog = useMemo(() => createDefaultMembershipIdentityCatalog(), []);
  const tiers = db.membershipTiers?.length ? db.membershipTiers : catalog.membershipTiers;
  const policies = db.tierPolicies?.length ? db.tierPolicies : catalog.tierPolicies;
  const artworks = db.cardArtworks?.length ? db.cardArtworks : catalog.cardArtworks;
  const offers = db.promotionalOffers?.length ? db.promotionalOffers : catalog.promotionalOffers;

  // Evaluate all members through authoritative shared selector
  const memberIdentities = useMemo(
    () =>
      db.members.map((m) => ({
        member: m,
        identity: evaluateMemberIdentity(db, m.id),
      })),
    [db],
  );

  const kpis = useMemo(() => {
    const counts = {
      total: memberIdentities.length,
      ACTIVE: 0,
      EXPIRING_SOON: 0,
      REGISTERED: 0,
      FROZEN: 0,
      EXPIRED: 0,
      SUSPENDED: 0,
      TERMINATED: 0,
      byTier: { CORE: 0, PRO: 0, ELITE: 0, APEX: 0 } as Record<MembershipTierCode, number>,
      activeCards: (db.membershipCards ?? []).filter((c) => c.status === 'ACTIVE').length,
      usagesCount: (db.benefitUsages ?? []).length,
    };
    for (const { identity } of memberIdentities) {
      counts[identity.standing] += 1;
      if (identity.effectiveTier) {
        counts.byTier[identity.effectiveTier.code] += 1;
      }
    }
    return counts;
  }, [memberIdentities, db.membershipCards, db.benefitUsages]);

  // Tab 2: Tier Policy Editor state
  const [editTierCode, setEditTierCode] = useState<MembershipTierCode>('ELITE');
  const currentTierPol = useMemo(
    () =>
      policies.find((p) => p.tierCode === editTierCode && p.isCurrent) ??
      policies.find((p) => p.tierCode === editTierCode)!,
    [policies, editTierCode],
  );
  const [polAdvanceDays, setPolAdvanceDays] = useState<string>(String(currentTierPol.bookingAdvanceDays));
  const [polDiscountPct, setPolDiscountPct] = useState<string>(String(currentTierPol.addonDiscountPercent));
  const [polGuestPasses, setPolGuestPasses] = useState<string>(String(currentTierPol.monthlyGuestPassAllowance));
  const [polReason, setPolReason] = useState('');
  const [polPreview, setPolPreview] = useState<{
    currentMembersInTier: number;
    projectedMembersInTier: number;
    affectedMemberIds: string[];
  } | null>(null);

  const syncTierForm = (code: MembershipTierCode) => {
    setEditTierCode(code);
    const p =
      policies.find((x) => x.tierCode === code && x.isCurrent) ??
      policies.find((x) => x.tierCode === code)!;
    setPolAdvanceDays(String(p.bookingAdvanceDays));
    setPolDiscountPct(String(p.addonDiscountPercent));
    setPolGuestPasses(String(p.monthlyGuestPassAllowance));
    setPolPreview(null);
  };

  // Tab 3: 3D Card Artwork Designer state
  const [designTierCode, setDesignTierCode] = useState<MembershipTierCode>('APEX');
  const currentTierArt = useMemo(() => {
    const t = tiers.find((x) => x.code === designTierCode)!;
    return (
      artworks.find((a) => a.id === t.activeArtworkVersionId) ??
      artworks.find((a) => a.tierCode === designTierCode)!
    );
  }, [tiers, artworks, designTierCode]);

  const [artFinish, setArtFinish] = useState<CardFinishPreset>(currentTierArt.finishPreset);
  const [artEmblem, setArtEmblem] = useState<CardEmblemVariant>(currentTierArt.emblemVariant);
  const [artPattern, setArtPattern] = useState<CardEngravingPattern>(currentTierArt.engravingPattern);
  const [artShowCode, setArtShowCode] = useState<boolean>(currentTierArt.showMemberCode);
  const [artShowValid, setArtShowValid] = useState<boolean>(currentTierArt.showValidUntil);
  const [artShowQr, setArtShowQr] = useState<boolean>(currentTierArt.showQrOnBack);
  const [artNote, setArtNote] = useState('Refined Phase 7 metallic edition');

  const syncDesignerTier = (code: MembershipTierCode) => {
    setDesignTierCode(code);
    const t = tiers.find((x) => x.code === code)!;
    const a =
      artworks.find((x) => x.id === t.activeArtworkVersionId) ??
      artworks.find((x) => x.tierCode === code)!;
    setArtFinish(a.finishPreset);
    setArtEmblem(a.emblemVariant);
    setArtPattern(a.engravingPattern);
    setArtShowCode(a.showMemberCode);
    setArtShowValid(a.showValidUntil);
    setArtShowQr(a.showQrOnBack);
  };

  // Tab 4: Card Lifecycle Modal state
  const [cardModalTarget, setCardModalTarget] = useState<{
    memberId: string;
    memberName: string;
    action: 'ISSUE' | 'REPLACE' | 'SUSPEND' | 'REVOKE' | 'RESTORE';
  } | null>(null);
  const [cardActionReason, setCardActionReason] = useState('');
  const [cardActionErr, setCardActionErr] = useState<string | null>(null);

  // Tab 5: Create Promotional Offer Modal state
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [offCode, setOffCode] = useState('');
  const [offTitleVi, setOffTitleVi] = useState('');
  const [offTierCode, setOffTierCode] = useState<MembershipTierCode>('ELITE');
  const [offPlanId, setOffPlanId] = useState(db.plans[0]?.id ?? 'plan_pilates_8');
  const [offPct, setOffPct] = useState('10');
  const [offErr, setOffErr] = useState<string | null>(null);
  const [overviewPage, setOverviewPage] = useState(1);
  const overviewPageSize = 15;

  // Audited Consultation Amendment Modal state (Phase 9 §4.4)
  const [amendTargetId, setAmendTargetId] = useState<string | null>(null);
  const [amendStatus, setAmendStatus] = useState<'COMPLETED' | 'SCHEDULED'>('COMPLETED');
  const [amendNote, setAmendNote] = useState('');
  const [amendReason, setAmendReason] = useState('');
  const [amendErr, setAmendErr] = useState<string | null>(null);

  const filteredIdentities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memberIdentities.filter(({ member, identity }) => {
      if (tierFilter !== 'ALL') {
        if (tierFilter === 'UNTIERED' && identity.effectiveTier) return false;
        if (tierFilter !== 'UNTIERED' && identity.effectiveTier?.code !== tierFilter) return false;
      }
      if (standingFilter !== 'ALL' && identity.standing !== standingFilter) return false;
      if (!q) return true;
      return (
        member.fullName.toLowerCase().includes(q) ||
        member.memberCode.toLowerCase().includes(q) ||
        (identity.activeCard?.cardNumber.toLowerCase().includes(q) ?? false)
      );
    });
  }, [memberIdentities, tierFilter, standingFilter, search]);

  const overviewTotalPages = Math.max(1, Math.ceil(filteredIdentities.length / overviewPageSize));
  const safeOverviewPage = Math.min(overviewPage, overviewTotalPages);
  const pagedIdentities = filteredIdentities.slice(
    (safeOverviewPage - 1) * overviewPageSize,
    safeOverviewPage * overviewPageSize,
  );

  const handlePublishTierPolicy = () => {
    try {
      const created = serviceGateway.publishTierPolicyVersion(actor, {
        tierCode: editTierCode,
        eligiblePlanIds: currentTierPol.eligiblePlanIds,
        bookingAdvanceDays: Number(polAdvanceDays),
        addonDiscountPercent: Number(polDiscountPct),
        monthlyGuestPassAllowance: Number(polGuestPasses),
        changeReason: polReason,
      });
      soundEngine.play('action.success');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã ban hành phiên bản chính sách mới' : 'Published Tier Policy Version',
        detail: `${created.id} (v${created.versionNumber})`,
        silent: true,
      });
      setPolReason('');
      setPolPreview(null);
    } catch (err) {
      soundEngine.play('action.error');
      pushToast({
        kind: 'error',
        title: locale === 'vi' ? 'Không thể lưu chính sách' : 'Policy update failed',
        detail: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
        silent: true,
      });
    }
  };

  const handleSaveAndPublishArtwork = (publishNow: boolean) => {
    try {
      const draftArt = serviceGateway.saveCardArtworkDraft(actor, {
        tierCode: designTierCode,
        finishPreset: artFinish,
        emblemVariant: artEmblem,
        engravingPattern: artPattern,
        showMemberCode: artShowCode,
        showValidUntil: artShowValid,
        showQrOnBack: artShowQr,
        accentHex: currentTierArt.accentHex,
        note: artNote,
      });
      if (publishNow) {
        serviceGateway.publishCardArtworkVersion(actor, draftArt.id);
        soundEngine.play('membership.card.issued');
        pushToast({
          kind: 'success',
          title: locale === 'vi' ? 'Đã xuất bản thiết kế thẻ 3D mới' : 'Published 3D Card Artwork',
          detail: `${draftArt.id} · ${designTierCode}`,
          silent: true,
        });
      } else {
        soundEngine.play('action.success');
        pushToast({
          kind: 'success',
          title: locale === 'vi' ? 'Đã lưu bản nháp thiết kế thẻ' : 'Saved Artwork Draft',
          detail: draftArt.id,
          silent: true,
        });
      }
    } catch (err) {
      soundEngine.play('action.error');
      pushToast({
        kind: 'error',
        title: 'Error',
        detail: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
        silent: true,
      });
    }
  };

  const handleConfirmCardAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardModalTarget) return;
    setCardActionErr(null);
    try {
      const res = serviceGateway.manageMemberCard(actor, {
        memberId: cardModalTarget.memberId,
        action: cardModalTarget.action,
        reason: cardActionReason,
      });
      soundEngine.play(
        cardModalTarget.action === 'SUSPEND' || cardModalTarget.action === 'REVOKE'
          ? 'membership.card.suspended'
          : 'membership.card.issued',
      );
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã cập nhật trạng thái thẻ' : 'Card Lifecycle Updated',
        detail: `${res.cardNumber} → ${res.status}`,
        silent: true,
      });
      setCardModalTarget(null);
      setCardActionReason('');
    } catch (err) {
      soundEngine.play('action.error');
      setCardActionErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const handleCreateOffer = (e: React.FormEvent) => {
    e.preventDefault();
    setOffErr(null);
    try {
      const created = serviceGateway.upsertPromotionalOffer(actor, {
        code: offCode,
        titleVi: offTitleVi,
        titleEn: offTitleVi,
        descriptionVi: `Ưu đãi ${offPct}% dành cho hạng ${offTierCode}`,
        descriptionEn: `${offPct}% privilege for ${offTierCode} tier`,
        eligibleTierCodes:
          offTierCode === 'PRO'
            ? ['PRO', 'ELITE', 'APEX']
            : offTierCode === 'ELITE'
              ? ['ELITE', 'APEX']
              : [offTierCode],
        applicablePlanIds: [offPlanId],
        discountType: 'PERCENT',
        discountValue: Number(offPct),
        maxDiscountVnd: 500000,
        usageLimitPerMember: 1,
        validFrom: db.demoClockIso,
        validUntil: addDaysIso(db.demoClockIso, 60),
        status: 'ACTIVE',
      });
      soundEngine.play('action.success');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã kích hoạt chương trình ưu đãi' : 'Promotional Offer Activated',
        detail: created.code,
        silent: true,
      });
      setOffCode('');
      setOffTitleVi('');
      setOfferModalOpen(false);
    } catch (err) {
      soundEngine.play('action.error');
      setOffErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'HỘI VIÊN & QUYỀN LỢI PHÂN HẠNG' : 'MEMBERSHIP IDENTITY & GOVERNANCE'}
        title={locale === 'vi' ? 'Quản trị Hạng thẻ, Thiết kế 3D & Đặc quyền' : 'Tier Architecture, 3D Cards & Privileges'}
        subtitle={
          locale === 'vi'
            ? 'Điều hành tập trung 4 hạng thẻ (CORE, PRO, ELITE, APEX), vòng đời thẻ định danh, phiên bản thiết kế kim loại 3D và chính sách ưu đãi.'
            : 'Centralized governance for 4 metal card tiers, member standing, 3D card artwork versions, and promotional offers.'
        }
        actions={
          <Button variant="solar" onClick={() => setOfferModalOpen(true)}>
            <Plus className="w-4 h-4" />
            <span>{locale === 'vi' ? 'Tạo ưu đãi hạng thẻ' : 'New Tier Offer'}</span>
          </Button>
        }
      />

      <Tabs
        activeId={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'OVERVIEW', label: locale === 'vi' ? 'Tổng quan & Phát hành thẻ' : 'Standing & Card Issuance' },
          { id: 'TIERS', label: locale === 'vi' ? 'Chính sách 4 Hạng' : 'Tier Policies' },
          { id: 'DESIGNER', label: locale === 'vi' ? 'Card Designer 3D' : '3D Card Designer' },
          { id: 'OFFERS', label: locale === 'vi' ? 'Ưu đãi & Lịch sử dùng' : 'Offers & Benefit Log' },
        ]}
      />

      {activeTab === 'OVERVIEW' && (
        <div className="space-y-5">
          {/* Clickable Authoritative KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
            {(
              [
                ['ALL', locale === 'vi' ? 'Tổng hồ sơ' : 'Total Members', kpis.total, 'text-[#17181C]'],
                ['ACTIVE', locale === 'vi' ? 'Đang hoạt động' : 'Active', kpis.ACTIVE, 'text-[#15803D]'],
                ['EXPIRING_SOON', locale === 'vi' ? 'Sắp hết hạn' : 'Expiring ≤14d', kpis.EXPIRING_SOON, 'text-[#9A6700]'],
                ['REGISTERED', locale === 'vi' ? 'Chưa kích hoạt' : 'Registered', kpis.REGISTERED, 'text-[#686D76]'],
                ['FROZEN', locale === 'vi' ? 'Đang bảo lưu' : 'Frozen', kpis.FROZEN, 'text-[#1D4ED8]'],
                ['EXPIRED', locale === 'vi' ? 'Đã hết hạn' : 'Expired', kpis.EXPIRED, 'text-[#B42318]'],
                ['SUSPENDED', locale === 'vi' ? 'Đình chỉ' : 'Suspended', kpis.SUSPENDED, 'text-[#912018]'],
                ['CARDS', locale === 'vi' ? 'Thẻ hiệu lực' : 'Active Cards', kpis.activeCards, 'text-[#17181C]'],
              ] as Array<[string, string, number, string]>
            ).map(([filterKey, label, val, colorCls]) => (
              <button
                key={filterKey}
                type="button"
                onClick={() => {
                  if (filterKey !== 'CARDS') setStandingFilter(filterKey);
                }}
                className={`p-3.5 rounded-[12px] bg-white border text-left transition-colors cursor-pointer ${
                  standingFilter === filterKey ? 'border-[#17181C] ring-1 ring-[#17181C]' : 'border-[#E2E4E8] hover:bg-[#F7F8FA]'
                }`}
              >
                <p className="text-[11px] text-[#686D76] truncate">{label}</p>
                <p className={`font-mono-tabular text-xl font-extrabold mt-1 ${colorCls}`}>{val}</p>
              </button>
            ))}
          </div>

          {/* Tier Distribution Bar */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(['CORE', 'PRO', 'ELITE', 'APEX'] as MembershipTierCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setTierFilter((prev) => (prev === code ? 'ALL' : code))}
                className={`p-4 rounded-[14px] border flex items-center justify-between cursor-pointer transition-colors ${
                  tierFilter === code
                    ? 'bg-[#17181C] text-white border-[#17181C]'
                    : 'bg-white text-[#17181C] border-[#E2E4E8] hover:bg-[#F7F8FA]'
                }`}
              >
                <div className="space-y-1 text-left">
                  <MembershipTierBadge tierCode={code} locale={locale} />
                  <p className={`text-xs ${tierFilter === code ? 'text-[#A8ADB8]' : 'text-[#686D76]'}`}>
                    {locale === 'vi' ? 'Hội viên đang giữ hạng' : 'Active tier holders'}
                  </p>
                </div>
                <span className="font-mono-tabular text-2xl font-black">{kpis.byTier[code]}</span>
              </button>
            ))}
          </div>

          {/* Member Identity & Card Lifecycle Directory */}
          <Surface className="p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <SearchField
                value={search}
                onChange={setSearch}
                placeholder={locale === 'vi' ? 'Tìm tên, mã hội viên, số serial thẻ...' : 'Search member, code, card serial...'}
                className="w-full sm:w-64"
              />
              <SelectField
                ariaLabel={locale === 'vi' ? 'Lọc theo hạng thẻ' : 'Filter by tier'}
                value={tierFilter}
                onChange={setTierFilter}
                className="w-full sm:w-44"
                options={[
                  { value: 'ALL', label: locale === 'vi' ? 'Mọi hạng thẻ' : 'All tiers' },
                  { value: 'APEX', label: 'APEX' },
                  { value: 'ELITE', label: 'ELITE' },
                  { value: 'PRO', label: 'PRO' },
                  { value: 'CORE', label: 'CORE' },
                  { value: 'UNTIERED', label: locale === 'vi' ? 'Chưa phân hạng' : 'Untiered' },
                ]}
              />
              <SelectField
                ariaLabel={locale === 'vi' ? 'Lọc theo trạng thái hội viên' : 'Filter by standing'}
                value={standingFilter}
                onChange={setStandingFilter}
                className="w-full sm:w-48"
                options={[
                  { value: 'ALL', label: locale === 'vi' ? 'Mọi tình trạng' : 'All standings' },
                  { value: 'ACTIVE', label: locale === 'vi' ? 'Đang hoạt động' : 'Active' },
                  { value: 'EXPIRING_SOON', label: locale === 'vi' ? 'Sắp hết hạn' : 'Expiring Soon' },
                  { value: 'REGISTERED', label: locale === 'vi' ? 'Chưa kích hoạt' : 'Registered' },
                  { value: 'FROZEN', label: locale === 'vi' ? 'Đang bảo lưu' : 'Frozen' },
                  { value: 'EXPIRED', label: locale === 'vi' ? 'Đã hết hạn' : 'Expired' },
                  { value: 'SUSPENDED', label: locale === 'vi' ? 'Đình chỉ' : 'Suspended' },
                ]}
              />
            </div>

            {pagedIdentities.length === 0 ? (
              <EmptyState
                title={locale === 'vi' ? 'Không có hội viên nào khớp bộ lọc' : 'No members match current filters'}
                description={locale === 'vi' ? 'Thử thay đổi hạng thẻ, tình trạng hoặc từ khóa tìm kiếm.' : 'Try adjusting tier, standing, or search query.'}
              />
            ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#565B64]">
                  <tr>
                    <th className="py-3 px-3">{locale === 'vi' ? 'Hội viên' : 'Member'}</th>
                    <th className="py-3 px-3">{locale === 'vi' ? 'Hạng hiệu lực' : 'Effective Tier'}</th>
                    <th className="py-3 px-3">{locale === 'vi' ? 'Tình trạng' : 'Standing'}</th>
                    <th className="py-3 px-3">{locale === 'vi' ? 'Thẻ định danh' : 'Card Serial & Status'}</th>
                    <th className="py-3 px-3 text-right">{locale === 'vi' ? 'Quản lý vòng đời thẻ' : 'Card Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EAEE]">
                  {pagedIdentities.map(({ member, identity }) => {
                    const card = identity.activeCard;
                    const canHaveCard = identity.standing === 'ACTIVE' || identity.standing === 'EXPIRING_SOON';
                    return (
                      <tr key={member.id}>
                        <td className="py-3 px-3">
                          <p className="font-semibold text-[#17181C]">{member.fullName}</p>
                          <p className="font-mono-tabular text-[11px] text-[#565B64]">{member.memberCode}</p>
                        </td>
                        <td className="py-3 px-3">
                          <MembershipTierBadge tierCode={identity.effectiveTier?.code} locale={locale} />
                        </td>
                        <td className="py-3 px-3">
                          <MembershipStandingBadge
                            standing={identity.standing}
                            daysRemaining={identity.daysRemaining}
                            locale={locale}
                          />
                        </td>
                        <td className="py-3 px-3 space-y-1">
                          {card && (
                            <p className="font-mono-tabular text-[11px] font-bold text-[#17181C]">
                              {card.cardNumber}
                            </p>
                          )}
                          <MembershipCardStatusBadge status={card?.status} locale={locale} />
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {!card && canHaveCard && (
                              <Button
                                size="sm"
                                variant="solar"
                                onClick={() =>
                                  setCardModalTarget({
                                    memberId: member.id,
                                    memberName: member.fullName,
                                    action: 'ISSUE',
                                  })
                                }
                              >
                                {locale === 'vi' ? 'Cấp thẻ' : 'Issue'}
                              </Button>
                            )}
                            {card && canHaveCard && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setCardModalTarget({
                                    memberId: member.id,
                                    memberName: member.fullName,
                                    action: 'REPLACE',
                                  })
                                }
                              >
                                <RefreshCcw className="w-3 h-3" />
                                <span>{locale === 'vi' ? 'Đổi thẻ' : 'Replace'}</span>
                              </Button>
                            )}
                            {card && card.status === 'ACTIVE' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setCardModalTarget({
                                    memberId: member.id,
                                    memberName: member.fullName,
                                    action: 'SUSPEND',
                                  })
                                }
                              >
                                {locale === 'vi' ? 'Tạm khóa' : 'Suspend'}
                              </Button>
                            )}
                            {card && card.status !== 'REVOKED' && card.status !== 'REPLACED' && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setCardModalTarget({
                                    memberId: member.id,
                                    memberName: member.fullName,
                                    action: 'REVOKE',
                                  })
                                }
                              >
                                {locale === 'vi' ? 'Thu hồi' : 'Revoke'}
                              </Button>
                            )}
                            {card && card.status === 'SUSPENDED' && canHaveCard && (
                              <Button
                                size="sm"
                                variant="carbon"
                                onClick={() =>
                                  setCardModalTarget({
                                    memberId: member.id,
                                    memberName: member.fullName,
                                    action: 'RESTORE',
                                  })
                                }
                              >
                                {locale === 'vi' ? 'Mở khóa' : 'Restore'}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={safeOverviewPage}
              totalPages={overviewTotalPages}
              onPageChange={setOverviewPage}
              totalItems={filteredIdentities.length}
              pageSize={overviewPageSize}
            />
            </>
            )}
          </Surface>
        </div>
      )}

      {activeTab === 'TIERS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Surface className="lg:col-span-5 p-6 space-y-4">
            <h3 className="font-display font-bold text-lg text-[#17181C]">
              {locale === 'vi' ? '4 Hạng Hội viên hiện hành' : 'Active Tier Hierarchy'}
            </h3>
            <div className="space-y-2.5">
              {tiers.map((t) => {
                const pol = policies.find((p) => p.tierCode === t.code && p.isCurrent);
                const active = t.code === editTierCode;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => syncTierForm(t.code)}
                    className={`w-full p-4 rounded-[12px] border text-left transition-colors cursor-pointer ${
                      active ? 'bg-[#17181C] text-white border-[#17181C]' : 'bg-[#F7F8FA] text-[#17181C] border-[#E2E4E8]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <MembershipTierBadge tierCode={t.code} locale={locale} />
                      <span className="font-mono-tabular text-xs font-bold">
                        {kpis.byTier[t.code]} {locale === 'vi' ? 'hội viên' : 'members'}
                      </span>
                    </div>
                    <p className={`text-xs mt-2 ${active ? 'text-[#D6DAE2]' : 'text-[#494D56]'}`}>
                      {pol?.bookingAdvanceDays}d booking · {pol?.addonDiscountPercent}% discount · {pol?.monthlyGuestPassAllowance} GP/mo
                    </p>
                  </button>
                );
              })}
            </div>
          </Surface>

          <Surface className="lg:col-span-7 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-[#17181C]">
                {locale === 'vi'
                  ? `Cấu hình Phiên bản Chính sách · ${editTierCode}`
                  : `Configure Policy Version · ${editTierCode}`}
              </h3>
              <span className="font-mono-tabular text-xs text-[#686D76]">
                Current: {currentTierPol.id} (v{currentTierPol.versionNumber})
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label={locale === 'vi' ? 'Mở đặt lịch trước (ngày)' : 'Advance Booking (days)'}
                type="number"
                value={polAdvanceDays}
                onChange={(e) => setPolAdvanceDays(e.target.value)}
              />
              <Input
                label={locale === 'vi' ? 'Chiết khấu thêm gói (%)' : 'Add-on Discount (%)'}
                type="number"
                value={polDiscountPct}
                onChange={(e) => setPolDiscountPct(e.target.value)}
              />
              <Input
                label={locale === 'vi' ? 'Guest Pass / tháng' : 'Monthly Guest Passes'}
                type="number"
                value={polGuestPasses}
                onChange={(e) => setPolGuestPasses(e.target.value)}
              />
            </div>

            <Input
              label={locale === 'vi' ? 'Lý do ban hành phiên bản mới (bắt buộc)' : 'Required Policy Change Reason'}
              value={polReason}
              onChange={(e) => setPolReason(e.target.value)}
              placeholder={locale === 'vi' ? 'Ví dụ: Điều chỉnh đặc quyền Quý 1/2027...' : 'e.g., Q1 privilege adjustment'}
            />

            {polPreview && (
              <div className="p-3.5 rounded-[12px] bg-[#FFF7D6] border border-[#F5B700]/45 text-xs space-y-1">
                <p className="font-bold text-[#17181C]">
                  {locale === 'vi' ? 'Kết quả Xem trước Tác động (Impact Preview):' : 'Policy Impact Preview:'}
                </p>
                <p className="text-[#494D56]">
                  {locale === 'vi'
                    ? `Số hội viên thuộc hạng ${editTierCode} hiện tại: ${polPreview.currentMembersInTier} → Sau áp dụng: ${polPreview.projectedMembersInTier}. Không hồi tố hóa đơn hay số dư buổi tập lịch sử.`
                    : `Current ${editTierCode} members: ${polPreview.currentMembersInTier} → Projected: ${polPreview.projectedMembersInTier}. Zero retroactive changes to historical invoices or credit balances.`}
                </p>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2.5">
              <Button
                variant="outline"
                onClick={() => {
                  const p = serviceGateway.previewTierPolicyChangeImpact(actor, {
                    tierCode: editTierCode,
                    eligiblePlanIds: currentTierPol.eligiblePlanIds,
                    bookingAdvanceDays: Number(polAdvanceDays),
                    addonDiscountPercent: Number(polDiscountPct),
                    monthlyGuestPassAllowance: Number(polGuestPasses),
                  });
                  setPolPreview(p);
                }}
              >
                {locale === 'vi' ? '1. Xem trước tác động' : '1. Preview Impact'}
              </Button>
              <Button variant="solar" onClick={handlePublishTierPolicy}>
                <CheckCircle2 className="w-4 h-4" />
                <span>{locale === 'vi' ? '2. Xác nhận & Ban hành v(n+1)' : '2. Publish New Policy Version'}</span>
              </Button>
            </div>

            {/* Actionable Tier Service & Consultation Queue (R7-11) */}
            <div className="pt-4 border-t border-[#E9EAEE] space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-display font-bold text-sm text-[#17181C]">
                  {locale === 'vi' ? 'Yêu cầu Tư vấn & Đặc quyền Concierge từ Hội viên' : 'Member Tier Consultation & Concierge Queue'}
                </h4>
                <span className="font-mono-tabular text-xs text-[#686D76]">
                  {(db.tierServiceRequests ?? []).length} requests
                </span>
              </div>
              {(db.tierServiceRequests ?? []).length === 0 ? (
                <p className="text-xs text-[#686D76]">
                  {locale === 'vi' ? 'Chưa có yêu cầu tư vấn hạng thẻ nào.' : 'No member consultation requests in queue.'}
                </p>
              ) : (
                <div className="divide-y divide-[#E9EAEE] text-xs">
                  {(db.tierServiceRequests ?? []).slice(0, 10).map((sr) => {
                    const reqMem = db.members.find((m) => m.id === sr.memberId);
                    const isLocked = sr.status === 'COMPLETED' || sr.status === 'CANCELLED';
                    return (
                      <div key={sr.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-[#17181C]">{reqMem?.fullName ?? sr.memberId}</span>
                            <MembershipTierBadge tierCode={sr.tierCode} locale={locale} />
                            <StatusBadge status={sr.status} locale={locale} />
                            {isLocked && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F0F1F3] border border-[#D5D8E0] text-[10px] font-semibold text-[#565B64]">
                                <Lock className="w-2.5 h-2.5" />
                                {locale === 'vi' ? 'Đã khóa' : 'Locked'}
                              </span>
                            )}
                          </div>
                          <p className="text-[#494D56]">{locale === 'vi' ? sr.topicVi : sr.topicEn}</p>
                          {sr.resolutionNote && (
                            <p className="text-[11px] text-[#565B64]">
                              {sr.resolutionNote}
                              {sr.amendments?.length
                                ? ` · (${sr.amendments.length} ${locale === 'vi' ? 'bản đính chính' : 'amendments'})`
                                : ''}
                            </p>
                          )}
                        </div>
                        <div className="flex gap-1.5">
                          {sr.status === 'REQUESTED' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                try {
                                  serviceGateway.updateTierServiceRequest(actor, {
                                    requestId: sr.id,
                                    status: 'SCHEDULED',
                                    resolutionNote: 'Confirmed concierge appointment',
                                  });
                                  pushToast({ kind: 'info', title: locale === 'vi' ? 'Đã xác nhận lịch tư vấn' : 'Scheduled service request', silent: true });
                                } catch (err) {
                                  pushToast({ kind: 'error', title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err) });
                                }
                              }}
                            >
                              {locale === 'vi' ? 'Xác nhận lịch' : 'Schedule'}
                            </Button>
                          )}
                          {(sr.status === 'REQUESTED' || sr.status === 'SCHEDULED') && (
                            <Button
                              size="sm"
                              variant="solar"
                              onClick={() => {
                                try {
                                  serviceGateway.updateTierServiceRequest(actor, {
                                    requestId: sr.id,
                                    status: 'COMPLETED',
                                    resolutionNote: 'Completed by tier coordinator',
                                  });
                                  pushToast({ kind: 'success', title: locale === 'vi' ? 'Đã hoàn tất & khóa hồ sơ tư vấn' : 'Completed & locked consultation', silent: true });
                                } catch (err) {
                                  pushToast({ kind: 'error', title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err) });
                                }
                              }}
                            >
                              {locale === 'vi' ? 'Hoàn tất' : 'Complete'}
                            </Button>
                          )}
                          {isLocked && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setAmendTargetId(sr.id);
                                setAmendStatus(sr.status === 'COMPLETED' ? 'COMPLETED' : 'SCHEDULED');
                                setAmendNote(sr.resolutionNote ?? '');
                                setAmendReason('');
                                setAmendErr(null);
                              }}
                            >
                              {locale === 'vi' ? 'Đính chính / Mở lại' : 'Amend / Reopen'}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Surface>
        </div>
      )}

      {activeTab === 'DESIGNER' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7">
            <Suspense
              fallback={
                <div className="h-[440px] rounded-[16px] bg-[#111319] flex items-center justify-center text-xs text-white">
                  Loading 3D Card Studio...
                </div>
              }
            >
              <CardStudio360
                tierCode={designTierCode}
                artwork={{
                  ...currentTierArt,
                  id: `${currentTierArt.id}_preview`,
                  finishPreset: artFinish,
                  emblemVariant: artEmblem,
                  engravingPattern: artPattern,
                  showMemberCode: artShowCode,
                  showValidUntil: artShowValid,
                  showQrOnBack: artShowQr,
                }}
                personalization={{
                  holderName: 'KINETIQ MEMBER',
                  memberCodeDisplay: 'KNTQ-0001',
                  cardNumber: formatCardSerial(designTierCode, '0001', 1),
                  issuedLabel: '15/12/2026',
                  validUntilLabel: '15/12/2027',
                  qrSeed: `DESIGNER-PREVIEW-${designTierCode}`,
                  isSpecimen: true,
                }}
                locale={locale}
                initialPreset="ANGLE_45"
              />
            </Suspense>
          </div>

          <Surface className="lg:col-span-5 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Palette className="w-5 h-5 text-[#17181C]" />
              <h3 className="font-display font-bold text-lg text-[#17181C]">
                {locale === 'vi' ? 'Cấu hình Chế tác Thẻ Kim loại 3D' : '3D Metal Card Artwork Configurator'}
              </h3>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-[#17181C]">
                  {locale === 'vi' ? 'Hạng thẻ chỉnh sửa' : 'Target Tier'}
                </label>
                <SelectField
                  ariaLabel="Target card tier"
                  value={designTierCode}
                  onChange={(v) => syncDesignerTier(v as MembershipTierCode)}
                  options={[
                    { value: 'CORE', label: 'CORE — Platinum Essential' },
                    { value: 'PRO', label: 'PRO — Platinum Performance' },
                    { value: 'ELITE', label: 'ELITE — Black Gold Exclusive' },
                    { value: 'APEX', label: 'APEX — Black Gold Prestige' },
                  ]}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#17181C]">
                  {locale === 'vi' ? 'Bề mặt vật liệu kim loại (PBR Finish)' : 'Metallic Finish Preset'}
                </label>
                <SelectField
                  ariaLabel="Metallic finish preset"
                  value={artFinish}
                  onChange={(v) => setArtFinish(v as CardFinishPreset)}
                  options={[
                    { value: 'SATIN_PLATINUM', label: 'Satin Platinum Silver' },
                    { value: 'BRUSHED_TITANIUM', label: 'Brushed Anisotropic Titanium' },
                    { value: 'CARBON_BRUSHED_GOLD', label: 'Carbon Black & Brushed 18K Gold' },
                    { value: 'OBSIDIAN_MIRROR_GOLD', label: 'Deep Obsidian & Polished Gold' },
                  ]}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#17181C]">
                  {locale === 'vi' ? 'Cấu trúc huy hiệu dập nổi 3D' : '3D Embossed Crest Variant'}
                </label>
                <SelectField
                  ariaLabel="3D embossed crest"
                  value={artEmblem}
                  onChange={(v) => setArtEmblem(v as CardEmblemVariant)}
                  options={[
                    { value: 'MINIMAL_BAR', label: 'Minimal Precision Bar & Diamond' },
                    { value: 'TWIN_CHEVRON', label: 'Twin Velocity Chevrons' },
                    { value: 'HEX_CREST', label: 'Sculptural Hexagonal Gold Shield' },
                    { value: 'SOVEREIGN_APEX', label: 'Sovereign Crown & Full Bezel Frame' },
                  ]}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#17181C]">
                  {locale === 'vi' ? 'Hoa văn khắc chìm (Normal Engraving)' : 'Micro-Engraving Pattern'}
                </label>
                <SelectField
                  ariaLabel="Engraving pattern"
                  value={artPattern}
                  onChange={(v) => setArtPattern(v as CardEngravingPattern)}
                  options={[
                    { value: 'LINEAR_PRECISION', label: 'Linear Precision Grooves' },
                    { value: 'ANISOTROPIC_GRID', label: 'Architectural Diagonal Grid' },
                    { value: 'RADIAL_STRATA', label: 'Radial Acoustic Strata' },
                    { value: 'GUILLOCHE_WAVE', label: 'Guilloché Security Waves' },
                  ]}
                />
              </div>

              <div className="space-y-1.5 pt-1 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={artShowCode} onChange={(e) => setArtShowCode(e.target.checked)} />
                  <span>{locale === 'vi' ? 'Khắc mã serial & ID hội viên mặt trước' : 'Display card serial & member ID on front'}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={artShowValid} onChange={(e) => setArtShowValid(e.target.checked)} />
                  <span>{locale === 'vi' ? 'Hiển thị hạn hiệu lực (VALID THRU)' : 'Display VALID THRU date'}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={artShowQr} onChange={(e) => setArtShowQr(e.target.checked)} />
                  <span>{locale === 'vi' ? 'Tích hợp mã QR định danh ở mặt sau' : 'Engrave simulated QR pass on back face'}</span>
                </label>
              </div>

              <Input
                label={locale === 'vi' ? 'Ghi chú phiên bản Artwork' : 'Artwork Release Note'}
                value={artNote}
                onChange={(e) => setArtNote(e.target.value)}
              />

              <p className="text-[11px] text-[#686D76]">
                {locale === 'vi'
                  ? 'Lưu ý quản trị: Xuất bản artwork mới chỉ cập nhật hình thức thẻ 3D, tuyệt đối không thay đổi số buổi tập hay hợp đồng của hội viên.'
                  : 'Governance rule: Publishing card artwork updates visual presentation only and never alters member credits or contracts.'}
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="outline" onClick={() => handleSaveAndPublishArtwork(false)}>
                  {locale === 'vi' ? 'Lưu bản nháp' : 'Save Draft'}
                </Button>
                <Button variant="solar" onClick={() => handleSaveAndPublishArtwork(true)}>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{locale === 'vi' ? 'Xuất bản Artwork mới' : 'Publish Artwork Version'}</span>
                </Button>
              </div>
            </div>
          </Surface>
        </div>
      )}

      {activeTab === 'OFFERS' && (
        <div className="space-y-5">
          <Surface className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gift className="w-5 h-5 text-[#9A6700]" />
                <h3 className="font-display font-bold text-base text-[#17181C]">
                  {locale === 'vi' ? 'Danh mục Chiến dịch Ưu đãi theo Hạng' : 'Tier Promotional Campaigns'}
                </h3>
              </div>
              <span className="font-mono-tabular text-xs text-[#686D76]">
                {kpis.usagesCount} {locale === 'vi' ? 'lượt đặc quyền đã quyết toán' : 'settled privilege usages'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
                  <tr>
                    <th className="py-3 px-3">Code</th>
                    <th className="py-3 px-3">{locale === 'vi' ? 'Chương trình' : 'Campaign'}</th>
                    <th className="py-3 px-3">{locale === 'vi' ? 'Hạng áp dụng' : 'Eligible Tiers'}</th>
                    <th className="py-3 px-3">{locale === 'vi' ? 'Mức giảm' : 'Benefit'}</th>
                    <th className="py-3 px-3">{locale === 'vi' ? 'Đã dùng' : 'Redeemed'}</th>
                    <th className="py-3 px-3">{locale === 'vi' ? 'Trạng thái' : 'Status'}</th>
                    <th className="py-3 px-3 text-right">{locale === 'vi' ? 'Điều khiển' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EAEE]">
                  {offers.map((off) => (
                    <tr key={off.id}>
                      <td className="py-3 px-3 font-mono-tabular font-bold">{off.code}</td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-[#17181C]">{locale === 'vi' ? off.titleVi : off.titleEn}</p>
                        <p className="text-[11px] text-[#686D76]">
                          {formatDisplayDate(off.validFrom, locale)} → {formatDisplayDate(off.validUntil, locale)}
                        </p>
                      </td>
                      <td className="py-3 px-3 font-mono-tabular">{off.eligibleTierCodes.join(', ')}</td>
                      <td className="py-3 px-3 font-mono-tabular font-bold">
                        {off.discountType === 'PERCENT'
                          ? `${off.discountValue}%`
                          : formatVnd(off.discountValue, locale)}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular">
                        {off.totalRedeemedCount}
                        {off.totalRedemptionCap ? `/${off.totalRedemptionCap}` : ''}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular font-semibold">{off.status}</td>
                      <td className="py-3 px-3 text-right">
                        {off.status === 'ACTIVE' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              serviceGateway.transitionPromotionalOfferStatus(actor, off.id, 'PAUSED', 'Paused by manager');
                              pushToast({ kind: 'info', title: 'Offer paused', detail: off.code });
                            }}
                          >
                            {locale === 'vi' ? 'Tạm dừng' : 'Pause'}
                          </Button>
                        )}
                        {off.status === 'PAUSED' && (
                          <Button
                            size="sm"
                            variant="carbon"
                            onClick={() => {
                              serviceGateway.transitionPromotionalOfferStatus(actor, off.id, 'ACTIVE', 'Resumed by manager');
                              pushToast({ kind: 'success', title: 'Offer resumed', detail: off.code });
                            }}
                          >
                            {locale === 'vi' ? 'Kích hoạt lại' : 'Resume'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Surface>
        </div>
      )}

      {/* Card Lifecycle Action Confirmation Dialog */}
      <Dialog
        open={Boolean(cardModalTarget)}
        onClose={() => setCardModalTarget(null)}
        title={
          cardModalTarget
            ? `${cardModalTarget.action} · ${cardModalTarget.memberName}`
            : ''
        }
      >
        <form onSubmit={handleConfirmCardAction} className="space-y-4">
          {cardActionErr && <ErrorState message={cardActionErr} />}
          <p className="text-xs text-[#494D56]">
            {locale === 'vi'
              ? 'Thao tác này được ghi nhận vào Nhật ký Kiểm toán (Audit Log). Cấp lại thẻ thay thế không làm thay đổi số dư buổi tập hoặc tạo thêm hợp đồng.'
              : 'This action is recorded in the immutable Audit Log. Replacing a card never grants duplicate credits or contracts.'}
          </p>
          <Input
            label={locale === 'vi' ? 'Lý do thực hiện (bắt buộc)' : 'Required Governance Reason'}
            value={cardActionReason}
            onChange={(e) => setCardActionReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCardModalTarget(null)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button type="submit" variant="carbon">
              {locale === 'vi' ? 'Xác nhận thực hiện' : 'Confirm'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* New Promotional Offer Dialog */}
      <Dialog
        open={offerModalOpen}
        onClose={() => setOfferModalOpen(false)}
        title={locale === 'vi' ? 'Tạo Chiến dịch Ưu đãi Hạng Thẻ' : 'Create Tier Promotional Offer'}
      >
        <form onSubmit={handleCreateOffer} className="space-y-4">
          {offErr && <ErrorState message={offErr} />}
          <Input
            label={locale === 'vi' ? 'Mã ưu đãi (Code)' : 'Offer Code'}
            value={offCode}
            onChange={(e) => setOffCode(e.target.value)}
            placeholder="ELITE-SPRING-12"
            required
          />
          <Input
            label={locale === 'vi' ? 'Tên chương trình ưu đãi' : 'Campaign Title'}
            value={offTitleVi}
            onChange={(e) => setOffTitleVi(e.target.value)}
            placeholder={locale === 'vi' ? 'Ưu đãi Hắc kim Mùa Xuân 12%' : 'Spring Black Gold 12% Privilege'}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#17181C]">
                {locale === 'vi' ? 'Từ hạng' : 'Minimum Tier'}
              </label>
              <SelectField
                ariaLabel="Minimum eligible tier"
                value={offTierCode}
                onChange={(v) => setOffTierCode(v as MembershipTierCode)}
                options={[
                  { value: 'CORE', label: 'CORE' },
                  { value: 'PRO', label: 'PRO+' },
                  { value: 'ELITE', label: 'ELITE+' },
                  { value: 'APEX', label: 'APEX Only' },
                ]}
              />
            </div>
            <Input
              label={locale === 'vi' ? 'Mức giảm (%)' : 'Discount (%)'}
              type="number"
              value={offPct}
              onChange={(e) => setOffPct(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#17181C]">
              {locale === 'vi' ? 'Gói hội viên áp dụng' : 'Applicable Membership Plan'}
            </label>
            <SelectField
              ariaLabel="Applicable plan"
              value={offPlanId}
              onChange={setOffPlanId}
              options={db.plans.map((p) => ({
                value: p.id,
                label: locale === 'vi' ? p.nameVi : p.nameEn,
              }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOfferModalOpen(false)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button type="submit" variant="solar">
              <Award className="w-4 h-4" />
              <span>{locale === 'vi' ? 'Kích hoạt ưu đãi' : 'Activate Offer'}</span>
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Audited Consultation Amendment / Reopen Dialog (Phase 9 §4.4) */}
      <Dialog
        open={Boolean(amendTargetId)}
        onClose={() => setAmendTargetId(null)}
        title={locale === 'vi' ? 'Đính chính / Mở lại hồ sơ tư vấn đã khóa' : 'Amend / Reopen Locked Consultation'}
        subtitle={
          locale === 'vi'
            ? 'Bảo toàn dữ liệu hoàn tất ban đầu và ghi vết bắt buộc vào lịch sử kiểm toán.'
            : 'Preserves original record snapshot and writes a mandatory audit trail entry.'
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!amendTargetId) return;
            setAmendErr(null);
            try {
              serviceGateway.amendTierServiceRequest(actor, {
                requestId: amendTargetId,
                newStatus: amendStatus,
                newResolutionNote: amendNote,
                reason: amendReason,
              });
              setAmendTargetId(null);
              pushToast({
                kind: 'success',
                title: locale === 'vi' ? 'Đã lưu bản đính chính hồ sơ tư vấn' : 'Consultation amendment recorded',
              });
            } catch (err) {
              setAmendErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
            }
          }}
          className="space-y-4"
        >
          {amendErr && <ErrorState message={amendErr} />}
          <SelectField
            label={locale === 'vi' ? 'Trạng thái sau đính chính' : 'Status After Amendment'}
            value={amendStatus}
            onChange={(v) => setAmendStatus(v as 'COMPLETED' | 'SCHEDULED')}
            options={[
              { value: 'COMPLETED', label: locale === 'vi' ? 'Giữ COMPLETED (Bổ sung ghi chú đính chính)' : 'Keep COMPLETED (Add Amended Note)' },
              { value: 'SCHEDULED', label: locale === 'vi' ? 'Mở lại SCHEDULED (Hẹn lại buổi tư vấn)' : 'Reopen to SCHEDULED' },
            ]}
          />
          <Input
            label={locale === 'vi' ? 'Nội dung kết quả cập nhật' : 'Updated Resolution Note'}
            value={amendNote}
            onChange={(e) => setAmendNote(e.target.value)}
            required
          />
          <Input
            label={locale === 'vi' ? 'Lý do đính chính / mở lại (bắt buộc)' : 'Mandatory Amendment Reason'}
            value={amendReason}
            onChange={(e) => setAmendReason(e.target.value)}
            placeholder={locale === 'vi' ? 'VD: Bổ sung khuyến nghị chấn thương vai sau kiểm tra lại' : 'e.g., Added shoulder mobility follow-up note'}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAmendTargetId(null)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button type="submit" variant="carbon">
              {locale === 'vi' ? 'Lưu đính chính có kiểm toán' : 'Commit Audited Amendment'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
