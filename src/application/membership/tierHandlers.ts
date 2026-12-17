import {
  ensureMembershipIdentityHydrated,
  evaluateMemberIdentity,
  formatCardSerial,
  resolveTierForContracts,
  syncMemberTierAndCardInDraft,
} from '../../domains/membership/tierDomain';
import { assertCapability, assertMemberReadScope, hasCapability } from '../../domains/identity/rbac';
import {
  computeEffectiveSessionCapacity,
  getOperationalEquipmentForSession,
} from '../../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { addDaysIso, intervalsOverlap, isValidIso, parseMs } from '../../domains/shared/time';
import {
  CardArtworkVersion,
  CardEmblemVariant,
  CardEngravingPattern,
  CardFinishPreset,
  GuestPass,
  KinetiqDatabaseState,
  MembershipCard,
  MembershipTierCode,
  MembershipTierPolicyVersion,
  PromotionalOffer,
  PromotionalOfferStatus,
  UserAccount,
} from '../../domains/shared/types';
import {
  addAudit,
  addNotification,
  cloneState,
  findMemberAccountId,
  MutationContext,
  uid,
} from '../shared/transactionBoundary';

export function previewTierPolicyChangeImpactQuery(
  state: KinetiqDatabaseState,
  actor: UserAccount | null,
  input: {
    tierCode: MembershipTierCode;
    eligiblePlanIds: string[];
    bookingAdvanceDays: number;
    addonDiscountPercent: number;
    monthlyGuestPassAllowance: number;
  },
): {
  currentMembersInTier: number;
  projectedMembersInTier: number;
  affectedMemberIds: string[];
} {
  assertCapability(actor, 'MANAGE_TIERS_AND_CARDS');
  const hydrated = ensureMembershipIdentityHydrated(cloneState(state));
  const simPolicies = hydrated.tierPolicies!.map((p) =>
    p.tierCode === input.tierCode && p.isCurrent
      ? {
          ...p,
          eligiblePlanIds: [...input.eligiblePlanIds],
          bookingAdvanceDays: input.bookingAdvanceDays,
          addonDiscountPercent: input.addonDiscountPercent,
          monthlyGuestPassAllowance: input.monthlyGuestPassAllowance,
        }
      : p,
  );

  let currentMembersInTier = 0;
  let projectedMembersInTier = 0;
  const affectedMemberIds: string[] = [];

  for (const m of hydrated.members) {
    const before = evaluateMemberIdentity(hydrated, m.id);
    if (before.effectiveTier?.code === input.tierCode) currentMembersInTier += 1;

    const canHold = before.standing === 'ACTIVE' || before.standing === 'EXPIRING_SOON';
    const afterTier = canHold
      ? resolveTierForContracts(before.activeContracts, hydrated.membershipTiers!, simPolicies).tier
      : null;
    if (afterTier?.code === input.tierCode) projectedMembersInTier += 1;

    if (before.effectiveTier?.code !== afterTier?.code) {
      affectedMemberIds.push(m.id);
    }
  }

  return {
    currentMembersInTier,
    projectedMembersInTier,
    affectedMemberIds,
  };
}

export function publishTierPolicyVersionCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    tierCode: MembershipTierCode;
    eligiblePlanIds: string[];
    bookingAdvanceDays: number;
    addonDiscountPercent: number;
    monthlyGuestPassAllowance: number;
    consultationVi?: string;
    consultationEn?: string;
    supportVi?: string;
    supportEn?: string;
    changeReason: string;
  },
): MembershipTierPolicyVersion {
  const auth = assertCapability(actor, 'MANAGE_TIERS_AND_CARDS');
  if (!input.changeReason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do cập nhật chính sách hạng hội viên.',
      overrideEn: 'Policy change reason is required.',
    });
  }
  if (
    input.bookingAdvanceDays < 1 ||
    input.bookingAdvanceDays > 60 ||
    input.addonDiscountPercent < 0 ||
    input.addonDiscountPercent > 50 ||
    input.monthlyGuestPassAllowance < 0 ||
    input.monthlyGuestPassAllowance > 15
  ) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thông số quyền lợi hạng nằm ngoài ngưỡng vận hành cho phép.',
      overrideEn: 'Tier benefit parameters are out of valid operational bounds.',
    });
  }

  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const tier = draft.membershipTiers!.find((t) => t.code === input.tierCode);
  if (!tier) throw new KinetiqBusinessError('NOT_FOUND');

  const prevPol = draft.tierPolicies!.find((p) => p.tierCode === input.tierCode && p.isCurrent);
  if (prevPol) {
    prevPol.isCurrent = false;
    prevPol.effectiveUntil = draft.demoClockIso;
  }

  const nextVer =
    Math.max(
      0,
      ...draft.tierPolicies!
        .filter((p) => p.tierCode === input.tierCode)
        .map((p) => p.versionNumber),
    ) + 1;

  const newPolicy: MembershipTierPolicyVersion = {
    id: `tpol_${input.tierCode.toLowerCase()}_v${nextVer}`,
    tierId: tier.id,
    tierCode: tier.code,
    versionNumber: nextVer,
    eligiblePlanIds: [...input.eligiblePlanIds],
    requiresMultiContractCount: prevPol?.requiresMultiContractCount,
    bookingAdvanceDays: Math.round(input.bookingAdvanceDays),
    addonDiscountPercent: Math.round(input.addonDiscountPercent),
    monthlyGuestPassAllowance: Math.round(input.monthlyGuestPassAllowance),
    consultationVi: input.consultationVi?.trim() || prevPol?.consultationVi || '',
    consultationEn: input.consultationEn?.trim() || prevPol?.consultationEn || '',
    supportVi: input.supportVi?.trim() || prevPol?.supportVi || '',
    supportEn: input.supportEn?.trim() || prevPol?.supportEn || '',
    effectiveFrom: draft.demoClockIso,
    isCurrent: true,
    createdByActorId: auth.id,
    changeReason: input.changeReason.trim(),
  };
  draft.tierPolicies!.push(newPolicy);

  // Re-evaluate active member tier assignments cleanly without touching historical invoices or credit buckets
  for (const mem of draft.members) {
    syncMemberTierAndCardInDraft(draft, mem.id, auth.id, `Tier policy ${newPolicy.id} published`);
  }

  addAudit(
    draft,
    auth,
    'TIER_POLICY_VERSION_PUBLISHED',
    'MembershipTierPolicyVersion',
    newPolicy.id,
    prevPol?.id,
    `v${nextVer}`,
    input.changeReason.trim(),
  );
  ctx.commit(draft);
  return newPolicy;
}

export function saveCardArtworkDraftCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    tierCode: MembershipTierCode;
    finishPreset: CardFinishPreset;
    emblemVariant: CardEmblemVariant;
    engravingPattern: CardEngravingPattern;
    showMemberCode: boolean;
    showValidUntil: boolean;
    showQrOnBack: boolean;
    accentHex: string;
    note: string;
  },
): CardArtworkVersion {
  const auth = assertCapability(actor, 'MANAGE_TIERS_AND_CARDS');
  if (!input.note.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng ghi chú phiên bản thiết kế thẻ.',
      overrideEn: 'Card artwork version note is required.',
    });
  }
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const tier = draft.membershipTiers!.find((t) => t.code === input.tierCode);
  if (!tier) throw new KinetiqBusinessError('NOT_FOUND');

  const nextVer =
    Math.max(
      0,
      ...draft.cardArtworks!
        .filter((a) => a.tierCode === input.tierCode)
        .map((a) => a.versionNumber),
    ) + 1;

  const art: CardArtworkVersion = {
    id: `art_${input.tierCode.toLowerCase()}_v${nextVer}`,
    tierId: tier.id,
    tierCode: tier.code,
    versionNumber: nextVer,
    status: 'DRAFT',
    finishPreset: input.finishPreset,
    emblemVariant: input.emblemVariant,
    engravingPattern: input.engravingPattern,
    showMemberCode: input.showMemberCode,
    showValidUntil: input.showValidUntil,
    showQrOnBack: input.showQrOnBack,
    accentHex: input.accentHex || '#C6A15B',
    note: input.note.trim(),
    createdByActorId: auth.id,
    createdAt: draft.demoClockIso,
  };
  draft.cardArtworks!.unshift(art);
  addAudit(draft, auth, 'CARD_ARTWORK_DRAFT_SAVED', 'CardArtworkVersion', art.id, undefined, 'DRAFT', art.note);
  ctx.commit(draft);
  return art;
}

export function publishCardArtworkVersionCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  artworkId: string,
): CardArtworkVersion {
  const auth = assertCapability(actor, 'MANAGE_TIERS_AND_CARDS');
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const art = draft.cardArtworks!.find((a) => a.id === artworkId);
  if (!art) throw new KinetiqBusinessError('NOT_FOUND');

  const tier = draft.membershipTiers!.find((t) => t.id === art.tierId);
  if (!tier) throw new KinetiqBusinessError('NOT_FOUND');

  // Archive previously published artwork for this tier
  draft.cardArtworks!
    .filter((a) => a.tierId === tier.id && a.status === 'PUBLISHED' && a.id !== art.id)
    .forEach((old) => {
      old.status = 'ARCHIVED';
    });

  const prevArtId = tier.activeArtworkVersionId;
  art.status = 'PUBLISHED';
  art.publishedAt = draft.demoClockIso;
  tier.activeArtworkVersionId = art.id;

  // Update visual artwork reference on active cards of this tier ONLY (zero change to entitlements or contracts!)
  draft.membershipCards!
    .filter((c) => c.tierId === tier.id && c.status === 'ACTIVE')
    .forEach((c) => {
      c.artworkVersionId = art.id;
      c.updatedAt = draft.demoClockIso;
    });

  addAudit(
    draft,
    auth,
    'CARD_ARTWORK_PUBLISHED',
    'CardArtworkVersion',
    art.id,
    prevArtId,
    art.id,
    art.note,
  );
  ctx.commit(draft);
  return art;
}

export function manageMemberCardCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    memberId: string;
    action: 'ISSUE' | 'REPLACE' | 'SUSPEND' | 'REVOKE' | 'RESTORE';
    reason: string;
  },
): MembershipCard {
  if (!actor || actor.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED');
  }
  const canManage =
    hasCapability(actor.role, 'MANAGE_TIERS_AND_CARDS') ||
    (hasCapability(actor.role, 'MANAGE_MEMBERS') && (input.action === 'ISSUE' || input.action === 'REPLACE'));
  if (!canManage) {
    throw new KinetiqBusinessError('PERMISSION_DENIED');
  }
  if (!input.reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do thao tác thẻ hội viên.',
      overrideEn: 'Reason is required for card lifecycle mutations.',
    });
  }

  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const member = draft.members.find((m) => m.id === input.memberId);
  if (!member) throw new KinetiqBusinessError('NOT_FOUND');

  const identity = evaluateMemberIdentity(draft, member.id);
  const cards = draft.membershipCards!;
  const currentCard = cards.find((c) => c.memberId === member.id && c.status !== 'REPLACED');
  const nowIso = draft.demoClockIso;
  const memberAccId = findMemberAccountId(draft, member.id);

  if (input.action === 'ISSUE') {
    if ((identity.standing !== 'ACTIVE' && identity.standing !== 'EXPIRING_SOON') || !identity.effectiveTier) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Chỉ có thể phát hành thẻ ACTIVE khi hội viên đang sở hữu hợp đồng gói tập có hiệu lực.',
        overrideEn: 'Cannot issue an ACTIVE card without an active eligible membership contract.',
      });
    }
    if (currentCard && currentCard.status === 'ACTIVE') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Hội viên đã có thẻ đang hoạt động. Vui lòng dùng chức năng Cấp lại / Thay thế thẻ.',
        overrideEn: 'Member already holds an ACTIVE card. Use REPLACE instead.',
      });
    }
    const seq = cards.filter((c) => c.memberId === member.id).length + 1;
    const issued: MembershipCard = {
      id: uid('card'),
      cardNumber: formatCardSerial(identity.effectiveTier.code, member.memberCode, seq),
      memberId: member.id,
      tierId: identity.effectiveTier.id,
      tierCode: identity.effectiveTier.code,
      status: 'ACTIVE',
      issuedAt: nowIso,
      validUntil: identity.validUntilIso,
      artworkVersionId: identity.effectiveTier.activeArtworkVersionId,
      replacesCardId: currentCard?.id,
      statusReason: input.reason.trim(),
      updatedAt: nowIso,
    };
    if (currentCard) currentCard.status = 'REPLACED';
    cards.unshift(issued);
    addNotification(draft, {
      recipientActorId: memberAccId,
      category: 'MEMBERSHIP',
      titleVi: `Phát hành thẻ ${issued.tierCode}`,
      titleEn: `${issued.tierCode} Digital Card Issued`,
      bodyVi: `Thẻ định danh ${issued.cardNumber} đã được kích hoạt.`,
      bodyEn: `Your digital membership card ${issued.cardNumber} is now active.`,
      linkTo: '/member/collection',
    });
    addAudit(draft, actor, 'MEMBERSHIP_CARD_ISSUED', 'MembershipCard', issued.id, undefined, 'ACTIVE', input.reason.trim());
    ctx.commit(draft);
    return issued;
  }

  if (!currentCard) {
    throw new KinetiqBusinessError('NOT_FOUND', undefined, {
      overrideVi: 'Hội viên chưa có thẻ định danh để thực hiện thao tác này.',
      overrideEn: 'No primary membership card found for this member.',
    });
  }

  if (input.action === 'REPLACE') {
    if ((identity.standing !== 'ACTIVE' && identity.standing !== 'EXPIRING_SOON') || !identity.effectiveTier) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Không thể cấp thẻ thay thế khi hội viên không có gói tập đang hoạt động.',
        overrideEn: 'Cannot replace card when member has no active contract.',
      });
    }
    const prevId = currentCard.id;
    currentCard.status = 'REPLACED';
    currentCard.statusReason = `Replaced: ${input.reason.trim()}`;
    currentCard.updatedAt = nowIso;

    const seq = cards.filter((c) => c.memberId === member.id).length + 1;
    const replacement: MembershipCard = {
      id: uid('card'),
      cardNumber: formatCardSerial(identity.effectiveTier.code, member.memberCode, seq),
      memberId: member.id,
      tierId: identity.effectiveTier.id,
      tierCode: identity.effectiveTier.code,
      status: 'ACTIVE',
      issuedAt: nowIso,
      validUntil: identity.validUntilIso,
      artworkVersionId: identity.effectiveTier.activeArtworkVersionId,
      replacesCardId: prevId,
      statusReason: input.reason.trim(),
      updatedAt: nowIso,
    };
    cards.unshift(replacement);
    addAudit(
      draft,
      actor,
      'MEMBERSHIP_CARD_REPLACED',
      'MembershipCard',
      replacement.id,
      prevId,
      replacement.cardNumber,
      input.reason.trim(),
    );
    ctx.commit(draft);
    return replacement;
  }

  if (input.action === 'SUSPEND') {
    const prev = currentCard.status;
    currentCard.status = 'SUSPENDED';
    currentCard.statusReason = input.reason.trim();
    currentCard.updatedAt = nowIso;
    addNotification(draft, {
      recipientActorId: memberAccId,
      category: 'MEMBERSHIP',
      titleVi: 'Thẻ hội viên tạm khóa',
      titleEn: 'Membership Card Suspended',
      bodyVi: `Thẻ ${currentCard.cardNumber} đã tạm khóa: ${input.reason.trim()}.`,
      bodyEn: `Card ${currentCard.cardNumber} was suspended: ${input.reason.trim()}.`,
      linkTo: '/member/collection',
    });
    addAudit(draft, actor, 'MEMBERSHIP_CARD_SUSPENDED', 'MembershipCard', currentCard.id, prev, 'SUSPENDED', input.reason.trim());
    ctx.commit(draft);
    return currentCard;
  }

  if (input.action === 'REVOKE') {
    const prev = currentCard.status;
    currentCard.status = 'REVOKED';
    currentCard.statusReason = input.reason.trim();
    currentCard.updatedAt = nowIso;
    addAudit(draft, actor, 'MEMBERSHIP_CARD_REVOKED', 'MembershipCard', currentCard.id, prev, 'REVOKED', input.reason.trim());
    ctx.commit(draft);
    return currentCard;
  }

  // RESTORE
  if (currentCard.status !== 'SUSPENDED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chỉ có thể khôi phục thẻ đang ở trạng thái tạm khóa (SUSPENDED). Thẻ đã thu hồi cần cấp thẻ thay thế.',
      overrideEn: 'Only SUSPENDED cards can be restored directly. REVOKED cards require replacement.',
    });
  }
  if (identity.standing !== 'ACTIVE' && identity.standing !== 'EXPIRING_SOON') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể khôi phục thẻ sang ACTIVE khi hội viên không còn gói tập hiệu lực.',
      overrideEn: 'Cannot restore card to ACTIVE without an active membership contract.',
    });
  }
  currentCard.status = 'ACTIVE';
  currentCard.statusReason = input.reason.trim();
  currentCard.updatedAt = nowIso;
  addAudit(draft, actor, 'MEMBERSHIP_CARD_RESTORED', 'MembershipCard', currentCard.id, 'SUSPENDED', 'ACTIVE', input.reason.trim());
  ctx.commit(draft);
  return currentCard;
}

export function upsertPromotionalOfferCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    id?: string;
    code: string;
    titleVi: string;
    titleEn: string;
    descriptionVi: string;
    descriptionEn: string;
    eligibleTierCodes: MembershipTierCode[];
    applicablePlanIds: string[];
    discountType: 'PERCENT' | 'FIXED_VND';
    discountValue: number;
    maxDiscountVnd?: number;
    usageLimitPerMember: number;
    totalRedemptionCap?: number;
    stackableWithTierDiscount?: boolean;
    validFrom: string;
    validUntil: string;
    status?: PromotionalOfferStatus;
  },
): PromotionalOffer {
  const auth = assertCapability(actor, 'MANAGE_OFFERS');
  if (!input.code.trim() || !input.titleVi.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Mã và tên chương trình ưu đãi không được để trống.',
      overrideEn: 'Offer code and title are required.',
    });
  }
  if (input.eligibleTierCodes.length === 0 || input.applicablePlanIds.length === 0) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Phải chọn ít nhất một hạng hội viên và một gói áp dụng cho ưu đãi.',
      overrideEn: 'At least one eligible tier and one applicable plan must be selected.',
    });
  }
  if (
    !isValidIso(input.validFrom) ||
    !isValidIso(input.validUntil) ||
    parseMs(input.validUntil) <= parseMs(input.validFrom)
  ) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Khoảng thời gian hiệu lực ưu đãi không hợp lệ.',
      overrideEn: 'Invalid offer validity date interval.',
    });
  }
  if (
    input.discountValue <= 0 ||
    (input.discountType === 'PERCENT' && input.discountValue > 80) ||
    input.usageLimitPerMember < 1
  ) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Giá trị giảm giá hoặc giới hạn lượt dùng không hợp lệ.',
      overrideEn: 'Invalid discount value or per-member usage limit.',
    });
  }

  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const nowIso = draft.demoClockIso;
  const targetStatus: PromotionalOfferStatus = input.status ?? 'DRAFT';

  if (targetStatus === 'ACTIVE' && parseMs(input.validUntil) < parseMs(nowIso)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể kích hoạt chương trình ưu đãi đã quá hạn kết thúc.',
      overrideEn: 'Cannot activate an offer whose validUntil is already in the past.',
    });
  }

  const normalizedCode = input.code.trim().toUpperCase();
  const duplicateCode = draft.promotionalOffers!.find(
    (o) => o.code.toUpperCase() === normalizedCode && o.id !== input.id,
  );
  if (duplicateCode) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Mã ưu đãi ${normalizedCode} đã tồn tại.`,
      overrideEn: `Offer code ${normalizedCode} already exists.`,
    });
  }

  if (input.id) {
    const existing = draft.promotionalOffers!.find((o) => o.id === input.id);
    if (!existing) throw new KinetiqBusinessError('NOT_FOUND');
    const prevStatus = existing.status;
    existing.code = normalizedCode;
    existing.titleVi = input.titleVi.trim();
    existing.titleEn = input.titleEn.trim() || input.titleVi.trim();
    existing.descriptionVi = input.descriptionVi.trim();
    existing.descriptionEn = input.descriptionEn.trim() || input.descriptionVi.trim();
    existing.eligibleTierCodes = [...input.eligibleTierCodes];
    existing.applicablePlanIds = [...input.applicablePlanIds];
    existing.discountType = input.discountType;
    existing.discountValue = Math.round(input.discountValue);
    existing.maxDiscountVnd = input.maxDiscountVnd ? Math.round(input.maxDiscountVnd) : undefined;
    existing.usageLimitPerMember = Math.round(input.usageLimitPerMember);
    existing.totalRedemptionCap = input.totalRedemptionCap ? Math.round(input.totalRedemptionCap) : undefined;
    existing.stackableWithTierDiscount = Boolean(input.stackableWithTierDiscount);
    existing.validFrom = input.validFrom;
    existing.validUntil = input.validUntil;
    existing.status = targetStatus;
    existing.updatedAt = nowIso;
    addAudit(draft, auth, 'PROMO_OFFER_UPDATED', 'PromotionalOffer', existing.id, prevStatus, existing.status, existing.code);
    ctx.commit(draft);
    return existing;
  }

  const created: PromotionalOffer = {
    id: uid('off'),
    code: normalizedCode,
    titleVi: input.titleVi.trim(),
    titleEn: input.titleEn.trim() || input.titleVi.trim(),
    descriptionVi: input.descriptionVi.trim(),
    descriptionEn: input.descriptionEn.trim() || input.descriptionVi.trim(),
    eligibleTierCodes: [...input.eligibleTierCodes],
    applicablePlanIds: [...input.applicablePlanIds],
    discountType: input.discountType,
    discountValue: Math.round(input.discountValue),
    maxDiscountVnd: input.maxDiscountVnd ? Math.round(input.maxDiscountVnd) : undefined,
    usageLimitPerMember: Math.round(input.usageLimitPerMember),
    totalRedemptionCap: input.totalRedemptionCap ? Math.round(input.totalRedemptionCap) : undefined,
    totalRedeemedCount: 0,
    stackableWithTierDiscount: Boolean(input.stackableWithTierDiscount),
    validFrom: input.validFrom,
    validUntil: input.validUntil,
    status: targetStatus,
    createdByActorId: auth.id,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  draft.promotionalOffers!.unshift(created);
  addAudit(draft, auth, 'PROMO_OFFER_CREATED', 'PromotionalOffer', created.id, undefined, created.status, created.code);
  ctx.commit(draft);
  return created;
}

export function transitionPromotionalOfferStatusCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  offerId: string,
  nextStatus: PromotionalOfferStatus,
  reason: string,
): PromotionalOffer {
  const auth = assertCapability(actor, 'MANAGE_OFFERS');
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const offer = draft.promotionalOffers!.find((o) => o.id === offerId);
  if (!offer) throw new KinetiqBusinessError('NOT_FOUND');

  if (nextStatus === 'ACTIVE' && parseMs(offer.validUntil) < parseMs(draft.demoClockIso)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể kích hoạt ưu đãi đã hết thời hạn.',
      overrideEn: 'Cannot activate an expired offer.',
    });
  }
  const prev = offer.status;
  offer.status = nextStatus;
  offer.updatedAt = draft.demoClockIso;
  addAudit(draft, auth, 'PROMO_OFFER_STATUS_CHANGED', 'PromotionalOffer', offer.id, prev, nextStatus, reason.trim() || offer.code);
  ctx.commit(draft);
  return offer;
}

export function issueGuestPassCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    sponsorMemberId: string;
    guestFullName: string;
    guestPhone: string;
    guestEmail?: string;
    sessionId?: string;
  },
): GuestPass {
  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, input.sponsorMemberId);
  } else {
    assertCapability(actor, 'MANAGE_MEMBERS');
  }
  if (!input.guestFullName.trim() || !input.guestPhone.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập đầy đủ họ tên và số điện thoại khách mời.',
      overrideEn: 'Guest full name and phone number are required.',
    });
  }

  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const identity = evaluateMemberIdentity(draft, input.sponsorMemberId);

  if (
    (identity.standing !== 'ACTIVE' && identity.standing !== 'EXPIRING_SOON') ||
    !identity.effectiveTier ||
    identity.guestPassesRemainingThisMonth <= 0
  ) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Hội viên hiện không còn hạn mức Vé khách mời (Guest Pass) khả dụng trong tháng này.',
      overrideEn: 'No remaining monthly Guest Pass allowance for this member tier.',
    });
  }

  let allocatedEquipmentId: string | undefined;
  let status: GuestPass['status'] = 'ISSUED';
  const nowIso = draft.demoClockIso;

  if (input.sessionId) {
    const ses = draft.sessions.find((s) => s.id === input.sessionId);
    if (!ses || ses.status !== 'PUBLISHED') {
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
        overrideVi: 'Buổi tập được chọn không mở nhận khách mời.',
        overrideEn: 'Target session is not open for guest pass reservation.',
      });
    }
    if (parseMs(ses.startTime) <= parseMs(nowIso)) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Không thể giữ chỗ khách mời cho buổi tập đã bắt đầu.',
        overrideEn: 'Cannot reserve a guest pass for a past/started session.',
      });
    }
    const closure = draft.closures.find(
      (c) =>
        (!c.areaId || c.areaId === ses.areaId) &&
        intervalsOverlap(ses.startTime, ses.endTime, c.startTime, c.endTime),
    );
    if (closure) {
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE');
    }

    const cap = computeEffectiveSessionCapacity(draft, ses);
    if (cap.remainingSpots < 1) {
      throw new KinetiqBusinessError('SESSION_FULL', undefined, {
        overrideVi: 'Lớp đã hết chỗ khả dụng (Guest Pass không được vượt sức chứa thiết bị/phòng).',
        overrideEn: 'Session is full; Guest Passes cannot exceed studio or equipment capacity.',
      });
    }

    const eligibleUnits = getOperationalEquipmentForSession(draft, ses);
    if (eligibleUnits.length > 0) {
      const takenIds = new Set<string>([
        ...draft.bookings
          .filter((b) => b.sessionId === ses.id && (b.status === 'CONFIRMED' || b.status === 'ATTENDED') && b.allocatedEquipmentId)
          .map((b) => b.allocatedEquipmentId!),
        ...draft.bookingHolds
          .filter((h) => h.sessionId === ses.id && h.status === 'ACTIVE' && h.allocatedEquipmentId)
          .map((h) => h.allocatedEquipmentId!),
        ...(draft.trialAppointments ?? [])
          .filter((t) => t.sessionId === ses.id && (t.status === 'SCHEDULED' || t.status === 'ARRIVED') && t.allocatedEquipmentId)
          .map((t) => t.allocatedEquipmentId!),
        ...(draft.guestPasses ?? [])
          .filter((gp) => gp.sessionId === ses.id && (gp.status === 'RESERVED' || gp.status === 'USED') && gp.allocatedEquipmentId)
          .map((gp) => gp.allocatedEquipmentId!),
      ]);
      const freeUnit = eligibleUnits.find((u) => !takenIds.has(u.id));
      if (!freeUnit) {
        throw new KinetiqBusinessError('SESSION_FULL');
      }
      allocatedEquipmentId = freeUnit.id;
    }
    status = 'RESERVED';
  }

  const seq = draft.guestPasses!.length + 1;
  const pass: GuestPass = {
    id: uid('gp'),
    passCode: `GP-${identity.effectiveTier.code}-${String(seq).padStart(4, '0')}`,
    sponsorMemberId: input.sponsorMemberId,
    tierCodeAtIssue: identity.effectiveTier.code,
    guestFullName: input.guestFullName.trim(),
    guestPhone: input.guestPhone.trim(),
    guestEmail: input.guestEmail?.trim(),
    sessionId: input.sessionId,
    allocatedEquipmentId,
    status,
    issuedAt: nowIso,
    expiresAt: addDaysIso(nowIso, 30),
  };
  draft.guestPasses!.unshift(pass);

  draft.benefitUsages!.unshift({
    id: uid('busg'),
    memberId: input.sponsorMemberId,
    tierCode: identity.effectiveTier.code,
    benefitKind: 'GUEST_PASS',
    policyVersionId: identity.effectivePolicy?.id,
    guestPassId: pass.id,
    summaryVi: `Phát hành Guest Pass ${pass.passCode} cho ${pass.guestFullName}`,
    summaryEn: `Issued Guest Pass ${pass.passCode} for ${pass.guestFullName}`,
    usedAt: nowIso,
  });

  addAudit(draft, actor, 'GUEST_PASS_ISSUED', 'GuestPass', pass.id, undefined, pass.status, pass.passCode);
  ctx.commit(draft);
  return pass;
}

export function redeemGuestPassCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  passIdOrCode: string,
): GuestPass {
  const auth = assertCapability(actor, 'CHECK_IN_FACILITY');
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const needle = passIdOrCode.trim().toLowerCase();
  const pass = draft.guestPasses!.find(
    (p) => p.id.toLowerCase() === needle || p.passCode.toLowerCase() === needle,
  );
  if (!pass) throw new KinetiqBusinessError('NOT_FOUND');

  if (pass.status === 'USED') {
    throw new KinetiqBusinessError('DUPLICATE_CHECK_IN', undefined, {
      overrideVi: 'Vé khách mời này đã được sử dụng trước đó.',
      overrideEn: 'This Guest Pass has already been redeemed.',
    });
  }
  if (pass.status === 'CANCELLED' || pass.status === 'EXPIRED' || parseMs(pass.expiresAt) < parseMs(draft.demoClockIso)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vé khách mời đã hết hạn hoặc đã bị hủy.',
      overrideEn: 'Guest Pass is expired or cancelled.',
    });
  }

  const globalClosure = draft.closures.find(
    (c) => !c.areaId && intervalsOverlap(draft.demoClockIso, draft.demoClockIso, c.startTime, c.endTime),
  );
  if (globalClosure) {
    throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE');
  }

  const prev = pass.status;
  pass.status = 'USED';
  pass.usedAt = draft.demoClockIso;
  addAudit(draft, auth, 'GUEST_PASS_REDEEMED', 'GuestPass', pass.id, prev, 'USED', pass.passCode);
  ctx.commit(draft);
  return pass;
}
