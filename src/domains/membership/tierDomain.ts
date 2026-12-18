import { getVnDateKey, parseMs } from '../shared/time';
import {
  AccountStatus,
  AppliedDiscountSnapshot,
  CardArtworkVersion,
  KinetiqDatabaseState,
  Membership,
  MembershipCard,
  MembershipStanding,
  MembershipTier,
  MembershipTierCode,
  MembershipTierPolicyVersion,
  PromotionalOffer,
} from '../shared/types';

export const TIER_ORDER: MembershipTierCode[] = ['CORE', 'PRO', 'ELITE', 'APEX'];

export function getTierRank(code: MembershipTierCode): number {
  return TIER_ORDER.indexOf(code) + 1;
}

export function createDefaultMembershipIdentityCatalog() {
  const createdIso = '2026-01-01T00:00:00+07:00';

  const cardArtworks: CardArtworkVersion[] = [
    {
      id: 'art_core_v1',
      tierId: 'tier_core',
      tierCode: 'CORE',
      versionNumber: 1,
      status: 'PUBLISHED',
      finishPreset: 'SATIN_PLATINUM',
      emblemVariant: 'MINIMAL_BAR',
      engravingPattern: 'LINEAR_PRECISION',
      showMemberCode: true,
      showValidUntil: true,
      showQrOnBack: true,
      accentHex: '#D9DDE3',
      note: 'Platinum Essential satin silver anodized release',
      createdByActorId: 'acc_manager',
      createdAt: createdIso,
      publishedAt: createdIso,
    },
    {
      id: 'art_pro_v1',
      tierId: 'tier_pro',
      tierCode: 'PRO',
      versionNumber: 1,
      status: 'PUBLISHED',
      finishPreset: 'BRUSHED_TITANIUM',
      emblemVariant: 'TWIN_CHEVRON',
      engravingPattern: 'ANISOTROPIC_GRID',
      showMemberCode: true,
      showValidUntil: true,
      showQrOnBack: true,
      accentHex: '#A7B0BC',
      note: 'Platinum Performance brushed titanium dual-chevron release',
      createdByActorId: 'acc_manager',
      createdAt: createdIso,
      publishedAt: createdIso,
    },
    {
      id: 'art_elite_v1',
      tierId: 'tier_elite',
      tierCode: 'ELITE',
      versionNumber: 1,
      status: 'PUBLISHED',
      finishPreset: 'CARBON_BRUSHED_GOLD',
      emblemVariant: 'HEX_CREST',
      engravingPattern: 'RADIAL_STRATA',
      showMemberCode: true,
      showValidUntil: true,
      showQrOnBack: true,
      accentHex: '#C6A15B',
      note: 'Black Gold Exclusive carbon metal & brushed gold relief',
      createdByActorId: 'acc_manager',
      createdAt: createdIso,
      publishedAt: createdIso,
    },
    {
      id: 'art_apex_v1',
      tierId: 'tier_apex',
      tierCode: 'APEX',
      versionNumber: 1,
      status: 'PUBLISHED',
      finishPreset: 'OBSIDIAN_MIRROR_GOLD',
      emblemVariant: 'SOVEREIGN_APEX',
      engravingPattern: 'GUILLOCHE_WAVE',
      showMemberCode: true,
      showValidUntil: true,
      showQrOnBack: true,
      accentHex: '#F1D79C',
      note: 'Black Gold Prestige obsidian slab with high-relief gold crest & guilloche engraving',
      createdByActorId: 'acc_manager',
      createdAt: createdIso,
      publishedAt: createdIso,
    },
  ];

  const membershipTiers: MembershipTier[] = [
    {
      id: 'tier_core',
      code: 'CORE',
      rank: 1,
      collection: 'PLATINUM_COLLECTION',
      nameVi: 'CORE — Platinum Essential',
      nameEn: 'CORE — Platinum Essential',
      subtitleVi: 'Bộ sưu tập Bạch kim Tiêu chuẩn',
      subtitleEn: 'Platinum Collection · Essential Access',
      descriptionVi: 'Hạng nền tảng dành cho hội viên gói đơn bộ môn (Gym Essential, Off-Peak Morning, Dance Pass).',
      descriptionEn: 'Foundational tier assigned to single-discipline active contracts (Gym Essential, Off-Peak, Dance Pass).',
      activeArtworkVersionId: 'art_core_v1',
      isActive: true,
    },
    {
      id: 'tier_pro',
      code: 'PRO',
      rank: 2,
      collection: 'PLATINUM_COLLECTION',
      nameVi: 'PRO — Platinum Performance',
      nameEn: 'PRO — Platinum Performance',
      subtitleVi: 'Bộ sưu tập Bạch kim Hiệu suất',
      subtitleEn: 'Platinum Collection · Multi-Sport Performance',
      descriptionVi: 'Hạng nâng cao dành cho hội viên Yoga Flex 12 và tổ hợp đa bộ môn All Access.',
      descriptionEn: 'Elevated performance tier for Yoga Flex 12 and multi-discipline All Access members.',
      activeArtworkVersionId: 'art_pro_v1',
      isActive: true,
    },
    {
      id: 'tier_elite',
      code: 'ELITE',
      rank: 3,
      collection: 'BLACK_GOLD_COLLECTION',
      nameVi: 'ELITE — Black Gold Exclusive',
      nameEn: 'ELITE — Black Gold Exclusive',
      subtitleVi: 'Bộ sưu tập Hắc kim Chuyên biệt',
      subtitleEn: 'Black Gold Collection · Studio Specialist',
      descriptionVi: 'Hạng cao cấp dành cho hội viên studio chuyên sâu Pilates Reformer 8 & Pilates Reformer Pro 16.',
      descriptionEn: 'Exclusive Black Gold tier for equipment-led Pilates Reformer 8 and Pilates Reformer Pro 16 contracts.',
      activeArtworkVersionId: 'art_elite_v1',
      isActive: true,
    },
    {
      id: 'tier_apex',
      code: 'APEX',
      rank: 4,
      collection: 'BLACK_GOLD_COLLECTION',
      nameVi: 'APEX — Black Gold Prestige',
      nameEn: 'APEX — Black Gold Prestige',
      subtitleVi: 'Bộ sưu tập Hắc kim Đỉnh cao',
      subtitleEn: 'Black Gold Collection · Sovereign Prestige',
      descriptionVi: 'Hạng danh giá cao nhất dành cho hội viên Personal Training 10 hoặc sở hữu đồng thời từ 2 hợp đồng chuyên sâu.',
      descriptionEn: 'Pinnacle prestige tier for 1-on-1 Personal Training 10 or dual active performance/studio portfolios.',
      activeArtworkVersionId: 'art_apex_v1',
      isActive: true,
    },
  ];

  const tierPolicies: MembershipTierPolicyVersion[] = [
    {
      id: 'tpol_core_v1',
      tierId: 'tier_core',
      tierCode: 'CORE',
      versionNumber: 1,
      eligiblePlanIds: ['plan_gym_essential', 'plan_offpeak_morning', 'plan_dance_pass'],
      bookingAdvanceDays: 7,
      addonDiscountPercent: 0,
      monthlyGuestPassAllowance: 0,
      consultationVi: 'Hướng dẫn định hướng ban đầu',
      consultationEn: 'Standard onboarding orientation',
      supportVi: 'Hỗ trợ tiêu chuẩn tại quầy',
      supportEn: 'Standard front-desk support',
      effectiveFrom: createdIso,
      isCurrent: true,
      createdByActorId: 'acc_manager',
      changeReason: 'Initial Phase 7 CORE tier policy',
    },
    {
      id: 'tpol_pro_v1',
      tierId: 'tier_pro',
      tierCode: 'PRO',
      versionNumber: 1,
      eligiblePlanIds: ['plan_yoga_flex', 'plan_all_access'],
      bookingAdvanceDays: 10,
      addonDiscountPercent: 5,
      monthlyGuestPassAllowance: 1,
      consultationVi: 'Đánh giá thể lực định kỳ mỗi quý',
      consultationEn: 'Periodic quarterly fitness check-in',
      supportVi: 'Hỗ trợ tiêu chuẩn đa kênh',
      supportEn: 'Multi-channel member support',
      effectiveFrom: createdIso,
      isCurrent: true,
      createdByActorId: 'acc_manager',
      changeReason: 'Initial Phase 7 PRO tier policy',
    },
    {
      id: 'tpol_elite_v1',
      tierId: 'tier_elite',
      tierCode: 'ELITE',
      versionNumber: 1,
      eligiblePlanIds: ['plan_pilates_8', 'plan_pilates_pro_16'],
      bookingAdvanceDays: 14,
      addonDiscountPercent: 10,
      monthlyGuestPassAllowance: 2,
      consultationVi: 'Tư vấn chỉnh hình & biên độ chuyển động ưu tiên',
      consultationEn: 'Priority posture & mobility consultation',
      supportVi: 'Ưu tiên hỗ trợ đổi lịch & giữ máy',
      supportEn: 'Priority concierge scheduling support',
      effectiveFrom: createdIso,
      isCurrent: true,
      createdByActorId: 'acc_manager',
      changeReason: 'Initial Phase 7 ELITE tier policy',
    },
    {
      id: 'tpol_apex_v1',
      tierId: 'tier_apex',
      tierCode: 'APEX',
      versionNumber: 1,
      eligiblePlanIds: ['plan_pt_10'],
      requiresMultiContractCount: 2,
      bookingAdvanceDays: 21,
      addonDiscountPercent: 15,
      monthlyGuestPassAllowance: 4,
      consultationVi: 'Thiết kế lộ trình cá nhân hóa 1-1 cùng HLV trưởng',
      consultationEn: 'Personalized 1-on-1 head coach training roadmap',
      supportVi: 'Đặc quyền ưu tiên cao nhất toàn hệ thống',
      supportEn: 'Highest-priority executive concierge support',
      effectiveFrom: createdIso,
      isCurrent: true,
      createdByActorId: 'acc_manager',
      changeReason: 'Initial Phase 7 APEX tier policy',
    },
  ];

  const promotionalOffers: PromotionalOffer[] = [
    {
      id: 'off_pro_pilates_intro',
      code: 'PRO-REFORMER-10',
      titleVi: 'Ưu đãi Mở rộng Studio Reformer 10%',
      titleEn: '10% Reformer Studio Expansion Privilege',
      descriptionVi: 'Giảm 10% (tối đa 350.000đ) khi hội viên hạng PRO trở lên đăng ký thêm gói Pilates Reformer.',
      descriptionEn: '10% off (up to 350,000 VND) for active PRO, ELITE, and APEX members adding a Pilates Reformer package.',
      eligibleTierCodes: ['PRO', 'ELITE', 'APEX'],
      applicablePlanIds: ['plan_pilates_8', 'plan_pilates_pro_16'],
      discountType: 'PERCENT',
      discountValue: 10,
      maxDiscountVnd: 350000,
      usageLimitPerMember: 1,
      totalRedemptionCap: 100,
      totalRedeemedCount: 0,
      stackableWithTierDiscount: false,
      validFrom: '2026-11-01T00:00:00+07:00',
      validUntil: '2027-03-31T23:59:59+07:00',
      status: 'ACTIVE',
      createdByActorId: 'acc_manager',
      createdAt: createdIso,
      updatedAt: createdIso,
    },
    {
      id: 'off_elite_pt_boost',
      code: 'ELITE-PT-400K',
      titleVi: 'Đặc quyền Huấn luyện Cá nhân Hắc kim (-400.000đ)',
      titleEn: 'Black Gold 1-on-1 PT Credit Voucher (-400,000 VND)',
      descriptionVi: 'Giảm trực tiếp 400.000đ khi hội viên ELITE hoặc APEX mua gói Personal Training 10.',
      descriptionEn: '400,000 VND direct privilege on Personal Training 10 for active ELITE and APEX members.',
      eligibleTierCodes: ['ELITE', 'APEX'],
      applicablePlanIds: ['plan_pt_10'],
      discountType: 'FIXED_VND',
      discountValue: 400000,
      usageLimitPerMember: 1,
      totalRedemptionCap: 50,
      totalRedeemedCount: 0,
      stackableWithTierDiscount: false,
      validFrom: '2026-11-15T00:00:00+07:00',
      validUntil: '2027-02-28T23:59:59+07:00',
      status: 'ACTIVE',
      createdByActorId: 'acc_manager',
      createdAt: createdIso,
      updatedAt: createdIso,
    },
    {
      id: 'off_apex_renewal_15',
      code: 'APEX-PRESTIGE-15',
      titleVi: 'Đặc quyền Tái tục Danh giá APEX 15%',
      titleEn: 'APEX Sovereign 15% Portfolio Privilege',
      descriptionVi: 'Ưu đãi 15% (tối đa 700.000đ) dành riêng cho hội viên APEX khi gia hạn All Access, Reformer Pro 16 hoặc PT 10.',
      descriptionEn: '15% privilege (capped at 700,000 VND) exclusively for APEX members renewing flagship packages.',
      eligibleTierCodes: ['APEX'],
      applicablePlanIds: ['plan_all_access', 'plan_pilates_pro_16', 'plan_pt_10'],
      discountType: 'PERCENT',
      discountValue: 15,
      maxDiscountVnd: 700000,
      usageLimitPerMember: 2,
      totalRedemptionCap: 40,
      totalRedeemedCount: 0,
      stackableWithTierDiscount: false,
      validFrom: '2026-12-01T00:00:00+07:00',
      validUntil: '2027-06-30T23:59:59+07:00',
      status: 'ACTIVE',
      createdByActorId: 'acc_manager',
      createdAt: createdIso,
      updatedAt: createdIso,
    },
    {
      id: 'off_expired_autumn',
      code: 'AUTUMN-CORE-5',
      titleVi: 'Ưu đãi Mùa Thu 5% (Đã kết thúc)',
      titleEn: 'Autumn Kickoff 5% Offer (Expired)',
      descriptionVi: 'Chương trình ưu đãi quý 3 đã hết thời hạn áp dụng.',
      descriptionEn: 'Q3 promotional campaign that has already concluded.',
      eligibleTierCodes: ['CORE', 'PRO', 'ELITE', 'APEX'],
      applicablePlanIds: ['plan_gym_essential', 'plan_yoga_flex'],
      discountType: 'PERCENT',
      discountValue: 5,
      maxDiscountVnd: 150000,
      usageLimitPerMember: 1,
      totalRedeemedCount: 4,
      stackableWithTierDiscount: false,
      validFrom: '2026-07-01T00:00:00+07:00',
      validUntil: '2026-09-30T23:59:59+07:00',
      status: 'EXPIRED',
      createdByActorId: 'acc_manager',
      createdAt: createdIso,
      updatedAt: createdIso,
    },
  ];

  return {
    membershipTiers,
    tierPolicies,
    cardArtworks,
    promotionalOffers,
  };
}

export function formatCardSerial(tierCode: MembershipTierCode, memberCode: string, seq = 1): string {
  const numPart = memberCode.replace(/[^0-9]/g, '').padStart(4, '0').slice(-4);
  const colPrefix = tierCode === 'ELITE' || tierCode === 'APEX' ? 'BG' : 'PL';
  return `KNTQ-${colPrefix}-${tierCode}-${numPart}${seq > 1 ? `R${seq}` : ''}`;
}

export function resolveTierForContracts(
  contracts: Membership[],
  tiers: MembershipTier[],
  policies: MembershipTierPolicyVersion[],
): {
  tier: MembershipTier | null;
  policy: MembershipTierPolicyVersion | null;
  sourceContractIds: string[];
  reason: string;
} {
  if (contracts.length === 0) {
    return { tier: null, policy: null, sourceContractIds: [], reason: 'No active contracts' };
  }

  const currentPolicies = policies.filter((p) => p.isCurrent);
  let bestRank = 0;
  let bestPolicy: MembershipTierPolicyVersion | null = null;
  const matchedIds: string[] = [];

  for (const ms of contracts) {
    for (const pol of currentPolicies) {
      if (pol.eligiblePlanIds.includes(ms.planId)) {
        const tier = tiers.find((t) => t.id === pol.tierId && t.isActive);
        if (tier && tier.rank >= bestRank) {
          if (tier.rank > bestRank) {
            bestRank = tier.rank;
            bestPolicy = pol;
          }
          if (!matchedIds.includes(ms.id)) matchedIds.push(ms.id);
        }
      }
    }
  }

  // Multi-contract portfolio rule (R7-08): requires >= N DISTINCT active plans AND at least one ELITE-tier contract
  // so duplicate purchases of lower-tier plans never bypass APEX eligibility criteria.
  const distinctPlanIds = new Set(contracts.map((c) => c.planId));
  const apexPol = currentPolicies.find(
    (p) =>
      p.tierCode === 'APEX' &&
      p.requiresMultiContractCount &&
      distinctPlanIds.size >= p.requiresMultiContractCount,
  );
  if (apexPol && bestRank >= 3 && bestRank < 4) {
    const apexTier = tiers.find((t) => t.id === apexPol.tierId && t.isActive) ?? null;
    if (apexTier) {
      return {
        tier: apexTier,
        policy: apexPol,
        sourceContractIds: contracts.map((c) => c.id),
        reason: `Multi-contract distinct active portfolio (${distinctPlanIds.size} distinct plans including ELITE)`,
      };
    }
  }

  // Fallback to CORE if an active contract uses a newly created custom plan not yet mapped explicitly
  if (!bestPolicy) {
    const corePol = currentPolicies.find((p) => p.tierCode === 'CORE') ?? null;
    const coreTier = corePol ? tiers.find((t) => t.id === corePol.tierId) ?? null : null;
    return {
      tier: coreTier,
      policy: corePol,
      sourceContractIds: contracts.map((c) => c.id),
      reason: 'Default foundational tier for active unmapped plan',
    };
  }

  const bestTier = tiers.find((t) => t.id === bestPolicy!.tierId) ?? null;
  return {
    tier: bestTier,
    policy: bestPolicy,
    sourceContractIds: contracts.map((c) => c.id),
    reason: `Highest eligible active contract (${bestTier?.code ?? 'CORE'})`,
  };
}

export interface EvaluatedMemberIdentity {
  memberId: string;
  accountStatus: AccountStatus;
  standing: MembershipStanding;
  activeContracts: Membership[];
  frozenContracts: Membership[];
  scheduledContracts: Membership[];
  expiredContracts: Membership[];
  effectiveTier: MembershipTier | null;
  effectivePolicy: MembershipTierPolicyVersion | null;
  pendingTier: MembershipTier | null;
  historicalTier: MembershipTier | null;
  activeCard: MembershipCard | null;
  cardHistory: MembershipCard[];
  validUntilIso?: string;
  daysRemaining: number | null;
  bookingAdvanceDays: number;
  addonDiscountPercent: number;
  monthlyGuestPassAllowance: number;
  guestPassesUsedThisMonth: number;
  guestPassesRemainingThisMonth: number;
}

/**
 * Single authoritative cross-role selector for Member Standing, Effective Tier, Card Status & Allowances.
 * Consumed identically by Member Portal, Reception, Trainer, Finance, Manager, and Domain Specifications.
 */
export function evaluateMemberIdentity(
  state: KinetiqDatabaseState,
  memberId: string,
): EvaluatedMemberIdentity {
  const catalog = createDefaultMembershipIdentityCatalog();
  const tiers = state.membershipTiers?.length ? state.membershipTiers : catalog.membershipTiers;
  const policies = state.tierPolicies?.length ? state.tierPolicies : catalog.tierPolicies;
  const cards = (state.membershipCards ?? []).filter((c) => c.memberId === memberId);

  const member = state.members.find((m) => m.id === memberId);
  const linkedAccount = state.accounts.find((a) => a.memberId === memberId);
  const accountStatus: AccountStatus =
    member?.status === 'SUSPENDED' || linkedAccount?.status === 'SUSPENDED'
      ? 'SUSPENDED'
      : member?.status === 'INACTIVE' || linkedAccount?.status === 'INACTIVE'
        ? 'INACTIVE'
        : 'ACTIVE';

  const nowMs = parseMs(state.demoClockIso);
  const allContracts = state.memberships.filter((m) => m.memberId === memberId);

  const activeContracts = allContracts.filter(
    (m) => m.status === 'ACTIVE' && parseMs(m.startsAt) <= nowMs && nowMs <= parseMs(m.endsAt),
  );
  const frozenContracts = allContracts.filter((m) => m.status === 'FROZEN');
  const scheduledContracts = allContracts.filter(
    (m) => (m.status === 'SCHEDULED' || m.status === 'ACTIVE') && parseMs(m.startsAt) > nowMs,
  );
  const expiredContracts = allContracts.filter(
    (m) => m.status === 'EXPIRED' || (m.status === 'ACTIVE' && parseMs(m.endsAt) < nowMs),
  );
  const terminatedContracts = allContracts.filter((m) => m.status === 'TERMINATED');

  const thresholdDays = state.settings.expiringSoonThresholdDays ?? 14;
  let standing: MembershipStanding;
  let validUntilIso: string | undefined;
  let daysRemaining: number | null = null;

  if (accountStatus === 'SUSPENDED') {
    standing = 'SUSPENDED';
  } else if (activeContracts.length > 0) {
    const latestEndMs = Math.max(...activeContracts.map((c) => parseMs(c.endsAt)));
    const latestContract = activeContracts.find((c) => parseMs(c.endsAt) === latestEndMs);
    validUntilIso = latestContract?.endsAt;
    daysRemaining = Math.max(0, Math.ceil((latestEndMs - nowMs) / 86_400_000));
    standing = daysRemaining <= thresholdDays ? 'EXPIRING_SOON' : 'ACTIVE';
  } else if (frozenContracts.length > 0) {
    standing = 'FROZEN';
  } else if (terminatedContracts.length > 0 && expiredContracts.length === 0 && scheduledContracts.length === 0) {
    standing = 'TERMINATED';
  } else if (expiredContracts.length > 0) {
    const latestExpMs = Math.max(...expiredContracts.map((c) => parseMs(c.endsAt)));
    validUntilIso = expiredContracts.find((c) => parseMs(c.endsAt) === latestExpMs)?.endsAt;
    daysRemaining = 0;
    standing = 'EXPIRED';
  } else {
    standing = 'REGISTERED';
  }

  const canHoldActiveTier = standing === 'ACTIVE' || standing === 'EXPIRING_SOON';
  const resolvedActive = canHoldActiveTier
    ? resolveTierForContracts(activeContracts, tiers, policies)
    : { tier: null, policy: null, sourceContractIds: [], reason: 'Not active' };

  const pendingResolved =
    !canHoldActiveTier && scheduledContracts.length > 0
      ? resolveTierForContracts(scheduledContracts, tiers, policies)
      : { tier: null };

  const historicalResolved =
    !canHoldActiveTier && (frozenContracts.length > 0 || expiredContracts.length > 0)
      ? resolveTierForContracts([...frozenContracts, ...expiredContracts], tiers, policies)
      : { tier: null };

  const primaryCard = cards.find((c) => c.status !== 'REPLACED') ?? null;

  // Monthly Guest Pass usage calculation in current Vietnam YYYY-MM
  const monthPrefix = getVnDateKey(state.demoClockIso).slice(0, 7);
  const usedThisMonth = (state.guestPasses ?? []).filter(
    (gp) =>
      gp.sponsorMemberId === memberId &&
      gp.status !== 'CANCELLED' &&
      getVnDateKey(gp.issuedAt).startsWith(monthPrefix),
  ).length;

  const allowance = canHoldActiveTier ? (resolvedActive.policy?.monthlyGuestPassAllowance ?? 0) : 0;

  return {
    memberId,
    accountStatus,
    standing,
    activeContracts,
    frozenContracts,
    scheduledContracts,
    expiredContracts,
    effectiveTier: resolvedActive.tier,
    effectivePolicy: resolvedActive.policy,
    pendingTier: pendingResolved.tier,
    historicalTier: historicalResolved.tier,
    activeCard: primaryCard,
    cardHistory: cards,
    validUntilIso,
    daysRemaining,
    bookingAdvanceDays: resolvedActive.policy?.bookingAdvanceDays ?? 7,
    addonDiscountPercent: canHoldActiveTier ? (resolvedActive.policy?.addonDiscountPercent ?? 0) : 0,
    monthlyGuestPassAllowance: allowance,
    guestPassesUsedThisMonth: usedThisMonth,
    guestPassesRemainingThisMonth: Math.max(0, allowance - usedThisMonth),
  };
}

export interface DiscountEvaluationResult {
  eligible: boolean;
  reasonCode?:
    | 'NOT_ACTIVE_MEMBER'
    | 'OFFER_NOT_FOUND'
    | 'OFFER_INACTIVE'
    | 'OFFER_NOT_STARTED'
    | 'OFFER_EXPIRED'
    | 'TIER_NOT_ELIGIBLE'
    | 'PLAN_NOT_ELIGIBLE'
    | 'USAGE_LIMIT_REACHED'
    | 'CAP_EXHAUSTED'
    | 'NO_DISCOUNT_APPLICABLE';
  explanationVi: string;
  explanationEn: string;
  originalAmountVnd: number;
  discountAmountVnd: number;
  finalAmountVnd: number;
  appliedOfferId?: string;
  appliedPolicyVersionId?: string;
  memberTierCode?: MembershipTierCode;
  discountSnapshot?: AppliedDiscountSnapshot;
}

/**
 * Shared benefit & promotional offer pricing evaluator (Stage 11 & Section 23.2-23.3).
 * Never grants discounts based on UI badges alone; enforces standing, tier, dates, plan scope, caps & non-negative VND.
 */
export function evaluatePurchaseBenefitDiscount(
  state: KinetiqDatabaseState,
  input: {
    memberId: string;
    planId: string;
    basePriceVnd: number;
    offerId?: string;
    applyTierRenewalPrivilege?: boolean;
  },
): DiscountEvaluationResult {
  const base = Math.max(0, Math.round(input.basePriceVnd));
  const identity = evaluateMemberIdentity(state, input.memberId);
  const nowMs = parseMs(state.demoClockIso);

  const isStandingEligible =
    identity.accountStatus === 'ACTIVE' &&
    (identity.standing === 'ACTIVE' || identity.standing === 'EXPIRING_SOON') &&
    Boolean(identity.effectiveTier);

  if (input.offerId) {
    const offers = state.promotionalOffers ?? createDefaultMembershipIdentityCatalog().promotionalOffers;
    const offer = offers.find((o) => o.id === input.offerId || o.code === input.offerId);
    if (!offer) {
      return {
        eligible: false,
        reasonCode: 'OFFER_NOT_FOUND',
        explanationVi: 'Không tìm thấy mã ưu đãi được chọn.',
        explanationEn: 'Selected promotional offer does not exist.',
        originalAmountVnd: base,
        discountAmountVnd: 0,
        finalAmountVnd: base,
      };
    }
    if (!isStandingEligible || !identity.effectiveTier) {
      return {
        eligible: false,
        reasonCode: 'NOT_ACTIVE_MEMBER',
        explanationVi: 'Chỉ hội viên đang có hạng hoạt động hợp lệ mới đủ điều kiện áp dụng ưu đãi hạng thẻ.',
        explanationEn: 'Only active tiered members can redeem tier promotional offers.',
        originalAmountVnd: base,
        discountAmountVnd: 0,
        finalAmountVnd: base,
      };
    }
    if (offer.status !== 'ACTIVE') {
      return {
        eligible: false,
        reasonCode: offer.status === 'EXPIRED' ? 'OFFER_EXPIRED' : 'OFFER_INACTIVE',
        explanationVi: `Ưu đãi ${offer.code} hiện không ở trạng thái hiệu lực (${offer.status}).`,
        explanationEn: `Offer ${offer.code} is currently ${offer.status}.`,
        originalAmountVnd: base,
        discountAmountVnd: 0,
        finalAmountVnd: base,
      };
    }
    if (nowMs < parseMs(offer.validFrom)) {
      return {
        eligible: false,
        reasonCode: 'OFFER_NOT_STARTED',
        explanationVi: 'Ưu đãi chưa đến thời điểm mở áp dụng.',
        explanationEn: 'Promotional offer validity period has not started yet.',
        originalAmountVnd: base,
        discountAmountVnd: 0,
        finalAmountVnd: base,
      };
    }
    if (nowMs > parseMs(offer.validUntil)) {
      return {
        eligible: false,
        reasonCode: 'OFFER_EXPIRED',
        explanationVi: 'Ưu đãi đã hết thời hạn áp dụng.',
        explanationEn: 'Promotional offer has expired.',
        originalAmountVnd: base,
        discountAmountVnd: 0,
        finalAmountVnd: base,
      };
    }
    if (!offer.eligibleTierCodes.includes(identity.effectiveTier.code)) {
      return {
        eligible: false,
        reasonCode: 'TIER_NOT_ELIGIBLE',
        explanationVi: `Ưu đãi này chỉ áp dụng cho hạng ${offer.eligibleTierCodes.join(', ')} (hạng hiện tại: ${identity.effectiveTier.code}).`,
        explanationEn: `Offer requires tier ${offer.eligibleTierCodes.join(', ')} (current: ${identity.effectiveTier.code}).`,
        originalAmountVnd: base,
        discountAmountVnd: 0,
        finalAmountVnd: base,
      };
    }
    if (offer.applicablePlanIds.length > 0 && !offer.applicablePlanIds.includes(input.planId)) {
      return {
        eligible: false,
        reasonCode: 'PLAN_NOT_ELIGIBLE',
        explanationVi: 'Ưu đãi không áp dụng cho gói hội viên đang chọn.',
        explanationEn: 'Offer is not applicable to the selected membership plan.',
        originalAmountVnd: base,
        discountAmountVnd: 0,
        finalAmountVnd: base,
      };
    }
    const memberRedemptions = (state.benefitUsages ?? []).filter(
      (u) => u.memberId === input.memberId && u.offerId === offer.id,
    ).length;
    if (memberRedemptions >= offer.usageLimitPerMember) {
      return {
        eligible: false,
        reasonCode: 'USAGE_LIMIT_REACHED',
        explanationVi: `Bạn đã sử dụng hết số lượt tối đa (${offer.usageLimitPerMember} lượt) của ưu đãi này.`,
        explanationEn: `Member usage limit (${offer.usageLimitPerMember}) reached for this offer.`,
        originalAmountVnd: base,
        discountAmountVnd: 0,
        finalAmountVnd: base,
      };
    }
    if (offer.totalRedemptionCap !== undefined && offer.totalRedeemedCount >= offer.totalRedemptionCap) {
      return {
        eligible: false,
        reasonCode: 'CAP_EXHAUSTED',
        explanationVi: 'Chương trình ưu đãi đã hết tổng ngân sách lượt sử dụng.',
        explanationEn: 'Total campaign redemption cap has been exhausted.',
        originalAmountVnd: base,
        discountAmountVnd: 0,
        finalAmountVnd: base,
      };
    }

    let rawDiscount =
      offer.discountType === 'PERCENT'
        ? Math.round((base * offer.discountValue) / 100)
        : Math.round(offer.discountValue);
    if (offer.maxDiscountVnd !== undefined) {
      rawDiscount = Math.min(rawDiscount, offer.maxDiscountVnd);
    }

    // Optional stacking ONLY when offer.stackableWithTierDiscount === true
    let appliedPolicyId: string | undefined;
    if (offer.stackableWithTierDiscount && input.applyTierRenewalPrivilege && identity.addonDiscountPercent > 0) {
      const tierExtra = Math.round(((base - rawDiscount) * identity.addonDiscountPercent) / 100);
      rawDiscount += tierExtra;
      appliedPolicyId = identity.effectivePolicy?.id;
    }

    const clampedDiscount = Math.max(0, Math.min(base, rawDiscount));
    const explanationVi = `Áp dụng ưu đãi ${offer.code} (-${clampedDiscount.toLocaleString('vi-VN')}đ).`;
    const explanationEn = `Applied offer ${offer.code} (-${clampedDiscount.toLocaleString()} VND).`;
    return {
      eligible: true,
      explanationVi,
      explanationEn,
      originalAmountVnd: base,
      discountAmountVnd: clampedDiscount,
      finalAmountVnd: base - clampedDiscount,
      appliedOfferId: offer.id,
      appliedPolicyVersionId: appliedPolicyId,
      memberTierCode: identity.effectiveTier.code,
      discountSnapshot: {
        offerCode: offer.code,
        offerTitleVi: offer.titleVi,
        offerTitleEn: offer.titleEn,
        discountType: offer.discountType,
        discountValue: offer.discountValue,
        maxDiscountVnd: offer.maxDiscountVnd,
        stackableWithTierDiscount: offer.stackableWithTierDiscount,
        addonDiscountPercent: appliedPolicyId ? identity.addonDiscountPercent : undefined,
        explanationVi,
        explanationEn,
      },
    };
  }

  if (input.applyTierRenewalPrivilege) {
    if (!isStandingEligible || !identity.effectiveTier || !identity.effectivePolicy || identity.addonDiscountPercent <= 0) {
      return {
        eligible: false,
        reasonCode: 'NO_DISCOUNT_APPLICABLE',
        explanationVi: 'Hạng hội viên hiện tại chưa có chiết khấu gia hạn/mua thêm trực tiếp.',
        explanationEn: 'Current tier does not carry an active direct renewal/add-on percentage discount.',
        originalAmountVnd: base,
        discountAmountVnd: 0,
        finalAmountVnd: base,
      };
    }
    const tierDisc = Math.max(0, Math.min(base, Math.round((base * identity.addonDiscountPercent) / 100)));
    const explanationVi = `Áp dụng quyền lợi hạng ${identity.effectiveTier.code} (-${identity.addonDiscountPercent}%).`;
    const explanationEn = `Applied ${identity.effectiveTier.code} tier privilege (-${identity.addonDiscountPercent}%).`;
    return {
      eligible: true,
      explanationVi,
      explanationEn,
      originalAmountVnd: base,
      discountAmountVnd: tierDisc,
      finalAmountVnd: base - tierDisc,
      appliedPolicyVersionId: identity.effectivePolicy.id,
      memberTierCode: identity.effectiveTier.code,
      discountSnapshot: {
        addonDiscountPercent: identity.addonDiscountPercent,
        explanationVi,
        explanationEn,
      },
    };
  }

  return {
    eligible: true,
    explanationVi: 'Thanh toán theo mức giá niêm yết chuẩn.',
    explanationEn: 'Standard listed plan price.',
    originalAmountVnd: base,
    discountAmountVnd: 0,
    finalAmountVnd: base,
    memberTierCode: identity.effectiveTier?.code,
  };
}

/**
 * Idempotently hydrates & synchronizes Membership Identity collections on new seed state
 * or legacy Phase 5/6 imported IndexedDB snapshots without fabricating fake ACTIVE tiers.
 */
export function ensureMembershipIdentityHydrated(draft: KinetiqDatabaseState): KinetiqDatabaseState {
  const defaults = createDefaultMembershipIdentityCatalog();
  if (!Number.isInteger(draft.settings.expiringSoonThresholdDays)) {
    draft.settings.expiringSoonThresholdDays = 14;
  }
  if (!Array.isArray(draft.membershipTiers) || draft.membershipTiers.length === 0) {
    draft.membershipTiers = defaults.membershipTiers;
  }
  if (!Array.isArray(draft.tierPolicies) || draft.tierPolicies.length === 0) {
    draft.tierPolicies = defaults.tierPolicies;
  }
  if (!Array.isArray(draft.cardArtworks) || draft.cardArtworks.length === 0) {
    draft.cardArtworks = defaults.cardArtworks;
  }
  if (!Array.isArray(draft.promotionalOffers) || draft.promotionalOffers.length === 0) {
    draft.promotionalOffers = defaults.promotionalOffers;
  }
  if (!Array.isArray(draft.membershipCards)) {
    draft.membershipCards = [];
  }
  if (!Array.isArray(draft.tierAssignments)) {
    draft.tierAssignments = [];
  }
  if (!Array.isArray(draft.benefitUsages)) {
    draft.benefitUsages = [];
  }
  if (!Array.isArray(draft.guestPasses)) {
    draft.guestPasses = [];
  }
  if (!Array.isArray(draft.tierServiceRequests)) {
    draft.tierServiceRequests = [];
  }

  // Deterministic card & tier assignment migration for existing members with real contracts
  if (draft.membershipCards.length === 0 && draft.memberships.length > 0) {
    for (const mem of draft.members) {
      syncMemberTierAndCardInDraft(draft, mem.id, 'system_migration', 'Hydrated from existing contract history');
    }
  }

  return draft;
}

/**
 * Synchronizes a member's TierAssignment and primary digital MembershipCard after any contract lifecycle mutation.
 * Never grants a card or tier to REGISTERED members with zero active/historical paid contracts.
 */
export function syncMemberTierAndCardInDraft(
  draft: KinetiqDatabaseState,
  memberId: string,
  actorId: string,
  reason: string,
): {
  previousTierCode?: MembershipTierCode;
  newTierCode?: MembershipTierCode;
  cardIssuedOrUpgraded: boolean;
} {
  if (!draft.membershipTiers || !draft.tierPolicies || !draft.membershipCards || !draft.tierAssignments) {
    ensureMembershipIdentityHydrated(draft);
  }
  const member = draft.members.find((m) => m.id === memberId);
  if (!member) return { cardIssuedOrUpgraded: false };

  const cards = draft.membershipCards!;
  const assignments = draft.tierAssignments!;
  const tiers = draft.membershipTiers!;

  const existingCard = cards.find((c) => c.memberId === memberId && c.status !== 'REPLACED');
  const prevTierCode = existingCard?.tierCode;

  const identity = evaluateMemberIdentity(draft, memberId);
  const nowIso = draft.demoClockIso;

  // Case 1: Active / Expiring Soon standing -> issue or align card + TierAssignment
  if ((identity.standing === 'ACTIVE' || identity.standing === 'EXPIRING_SOON') && identity.effectiveTier && identity.effectivePolicy) {
    const tier = identity.effectiveTier;
    const pol = identity.effectivePolicy;

    const currentAssign = assignments.find((a) => a.memberId === memberId && !a.effectiveUntil);
    if (!currentAssign || currentAssign.tierCode !== tier.code) {
      if (currentAssign) {
        currentAssign.effectiveUntil = nowIso;
      }
      assignments.unshift({
        id: `tass_${memberId}_${assignments.length + 1}`,
        memberId,
        tierId: tier.id,
        tierCode: tier.code,
        policyVersionId: pol.id,
        sourceMembershipIds: identity.activeContracts.map((c) => c.id),
        effectiveFrom: nowIso,
        reason,
        createdAt: nowIso,
      });
    }

    if (!existingCard) {
      cards.push({
        id: `card_${memberId}_1`,
        cardNumber: formatCardSerial(tier.code, member.memberCode, 1),
        memberId,
        tierId: tier.id,
        tierCode: tier.code,
        status: 'ACTIVE',
        issuedAt: identity.activeContracts[0]?.startsAt ?? nowIso,
        validUntil: identity.validUntilIso,
        artworkVersionId: tier.activeArtworkVersionId,
        statusReason: reason,
        updatedAt: nowIso,
      });
      return { previousTierCode: undefined, newTierCode: tier.code, cardIssuedOrUpgraded: true };
    }

    // Respect manually REVOKED or SUSPENDED cards — update tier metadata only if not revoked, do not silently unsuspended
    const tierChanged = existingCard.tierCode !== tier.code;
    existingCard.tierId = tier.id;
    existingCard.tierCode = tier.code;
    existingCard.artworkVersionId = tier.activeArtworkVersionId;
    existingCard.validUntil = identity.validUntilIso;
    if (
      existingCard.status === 'EXPIRED' ||
      existingCard.status === 'PENDING_ISSUANCE' ||
      (existingCard.status === 'SUSPENDED' &&
        (existingCard.statusReason?.startsWith('Account status changed') ||
          existingCard.statusReason?.startsWith('UserAccount status changed')))
    ) {
      existingCard.status = 'ACTIVE';
      existingCard.statusReason = reason;
    }
    if (tierChanged) {
      const seq = cards.filter((c) => c.memberId === memberId).length;
      existingCard.cardNumber = formatCardSerial(tier.code, member.memberCode, seq);
      existingCard.updatedAt = nowIso;
    }
    void actorId;
    return {
      previousTierCode: prevTierCode,
      newTierCode: tier.code,
      cardIssuedOrUpgraded: tierChanged,
    };
  }

  // Case 2: Member is no longer ACTIVE/EXPIRING_SOON -> close open TierAssignment period cleanly (R7-07)
  const openAssignment = assignments.find((a) => a.memberId === memberId && !a.effectiveUntil);
  if (openAssignment) {
    openAssignment.effectiveUntil = nowIso;
  }

  // Also align card status cleanly
  if (existingCard && existingCard.status === 'ACTIVE') {
    if (identity.standing === 'EXPIRED') {
      existingCard.status = 'EXPIRED';
      existingCard.statusReason = 'All eligible contracts expired';
      existingCard.updatedAt = nowIso;
    } else if (identity.standing === 'TERMINATED') {
      existingCard.status = 'EXPIRED';
      existingCard.statusReason = 'Membership contract terminated';
      existingCard.updatedAt = nowIso;
    } else if (identity.standing === 'SUSPENDED') {
      existingCard.status = 'SUSPENDED';
      existingCard.statusReason = reason || 'Member account suspended';
      existingCard.updatedAt = nowIso;
    }
  }

  // Case 3: Historical expired/frozen member during initial seed migration without card record yet
  if (!existingCard && (identity.standing === 'EXPIRED' || identity.standing === 'FROZEN') && identity.historicalTier) {
    const hTier = tiers.find((t) => t.id === identity.historicalTier!.id) ?? identity.historicalTier;
    cards.push({
      id: `card_${memberId}_1`,
      cardNumber: formatCardSerial(hTier.code, member.memberCode, 1),
      memberId,
      tierId: hTier.id,
      tierCode: hTier.code,
      status: identity.standing === 'EXPIRED' ? 'EXPIRED' : 'ACTIVE',
      issuedAt: (identity.frozenContracts[0] ?? identity.expiredContracts[0])?.startsAt ?? nowIso,
      validUntil: identity.validUntilIso,
      artworkVersionId: hTier.activeArtworkVersionId,
      statusReason: reason,
      updatedAt: nowIso,
    });
  }

  return { previousTierCode: prevTierCode, newTierCode: existingCard?.tierCode, cardIssuedOrUpgraded: false };
}
