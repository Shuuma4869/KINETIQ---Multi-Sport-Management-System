import {
  assertCapability,
  assertMemberReadScope,
  assertTrainerSessionScope,
  hasCapability,
} from '../../domains/identity/rbac';
import {
  ensureMembershipIdentityHydrated,
  evaluateMemberIdentity,
  evaluatePurchaseBenefitDiscount,
  formatCardSerial,
  getTierRank,
  resolveTierForContracts,
  syncMemberTierAndCardInDraft,
} from '../../domains/membership/tierDomain';
import {
  deriveEffectiveGuestPassStatus,
  evaluateGuestPassCheckInEligibility,
  findAvailableEquipmentUnitForSession,
  findClosureOverlappingInterval,
  getRequiredEquipmentType,
} from '../../domains/scheduling/allocation';
import {
  computeEffectiveSessionCapacity,
} from '../../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  addDaysIso,
  addMinutesIso,
  isValidIso,
  parseMs,
} from '../../domains/shared/time';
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
  PaymentMethod,
  PromotionalOffer,
  PromotionalOfferStatus,
  TierServiceCategory,
  TierServiceRequest,
  TierServiceRequestStatus,
  UserAccount,
} from '../../domains/shared/types';
import { purchaseMembershipCmd } from './membershipHandlers';
import { assertOrReplayIdempotency, recordCommandIdempotency } from '../shared/idempotency';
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
    idempotencyKey?: string;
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

  const canonicalPayload = {
    memberId: input.memberId,
    action: input.action,
    reason: input.reason.trim(),
  };
  const idem = assertOrReplayIdempotency(
    ctx.getState(),
    actor,
    'MANAGE_MEMBER_CARD',
    input.idempotencyKey,
    canonicalPayload,
  );
  if (idem?.status === 'SUCCEEDED' && idem.resultSummary?.entityId) {
    const existing = (ctx.getState().membershipCards ?? []).find((c) => c.id === idem.resultSummary?.entityId);
    if (existing) return existing;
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
    recordCommandIdempotency(draft, {
      key: input.idempotencyKey,
      command: 'MANAGE_MEMBER_CARD',
      actor,
      canonicalPayload,
      status: 'SUCCEEDED',
      entityId: issued.id,
    });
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
    recordCommandIdempotency(draft, {
      key: input.idempotencyKey,
      command: 'MANAGE_MEMBER_CARD',
      actor,
      canonicalPayload,
      status: 'SUCCEEDED',
      entityId: replacement.id,
    });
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
    if (currentCard.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: `Không thể tạm khóa thẻ đang ở trạng thái ${currentCard.status}. Chỉ thẻ ACTIVE mới được chuyển sang SUSPENDED.`,
        overrideEn: `Cannot suspend a card in ${currentCard.status} status; only ACTIVE cards can be suspended.`,
      });
    }
    const prev = currentCard.status;
    currentCard.status = 'SUSPENDED';
    currentCard.statusReason = input.reason.trim();
    currentCard.updatedAt = nowIso;
    recordCommandIdempotency(draft, {
      key: input.idempotencyKey,
      command: 'MANAGE_MEMBER_CARD',
      actor,
      canonicalPayload,
      status: 'SUCCEEDED',
      entityId: currentCard.id,
    });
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
    if (currentCard.status === 'REVOKED' || currentCard.status === 'REPLACED') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: `Thẻ đã ở trạng thái kết thúc (${currentCard.status}).`,
        overrideEn: `Card is already in terminal status ${currentCard.status}.`,
      });
    }
    const prev = currentCard.status;
    currentCard.status = 'REVOKED';
    currentCard.statusReason = input.reason.trim();
    currentCard.updatedAt = nowIso;
    recordCommandIdempotency(draft, {
      key: input.idempotencyKey,
      command: 'MANAGE_MEMBER_CARD',
      actor,
      canonicalPayload,
      status: 'SUCCEEDED',
      entityId: currentCard.id,
    });
    addAudit(draft, actor, 'MEMBERSHIP_CARD_REVOKED', 'MembershipCard', currentCard.id, prev, 'REVOKED', input.reason.trim());
    ctx.commit(draft);
    return currentCard;
  }

  // RESTORE — explicitly forbidden from REVOKED / EXPIRED / REPLACED (R7-06)
  if (currentCard.status !== 'SUSPENDED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chỉ có thể khôi phục thẻ đang ở trạng thái tạm khóa (SUSPENDED). Thẻ đã thu hồi (REVOKED) là trạng thái vĩnh viễn trên thẻ đó.',
      overrideEn: 'Only SUSPENDED cards can be restored directly. REVOKED is terminal for that card serial.',
    });
  }
  if (identity.standing !== 'ACTIVE' && identity.standing !== 'EXPIRING_SOON') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể khôi phục thẻ sang ACTIVE khi hội viên không còn gói tập hiệu lực.',
      overrideEn: 'Cannot restore card to ACTIVE without an active membership contract.',
    });
  }
  if (currentCard.validUntil && parseMs(currentCard.validUntil) < parseMs(nowIso)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thẻ đã quá hạn hiệu lực vật lý/hợp đồng, cần gia hạn hoặc phát hành lại.',
      overrideEn: 'Card validUntil timestamp is already expired.',
    });
  }
  currentCard.status = 'ACTIVE';
  currentCard.statusReason = input.reason.trim();
  currentCard.updatedAt = nowIso;
  recordCommandIdempotency(draft, {
    key: input.idempotencyKey,
    command: 'MANAGE_MEMBER_CARD',
    actor,
    canonicalPayload,
    status: 'SUCCEEDED',
    entityId: currentCard.id,
  });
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
    targetAreaId?: string;
    allowedDisciplineIds?: string[];
    validFrom?: string;
    expiresAt?: string;
    maxUses?: number;
  },
): GuestPass {
  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, input.sponsorMemberId);
  } else {
    assertCapability(actor, 'MANAGE_MEMBERS');
  }
  if (ctx.getState().governanceConfig?.featureFlags?.guestPasses === false) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Tính năng phát hành Vé khách mời (Guest Pass) hiện đang tạm tắt bởi Quản trị Hệ thống.',
      overrideEn: 'Guest Pass issuance is currently disabled by System Administration.',
    });
  }
  if (!input.guestFullName.trim() || !input.guestPhone.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập đầy đủ họ tên và số điện thoại khách mời.',
      overrideEn: 'Guest full name and phone number are required.',
    });
  }
  if (input.validFrom && !isValidIso(input.validFrom)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thời điểm bắt đầu hiệu lực của vé khách mời không hợp lệ.',
      overrideEn: 'Invalid Guest Pass validFrom timestamp.',
    });
  }
  if (input.expiresAt && !isValidIso(input.expiresAt)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thời điểm hết hạn của vé khách mời không hợp lệ.',
      overrideEn: 'Invalid Guest Pass expiresAt timestamp.',
    });
  }

  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const identity = evaluateMemberIdentity(draft, input.sponsorMemberId);

  if (
    identity.accountStatus !== 'ACTIVE' ||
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
  const nowIso = draft.demoClockIso;
  const validFromIso = input.validFrom ?? nowIso;
  const expiresAtIso = input.expiresAt ?? addDaysIso(validFromIso, 30);
  if (parseMs(expiresAtIso) <= parseMs(validFromIso)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Hạn hiệu lực của vé khách mời phải sau thời điểm kích hoạt.',
      overrideEn: 'Guest Pass expiration must be strictly after validFrom.',
    });
  }
  const maxUses = input.sessionId ? 1 : Math.max(1, Math.min(5, Math.trunc(input.maxUses ?? 1)));
  let status: GuestPass['status'] =
    parseMs(validFromIso) > parseMs(nowIso) ? 'UNACTIVATED' : 'ISSUED';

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
    const closure = findClosureOverlappingInterval(draft, ses.startTime, ses.endTime, ses.areaId);
    if (closure) {
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
        overrideVi: `Không gian hoặc trung tâm đóng cửa trong khung giờ buổi tập: ${closure.titleVi}.`,
        overrideEn: `Facility or zone is closed during session window: ${closure.titleEn}.`,
      });
    }

    const cap = computeEffectiveSessionCapacity(draft, ses);
    if (cap.remainingSpots < 1) {
      throw new KinetiqBusinessError('SESSION_FULL', undefined, {
        overrideVi: 'Lớp đã hết chỗ khả dụng (Guest Pass không được vượt sức chứa thiết bị/phòng).',
        overrideEn: 'Session is full; Guest Passes cannot exceed studio or equipment capacity.',
      });
    }

    if (getRequiredEquipmentType(draft, ses)) {
      const freeUnit = findAvailableEquipmentUnitForSession(draft, ses);
      if (!freeUnit) {
        throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
          overrideVi: 'Không còn máy tập hoạt động khả dụng trong lớp cho Guest Pass.',
          overrideEn: 'No operational equipment station is available in this session for a Guest Pass.',
        });
      }
      allocatedEquipmentId = freeUnit.id;
    }
    status = 'RESERVED';
  }

  const seq = draft.guestPasses!.length + 1;
  const pass: GuestPass = {
    id: uid('gp'),
    passCode: `GP-${identity.effectiveTier.code}-${String(seq).padStart(4, '0')}`,
    passMode: input.sessionId ? 'SESSION_PASS' : 'FACILITY_VISIT',
    sponsorMemberId: input.sponsorMemberId,
    tierCodeAtIssue: identity.effectiveTier.code,
    guestFullName: input.guestFullName.trim(),
    guestPhone: input.guestPhone.trim(),
    guestEmail: input.guestEmail?.trim(),
    sessionId: input.sessionId,
    targetAreaId: input.sessionId ? undefined : input.targetAreaId,
    allowedDisciplineIds: input.allowedDisciplineIds,
    allocatedEquipmentId,
    historicalEquipmentId: allocatedEquipmentId,
    status,
    validFrom: validFromIso,
    issuedAt: nowIso,
    expiresAt: expiresAtIso,
    maxUses,
    usedCount: 0,
    updatedAt: nowIso,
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
  passOrInput:
    | string
    | {
        passIdOrCode: string;
        targetSessionId?: string;
        targetAreaId?: string;
      },
): GuestPass {
  const auth = assertCapability(actor, 'CHECK_IN_FACILITY');
  if (ctx.getState().governanceConfig?.featureFlags?.guestPasses === false) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Tính năng sử dụng Vé khách mời (Guest Pass) hiện đang tạm tắt bởi Quản trị Hệ thống.',
      overrideEn: 'Guest Pass redemption is currently disabled by System Administration.',
    });
  }
  const normalizedInput =
    typeof passOrInput === 'string'
      ? { passIdOrCode: passOrInput }
      : passOrInput;
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));

  const evalRes = evaluateGuestPassCheckInEligibility(draft, auth, normalizedInput);
  if (!evalRes.eligible || !evalRes.pass) {
    throw new KinetiqBusinessError(evalRes.errorCode ?? 'VALIDATION_ERROR', undefined, {
      overrideVi: evalRes.remediationVi
        ? `${evalRes.messageVi} Hướng xử lý: ${evalRes.remediationVi}`
        : evalRes.messageVi,
      overrideEn: evalRes.remediationEn
        ? `${evalRes.messageEn} Next step: ${evalRes.remediationEn}`
        : evalRes.messageEn,
    });
  }

  const pass = evalRes.pass;
  const nowIso = draft.demoClockIso;

  if (evalRes.mode === 'SESSION_PASS' && evalRes.targetSession) {
    const prev = pass.status;
    pass.passMode = 'SESSION_PASS';
    pass.sessionId = evalRes.targetSession.id;
    pass.allocatedEquipmentId = evalRes.resolvedEquipmentId;
    if (evalRes.resolvedEquipmentId) {
      pass.historicalEquipmentId = evalRes.resolvedEquipmentId;
    }
    pass.status = 'ARRIVED';
    pass.arrivedAt = nowIso;
    pass.updatedAt = nowIso;
    addAudit(
      draft,
      auth,
      'GUEST_PASS_ARRIVED',
      'GuestPass',
      pass.id,
      prev,
      'ARRIVED',
      `${pass.passCode}${evalRes.resolvedEquipmentId ? ` -> ${evalRes.resolvedEquipmentId}` : ''}`,
    );
    ctx.commit(draft);
    return pass;
  }

  const prev = pass.status;
  const maxUses = Math.max(1, pass.maxUses ?? 1);
  const nextUsedCount = Math.min(maxUses, (pass.usedCount ?? 0) + 1);
  pass.passMode = 'FACILITY_VISIT';
  pass.targetAreaId = evalRes.targetArea?.id ?? pass.targetAreaId ?? 'area_gym';
  pass.usedCount = nextUsedCount;
  pass.usedAt = nowIso;
  pass.status = nextUsedCount >= maxUses ? 'USED' : 'PARTIALLY_USED';
  pass.updatedAt = nowIso;
  addAudit(
    draft,
    auth,
    'GUEST_PASS_REDEEMED',
    'GuestPass',
    pass.id,
    prev,
    pass.status,
    `${pass.passCode} (${nextUsedCount}/${maxUses} @ ${pass.targetAreaId})`,
  );
  ctx.commit(draft);
  return pass;
}

export function revokeGuestPassCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  passId: string,
  reason: string,
  onAfterSessionSlotFreed?: (draft: KinetiqDatabaseState, sessionId: string) => void,
): GuestPass {
  if (!actor || (!hasCapability(actor.role, 'MANAGE_MEMBERS') && !hasCapability(actor.role, 'MANAGE_TIERS_AND_CARDS'))) {
    throw new KinetiqBusinessError('PERMISSION_DENIED');
  }
  const auth = assertCapability(actor, hasCapability(actor.role, 'MANAGE_TIERS_AND_CARDS') ? 'MANAGE_TIERS_AND_CARDS' : 'MANAGE_MEMBERS');
  if (!reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thu hồi vé khách mời bắt buộc phải ghi rõ lý do.',
      overrideEn: 'Revoking a Guest Pass requires a mandatory audit reason.',
    });
  }
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const pass = draft.guestPasses!.find((p) => p.id === passId || p.passCode === passId);
  if (!pass) throw new KinetiqBusinessError('NOT_FOUND');

  const eff = deriveEffectiveGuestPassStatus(draft, pass);
  if (eff === 'COMPLETED' || eff === 'USED' || eff === 'CANCELLED' || eff === 'REVOKED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Không thể thu hồi vé khách mời đã kết thúc (${eff}).`,
      overrideEn: `Cannot revoke a Guest Pass in terminal state (${eff}).`,
    });
  }

  const prev = pass.status;
  const freedSessionId = pass.sessionId;
  if (pass.allocatedEquipmentId && !pass.historicalEquipmentId) {
    pass.historicalEquipmentId = pass.allocatedEquipmentId;
  }
  pass.allocatedEquipmentId = undefined;
  pass.status = 'REVOKED';
  pass.revokedAt = draft.demoClockIso;
  pass.revokedReason = reason.trim();
  pass.updatedAt = draft.demoClockIso;

  if (freedSessionId && onAfterSessionSlotFreed) {
    onAfterSessionSlotFreed(draft, freedSessionId);
  }
  addAudit(draft, auth, 'GUEST_PASS_REVOKED', 'GuestPass', pass.id, prev, 'REVOKED', reason.trim());
  ctx.commit(draft);
  return pass;
}

export function cancelGuestPassCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  passId: string,
  reason: string,
  onAfterSessionSlotFreed?: (draft: KinetiqDatabaseState, sessionId: string) => void,
): GuestPass {
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const pass = draft.guestPasses!.find((p) => p.id === passId || p.passCode === passId);
  if (!pass) throw new KinetiqBusinessError('NOT_FOUND');

  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, pass.sponsorMemberId);
  } else {
    assertCapability(actor, 'MANAGE_MEMBERS');
  }

  if (pass.status !== 'ISSUED' && pass.status !== 'RESERVED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Không thể hủy vé khách mời ở trạng thái ${pass.status}.`,
      overrideEn: `Cannot cancel guest pass in ${pass.status} status.`,
    });
  }

  const nowIso = draft.demoClockIso;
  const freedSessionId = pass.sessionId;
  if (freedSessionId) {
    const ses = draft.sessions.find((s) => s.id === freedSessionId);
    if (ses && parseMs(ses.startTime) <= parseMs(nowIso)) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Không thể tự hủy Guest Pass lớp học sau khi buổi tập đã bắt đầu.',
        overrideEn: 'Cannot cancel session guest pass after session start.',
      });
    }
  }

  const prev = pass.status;
  pass.status = 'CANCELLED';
  if (pass.allocatedEquipmentId && !pass.historicalEquipmentId) {
    pass.historicalEquipmentId = pass.allocatedEquipmentId;
  }
  pass.allocatedEquipmentId = undefined;
  pass.cancelledAt = nowIso;
  pass.cancelledReason = reason.trim() || 'Cancelled before use';
  pass.updatedAt = nowIso;

  if (freedSessionId && onAfterSessionSlotFreed) {
    onAfterSessionSlotFreed(draft, freedSessionId);
  }

  addAudit(draft, actor!, 'GUEST_PASS_CANCELLED', 'GuestPass', pass.id, prev, 'CANCELLED', pass.cancelledReason);
  ctx.commit(draft);
  return pass;
}

export function rescheduleGuestPassCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  passId: string,
  targetSessionId: string,
  onAfterSessionSlotFreed?: (draft: KinetiqDatabaseState, sessionId: string) => void,
): GuestPass {
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const pass = draft.guestPasses!.find((p) => p.id === passId || p.passCode === passId);
  if (!pass) throw new KinetiqBusinessError('NOT_FOUND');

  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, pass.sponsorMemberId);
  } else {
    assertCapability(actor, 'MANAGE_MEMBERS');
  }

  if (pass.status !== 'RESERVED' && pass.status !== 'ISSUED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Chỉ có thể đổi buổi cho Guest Pass đang chờ (ISSUED/RESERVED).`,
      overrideEn: `Can only reschedule guest pass from ISSUED or RESERVED status.`,
    });
  }

  const nowIso = draft.demoClockIso;
  const sponsorIdentity = evaluateMemberIdentity(draft, pass.sponsorMemberId);
  if (sponsorIdentity.standing !== 'ACTIVE' && sponsorIdentity.standing !== 'EXPIRING_SOON') {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Gói hội viên bảo lãnh hiện không còn hiệu lực để đổi lịch khách mời.',
      overrideEn: 'Sponsoring membership must be active to reschedule guest pass.',
    });
  }

  const targetSession = draft.sessions.find((s) => s.id === targetSessionId && s.status === 'PUBLISHED');
  if (!targetSession || parseMs(targetSession.startTime) <= parseMs(nowIso)) {
    throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
      overrideVi: 'Buổi tập đích không mở hoặc đã bắt đầu.',
      overrideEn: 'Target session is not open for guest pass rescheduling.',
    });
  }
  const closure = findClosureOverlappingInterval(draft, targetSession.startTime, targetSession.endTime, targetSession.areaId);
  if (closure) {
    throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
      overrideVi: `Khu vực đóng cửa trong khung giờ lớp mới: ${closure.titleVi}.`,
      overrideEn: `Zone closed during target session: ${closure.titleEn}.`,
    });
  }

  const cap = computeEffectiveSessionCapacity(draft, targetSession);
  const sameSession = pass.sessionId === targetSession.id;
  if (!sameSession && cap.remainingSpots < 1) {
    throw new KinetiqBusinessError('SESSION_FULL', undefined, {
      overrideVi: 'Buổi tập mới đã hết chỗ trống.',
      overrideEn: 'Target session is already full.',
    });
  }

  let nextEqId = pass.allocatedEquipmentId;
  if (getRequiredEquipmentType(draft, targetSession)) {
    if (!sameSession) {
      const unit = findAvailableEquipmentUnitForSession(draft, targetSession, { excludeGuestPassId: pass.id });
      if (!unit) throw new KinetiqBusinessError('SESSION_FULL');
      nextEqId = unit.id;
    }
  } else {
    nextEqId = undefined;
  }

  const prevSessionId = pass.sessionId;
  pass.passMode = 'SESSION_PASS';
  pass.sessionId = targetSession.id;
  pass.allocatedEquipmentId = nextEqId;
  if (nextEqId) pass.historicalEquipmentId = nextEqId;
  pass.status = 'RESERVED';
  pass.updatedAt = nowIso;

  if (prevSessionId && prevSessionId !== targetSession.id && onAfterSessionSlotFreed) {
    onAfterSessionSlotFreed(draft, prevSessionId);
  }

  addAudit(draft, actor!, 'GUEST_PASS_RESCHEDULED', 'GuestPass', pass.id, prevSessionId ?? 'FACILITY_VISIT', targetSession.id, pass.passCode);
  ctx.commit(draft);
  return pass;
}

export function markGuestPassAttendanceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  passId: string,
  outcome: 'COMPLETED' | 'NO_SHOW',
  onAfterSessionSlotFreed?: (draft: KinetiqDatabaseState, sessionId: string) => void,
  overrideNote?: string,
): GuestPass {
  const auth = assertCapability(actor, 'MARK_ATTENDANCE');
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const pass = draft.guestPasses!.find((p) => p.id === passId || p.passCode === passId);
  if (!pass || !pass.sessionId) throw new KinetiqBusinessError('NOT_FOUND');

  const ses = draft.sessions.find((s) => s.id === pass.sessionId);
  if (!ses) throw new KinetiqBusinessError('NOT_FOUND');

  const scope = assertTrainerSessionScope(auth, ses, {
    state: draft,
    overrideReason: overrideNote,
    requireManagerOverrideReason: true,
  });

  if (pass.status !== 'RESERVED' && pass.status !== 'ARRIVED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Không thể điểm danh Guest Pass đang ở trạng thái ${pass.status}.`,
      overrideEn: `Cannot mark attendance for guest pass in ${pass.status} status.`,
    });
  }
  if (outcome === 'NO_SHOW' && pass.status === 'ARRIVED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Khách mời đã check-in đến lớp, không thể đánh dấu vắng mặt trực tiếp.',
      overrideEn: 'Guest pass has already arrived; cannot mark NO_SHOW directly.',
    });
  }

  const nowMs = parseMs(draft.demoClockIso);
  const closeAfterMin = draft.settings.attendanceCloseAfterMinutes ?? 120;
  const closeMs = parseMs(addMinutesIso(ses.endTime, closeAfterMin));
  if (!scope.isManagerOverride && nowMs > closeMs) {
    throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
      overrideVi: `Cửa sổ điểm danh của HLV đã đóng sau ${closeAfterMin} phút kể từ khi kết thúc lớp.`,
      overrideEn: `Trainer attendance window closed ${closeAfterMin} minutes after session end.`,
    });
  }
  if (outcome === 'COMPLETED' && nowMs < parseMs(ses.startTime)) {
    throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
      overrideVi: 'Không thể hoàn tất điểm danh khách mời trước giờ bắt đầu lớp.',
      overrideEn: 'Cannot mark guest pass completed before session start time.',
    });
  }
  const noShowCutoff = parseMs(addMinutesIso(ses.startTime, draft.settings.noShowFinalizeAfterMinutes));
  if (outcome === 'NO_SHOW' && nowMs < noShowCutoff) {
    throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
      overrideVi: `Chỉ có thể chốt vắng mặt khách mời sau ${draft.settings.noShowFinalizeAfterMinutes} phút từ khi lớp bắt đầu.`,
      overrideEn: `Cannot finalize guest NO_SHOW until ${draft.settings.noShowFinalizeAfterMinutes} minutes after start.`,
    });
  }

  const prev = pass.status;
  if (pass.allocatedEquipmentId && !pass.historicalEquipmentId) {
    pass.historicalEquipmentId = pass.allocatedEquipmentId;
  }
  pass.allocatedEquipmentId = undefined;
  pass.status = outcome;
  if (outcome === 'COMPLETED') {
    pass.completedAt = draft.demoClockIso;
    pass.usedCount = Math.max(1, pass.usedCount ?? 1);
  } else {
    pass.noShowMarkedAt = draft.demoClockIso;
    if (onAfterSessionSlotFreed) {
      onAfterSessionSlotFreed(draft, ses.id);
    }
  }
  pass.updatedAt = draft.demoClockIso;

  addAudit(
    draft,
    auth,
    scope.isManagerOverride ? 'GUEST_PASS_ATTENDANCE_MANAGER_OVERRIDE' : 'GUEST_PASS_ATTENDANCE_MARKED',
    'GuestPass',
    pass.id,
    prev,
    outcome,
    overrideNote?.trim() || pass.passCode,
  );
  ctx.commit(draft);
  return pass;
}

export function correctGuestPassAttendanceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  passId: string,
  targetOutcome: 'ARRIVED' | 'COMPLETED',
  reason: string,
): GuestPass {
  const auth = assertCapability(actor, 'MANAGE_MEMBERS');
  if (!reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Cần nhập lý do khi hiệu chỉnh trạng thái Guest Pass.',
      overrideEn: 'Reason is required for guest pass status correction.',
    });
  }
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const pass = draft.guestPasses!.find((p) => p.id === passId);
  if (!pass || !pass.sessionId) throw new KinetiqBusinessError('NOT_FOUND');

  if (pass.status !== 'NO_SHOW' && pass.status !== 'ARRIVED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Không thể hiệu chỉnh từ trạng thái ${pass.status}.`,
      overrideEn: `Cannot correct guest pass from ${pass.status}.`,
    });
  }

  const ses = draft.sessions.find((s) => s.id === pass.sessionId && s.status === 'PUBLISHED');
  if (pass.status === 'NO_SHOW') {
    if (!ses) {
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
        overrideVi: 'Buổi tập không còn mở để phục hồi Guest Pass.',
        overrideEn: 'Session is no longer open.',
      });
    }
    const cap = computeEffectiveSessionCapacity(draft, ses);
    if (cap.remainingSpots < 1) {
      throw new KinetiqBusinessError('SESSION_FULL', undefined, {
        overrideVi: 'Chỗ trống đã được cấp cho học viên khác sau khi đánh dấu vắng mặt.',
        overrideEn: 'Spot already filled after NO_SHOW.',
      });
    }
    if (targetOutcome === 'ARRIVED' && getRequiredEquipmentType(draft, ses)) {
      const unit = findAvailableEquipmentUnitForSession(draft, ses, { excludeGuestPassId: pass.id });
      if (!unit) throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE');
      pass.allocatedEquipmentId = unit.id;
    }
  }

  const prev = pass.status;
  pass.status = targetOutcome;
  if (targetOutcome === 'ARRIVED') {
    pass.arrivedAt = draft.demoClockIso;
  } else {
    pass.completedAt = draft.demoClockIso;
    if (pass.allocatedEquipmentId && !pass.historicalEquipmentId) {
      pass.historicalEquipmentId = pass.allocatedEquipmentId;
    }
    pass.allocatedEquipmentId = undefined;
  }
  pass.updatedAt = draft.demoClockIso;

  addAudit(draft, auth, 'GUEST_PASS_STATUS_CORRECTED', 'GuestPass', pass.id, prev, targetOutcome, reason.trim());
  ctx.commit(draft);
  return pass;
}

export function requestTierServiceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    memberId: string;
    category: TierServiceCategory;
    preferredSlotIso?: string;
    topicVi: string;
    topicEn: string;
    notes?: string;
  },
): TierServiceRequest {
  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, input.memberId);
  } else {
    assertCapability(actor, 'MANAGE_MEMBERS');
  }
  if (!input.topicVi.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập nội dung hoặc nhu cầu tư vấn.',
      overrideEn: 'Consultation topic is required.',
    });
  }
  if (input.preferredSlotIso && !isValidIso(input.preferredSlotIso)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Mốc thời gian mong muốn không hợp lệ.',
      overrideEn: 'Invalid preferred consultation timestamp.',
    });
  }

  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const identity = evaluateMemberIdentity(draft, input.memberId);
  if ((identity.standing !== 'ACTIVE' && identity.standing !== 'EXPIRING_SOON') || !identity.effectiveTier) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Chỉ hội viên đang có hợp đồng hiệu lực mới có thể đặt lịch đặc quyền tư vấn.',
      overrideEn: 'Only active tier members can submit consultation/concierge service requests.',
    });
  }

  const nowIso = draft.demoClockIso;
  const req: TierServiceRequest = {
    id: uid('tsr'),
    memberId: input.memberId,
    tierCode: identity.effectiveTier.code,
    policyVersionId: identity.effectivePolicy?.id,
    category: input.category,
    preferredSlotIso: input.preferredSlotIso,
    topicVi: input.topicVi.trim(),
    topicEn: input.topicEn.trim() || input.topicVi.trim(),
    notes: input.notes?.trim(),
    status: 'REQUESTED',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  draft.tierServiceRequests!.unshift(req);

  addNotification(draft, {
    recipientActorId: 'acc_manager',
    category: 'MEMBERSHIP',
    titleVi: `Yêu cầu đặc quyền hạng ${identity.effectiveTier.code}`,
    titleEn: `${identity.effectiveTier.code} Tier Service Request`,
    bodyVi: `${req.topicVi} (${identity.effectivePolicy?.consultationVi ?? ''})`,
    bodyEn: `${req.topicEn}`,
    linkTo: '/management/membership-identity',
  });
  addAudit(draft, actor!, 'TIER_SERVICE_REQUESTED', 'TierServiceRequest', req.id, undefined, 'REQUESTED', req.topicEn);
  ctx.commit(draft);
  return req;
}

export const ALLOWED_TIER_SERVICE_TRANSITIONS: Record<
  TierServiceRequestStatus,
  TierServiceRequestStatus[]
> = {
  REQUESTED: ['SCHEDULED', 'COMPLETED', 'CANCELLED'],
  SCHEDULED: ['SCHEDULED', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function updateTierServiceRequestCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    requestId: string;
    status: TierServiceRequestStatus;
    assignedStaffId?: string;
    resolutionNote?: string;
  },
): TierServiceRequest {
  if (!actor || actor.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('PERMISSION_DENIED');
  }
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const req = draft.tierServiceRequests!.find((r) => r.id === input.requestId);
  if (!req) throw new KinetiqBusinessError('NOT_FOUND');

  if (actor.role === 'MEMBER') {
    assertMemberReadScope(actor, req.memberId);
    if (input.status !== 'CANCELLED') {
      throw new KinetiqBusinessError('PERMISSION_DENIED');
    }
  } else if (
    !hasCapability(actor.role, 'MANAGE_MEMBERS') &&
    !hasCapability(actor.role, 'MANAGE_TIERS_AND_CARDS')
  ) {
    throw new KinetiqBusinessError('PERMISSION_DENIED');
  }

  // Phase 9 §4.4: Completed & Cancelled consultation records are strictly locked against direct edits
  if (req.status === 'COMPLETED' || req.status === 'CANCELLED' || req.lockedAt) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi:
        'Hồ sơ tư vấn đã kết thúc và bị khóa. Mọi điều chỉnh bắt buộc thực hiện qua quy trình Đính chính / Mở lại có lý do kiểm toán.',
      overrideEn:
        'Completed or cancelled consultation records are locked. Use the audited amendment/reopen workflow with a mandatory reason.',
    });
  }

  const allowedNext = ALLOWED_TIER_SERVICE_TRANSITIONS[req.status] ?? [];
  if (!allowedNext.includes(input.status)) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Không thể chuyển trạng thái hồ sơ tư vấn từ ${req.status} sang ${input.status}.`,
      overrideEn: `Invalid consultation state transition from ${req.status} to ${input.status}.`,
    });
  }

  if (input.assignedStaffId) {
    const staffRec = draft.staff.find((s) => s.id === input.assignedStaffId);
    if (!staffRec || staffRec.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Nhân sự phụ trách tư vấn không tồn tại hoặc đang ngừng hoạt động.',
        overrideEn: 'Assigned consultation staff member does not exist or is inactive.',
      });
    }
  }

  const prev = req.status;
  req.status = input.status;
  if (input.assignedStaffId !== undefined) req.assignedStaffId = input.assignedStaffId;
  if (input.resolutionNote !== undefined) req.resolutionNote = input.resolutionNote.trim();
  if (input.status === 'COMPLETED') {
    req.completedAt = draft.demoClockIso;
    req.lockedAt = draft.demoClockIso;
  } else if (input.status === 'CANCELLED') {
    req.cancelledAt = draft.demoClockIso;
    req.lockedAt = draft.demoClockIso;
  }
  req.updatedAt = draft.demoClockIso;

  addNotification(draft, {
    recipientActorId: findMemberAccountId(draft, req.memberId),
    category: 'MEMBERSHIP',
    titleVi: `Cập nhật yêu cầu ${req.category === 'CONSULTATION' ? 'tư vấn' : 'đặc quyền'}`,
    titleEn: `Tier Service Request ${input.status}`,
    bodyVi: req.resolutionNote || `Trạng thái mới: ${input.status}.`,
    bodyEn: req.resolutionNote || `Status updated to ${input.status}.`,
    linkTo: '/member/collection',
  });
  addAudit(draft, actor, 'TIER_SERVICE_UPDATED', 'TierServiceRequest', req.id, prev, input.status, req.resolutionNote);
  ctx.commit(draft);
  return req;
}

export function amendTierServiceRequestCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    requestId: string;
    newStatus?: 'SCHEDULED' | 'COMPLETED';
    newResolutionNote: string;
    reason: string;
  },
): TierServiceRequest {
  if (
    !actor ||
    actor.status !== 'ACTIVE' ||
    (!hasCapability(actor.role, 'MANAGE_MEMBERS') &&
      !hasCapability(actor.role, 'MANAGE_TIERS_AND_CARDS'))
  ) {
    throw new KinetiqBusinessError('PERMISSION_DENIED');
  }
  if (!input.reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Quy trình đính chính / mở lại hồ sơ tư vấn bắt buộc phải nhập lý do kiểm toán.',
      overrideEn: 'Amending or reopening a locked consultation record requires a mandatory audit reason.',
    });
  }
  if (!input.newResolutionNote.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập nội dung ghi chú đính chính mới.',
      overrideEn: 'Updated resolution note is required for consultation amendment.',
    });
  }

  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const req = draft.tierServiceRequests!.find((r) => r.id === input.requestId);
  if (!req) throw new KinetiqBusinessError('NOT_FOUND');

  if (req.status !== 'COMPLETED' && req.status !== 'CANCELLED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chỉ áp dụng đính chính đối với hồ sơ tư vấn đã kết thúc (COMPLETED/CANCELLED).',
      overrideEn: 'Amendment workflow only applies to terminal consultation records (COMPLETED/CANCELLED).',
    });
  }

  const prevStatus = req.status;
  const prevNote = req.resolutionNote;
  const targetStatus = input.newStatus ?? (req.status === 'COMPLETED' ? 'COMPLETED' : 'SCHEDULED');

  req.amendments = [
    ...(req.amendments ?? []),
    {
      id: uid('tsra'),
      actorId: actor.id,
      reason: input.reason.trim(),
      previousStatus: prevStatus,
      newStatus: targetStatus,
      previousResolutionNote: prevNote,
      newResolutionNote: input.newResolutionNote.trim(),
      amendedAt: draft.demoClockIso,
    },
  ];
  req.status = targetStatus;
  req.resolutionNote = input.newResolutionNote.trim();
  if (targetStatus === 'SCHEDULED') {
    req.lockedAt = undefined;
  } else {
    req.completedAt = req.completedAt ?? draft.demoClockIso;
    req.lockedAt = draft.demoClockIso;
  }
  req.updatedAt = draft.demoClockIso;

  addAudit(
    draft,
    actor,
    'TIER_SERVICE_AMENDED',
    'TierServiceRequest',
    req.id,
    `${prevStatus}: ${prevNote ?? ''}`,
    `${targetStatus}: ${req.resolutionNote}`,
    input.reason.trim(),
  );
  ctx.commit(draft);
  return req;
}

// ============================================================================
// MEMBER SELF-SERVICE CARD LIFECYCLE & TIER UPGRADE COMMANDS
// ============================================================================

const SELF_LOCK_PREFIX = 'MEMBER_SELF_LOCK:';

export function memberSelfManageCardCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    action: 'ISSUE' | 'LOCK' | 'UNLOCK' | 'REPLACE' | 'CANCEL';
    reason: string;
    idempotencyKey?: string;
  },
): MembershipCard {
  if (!actor || actor.status !== 'ACTIVE' || actor.role !== 'MEMBER' || !actor.memberId) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Chức năng tự quản lý thẻ chỉ dành cho tài khoản hội viên đang hoạt động.',
      overrideEn: 'Self-service card management requires an active member account.',
    });
  }
  const state = ctx.getState();
  if (state.governanceConfig?.featureFlags?.memberCardSelfService === false) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Chức năng tự quản lý thẻ hiện đang tạm tắt bởi Quản trị Hệ thống.',
      overrideEn: 'Member self-service card controls are currently disabled by system governance.',
    });
  }
  const cleanReason = input.reason.trim();
  if (!cleanReason && (input.action === 'LOCK' || input.action === 'CANCEL' || input.action === 'REPLACE')) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do trước khi thực hiện thao tác thẻ hội viên.',
      overrideEn: 'Please provide a reason for this card action.',
    });
  }

  const canonicalPayload = {
    memberId: actor.memberId,
    action: input.action,
    reason: cleanReason,
  };
  const idem = assertOrReplayIdempotency(
    state,
    actor,
    'MEMBER_SELF_MANAGE_CARD',
    input.idempotencyKey,
    canonicalPayload,
  );
  if (idem?.status === 'SUCCEEDED' && idem.resultSummary?.entityId) {
    const found = (state.membershipCards ?? []).find((c) => c.id === idem.resultSummary?.entityId);
    if (found) return found;
  }

  const draft = ensureMembershipIdentityHydrated(cloneState(state));
  const member = draft.members.find((m) => m.id === actor.memberId);
  if (!member) throw new KinetiqBusinessError('NOT_FOUND');

  const identity = evaluateMemberIdentity(draft, member.id);
  const cards = draft.membershipCards!;
  const currentCard = cards.find((c) => c.memberId === member.id && c.status !== 'REPLACED');
  const nowIso = draft.demoClockIso;

  if (input.action === 'ISSUE') {
    if ((identity.standing !== 'ACTIVE' && identity.standing !== 'EXPIRING_SOON') || !identity.effectiveTier) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Bạn cần có ít nhất một gói hội viên đang hoạt động để đăng ký mở thẻ.',
        overrideEn: 'An active membership plan is required before opening a card.',
      });
    }
    if (currentCard && currentCard.status === 'ACTIVE') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Thẻ hội viên hiện tại đang hoạt động. Bạn có thể chọn Cấp lại thẻ mới hoặc Nâng hạng.',
        overrideEn: 'You already have an active card. Choose Replace or Upgrade instead.',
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
      statusReason: cleanReason || 'Hội viên tự đăng ký mở thẻ điện tử & định danh',
      updatedAt: nowIso,
    };
    if (currentCard && currentCard.status !== 'REVOKED' && currentCard.status !== 'EXPIRED') {
      currentCard.status = 'REPLACED';
      currentCard.updatedAt = nowIso;
    }
    cards.unshift(issued);
    recordCommandIdempotency(draft, {
      key: input.idempotencyKey,
      command: 'MEMBER_SELF_MANAGE_CARD',
      actor,
      canonicalPayload,
      status: 'SUCCEEDED',
      entityId: issued.id,
    });
    addNotification(draft, {
      recipientActorId: actor.id,
      category: 'MEMBERSHIP',
      titleVi: `Mở thẻ ${issued.tierCode} thành công`,
      titleEn: `${issued.tierCode} Card Opened`,
      bodyVi: `Thẻ hội viên ${issued.cardNumber} đã sẵn sàng sử dụng tại quầy Lễ tân & Studio 3D.`,
      bodyEn: `Card ${issued.cardNumber} is now active for check-in and 3D Studio.`,
      linkTo: '/member/collection',
    });
    addAudit(draft, actor, 'MEMBER_CARD_SELF_ISSUED', 'MembershipCard', issued.id, undefined, 'ACTIVE', issued.statusReason);
    ctx.commit(draft);
    return issued;
  }

  if (!currentCard) {
    throw new KinetiqBusinessError('NOT_FOUND', undefined, {
      overrideVi: 'Bạn chưa có thẻ hội viên để thực hiện thao tác này.',
      overrideEn: 'No membership card found to manage.',
    });
  }

  if (input.action === 'LOCK') {
    if (currentCard.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Chỉ có thể tạm khóa thẻ đang ở trạng thái hoạt động.',
        overrideEn: 'Only an active card can be locked.',
      });
    }
    currentCard.status = 'SUSPENDED';
    currentCard.statusReason = `${SELF_LOCK_PREFIX} ${cleanReason}`;
    currentCard.updatedAt = nowIso;
    recordCommandIdempotency(draft, {
      key: input.idempotencyKey,
      command: 'MEMBER_SELF_MANAGE_CARD',
      actor,
      canonicalPayload,
      status: 'SUCCEEDED',
      entityId: currentCard.id,
    });
    addNotification(draft, {
      recipientActorId: actor.id,
      category: 'MEMBERSHIP',
      titleVi: 'Đã tạm khóa thẻ hội viên',
      titleEn: 'Membership Card Locked',
      bodyVi: `Thẻ ${currentCard.cardNumber} đã được tạm khóa theo yêu cầu của bạn.`,
      bodyEn: `Card ${currentCard.cardNumber} has been locked per your request.`,
      linkTo: '/member/collection',
    });
    addAudit(draft, actor, 'MEMBER_CARD_SELF_LOCKED', 'MembershipCard', currentCard.id, 'ACTIVE', 'SUSPENDED', cleanReason);
    ctx.commit(draft);
    return currentCard;
  }

  if (input.action === 'UNLOCK') {
    if (currentCard.status !== 'SUSPENDED') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Chỉ có thể mở khóa thẻ đang tạm khóa.',
        overrideEn: 'Only suspended cards can be unlocked.',
      });
    }
    if (!currentCard.statusReason?.startsWith(SELF_LOCK_PREFIX)) {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Thẻ này đang bị tạm khóa bởi Ban Quản lý. Vui lòng liên hệ quầy Lễ tân để được hỗ trợ mở khóa.',
        overrideEn: 'This card was suspended by management. Please contact front desk to restore it.',
      });
    }
    if (identity.standing !== 'ACTIVE' && identity.standing !== 'EXPIRING_SOON') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Bạn cần có gói hội viên còn hiệu lực để mở lại thẻ.',
        overrideEn: 'An active membership contract is required to unlock this card.',
      });
    }
    currentCard.status = 'ACTIVE';
    currentCard.statusReason = cleanReason || 'Hội viên tự mở khóa thẻ';
    currentCard.updatedAt = nowIso;
    recordCommandIdempotency(draft, {
      key: input.idempotencyKey,
      command: 'MEMBER_SELF_MANAGE_CARD',
      actor,
      canonicalPayload,
      status: 'SUCCEEDED',
      entityId: currentCard.id,
    });
    addAudit(draft, actor, 'MEMBER_CARD_SELF_UNLOCKED', 'MembershipCard', currentCard.id, 'SUSPENDED', 'ACTIVE', currentCard.statusReason);
    ctx.commit(draft);
    return currentCard;
  }

  if (input.action === 'REPLACE') {
    if ((identity.standing !== 'ACTIVE' && identity.standing !== 'EXPIRING_SOON') || !identity.effectiveTier) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Không thể cấp lại thẻ khi không còn gói hội viên hoạt động.',
        overrideEn: 'Cannot replace card without an active membership contract.',
      });
    }
    if (currentCard.status === 'SUSPENDED' && !currentCard.statusReason?.startsWith(SELF_LOCK_PREFIX)) {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Thẻ đang bị khóa bởi Ban Quản lý, không thể tự cấp lại thẻ thay thế.',
        overrideEn: 'Cards locked by management cannot be self-replaced.',
      });
    }
    const prevId = currentCard.id;
    currentCard.status = 'REPLACED';
    currentCard.statusReason = `Replaced by member: ${cleanReason}`;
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
      statusReason: cleanReason,
      updatedAt: nowIso,
    };
    cards.unshift(replacement);
    recordCommandIdempotency(draft, {
      key: input.idempotencyKey,
      command: 'MEMBER_SELF_MANAGE_CARD',
      actor,
      canonicalPayload,
      status: 'SUCCEEDED',
      entityId: replacement.id,
    });
    addNotification(draft, {
      recipientActorId: actor.id,
      category: 'MEMBERSHIP',
      titleVi: 'Đã cấp lại thẻ hội viên mới',
      titleEn: 'Replacement Card Issued',
      bodyVi: `Thẻ mới ${replacement.cardNumber} đã thay thế cho thẻ cũ.`,
      bodyEn: `New card ${replacement.cardNumber} has replaced your previous card.`,
      linkTo: '/member/collection',
    });
    addAudit(draft, actor, 'MEMBER_CARD_SELF_REPLACED', 'MembershipCard', replacement.id, prevId, replacement.cardNumber, cleanReason);
    ctx.commit(draft);
    return replacement;
  }

  // CANCEL -> REVOKED (leaves paid memberships/credits intact)
  if (currentCard.status === 'REVOKED' || currentCard.status === 'REPLACED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thẻ này đã ở trạng thái đã hủy hoặc đã thay thế.',
      overrideEn: 'This card is already cancelled or replaced.',
    });
  }
  const prevStatus = currentCard.status;
  currentCard.status = 'REVOKED';
  currentCard.statusReason = `MEMBER_SELF_CANCEL: ${cleanReason}`;
  currentCard.updatedAt = nowIso;
  recordCommandIdempotency(draft, {
    key: input.idempotencyKey,
    command: 'MEMBER_SELF_MANAGE_CARD',
    actor,
    canonicalPayload,
    status: 'SUCCEEDED',
    entityId: currentCard.id,
  });
  addNotification(draft, {
    recipientActorId: actor.id,
    category: 'MEMBERSHIP',
    titleVi: 'Đã hủy thẻ hội viên',
    titleEn: 'Membership Card Cancelled',
    bodyVi: `Thẻ ${currentCard.cardNumber} đã được hủy. Gói tập và số dư lượt của bạn vẫn được bảo toàn; bạn có thể đăng ký mở lại thẻ bất cứ lúc nào.`,
    bodyEn: `Card ${currentCard.cardNumber} has been cancelled. Your active plans and credits remain intact.`,
    linkTo: '/member/collection',
  });
  addAudit(draft, actor, 'MEMBER_CARD_SELF_CANCELLED', 'MembershipCard', currentCard.id, prevStatus, 'REVOKED', cleanReason);
  ctx.commit(draft);
  return currentCard;
}

export function previewTierUpgradeQuery(
  state: KinetiqDatabaseState,
  actor: UserAccount | null,
  input: { memberId: string; targetTierCode: MembershipTierCode; targetPlanId?: string; offerId?: string },
) {
  assertMemberReadScope(actor, input.memberId);
  const hydrated = ensureMembershipIdentityHydrated(cloneState(state));
  const identity = evaluateMemberIdentity(hydrated, input.memberId);
  const targetTier = hydrated.membershipTiers!.find((t) => t.code === input.targetTierCode);
  const targetPolicy = hydrated.tierPolicies!.find((p) => p.tierCode === input.targetTierCode && p.isCurrent);
  if (!targetTier || !targetPolicy) throw new KinetiqBusinessError('NOT_FOUND');

  const qualifyingPlans = hydrated.plans.filter(
    (p) => p.isActive && targetPolicy.eligiblePlanIds.includes(p.id),
  );
  const chosenPlan =
    qualifyingPlans.find((p) => p.id === input.targetPlanId) ?? qualifyingPlans[0] ?? null;
  const pv = chosenPlan
    ? chosenPlan.versions.find((v) => v.id === chosenPlan.currentVersionId) ?? chosenPlan.versions[0]
    : null;

  const hasCurrentActiveTier = Boolean(identity.effectiveTier);
  const discountEval =
    chosenPlan && pv
      ? evaluatePurchaseBenefitDiscount(hydrated, {
          memberId: input.memberId,
          planId: chosenPlan.id,
          basePriceVnd: pv.priceVnd,
          offerId: input.offerId,
          applyTierRenewalPrivilege: hasCurrentActiveTier && identity.addonDiscountPercent > 0,
        })
      : null;

  const currentRank = identity.effectiveTier ? getTierRank(identity.effectiveTier.code) : 0;
  const targetRank = getTierRank(targetTier.code);

  return {
    currentTierCode: identity.effectiveTier?.code ?? null,
    targetTier,
    targetPolicy,
    isElevation: targetRank > currentRank,
    qualifyingPlans,
    chosenPlan,
    chosenPlanVersion: pv,
    pricing: discountEval,
    deltas: {
      bookingAdvanceDays: targetPolicy.bookingAdvanceDays - identity.bookingAdvanceDays,
      addonDiscountPercent: targetPolicy.addonDiscountPercent - identity.addonDiscountPercent,
      monthlyGuestPassAllowance:
        targetPolicy.monthlyGuestPassAllowance - identity.monthlyGuestPassAllowance,
    },
  };
}

export function memberUpgradeTierCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    targetPlanId: string;
    paymentMethod: PaymentMethod;
    offerId?: string;
    idempotencyKey?: string;
  },
) {
  if (!actor || actor.status !== 'ACTIVE' || actor.role !== 'MEMBER' || !actor.memberId) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Vui lòng đăng nhập tài khoản hội viên để thực hiện nâng hạng thẻ.',
      overrideEn: 'Active member account required to upgrade tier.',
    });
  }
  const beforeIdentity = evaluateMemberIdentity(ensureMembershipIdentityHydrated(cloneState(ctx.getState())), actor.memberId);
  const useTierDiscount =
    Boolean(beforeIdentity.effectiveTier) && beforeIdentity.addonDiscountPercent > 0 && !input.offerId;

  const purchased = purchaseMembershipCmd(ctx, actor, {
    memberId: actor.memberId,
    planId: input.targetPlanId,
    paymentMethod: input.paymentMethod,
    offerId: input.offerId,
    applyTierRenewalPrivilege: useTierDiscount,
    idempotencyKey: input.idempotencyKey,
  });

  const afterIdentity = evaluateMemberIdentity(ensureMembershipIdentityHydrated(cloneState(ctx.getState())), actor.memberId);
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  addAudit(
    draft,
    actor,
    'MEMBER_TIER_UPGRADED',
    'Member',
    actor.memberId,
    beforeIdentity.effectiveTier?.code ?? 'NONE',
    afterIdentity.effectiveTier?.code ?? 'NONE',
    `Upgraded via plan ${input.targetPlanId}`,
  );
  ctx.commit(draft);

  return {
    ...purchased,
    previousTierCode: beforeIdentity.effectiveTier?.code ?? null,
    identity: afterIdentity,
  };
}
