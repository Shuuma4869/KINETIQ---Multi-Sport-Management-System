import {
  adjustBucketCredits,
  appendLedgerTx,
  releaseReservedCredit,
} from '../../domains/entitlements/ledger';
import { assertCapability, assertMemberReadScope } from '../../domains/identity/rbac';
import {
  ensureMembershipIdentityHydrated,
  evaluatePurchaseBenefitDiscount,
  syncMemberTierAndCardInDraft,
} from '../../domains/membership/tierDomain';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { addDaysIso, getVnDateKey, parseMs } from '../../domains/shared/time';
import {
  CreditBucket,
  FreezeRequest,
  Invoice,
  KinetiqDatabaseState,
  Membership,
  MembershipPolicyVersion,
  Order,
  PaymentMethod,
  PaymentTransaction,
  PlanEntitlement,
  PlanVersion,
  UserAccount,
} from '../../domains/shared/types';
import {
  assertOrReplayIdempotency,
  recordCommandIdempotency,
} from '../shared/idempotency';
import {
  addAudit,
  addNotification,
  cloneState,
  findMemberAccountId,
  MutationContext,
  uid,
} from '../shared/transactionBoundary';

export function updatePlanStatusCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  planId: string,
  isActive: boolean,
): void {
  const auth = assertCapability(actor, 'EDIT_PLANS');
  const draft = cloneState(ctx.getState());
  const plan = draft.plans.find((p) => p.id === planId);
  if (!plan) throw new KinetiqBusinessError('NOT_FOUND');
  const prev = String(plan.isActive);
  plan.isActive = isActive;
  addAudit(draft, auth, 'PLAN_STATUS_UPDATED', 'MembershipPlan', plan.id, prev, String(isActive));
  ctx.commit(draft);
}

export function publishNewPlanVersionCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  planId: string,
  input: {
    priceVnd: number;
    durationDays: number;
    entitlements: PlanEntitlement[];
    changeNote: string;
    policy?: MembershipPolicyVersion;
  },
): PlanVersion {
  const auth = assertCapability(actor, 'EDIT_PLANS');
  if (!Number.isSafeInteger(input.priceVnd) || input.priceVnd <= 0) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Giá gói hội viên phải là số nguyên dương (VND).',
      overrideEn: 'Plan price must be a positive safe integer in VND.',
    });
  }
  if (!Number.isSafeInteger(input.durationDays) || input.durationDays <= 0) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thời hạn hiệu lực gói phải là số ngày nguyên dương.',
      overrideEn: 'Plan durationDays must be a positive integer.',
    });
  }
  const draft = cloneState(ctx.getState());
  const plan = draft.plans.find((p) => p.id === planId);
  if (!plan) throw new KinetiqBusinessError('NOT_FOUND');

  const prevCurrent = plan.versions.find((v) => v.isCurrent);
  if (prevCurrent) prevCurrent.isCurrent = false;

  const nextVersionNum = Math.max(...plan.versions.map((v) => v.versionNumber)) + 1;
  const newVersion: PlanVersion = {
    id: uid(`pv_${plan.code.toLowerCase()}`),
    planId: plan.id,
    versionNumber: nextVersionNum,
    priceVnd: input.priceVnd,
    durationDays: input.durationDays,
    entitlements: input.entitlements,
    policy: input.policy ?? prevCurrent?.policy ?? {
      id: 'pol_v1',
      cancellationDeadlineHours: draft.settings.cancellationDeadlineHours,
      lateCancelForfeitsCredit: true,
      noShowForfeitsCredit: true,
      waitlistOfferDurationMinutes: draft.settings.waitlistOfferDurationMinutes,
      allowFreeze: true,
      maxFreezeDays: 30,
      bookingAdvanceDays: 14,
    },
    effectiveFrom: draft.demoClockIso,
    isCurrent: true,
    changeNote: input.changeNote,
  };

  plan.versions.push(newVersion);
  plan.currentVersionId = newVersion.id;

  addAudit(
    draft,
    auth,
    'PLAN_VERSION_PUBLISHED',
    'MembershipPlan',
    plan.id,
    prevCurrent ? `v${prevCurrent.versionNumber}` : undefined,
    `v${newVersion.versionNumber}`,
    input.changeNote,
  );
  ctx.commit(draft);
  return newVersion;
}

export function purchaseMembershipCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  input: {
    memberId: string;
    planId: string;
    paymentMethod: PaymentMethod;
    startsAt?: string;
    offerId?: string;
    applyTierRenewalPrivilege?: boolean;
    idempotencyKey?: string;
  },
): { membership: Membership; invoice: Invoice; payment: PaymentTransaction } {
  if (actor?.role === 'MEMBER') {
    assertMemberReadScope(actor, input.memberId);
  } else {
    assertCapability(actor, 'SELL_MEMBERSHIP');
  }

  const state = ctx.getState();
  const normalizedStartsAt = input.startsAt ? parseMs(input.startsAt) : undefined;
  const canonicalPayload = {
    memberId: input.memberId,
    planId: input.planId,
    paymentMethod: input.paymentMethod,
    startsAtMs: normalizedStartsAt,
    offerId: input.offerId ?? null,
    applyTierRenewalPrivilege: Boolean(input.applyTierRenewalPrivilege),
  };

  const idemRecord = assertOrReplayIdempotency(
    state,
    actor,
    'PURCHASE_MEMBERSHIP',
    input.idempotencyKey,
    canonicalPayload,
  );

  if (idemRecord) {
    if (idemRecord.status === 'FAILED') {
      throw new KinetiqBusinessError(idemRecord.resultSummary?.errorCode ?? 'PAYMENT_FAILED', undefined, {
        invoiceId: idemRecord.resultSummary?.secondaryId,
        paymentId: idemRecord.resultSummary?.tertiaryId,
      });
    }
    const existingMs = state.memberships.find((m) => m.id === idemRecord.resultSummary?.entityId);
    const existingInv = state.invoices.find((i) => i.id === idemRecord.resultSummary?.secondaryId);
    const existingPay = state.payments.find((p) => p.id === idemRecord.resultSummary?.tertiaryId);
    if (existingMs && existingInv && existingPay) {
      return { membership: existingMs, invoice: existingInv, payment: existingPay };
    }
  }

  // Fallback legacy payment lookup (e.g. if snapshot imported without commandRecords)
  if (input.idempotencyKey) {
    const existingPay = state.payments.find((p) => p.idempotencyKey === input.idempotencyKey);
    if (existingPay) {
      const existingOrder = state.orders.find((o) => o.id === existingPay.orderId);
      const existingMs = state.memberships.find((m) => m.orderId === existingOrder?.id);
      if (
        existingOrder &&
        (existingOrder.memberId !== input.memberId ||
          existingOrder.planId !== input.planId ||
          existingPay.method !== input.paymentMethod ||
          (input.startsAt && existingMs && parseMs(existingMs.startsAt) !== parseMs(input.startsAt)))
      ) {
        throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
          overrideVi: 'Idempotency key đã được sử dụng cho giao dịch khác.',
          overrideEn: 'Idempotency key conflict with a different purchase payload.',
        });
      }
      if (existingPay.status === 'FAILED') {
        throw new KinetiqBusinessError('PAYMENT_FAILED', undefined, {
          invoiceId: existingPay.invoiceId,
          paymentId: existingPay.id,
        });
      }
      const existingInv = state.invoices.find((i) => i.id === existingPay.invoiceId);
      if (existingMs && existingInv) {
        return { membership: existingMs, invoice: existingInv, payment: existingPay };
      }
    }
  }

  const draft = ensureMembershipIdentityHydrated(cloneState(state));
  const member = draft.members.find((m) => m.id === input.memberId);
  const plan = draft.plans.find((p) => p.id === input.planId);
  if (!member || !plan) throw new KinetiqBusinessError('NOT_FOUND');
  if (!plan.isActive) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Gói hội viên này đã ngừng mở bán.',
      overrideEn: 'Selected membership plan is currently inactive.',
    });
  }
  const linkedAcc = draft.accounts.find((a) => a.memberId === member.id);
  if (member.status !== 'ACTIVE' || (linkedAcc && linkedAcc.status !== 'ACTIVE')) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Hội viên hoặc tài khoản liên kết đang bị khóa/tạm ngưng, không thể đăng ký gói mới.',
      overrideEn: 'Member or linked user account is not active and cannot purchase memberships.',
    });
  }

  const pv = plan.versions.find((v) => v.id === plan.currentVersionId) ?? plan.versions[plan.versions.length - 1];
  if (!Number.isSafeInteger(pv.priceVnd) || pv.priceVnd <= 0) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Giá gói hội viên không hợp lệ.',
      overrideEn: 'Invalid plan price.',
    });
  }

  const discountEval = evaluatePurchaseBenefitDiscount(draft, {
    memberId: member.id,
    planId: plan.id,
    basePriceVnd: pv.priceVnd,
    offerId: input.offerId,
    applyTierRenewalPrivilege: input.applyTierRenewalPrivilege,
  });
  if ((input.offerId || input.applyTierRenewalPrivilege) && !discountEval.eligible) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: discountEval.explanationVi,
      overrideEn: discountEval.explanationEn,
    });
  }

  const finalPriceVnd = discountEval.finalAmountVnd;
  const nowIso = draft.demoClockIso;
  const startsAt = input.startsAt ?? nowIso;
  const endsAt = addDaysIso(startsAt, pv.durationDays);
  const isScheduled = parseMs(startsAt) > parseMs(nowIso);
  const isPaymentFailed = input.paymentMethod === 'ONLINE_DEMO_FAIL';

  const order: Order = {
    id: uid('ord'),
    memberId: member.id,
    planId: plan.id,
    planVersionId: pv.id,
    originalAmountVnd: discountEval.originalAmountVnd,
    discountAmountVnd: discountEval.discountAmountVnd,
    appliedOfferId: discountEval.appliedOfferId,
    appliedTierPolicyVersionId: discountEval.appliedPolicyVersionId,
    memberTierSnapshot: discountEval.memberTierCode,
    appliedDiscountSnapshot: discountEval.discountSnapshot,
    amountVnd: finalPriceVnd,
    status: isPaymentFailed ? 'FAILED' : 'COMPLETED',
    createdByActorId: actor?.id ?? member.id,
    createdAt: nowIso,
  };
  draft.orders.unshift(order);

  const invoice: Invoice = {
    id: uid('inv'),
    invoiceNumber: `INV-2026-${String(draft.invoices.length + 1).padStart(4, '0')}`,
    orderId: order.id,
    memberId: member.id,
    originalAmountVnd: discountEval.originalAmountVnd,
    discountAmountVnd: discountEval.discountAmountVnd,
    appliedOfferId: discountEval.appliedOfferId,
    appliedTierPolicyVersionId: discountEval.appliedPolicyVersionId,
    memberTierSnapshot: discountEval.memberTierCode,
    appliedDiscountSnapshot: discountEval.discountSnapshot,
    amountVnd: finalPriceVnd,
    collectedAmountVnd: isPaymentFailed ? 0 : finalPriceVnd,
    refundedAmountVnd: 0,
    status: isPaymentFailed ? 'FAILED' : 'PAID',
    issuedAt: nowIso,
    dueAt: addDaysIso(nowIso, 3),
    descriptionVi: `Mua gói ${plan.nameVi} (v${pv.versionNumber})${discountEval.discountAmountVnd > 0 ? ` · Giảm ${discountEval.discountAmountVnd.toLocaleString('vi-VN')}đ` : ''}`,
    descriptionEn: `Purchase ${plan.nameEn} (v${pv.versionNumber})${discountEval.discountAmountVnd > 0 ? ` · Discount ${discountEval.discountAmountVnd.toLocaleString()} VND` : ''}`,
  };
  draft.invoices.unshift(invoice);

  const payment: PaymentTransaction = {
    id: uid('pay'),
    invoiceId: invoice.id,
    orderId: order.id,
    memberId: member.id,
    method: input.paymentMethod,
    amountVnd: finalPriceVnd,
    status: isPaymentFailed ? 'FAILED' : 'SUCCEEDED',
    idempotencyKey: input.idempotencyKey,
    failureReason: isPaymentFailed ? 'SIMULATED_PAYMENT_DECLINED' : undefined,
    processedByActorId: actor?.id ?? member.id,
    createdAt: nowIso,
  };
  draft.payments.unshift(payment);

  const membership: Membership = {
    id: uid('ms'),
    memberId: member.id,
    planId: plan.id,
    planVersionId: pv.id,
    planNameSnapshotVi: plan.nameVi,
    planNameSnapshotEn: plan.nameEn,
    pricePaidSnapshotVnd: finalPriceVnd,
    policySnapshot: pv.policy,
    status: isPaymentFailed ? 'PENDING_PAYMENT' : isScheduled ? 'SCHEDULED' : 'ACTIVE',
    purchasedAt: nowIso,
    startsAt,
    endsAt,
    freezeDaysAccumulated: 0,
    orderId: order.id,
    version: 1,
  };
  draft.memberships.unshift(membership);

  if (isPaymentFailed) {
    recordCommandIdempotency(draft, {
      key: input.idempotencyKey,
      command: 'PURCHASE_MEMBERSHIP',
      actor,
      canonicalPayload,
      status: 'FAILED',
      entityId: membership.id,
      secondaryId: invoice.id,
      tertiaryId: payment.id,
      errorCode: 'PAYMENT_FAILED',
    });
    addAudit(
      draft,
      actor,
      'MEMBERSHIP_PAYMENT_FAILED',
      'Membership',
      membership.id,
      undefined,
      'PENDING_PAYMENT',
      'Online demo payment failed',
    );
    ctx.commit(draft);
    throw new KinetiqBusinessError('PAYMENT_FAILED', undefined, {
      membershipId: membership.id,
      invoiceId: invoice.id,
    });
  }

  pv.entitlements.forEach((ent) => {
    const bucket: CreditBucket = {
      id: uid('bkt'),
      membershipId: membership.id,
      memberId: member.id,
      entitlementId: ent.id,
      model: ent.model,
      disciplineIds: [...ent.disciplineIds],
      deliveryModes: [...ent.deliveryModes],
      initialCredits: ent.totalCredits,
      availableCredits: ent.totalCredits,
      reservedCredits: 0,
      consumedCredits: 0,
      forfeitedCredits: 0,
      expiredCredits: 0,
      accessWindow: ent.accessWindow ? { ...ent.accessWindow } : undefined,
      validFrom: startsAt,
      validUntil: endsAt,
    };
    draft.creditBuckets.push(bucket);

    if (ent.totalCredits !== null) {
      appendLedgerTx(draft.entitlementTransactions, {
        bucket,
        type: 'ISSUE',
        amount: ent.totalCredits,
        actorId: actor?.id ?? member.id,
        reason: `Issued from ${plan.nameEn} v${pv.versionNumber}`,
        idempotencyKey: `issue:${membership.id}:${ent.id}`,
        nowIso,
      });
    }
  });

  recordCommandIdempotency(draft, {
    key: input.idempotencyKey,
    command: 'PURCHASE_MEMBERSHIP',
    actor,
    canonicalPayload,
    status: 'SUCCEEDED',
    entityId: membership.id,
    secondaryId: invoice.id,
    tertiaryId: payment.id,
  });

  // Record redeemed offer / tier discount usage & synchronize member tier + digital card
  if (discountEval.discountAmountVnd > 0) {
    if (discountEval.appliedOfferId) {
      const redeemedOffer = draft.promotionalOffers?.find((o) => o.id === discountEval.appliedOfferId);
      if (redeemedOffer) redeemedOffer.totalRedeemedCount += 1;
    }
    draft.benefitUsages?.unshift({
      id: uid('busg'),
      memberId: member.id,
      tierCode: discountEval.memberTierCode ?? 'CORE',
      benefitKind: discountEval.appliedOfferId ? 'PROMO_OFFER' : 'TIER_DISCOUNT',
      policyVersionId: discountEval.appliedPolicyVersionId,
      offerId: discountEval.appliedOfferId,
      orderId: order.id,
      invoiceId: invoice.id,
      originalAmountVnd: discountEval.originalAmountVnd,
      discountAmountVnd: discountEval.discountAmountVnd,
      finalAmountVnd: discountEval.finalAmountVnd,
      appliedDiscountSnapshot: discountEval.discountSnapshot,
      summaryVi: discountEval.explanationVi,
      summaryEn: discountEval.explanationEn,
      usedAt: nowIso,
    });
  }

  const tierSync = syncMemberTierAndCardInDraft(
    draft,
    member.id,
    actor?.id ?? member.id,
    `Activated ${plan.code} v${pv.versionNumber}`,
  );

  const memberAccId = findMemberAccountId(draft, member.id);
  addNotification(draft, {
    recipientActorId: memberAccId,
    category: 'MEMBERSHIP',
    titleVi: `Kích hoạt gói ${plan.nameVi}`,
    titleEn: `${plan.nameEn} Activated`,
    bodyVi: `Gói ${plan.nameVi} (v${pv.versionNumber}) đã được kích hoạt đến ${getVnDateKey(endsAt)}.`,
    bodyEn: `${plan.nameEn} (v${pv.versionNumber}) is active until ${getVnDateKey(endsAt)}.`,
    linkTo: `/member/memberships/${membership.id}`,
  });
  if (tierSync.cardIssuedOrUpgraded && tierSync.newTierCode) {
    addNotification(draft, {
      recipientActorId: memberAccId,
      category: 'MEMBERSHIP',
      titleVi: tierSync.previousTierCode
        ? `Nâng hạng thẻ ${tierSync.previousTierCode} → ${tierSync.newTierCode}`
        : `Phát hành thẻ hạng ${tierSync.newTierCode}`,
      titleEn: tierSync.previousTierCode
        ? `Tier Upgraded: ${tierSync.previousTierCode} → ${tierSync.newTierCode}`
        : `${tierSync.newTierCode} Membership Card Issued`,
      bodyVi: `Thẻ hội viên kỹ thuật số hạng ${tierSync.newTierCode} đã sẵn sàng trong KINETIQ Card Studio.`,
      bodyEn: `Your ${tierSync.newTierCode} digital metal card is ready in KINETIQ Card Studio.`,
      linkTo: '/member/collection',
    });
  }
  addAudit(
    draft,
    actor,
    'MEMBERSHIP_PURCHASED',
    'Membership',
    membership.id,
    undefined,
    membership.status,
    `${plan.code} v${pv.versionNumber}`,
  );
  ctx.commit(draft);
  return { membership, invoice, payment };
}

export function freezeMembershipCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  membershipId: string,
  reason: string,
  onEvaluateWaitlist: (draft: KinetiqDatabaseState, sessionId: string) => void,
): { membership: Membership; affectedBookingIds: string[] } {
  const auth = assertCapability(actor, 'FREEZE_MEMBERSHIP');
  if (!reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do bảo lưu gói.',
      overrideEn: 'Freeze reason is required.',
    });
  }
  const draft = cloneState(ctx.getState());
  const ms = draft.memberships.find((m) => m.id === membershipId);
  if (!ms) throw new KinetiqBusinessError('NOT_FOUND');
  if (ms.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chỉ có thể bảo lưu gói đang ở trạng thái ACTIVE.',
      overrideEn: 'Only ACTIVE memberships can be frozen.',
    });
  }
  if (!ms.policySnapshot.allowFreeze) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chính sách gói hội viên này không hỗ trợ bảo lưu.',
      overrideEn: 'Freeze is disabled by this membership policy snapshot.',
    });
  }
  const maxFreezeDays = ms.policySnapshot.maxFreezeDays ?? 0;
  if (ms.freezeDaysAccumulated >= maxFreezeDays) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Gói đã sử dụng hết hạn mức bảo lưu tối đa (${maxFreezeDays} ngày).`,
      overrideEn: `Maximum freeze allowance (${maxFreezeDays} days) has been exhausted.`,
    });
  }

  const affectedWaitlists = draft.waitlistEntries.filter(
    (w) => w.membershipId === ms.id && (w.status === 'WAITING' || w.status === 'OFFERED'),
  );
  for (const wl of affectedWaitlists) {
    wl.status = 'CANCELLED';
    const offer = draft.waitlistOffers.find((o) => o.waitlistEntryId === wl.id && o.status === 'PENDING');
    if (offer) {
      offer.status = 'CANCELLED';
      const hold = draft.bookingHolds.find((h) => h.id === offer.holdId && h.status === 'ACTIVE');
      if (hold) hold.status = 'RELEASED';
      onEvaluateWaitlist(draft, offer.sessionId);
    }
  }

  const affectedBookings = draft.bookings.filter(
    (b) =>
      b.membershipId === ms.id &&
      b.status === 'CONFIRMED' &&
      draft.sessions.some((s) => s.id === b.sessionId && parseMs(s.startTime) > parseMs(draft.demoClockIso)),
  );

  const affectedIds: string[] = [];
  for (const bk of affectedBookings) {
    affectedIds.push(bk.id);
    bk.status = 'CANCELLED_BY_CENTER';
    bk.cancelledAt = draft.demoClockIso;
    bk.cancellationReason = `Membership frozen: ${reason}`;
    const bkSes = draft.sessions.find((s) => s.id === bk.sessionId);
    if (bkSes?.deliveryMode === 'APPOINTMENT') {
      bkSes.status = 'CANCELLED';
    }
    const bucket = draft.creditBuckets.find((b) => b.id === bk.bucketId);
    const res = draft.creditReservations.find((r) => r.id === bk.creditReservationId);
    if (bucket) {
      releaseReservedCredit({
        bucket,
        reservation: res,
        bookingId: bk.id,
        actorId: auth.id,
        reason: 'Released due to membership freeze',
        nowIso: draft.demoClockIso,
        transactions: draft.entitlementTransactions,
      });
    }
    onEvaluateWaitlist(draft, bk.sessionId);
  }

  ms.status = 'FROZEN';
  ms.frozenAt = draft.demoClockIso;
  ms.version += 1;

  const freq: FreezeRequest = {
    id: uid('frz'),
    membershipId: ms.id,
    memberId: ms.memberId,
    requestedByActorId: auth.id,
    reason: reason.trim(),
    startsAt: draft.demoClockIso,
    affectedBookingIds: affectedIds,
    status: 'ACTIVE_FREEZE',
  };
  draft.freezeRequests.unshift(freq);

  syncMemberTierAndCardInDraft(draft, ms.memberId, auth.id, `Membership frozen: ${reason.trim()}`);
  addAudit(draft, auth, 'MEMBERSHIP_FROZEN', 'Membership', ms.id, 'ACTIVE', 'FROZEN', reason);
  ctx.commit(draft);
  return { membership: ms, affectedBookingIds: affectedIds };
}

export function resumeMembershipCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  membershipId: string,
): Membership {
  const auth = assertCapability(actor, 'FREEZE_MEMBERSHIP');
  const draft = cloneState(ctx.getState());
  const ms = draft.memberships.find((m) => m.id === membershipId);
  if (!ms) throw new KinetiqBusinessError('NOT_FOUND');
  if (ms.status !== 'FROZEN' || !ms.frozenAt) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Gói hội viên hiện không ở trạng thái bảo lưu.',
      overrideEn: 'Membership is not currently frozen.',
    });
  }

  const rawFrozenDays = Math.max(
    1,
    Math.ceil((parseMs(draft.demoClockIso) - parseMs(ms.frozenAt)) / 86_400_000),
  );
  const remainingFreezeBudget = Math.max(
    0,
    (ms.policySnapshot.maxFreezeDays ?? 30) - ms.freezeDaysAccumulated,
  );
  const appliedExtensionDays = Math.min(rawFrozenDays, remainingFreezeBudget);

  ms.endsAt = addDaysIso(ms.endsAt, appliedExtensionDays);
  ms.freezeDaysAccumulated += rawFrozenDays;
  ms.frozenAt = undefined;
  ms.status = 'ACTIVE';
  ms.version += 1;

  draft.creditBuckets
    .filter((b) => b.membershipId === ms.id)
    .forEach((b) => {
      b.validUntil = ms.endsAt;
    });

  const openFreeze = draft.freezeRequests.find(
    (f) => f.membershipId === ms.id && f.status === 'ACTIVE_FREEZE',
  );
  if (openFreeze) {
    openFreeze.status = 'RESUMED';
    openFreeze.resumedAt = draft.demoClockIso;
  }

  syncMemberTierAndCardInDraft(draft, ms.memberId, auth.id, 'Membership resumed from freeze');
  addAudit(
    draft,
    auth,
    'MEMBERSHIP_RESUMED',
    'Membership',
    ms.id,
    'FROZEN',
    'ACTIVE',
    `Extended by ${appliedExtensionDays} frozen days (frozen ${rawFrozenDays}d)`,
  );
  ctx.commit(draft);
  return ms;
}

export function adjustEntitlementBalanceCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  bucketId: string,
  delta: number,
  reason: string,
): CreditBucket {
  const auth = assertCapability(actor, 'ADJUST_CREDITS');
  const draft = cloneState(ctx.getState());
  const bucket = draft.creditBuckets.find((b) => b.id === bucketId);
  if (!bucket) throw new KinetiqBusinessError('NOT_FOUND');

  const prev = String(bucket.availableCredits);
  adjustBucketCredits({
    bucket,
    delta,
    actorId: auth.id,
    reason,
    nowIso: draft.demoClockIso,
    transactions: draft.entitlementTransactions,
  });
  addAudit(
    draft,
    auth,
    'CREDITS_ADJUSTED',
    'CreditBucket',
    bucket.id,
    prev,
    String(bucket.availableCredits),
    reason,
  );
  ctx.commit(draft);
  return bucket;
}

export function memberSelfFreezeMembershipCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  membershipId: string,
  reason: string,
  onEvaluateWaitlist: (draft: KinetiqDatabaseState, sessionId: string) => void,
): { membership: Membership; affectedBookingIds: string[] } {
  if (!actor || actor.status !== 'ACTIVE' || actor.role !== 'MEMBER' || !actor.memberId) {
    throw new KinetiqBusinessError('PERMISSION_DENIED');
  }
  const state = ctx.getState();
  if (state.governanceConfig?.featureFlags?.memberSelfFreeze === false) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Tính năng tự bảo lưu gói đang tạm tắt. Vui lòng liên hệ quầy Lễ tân.',
      overrideEn: 'Self-service membership freeze is currently disabled. Please contact front desk.',
    });
  }
  if (!reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do bảo lưu gói hội viên.',
      overrideEn: 'Freeze reason is required.',
    });
  }
  const draft = cloneState(state);
  const ms = draft.memberships.find((m) => m.id === membershipId);
  if (!ms) throw new KinetiqBusinessError('NOT_FOUND');
  if (ms.memberId !== actor.memberId) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Bạn chỉ có thể bảo lưu gói hội viên của chính mình.',
      overrideEn: 'You can only freeze your own membership.',
    });
  }
  if (ms.status !== 'ACTIVE') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chỉ có thể bảo lưu gói đang ở trạng thái hoạt động.',
      overrideEn: 'Only active memberships can be frozen.',
    });
  }
  if (!ms.policySnapshot.allowFreeze) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Chính sách gói hội viên này không hỗ trợ bảo lưu.',
      overrideEn: 'Freeze is disabled for this membership contract.',
    });
  }
  const maxFreezeDays = ms.policySnapshot.maxFreezeDays ?? 0;
  if (ms.freezeDaysAccumulated >= maxFreezeDays) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Bạn đã dùng hết hạn mức bảo lưu tối đa (${maxFreezeDays} ngày).`,
      overrideEn: `Maximum freeze allowance (${maxFreezeDays} days) exhausted.`,
    });
  }

  const affectedWaitlists = draft.waitlistEntries.filter(
    (w) => w.membershipId === ms.id && (w.status === 'WAITING' || w.status === 'OFFERED'),
  );
  for (const wl of affectedWaitlists) {
    wl.status = 'CANCELLED';
    const offer = draft.waitlistOffers.find((o) => o.waitlistEntryId === wl.id && o.status === 'PENDING');
    if (offer) {
      offer.status = 'CANCELLED';
      const hold = draft.bookingHolds.find((h) => h.id === offer.holdId && h.status === 'ACTIVE');
      if (hold) hold.status = 'RELEASED';
      onEvaluateWaitlist(draft, offer.sessionId);
    }
  }

  const affectedBookings = draft.bookings.filter(
    (b) =>
      b.membershipId === ms.id &&
      b.status === 'CONFIRMED' &&
      draft.sessions.some((s) => s.id === b.sessionId && parseMs(s.startTime) > parseMs(draft.demoClockIso)),
  );
  const affectedIds: string[] = [];
  for (const bk of affectedBookings) {
    affectedIds.push(bk.id);
    bk.status = 'CANCELLED_BY_CENTER';
    bk.cancelledAt = draft.demoClockIso;
    bk.cancellationReason = `Hội viên tự bảo lưu gói: ${reason.trim()}`;
    const bkSes = draft.sessions.find((s) => s.id === bk.sessionId);
    if (bkSes?.deliveryMode === 'APPOINTMENT') bkSes.status = 'CANCELLED';
    const bucket = draft.creditBuckets.find((b) => b.id === bk.bucketId);
    const res = draft.creditReservations.find((r) => r.id === bk.creditReservationId);
    if (bucket) {
      releaseReservedCredit({
        bucket,
        reservation: res,
        bookingId: bk.id,
        actorId: actor.id,
        reason: 'Released due to member self-freeze',
        nowIso: draft.demoClockIso,
        transactions: draft.entitlementTransactions,
      });
    }
    onEvaluateWaitlist(draft, bk.sessionId);
  }

  ms.status = 'FROZEN';
  ms.frozenAt = draft.demoClockIso;
  ms.version += 1;

  draft.freezeRequests.unshift({
    id: uid('frz'),
    membershipId: ms.id,
    memberId: ms.memberId,
    requestedByActorId: actor.id,
    reason: reason.trim(),
    startsAt: draft.demoClockIso,
    affectedBookingIds: affectedIds,
    status: 'ACTIVE_FREEZE',
  });

  syncMemberTierAndCardInDraft(draft, ms.memberId, actor.id, `Member self-freeze: ${reason.trim()}`);
  addNotification(draft, {
    recipientActorId: actor.id,
    category: 'MEMBERSHIP',
    titleVi: 'Đã bảo lưu gói hội viên',
    titleEn: 'Membership Frozen',
    bodyVi: `Gói ${ms.planNameSnapshotVi} đã tạm bảo lưu. ${affectedIds.length > 0 ? `${affectedIds.length} lịch sắp tới đã hoàn lượt.` : ''}`,
    bodyEn: `${ms.planNameSnapshotEn} is now frozen.`,
    linkTo: `/member/memberships/${ms.id}`,
  });
  addAudit(draft, actor, 'MEMBERSHIP_SELF_FROZEN', 'Membership', ms.id, 'ACTIVE', 'FROZEN', reason.trim());
  ctx.commit(draft);
  return { membership: ms, affectedBookingIds: affectedIds };
}

export function memberSelfResumeMembershipCmd(
  ctx: MutationContext,
  actor: UserAccount | null,
  membershipId: string,
): Membership {
  if (!actor || actor.status !== 'ACTIVE' || actor.role !== 'MEMBER' || !actor.memberId) {
    throw new KinetiqBusinessError('PERMISSION_DENIED');
  }
  const draft = cloneState(ctx.getState());
  if (draft.governanceConfig?.featureFlags?.memberSelfFreeze === false) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Chức năng hội viên tự bảo lưu / mở lại gói hiện đang tạm tắt bởi Quản trị Hệ thống.',
      overrideEn: 'Self-service membership freeze/resume is currently disabled by System Administration.',
    });
  }
  const ms = draft.memberships.find((m) => m.id === membershipId);
  if (!ms) throw new KinetiqBusinessError('NOT_FOUND');
  if (ms.memberId !== actor.memberId) {
    throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
      overrideVi: 'Bạn chỉ có thể mở lại gói hội viên của chính mình.',
      overrideEn: 'You can only resume your own membership.',
    });
  }
  if (ms.status !== 'FROZEN' || !ms.frozenAt) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Gói hội viên hiện không ở trạng thái bảo lưu.',
      overrideEn: 'Membership is not currently frozen.',
    });
  }

  const rawFrozenDays = Math.max(
    1,
    Math.ceil((parseMs(draft.demoClockIso) - parseMs(ms.frozenAt)) / 86_400_000),
  );
  const remainingFreezeBudget = Math.max(
    0,
    (ms.policySnapshot.maxFreezeDays ?? 30) - ms.freezeDaysAccumulated,
  );
  const appliedExtensionDays = Math.min(rawFrozenDays, remainingFreezeBudget);

  ms.endsAt = addDaysIso(ms.endsAt, appliedExtensionDays);
  ms.freezeDaysAccumulated += rawFrozenDays;
  ms.frozenAt = undefined;
  ms.status = 'ACTIVE';
  ms.version += 1;

  draft.creditBuckets
    .filter((b) => b.membershipId === ms.id)
    .forEach((b) => {
      b.validUntil = ms.endsAt;
    });

  const openFreeze = draft.freezeRequests.find(
    (f) => f.membershipId === ms.id && f.status === 'ACTIVE_FREEZE',
  );
  if (openFreeze) {
    openFreeze.status = 'RESUMED';
    openFreeze.resumedAt = draft.demoClockIso;
  }

  syncMemberTierAndCardInDraft(draft, ms.memberId, actor.id, 'Member resumed membership from freeze');
  addAudit(
    draft,
    actor,
    'MEMBERSHIP_SELF_RESUMED',
    'Membership',
    ms.id,
    'FROZEN',
    'ACTIVE',
    `Extended by ${appliedExtensionDays} frozen days`,
  );
  ctx.commit(draft);
  return ms;
}
