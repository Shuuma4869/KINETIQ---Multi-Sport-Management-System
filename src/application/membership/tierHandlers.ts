import { getClassArrivalWindowMinutes } from '../../domains/bookings/specifications';
import { assertCapability, assertMemberReadScope, hasCapability } from '../../domains/identity/rbac';
import {
  ensureMembershipIdentityHydrated,
  evaluateMemberIdentity,
  formatCardSerial,
  resolveTierForContracts,
  syncMemberTierAndCardInDraft,
} from '../../domains/membership/tierDomain';
import {
  findAvailableEquipmentUnitForSession,
  findClosureCoveringPoint,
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
  formatVnIso,
  isValidIso,
  isWithinAccessWindow,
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
  PromotionalOffer,
  PromotionalOfferStatus,
  TierServiceCategory,
  TierServiceRequest,
  TierServiceRequestStatus,
  UserAccount,
} from '../../domains/shared/types';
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
    passMode: input.sessionId ? 'SESSION_PASS' : 'FACILITY_VISIT',
    sponsorMemberId: input.sponsorMemberId,
    tierCodeAtIssue: identity.effectiveTier.code,
    guestFullName: input.guestFullName.trim(),
    guestPhone: input.guestPhone.trim(),
    guestEmail: input.guestEmail?.trim(),
    sessionId: input.sessionId,
    allocatedEquipmentId,
    historicalEquipmentId: allocatedEquipmentId,
    status,
    issuedAt: nowIso,
    expiresAt: addDaysIso(nowIso, 30),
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
  passIdOrCode: string,
): GuestPass {
  const auth = assertCapability(actor, 'CHECK_IN_FACILITY');
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const needle = passIdOrCode.trim().toLowerCase();
  const pass = draft.guestPasses!.find(
    (p) => p.id.toLowerCase() === needle || p.passCode.toLowerCase() === needle,
  );
  if (!pass) throw new KinetiqBusinessError('NOT_FOUND');

  if (pass.status === 'USED' || pass.status === 'ARRIVED' || pass.status === 'COMPLETED') {
    throw new KinetiqBusinessError('DUPLICATE_CHECK_IN', undefined, {
      overrideVi: 'Vé khách mời này đã được check-in / sử dụng trước đó.',
      overrideEn: 'This Guest Pass has already been checked in or redeemed.',
    });
  }
  const nowIso = draft.demoClockIso;
  const nowMs = parseMs(nowIso);
  if (
    pass.status === 'CANCELLED' ||
    pass.status === 'EXPIRED' ||
    pass.status === 'NO_SHOW' ||
    parseMs(pass.expiresAt) < nowMs
  ) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vé khách mời đã hết hạn, vắng mặt hoặc đã bị hủy.',
      overrideEn: 'Guest Pass is expired, no-show, or cancelled.',
    });
  }

  // Enforce sponsor standing & opening hours + half-open [start, end) closures (R7-02)
  const sponsorIdentity = evaluateMemberIdentity(draft, pass.sponsorMemberId);
  if (sponsorIdentity.standing !== 'ACTIVE' && sponsorIdentity.standing !== 'EXPIRING_SOON') {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Hợp đồng của hội viên bảo lãnh hiện không còn hoạt động.',
      overrideEn: 'Sponsoring member standing is no longer active.',
    });
  }

  const probeEndIso = formatVnIso(nowMs + 1000);
  if (
    !isWithinAccessWindow(nowIso, probeEndIso, {
      allowedStartHm: draft.settings.openHour,
      allowedEndHm: draft.settings.closeHour,
    })
  ) {
    throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
      overrideVi: `Trung tâm chỉ mở cửa từ ${draft.settings.openHour} đến ${draft.settings.closeHour}.`,
      overrideEn: `Facility operating hours are ${draft.settings.openHour}–${draft.settings.closeHour}.`,
    });
  }

  const globalClosure = findClosureCoveringPoint(draft, nowIso);
  if (globalClosure) {
    throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
      overrideVi: `Toàn trung tâm đang đóng cửa (${globalClosure.titleVi}).`,
      overrideEn: `Facility is closed (${globalClosure.titleEn}).`,
    });
  }

  const mode = pass.passMode ?? (pass.sessionId ? 'SESSION_PASS' : 'FACILITY_VISIT');
  if (mode === 'SESSION_PASS' && pass.sessionId) {
    const ses = draft.sessions.find((s) => s.id === pass.sessionId);
    if (!ses || ses.status !== 'PUBLISHED') {
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
        overrideVi: 'Buổi tập gắn với vé khách mời không còn mở.',
        overrideEn: 'Session associated with this guest pass is no longer published.',
      });
    }
    const zoneClosure = findClosureCoveringPoint(draft, nowIso, ses.areaId);
    if (zoneClosure) {
      throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE', undefined, {
        overrideVi: `Phân khu lớp học đang đóng cửa (${zoneClosure.titleVi}).`,
        overrideEn: `Studio zone is closed (${zoneClosure.titleEn}).`,
      });
    }
    const arrivalWindowMin = getClassArrivalWindowMinutes(draft);
    const windowOpenMs = parseMs(addMinutesIso(ses.startTime, -arrivalWindowMin));
    if (nowMs < windowOpenMs || nowMs > parseMs(ses.endTime)) {
      throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
        overrideVi: `Khách mời chỉ có thể check-in lớp trong vòng ${arrivalWindowMin} phút trước giờ bắt đầu cho đến hết buổi.`,
        overrideEn: `Guest arrival window opens ${arrivalWindowMin} minutes before session start until session end.`,
      });
    }

    const prev = pass.status;
    pass.status = 'ARRIVED';
    pass.arrivedAt = nowIso;
    pass.updatedAt = nowIso;
    addAudit(draft, auth, 'GUEST_PASS_ARRIVED', 'GuestPass', pass.id, prev, 'ARRIVED', pass.passCode);
    ctx.commit(draft);
    return pass;
  }

  const prev = pass.status;
  pass.status = 'USED';
  pass.usedAt = nowIso;
  pass.updatedAt = nowIso;
  addAudit(draft, auth, 'GUEST_PASS_REDEEMED', 'GuestPass', pass.id, prev, 'USED', pass.passCode);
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
): GuestPass {
  const auth = assertCapability(actor, 'MARK_ATTENDANCE');
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const pass = draft.guestPasses!.find((p) => p.id === passId || p.passCode === passId);
  if (!pass || !pass.sessionId) throw new KinetiqBusinessError('NOT_FOUND');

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

  const ses = draft.sessions.find((s) => s.id === pass.sessionId);
  if (!ses) throw new KinetiqBusinessError('NOT_FOUND');

  const nowMs = parseMs(draft.demoClockIso);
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
  } else {
    pass.noShowMarkedAt = draft.demoClockIso;
    if (onAfterSessionSlotFreed) {
      onAfterSessionSlotFreed(draft, ses.id);
    }
  }
  pass.updatedAt = draft.demoClockIso;

  addAudit(draft, auth, 'GUEST_PASS_ATTENDANCE_MARKED', 'GuestPass', pass.id, prev, outcome, pass.passCode);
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
  const draft = ensureMembershipIdentityHydrated(cloneState(ctx.getState()));
  const req = draft.tierServiceRequests!.find((r) => r.id === input.requestId);
  if (!req) throw new KinetiqBusinessError('NOT_FOUND');

  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, req.memberId);
    if (input.status !== 'CANCELLED') {
      throw new KinetiqBusinessError('PERMISSION_DENIED');
    }
  } else if (!actor || (!hasCapability(actor.role, 'MANAGE_MEMBERS') && !hasCapability(actor.role, 'MANAGE_TIERS_AND_CARDS'))) {
    throw new KinetiqBusinessError('PERMISSION_DENIED');
  }

  const prev = req.status;
  req.status = input.status;
  if (input.assignedStaffId !== undefined) req.assignedStaffId = input.assignedStaffId;
  if (input.resolutionNote !== undefined) req.resolutionNote = input.resolutionNote.trim();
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
  addAudit(draft, actor!, 'TIER_SERVICE_UPDATED', 'TierServiceRequest', req.id, prev, input.status, req.resolutionNote);
  ctx.commit(draft);
  return req;
}
