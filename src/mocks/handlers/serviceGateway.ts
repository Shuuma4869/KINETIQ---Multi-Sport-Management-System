import { evaluateBookingEligibility } from '../../domains/bookings/specifications';
import {
  adjustBucketCredits,
  appendLedgerTx,
  consumeReservedCredit,
  expireBucketCredits,
  forfeitReservedCredit,
  releaseReservedCredit,
  reserveEntitlementCredit,
} from '../../domains/entitlements/ledger';
import {
  assertCapability,
  assertMemberReadScope,
  assertTrainerSessionScope,
} from '../../domains/identity/rbac';
import {
  assertNoScheduleConflicts,
  checkScheduleConflicts,
  computeEffectiveSessionCapacity,
  getOperationalEquipmentForSession,
} from '../../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  addDaysIso,
  addHoursIso,
  addMinutesIso,
  buildVnIso,
  getVnDateKey,
  getVnDayOfWeek,
  parseMs,
} from '../../domains/shared/time';
import {
  AttendanceStatus,
  AuditLogEntry,
  Booking,
  BookingHold,
  ClassSession,
  CreditBucket,
  EquipmentTechnicalStatus,
  FacilityVisit,
  FreezeRequest,
  Invoice,
  KinetiqDatabaseState,
  Lead,
  LeadStatus,
  MaintenanceImpactCase,
  MaintenanceWorkOrder,
  Member,
  Membership,
  NotificationItem,
  Order,
  PaymentMethod,
  PaymentTransaction,
  PlanEntitlement,
  PlanVersion,
  RefundTransaction,
  Role,
  ScheduleSeries,
  UserAccount,
  WaitlistEntry,
  WaitlistOffer,
} from '../../domains/shared/types';
import { createSeedDatabase } from '../fixtures/seedData';
import { saveAuthoritativeState } from '../persistence/storage';

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

function cloneState(s: KinetiqDatabaseState): KinetiqDatabaseState {
  return structuredClone(s);
}

export class KinetiqServiceGateway {
  private state: KinetiqDatabaseState;
  private listeners = new Set<(state: KinetiqDatabaseState) => void>();
  private processedIdempotencyKeys = new Map<string, string>();

  constructor(initialState?: KinetiqDatabaseState) {
    this.state = initialState ?? createSeedDatabase();
  }

  getState(): KinetiqDatabaseState {
    return this.state;
  }

  replaceState(next: KinetiqDatabaseState, persist = true): void {
    this.state = next;
    if (persist) {
      void saveAuthoritativeState(this.state);
    }
    this.notify();
  }

  subscribe(listener: (state: KinetiqDatabaseState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const l of this.listeners) l(this.state);
  }

  private commit(draft: KinetiqDatabaseState): KinetiqDatabaseState {
    this.state = draft;
    void saveAuthoritativeState(this.state);
    this.notify();
    return this.state;
  }

  private addAudit(
    draft: KinetiqDatabaseState,
    actor: UserAccount | null,
    action: string,
    entityType: string,
    entityId: string,
    previousState?: string,
    newState?: string,
    reason?: string,
  ) {
    const entry: AuditLogEntry = {
      id: uid('aud'),
      actorId: actor?.id ?? 'PUBLIC',
      actorRole: actor?.role ?? 'PUBLIC',
      action,
      entityType,
      entityId,
      previousState,
      newState,
      reason,
      timestamp: draft.demoClockIso,
    };
    draft.auditLogs.unshift(entry);
  }

  private addNotification(
    draft: KinetiqDatabaseState,
    params: Omit<NotificationItem, 'id' | 'isRead' | 'createdAt'>,
  ) {
    draft.notifications.unshift({
      ...params,
      id: uid('noti'),
      isRead: false,
      createdAt: draft.demoClockIso,
    });
  }

  private findMemberAccountId(draft: KinetiqDatabaseState, memberId: string): string {
    return draft.accounts.find((a) => a.memberId === memberId)?.id ?? memberId;
  }

  // =========================================================================
  // 1. IDENTITY & PEOPLE SERVICE
  // =========================================================================

  authenticate(email: string, password: string): UserAccount {
    const normalized = email.trim().toLowerCase();
    const acc = this.state.accounts.find((a) => a.email.toLowerCase() === normalized);
    if (!acc || acc.passwordDemo !== password) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Email hoặc mật khẩu demo không chính xác.',
        overrideEn: 'Invalid demo email or password.',
      });
    }
    if (acc.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('PERMISSION_DENIED');
    }
    return acc;
  }

  registerMemberAccount(input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
  }): { account: UserAccount; member: Member } {
    const draft = cloneState(this.state);
    const emailNorm = input.email.trim().toLowerCase();
    const phoneNorm = input.phone.trim();

    if (
      draft.accounts.some((a) => a.email.toLowerCase() === emailNorm) ||
      draft.members.some((m) => m.email.toLowerCase() === emailNorm || m.phone === phoneNorm)
    ) {
      throw new KinetiqBusinessError('DUPLICATE_CONTACT');
    }

    const memberIndex = draft.members.length + 1;
    const memberId = uid('mem');
    const memberCode = `KNTQ-${String(memberIndex).padStart(4, '0')}`;
    const member: Member = {
      id: memberId,
      memberCode,
      fullName: input.fullName.trim(),
      phone: phoneNorm,
      email: emailNorm,
      gender: 'OTHER',
      dateOfBirth: '1996-01-01',
      address: 'TP. Hồ Chí Minh',
      status: 'ACTIVE',
      joinedAt: draft.demoClockIso,
      qrToken: `QR-${memberCode}`,
      emergencyContact: phoneNorm,
      preferredDisciplineIds: ['disc_gym'],
      notes: [],
      version: 1,
    };
    const account: UserAccount = {
      id: uid('acc'),
      email: emailNorm,
      passwordDemo: input.password,
      role: 'MEMBER',
      displayName: member.fullName,
      memberId,
      status: 'ACTIVE',
    };

    draft.members.unshift(member);
    draft.accounts.push(account);
    this.addAudit(draft, account, 'MEMBER_SELF_REGISTERED', 'Member', memberId, undefined, 'ACTIVE');
    this.commit(draft);
    return { account, member };
  }

  submitTrialLead(input: {
    fullName: string;
    phone: string;
    email: string;
    interestedDisciplineId: string;
    preferredTimeSlot: string;
    message?: string;
    consentAccepted: boolean;
    source?: Lead['source'];
  }): Lead {
    if (!input.consentAccepted) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Vui lòng đồng ý chính sách bảo mật thông tin.',
        overrideEn: 'Please accept the privacy consent checkbox.',
      });
    }
    const draft = cloneState(this.state);
    const emailNorm = input.email.trim().toLowerCase();
    const phoneNorm = input.phone.trim();

    const dupLead = draft.leads.find(
      (l) =>
        (l.email.toLowerCase() === emailNorm || l.phone === phoneNorm) &&
        l.status !== 'CLOSED' &&
        l.status !== 'CANCELLED',
    );
    if (dupLead) {
      throw new KinetiqBusinessError('DUPLICATE_CONTACT');
    }

    const lead: Lead = {
      id: uid('lead'),
      fullName: input.fullName.trim(),
      phone: phoneNorm,
      email: emailNorm,
      interestedDisciplineId: input.interestedDisciplineId,
      preferredTimeSlot: input.preferredTimeSlot,
      message: input.message?.trim(),
      consentAccepted: true,
      status: 'NEW',
      source: input.source ?? 'WEBSITE_TRIAL',
      assignedStaffId: 'stf_02',
      createdAt: draft.demoClockIso,
      updatedAt: draft.demoClockIso,
      activities: [
        {
          id: uid('lact'),
          actorId: 'PUBLIC',
          note: 'Đăng ký tập thử từ website KINETIQ.',
          toStatus: 'NEW',
          createdAt: draft.demoClockIso,
        },
      ],
    };

    draft.leads.unshift(lead);
    this.addNotification(draft, {
      recipientActorId: 'acc_reception',
      category: 'SYSTEM',
      titleVi: 'Yêu cầu tập thử mới',
      titleEn: 'New Trial Registration',
      bodyVi: `${lead.fullName} (${lead.phone}) đăng ký trải nghiệm.`,
      bodyEn: `${lead.fullName} (${lead.phone}) submitted a trial request.`,
      linkTo: '/reception/leads',
    });
    this.addAudit(draft, null, 'LEAD_CREATED', 'Lead', lead.id, undefined, 'NEW');
    this.commit(draft);
    return lead;
  }

  updateLeadStatus(
    actor: UserAccount | null,
    leadId: string,
    nextStatus: LeadStatus,
    note: string,
    trialSessionId?: string,
  ): Lead {
    const auth = assertCapability(actor, 'MANAGE_LEADS');
    const draft = cloneState(this.state);
    const lead = draft.leads.find((l) => l.id === leadId);
    if (!lead) throw new KinetiqBusinessError('NOT_FOUND');

    const prev = lead.status;
    lead.status = nextStatus;
    lead.updatedAt = draft.demoClockIso;
    if (trialSessionId) lead.trialSessionId = trialSessionId;
    lead.activities.unshift({
      id: uid('lact'),
      actorId: auth.id,
      note: note.trim() || `Chuyển trạng thái sang ${nextStatus}`,
      fromStatus: prev,
      toStatus: nextStatus,
      createdAt: draft.demoClockIso,
    });

    this.addAudit(draft, auth, 'LEAD_STATUS_UPDATED', 'Lead', lead.id, prev, nextStatus, note);
    this.commit(draft);
    return lead;
  }

  convertLeadToMember(
    actor: UserAccount | null,
    leadId: string,
    options?: { linkExistingMemberId?: string },
  ): { lead: Lead; member: Member; linkedExisting: boolean } {
    const auth = assertCapability(actor, 'MANAGE_LEADS');
    const draft = cloneState(this.state);
    const lead = draft.leads.find((l) => l.id === leadId);
    if (!lead) throw new KinetiqBusinessError('NOT_FOUND');

    const existingMatch = draft.members.find(
      (m) => m.phone === lead.phone || m.email.toLowerCase() === lead.email.toLowerCase(),
    );

    if (existingMatch && !options?.linkExistingMemberId) {
      throw new KinetiqBusinessError('DUPLICATE_CONTACT', undefined, {
        overrideVi: `Phát hiện hội viên trùng thông tin (${existingMatch.memberCode} - ${existingMatch.fullName}). Vui lòng chọn liên kết hồ sơ hiện có.`,
        overrideEn: `Existing member match found (${existingMatch.memberCode} - ${existingMatch.fullName}). Link to existing profile instead of creating duplicate.`,
        existingMemberId: existingMatch.id,
      });
    }

    let member: Member;
    let linkedExisting = false;

    if (options?.linkExistingMemberId) {
      const target = draft.members.find((m) => m.id === options.linkExistingMemberId);
      if (!target) throw new KinetiqBusinessError('NOT_FOUND');
      member = target;
      linkedExisting = true;
    } else {
      const memberCode = `KNTQ-${String(draft.members.length + 1).padStart(4, '0')}`;
      member = {
        id: uid('mem'),
        memberCode,
        fullName: lead.fullName,
        phone: lead.phone,
        email: lead.email,
        gender: 'OTHER',
        dateOfBirth: '1995-05-15',
        address: 'TP. Hồ Chí Minh',
        status: 'ACTIVE',
        joinedAt: draft.demoClockIso,
        qrToken: `QR-${memberCode}`,
        emergencyContact: lead.phone,
        preferredDisciplineIds: [lead.interestedDisciplineId],
        leadOriginId: lead.id,
        notes: [
          {
            id: uid('note'),
            authorStaffId: auth.staffId ?? auth.id,
            content: `Chuyển đổi từ Lead #${lead.id} (${lead.source}).`,
            createdAt: draft.demoClockIso,
          },
        ],
        version: 1,
      };
      draft.members.unshift(member);
      draft.accounts.push({
        id: uid('acc'),
        email: member.email,
        passwordDemo: 'KinetiqDemo#2026',
        role: 'MEMBER',
        displayName: member.fullName,
        memberId: member.id,
        status: 'ACTIVE',
      });
    }

    const prevStatus = lead.status;
    lead.status = 'CONVERTED';
    lead.convertedMemberId = member.id;
    lead.updatedAt = draft.demoClockIso;
    lead.activities.unshift({
      id: uid('lact'),
      actorId: auth.id,
      note: linkedExisting
        ? `Liên kết vào hội viên hiện có ${member.memberCode}.`
        : `Chuyển đổi thành hội viên mới ${member.memberCode}.`,
      fromStatus: prevStatus,
      toStatus: 'CONVERTED',
      createdAt: draft.demoClockIso,
    });

    this.addAudit(draft, auth, 'LEAD_CONVERTED', 'Lead', lead.id, prevStatus, 'CONVERTED', member.memberCode);
    this.commit(draft);
    return { lead, member, linkedExisting };
  }

  getMemberOverview(actor: UserAccount | null, memberId: string) {
    assertMemberReadScope(actor, memberId);
    const member = this.state.members.find((m) => m.id === memberId);
    if (!member) throw new KinetiqBusinessError('NOT_FOUND');
    if (member.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Tài khoản hội viên đang bị khóa hoặc tạm ngưng, không thể check-in.',
        overrideEn: 'Member account is suspended or inactive and cannot check in.',
      });
    }

    const memberships = this.state.memberships.filter((ms) => ms.memberId === memberId);
    const buckets = this.state.creditBuckets.filter((b) => b.memberId === memberId);
    const bookings = this.state.bookings.filter((b) => b.memberId === memberId);
    const waitlist = this.state.waitlistEntries.filter((w) => w.memberId === memberId);
    const invoices = this.state.invoices.filter((i) => i.memberId === memberId);
    const payments = this.state.payments.filter((p) => p.memberId === memberId);
    const visits = this.state.visits.filter((v) => v.memberId === memberId);
    const transactions = this.state.entitlementTransactions.filter((t) => t.memberId === memberId);

    return { member, memberships, buckets, bookings, waitlist, invoices, payments, visits, transactions };
  }

  createMember(
    actor: UserAccount | null,
    input: {
      fullName: string;
      phone: string;
      email: string;
      gender: Member['gender'];
      dateOfBirth: string;
      address: string;
      preferredDisciplineIds: string[];
    },
  ): Member {
    const auth = assertCapability(actor, 'MANAGE_MEMBERS');
    const draft = cloneState(this.state);
    const emailNorm = input.email.trim().toLowerCase();
    const phoneNorm = input.phone.trim();
    if (draft.members.some((m) => m.phone === phoneNorm || m.email.toLowerCase() === emailNorm)) {
      throw new KinetiqBusinessError('DUPLICATE_CONTACT');
    }
    const memberCode = `KNTQ-${String(draft.members.length + 1).padStart(4, '0')}`;
    const member: Member = {
      id: uid('mem'),
      memberCode,
      fullName: input.fullName.trim(),
      phone: phoneNorm,
      email: emailNorm,
      gender: input.gender,
      dateOfBirth: input.dateOfBirth,
      address: input.address,
      status: 'ACTIVE',
      joinedAt: draft.demoClockIso,
      qrToken: `QR-${memberCode}`,
      emergencyContact: phoneNorm,
      preferredDisciplineIds: input.preferredDisciplineIds,
      notes: [],
      version: 1,
    };
    draft.members.unshift(member);
    draft.accounts.push({
      id: uid('acc'),
      email: emailNorm,
      passwordDemo: 'KinetiqDemo#2026',
      role: 'MEMBER',
      displayName: member.fullName,
      memberId: member.id,
      status: 'ACTIVE',
    });
    this.addAudit(draft, auth, 'MEMBER_CREATED', 'Member', member.id, undefined, 'ACTIVE');
    this.commit(draft);
    return member;
  }

  updateMemberProfile(
    actor: UserAccount | null,
    memberId: string,
    patch: Partial<Pick<Member, 'fullName' | 'phone' | 'address' | 'status' | 'emergencyContact'>>,
  ): Member {
    if (actor?.role === 'MEMBER') {
      assertMemberReadScope(actor, memberId);
      if (patch.status) throw new KinetiqBusinessError('PERMISSION_DENIED');
    } else {
      assertCapability(actor, 'MANAGE_MEMBERS');
    }
    const draft = cloneState(this.state);
    const member = draft.members.find((m) => m.id === memberId);
    if (!member) throw new KinetiqBusinessError('NOT_FOUND');
    if (member.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Tài khoản hội viên đang bị khóa hoặc tạm ngưng, không thể check-in.',
        overrideEn: 'Member account is suspended or inactive and cannot check in.',
      });
    }

    const prevStatus = member.status;
    Object.assign(member, patch);
    member.version += 1;
    if (patch.status && patch.status !== prevStatus) {
      this.addAudit(draft, actor, 'MEMBER_STATUS_CHANGED', 'Member', memberId, prevStatus, patch.status);
    }
    this.commit(draft);
    return member;
  }

  addMemberNote(actor: UserAccount | null, memberId: string, content: string): Member {
    const auth = assertCapability(actor, 'MANAGE_MEMBERS');
    const draft = cloneState(this.state);
    const member = draft.members.find((m) => m.id === memberId);
    if (!member) throw new KinetiqBusinessError('NOT_FOUND');
    if (member.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Tài khoản hội viên đang bị khóa hoặc tạm ngưng, không thể check-in.',
        overrideEn: 'Member account is suspended or inactive and cannot check in.',
      });
    }
    member.notes.unshift({
      id: uid('note'),
      authorStaffId: auth.staffId ?? auth.id,
      content: content.trim(),
      createdAt: draft.demoClockIso,
    });
    this.commit(draft);
    return member;
  }

  updateAccountRole(actor: UserAccount | null, accountId: string, newRole: Role): UserAccount {
    const auth = assertCapability(actor, 'MANAGE_SYSTEM');
    const draft = cloneState(this.state);
    const acc = draft.accounts.find((a) => a.id === accountId);
    if (!acc) throw new KinetiqBusinessError('NOT_FOUND');
    const prev = acc.role;
    acc.role = newRole;
    this.addAudit(draft, auth, 'ACCOUNT_ROLE_UPDATED', 'UserAccount', acc.id, prev, newRole);
    this.commit(draft);
    return acc;
  }

  // =========================================================================
  // 2. MEMBERSHIP & ENTITLEMENT SERVICE
  // =========================================================================

  publishNewPlanVersion(
    actor: UserAccount | null,
    planId: string,
    input: {
      priceVnd: number;
      durationDays: number;
      entitlements: PlanEntitlement[];
      changeNote: string;
    },
  ): PlanVersion {
    const auth = assertCapability(actor, 'EDIT_PLANS');
    const draft = cloneState(this.state);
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
      policy: prevCurrent?.policy ?? {
        id: 'pol_v1',
        cancellationDeadlineHours: 4,
        lateCancelForfeitsCredit: true,
        noShowForfeitsCredit: true,
        waitlistOfferDurationMinutes: 30,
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

    // Existing purchased memberships intentionally keep their original planVersionId & CreditBuckets!
    this.addAudit(
      draft,
      auth,
      'PLAN_VERSION_PUBLISHED',
      'MembershipPlan',
      plan.id,
      prevCurrent ? `v${prevCurrent.versionNumber}` : undefined,
      `v${newVersion.versionNumber}`,
      input.changeNote,
    );
    this.commit(draft);
    return newVersion;
  }

  purchaseMembership(
    actor: UserAccount | null,
    input: {
      memberId: string;
      planId: string;
      paymentMethod: PaymentMethod;
      startsAt?: string;
      idempotencyKey?: string;
    },
  ): { membership: Membership; invoice: Invoice; payment: PaymentTransaction } {
    if (actor?.role === 'MEMBER') {
      assertMemberReadScope(actor, input.memberId);
    } else {
      assertCapability(actor, 'SELL_MEMBERSHIP');
    }

    if (input.idempotencyKey) {
      const existingPay = this.state.payments.find((p) => p.idempotencyKey === input.idempotencyKey);
      if (existingPay) {
        const existingOrder = this.state.orders.find((o) => o.id === existingPay.orderId);
        if (
          existingOrder &&
          (existingOrder.memberId !== input.memberId || existingOrder.planId !== input.planId)
        ) {
          throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
            overrideVi: 'Idempotency key đã được sử dụng cho giao dịch khác.',
            overrideEn: 'Idempotency key conflict with a different purchase payload.',
          });
        }
        const existingMs = this.state.memberships.find((m) => m.orderId === existingOrder?.id);
        const existingInv = this.state.invoices.find((i) => i.id === existingPay.invoiceId);
        if (existingMs && existingInv) {
          return { membership: existingMs, invoice: existingInv, payment: existingPay };
        }
      }
      if (this.processedIdempotencyKeys.has(input.idempotencyKey)) {
        const existingOrderId = this.processedIdempotencyKeys.get(input.idempotencyKey);
        const existingOrder = this.state.orders.find((o) => o.id === existingOrderId);
        const existingMs = this.state.memberships.find((m) => m.orderId === existingOrder?.id);
        const existingInv = this.state.invoices.find((i) => i.orderId === existingOrder?.id);
        const existingPay = this.state.payments.find((p) => p.orderId === existingOrder?.id);
        if (existingMs && existingInv && existingPay) {
          return { membership: existingMs, invoice: existingInv, payment: existingPay };
        }
      }
    }

    const draft = cloneState(this.state);
    const member = draft.members.find((m) => m.id === input.memberId);
    const plan = draft.plans.find((p) => p.id === input.planId);
    if (!member || !plan) throw new KinetiqBusinessError('NOT_FOUND');
    if (member.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Hội viên đang bị khóa hoặc tạm ngưng, không thể đăng ký gói mới.',
        overrideEn: 'Member account is not active and cannot purchase memberships.',
      });
    }

    const pv = plan.versions.find((v) => v.id === plan.currentVersionId) ?? plan.versions[plan.versions.length - 1];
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
      amountVnd: pv.priceVnd,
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
      amountVnd: pv.priceVnd,
      collectedAmountVnd: isPaymentFailed ? 0 : pv.priceVnd,
      refundedAmountVnd: 0,
      status: isPaymentFailed ? 'FAILED' : 'PAID',
      issuedAt: nowIso,
      dueAt: addDaysIso(nowIso, 3),
      descriptionVi: `Mua gói ${plan.nameVi} (v${pv.versionNumber})`,
      descriptionEn: `Purchase ${plan.nameEn} (v${pv.versionNumber})`,
    };
    draft.invoices.unshift(invoice);

    const payment: PaymentTransaction = {
      id: uid('pay'),
      invoiceId: invoice.id,
      orderId: order.id,
      memberId: member.id,
      method: input.paymentMethod,
      amountVnd: pv.priceVnd,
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
      pricePaidSnapshotVnd: pv.priceVnd,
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
      // Failed payment: NO CreditBuckets issued, membership remains PENDING_PAYMENT
      this.addAudit(
        draft,
        actor,
        'MEMBERSHIP_PAYMENT_FAILED',
        'Membership',
        membership.id,
        undefined,
        'PENDING_PAYMENT',
        'Online demo payment failed',
      );
      this.commit(draft);
      throw new KinetiqBusinessError('PAYMENT_FAILED', undefined, {
        membershipId: membership.id,
        invoiceId: invoice.id,
      });
    }

    // Issue immutable CreditBuckets bound to this purchased PlanVersion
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

    if (input.idempotencyKey) {
      this.processedIdempotencyKeys.set(input.idempotencyKey, order.id);
    }

    const memberAccId = this.findMemberAccountId(draft, member.id);
    this.addNotification(draft, {
      recipientActorId: memberAccId,
      category: 'MEMBERSHIP',
      titleVi: `Kích hoạt gói ${plan.nameVi}`,
      titleEn: `${plan.nameEn} Activated`,
      bodyVi: `Gói ${plan.nameVi} (v${pv.versionNumber}) đã được kích hoạt đến ${getVnDateKey(endsAt)}.`,
      bodyEn: `${plan.nameEn} (v${pv.versionNumber}) is active until ${getVnDateKey(endsAt)}.`,
      linkTo: `/member/memberships/${membership.id}`,
    });
    this.addAudit(
      draft,
      actor,
      'MEMBERSHIP_PURCHASED',
      'Membership',
      membership.id,
      undefined,
      membership.status,
      `${plan.code} v${pv.versionNumber}`,
    );
    this.commit(draft);
    return { membership, invoice, payment };
  }

  freezeMembership(
    actor: UserAccount | null,
    membershipId: string,
    reason: string,
  ): { membership: Membership; affectedBookingIds: string[] } {
    const auth = assertCapability(actor, 'FREEZE_MEMBERSHIP');
    const draft = cloneState(this.state);
    const ms = draft.memberships.find((m) => m.id === membershipId);
    if (!ms) throw new KinetiqBusinessError('NOT_FOUND');
    if (ms.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Chỉ có thể bảo lưu gói đang ở trạng thái ACTIVE.',
        overrideEn: 'Only ACTIVE memberships can be frozen.',
      });
    }

    // Identify upcoming confirmed bookings backed by this membership and release them cleanly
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
      this.evaluateWaitlistQueue(draft, bk.sessionId);
    }

    ms.status = 'FROZEN';
    ms.frozenAt = draft.demoClockIso;
    ms.version += 1;

    const freq: FreezeRequest = {
      id: uid('frz'),
      membershipId: ms.id,
      memberId: ms.memberId,
      requestedByActorId: auth.id,
      reason,
      startsAt: draft.demoClockIso,
      affectedBookingIds: affectedIds,
      status: 'ACTIVE_FREEZE',
    };
    draft.freezeRequests.unshift(freq);

    this.addAudit(draft, auth, 'MEMBERSHIP_FROZEN', 'Membership', ms.id, 'ACTIVE', 'FROZEN', reason);
    this.commit(draft);
    return { membership: ms, affectedBookingIds: affectedIds };
  }

  resumeMembership(actor: UserAccount | null, membershipId: string): Membership {
    const auth = assertCapability(actor, 'FREEZE_MEMBERSHIP');
    const draft = cloneState(this.state);
    const ms = draft.memberships.find((m) => m.id === membershipId);
    if (!ms) throw new KinetiqBusinessError('NOT_FOUND');
    if (ms.status !== 'FROZEN' || !ms.frozenAt) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Gói hội viên hiện không ở trạng thái bảo lưu.',
        overrideEn: 'Membership is not currently frozen.',
      });
    }

    const frozenDays = Math.max(
      1,
      Math.ceil((parseMs(draft.demoClockIso) - parseMs(ms.frozenAt)) / 86_400_000),
    );
    ms.endsAt = addDaysIso(ms.endsAt, frozenDays);
    ms.freezeDaysAccumulated += frozenDays;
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

    this.addAudit(
      draft,
      auth,
      'MEMBERSHIP_RESUMED',
      'Membership',
      ms.id,
      'FROZEN',
      'ACTIVE',
      `Extended by ${frozenDays} frozen days`,
    );
    this.commit(draft);
    return ms;
  }

  adjustEntitlementBalance(
    actor: UserAccount | null,
    bucketId: string,
    delta: number,
    reason: string,
  ): CreditBucket {
    const auth = assertCapability(actor, 'ADJUST_CREDITS');
    const draft = cloneState(this.state);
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
    this.addAudit(
      draft,
      auth,
      'CREDITS_ADJUSTED',
      'CreditBucket',
      bucket.id,
      prev,
      String(bucket.availableCredits),
      reason,
    );
    this.commit(draft);
    return bucket;
  }

  // =========================================================================
  // 3. OPERATIONS: SCHEDULING, BOOKINGS, WAITLISTS, CHECK-IN, MAINTENANCE
  // =========================================================================

  createSession(
    actor: UserAccount | null,
    input: {
      serviceId: string;
      areaId: string;
      trainerId: string;
      startTime: string;
      configuredCapacity?: number;
      publishImmediately: boolean;
      titleVi?: string;
      titleEn?: string;
      notes?: string;
    },
  ): ClassSession {
    const auth = assertCapability(actor, 'MANAGE_SCHEDULE');
    const draft = cloneState(this.state);
    const srv = draft.services.find((s) => s.id === input.serviceId);
    if (!srv) throw new KinetiqBusinessError('NOT_FOUND');

    const endTime = addMinutesIso(input.startTime, srv.durationMinutes);
    const conflictCheck = assertNoScheduleConflicts(draft, {
      disciplineId: srv.disciplineId,
      areaId: input.areaId,
      trainerId: input.trainerId,
      startTime: input.startTime,
      endTime,
      cleaningBufferMinutes: srv.cleaningBufferMinutes,
      configuredCapacity: input.configuredCapacity ?? srv.defaultCapacity,
      requiredEquipmentType: srv.requiresEquipmentType,
    });

    const session: ClassSession = {
      id: uid('ses'),
      serviceId: srv.id,
      disciplineId: srv.disciplineId,
      deliveryMode: srv.deliveryMode,
      areaId: input.areaId,
      trainerId: input.trainerId,
      titleVi: input.titleVi?.trim() || srv.nameVi,
      titleEn: input.titleEn?.trim() || srv.nameEn,
      startTime: input.startTime,
      endTime,
      cleaningBufferMinutes: srv.cleaningBufferMinutes,
      configuredCapacity: input.configuredCapacity ?? srv.defaultCapacity,
      allocatedEquipmentIds: conflictCheck.eligibleEquipmentIds,
      status: input.publishImmediately ? 'PUBLISHED' : 'DRAFT',
      isTrialEligible: srv.deliveryMode === 'GROUP_CLASS',
      notes: input.notes,
      version: 1,
    };

    draft.sessions.push(session);
    this.addAudit(draft, auth, 'SESSION_CREATED', 'ClassSession', session.id, undefined, session.status);
    this.commit(draft);
    return session;
  }

  createRecurringSeries(
    actor: UserAccount | null,
    input: {
      serviceId: string;
      areaId: string;
      trainerId: string;
      weekdays: number[];
      startTimeLocal: string;
      effectiveFromDate: string;
      weeksCount: number;
      configuredCapacity?: number;
    },
  ): { series: ScheduleSeries; createdSessions: ClassSession[] } {
    const auth = assertCapability(actor, 'MANAGE_SCHEDULE');
    const draft = cloneState(this.state);
    const srv = draft.services.find((s) => s.id === input.serviceId);
    if (!srv) throw new KinetiqBusinessError('NOT_FOUND');

    const series: ScheduleSeries = {
      id: uid('ser'),
      serviceId: srv.id,
      disciplineId: srv.disciplineId,
      areaId: input.areaId,
      trainerId: input.trainerId,
      weekdays: input.weekdays,
      startTimeLocal: input.startTimeLocal,
      durationMinutes: srv.durationMinutes,
      effectiveFrom: buildVnIso(input.effectiveFromDate, input.startTimeLocal),
      effectiveUntil: addDaysIso(buildVnIso(input.effectiveFromDate, input.startTimeLocal), input.weeksCount * 7),
      configuredCapacity: input.configuredCapacity ?? srv.defaultCapacity,
      status: 'ACTIVE',
    };

    const createdSessions: ClassSession[] = [];
    const totalDays = input.weeksCount * 7;

    for (let d = 0; d < totalDays; d++) {
      const candidateIso = addDaysIso(buildVnIso(input.effectiveFromDate, input.startTimeLocal), d);
      if (!input.weekdays.includes(getVnDayOfWeek(candidateIso))) continue;
      const endTime = addMinutesIso(candidateIso, srv.durationMinutes);
      const conflict = checkScheduleConflicts(draft, {
        disciplineId: srv.disciplineId,
        areaId: input.areaId,
        trainerId: input.trainerId,
        startTime: candidateIso,
        endTime,
        cleaningBufferMinutes: srv.cleaningBufferMinutes,
        configuredCapacity: series.configuredCapacity,
        requiredEquipmentType: srv.requiresEquipmentType,
      });
      if (conflict.hasConflict) {
        throw new KinetiqBusinessError(conflict.conflicts[0].code, conflict.conflicts[0].messageVi, {
          overrideVi: `Xung đột lịch định kỳ ngày ${getVnDateKey(candidateIso)}: ${conflict.conflicts[0].messageVi}`,
          overrideEn: `Recurring conflict on ${getVnDateKey(candidateIso)}: ${conflict.conflicts[0].messageEn}`,
        });
      }
      const ses: ClassSession = {
        id: uid('ses'),
        seriesId: series.id,
        serviceId: srv.id,
        disciplineId: srv.disciplineId,
        deliveryMode: srv.deliveryMode,
        areaId: input.areaId,
        trainerId: input.trainerId,
        titleVi: srv.nameVi,
        titleEn: srv.nameEn,
        startTime: candidateIso,
        endTime,
        cleaningBufferMinutes: srv.cleaningBufferMinutes,
        configuredCapacity: series.configuredCapacity,
        allocatedEquipmentIds: conflict.eligibleEquipmentIds,
        status: 'PUBLISHED',
        isTrialEligible: true,
        version: 1,
      };
      draft.sessions.push(ses);
      createdSessions.push(ses);
    }

    draft.scheduleSeries.push(series);
    this.addAudit(
      draft,
      auth,
      'RECURRING_SERIES_CREATED',
      'ScheduleSeries',
      series.id,
      undefined,
      `${createdSessions.length} sessions`,
    );
    this.commit(draft);
    return { series, createdSessions };
  }

  updateSessionWithScope(
    actor: UserAccount | null,
    sessionId: string,
    patch: {
      trainerId?: string;
      areaId?: string;
      startTime?: string;
      applyToFutureInSeries?: boolean;
      confirmAffectedMembers?: boolean;
    },
  ): ClassSession {
    const auth = assertCapability(actor, 'MANAGE_SCHEDULE');
    const draft = cloneState(this.state);
    const session = draft.sessions.find((s) => s.id === sessionId);
    if (!session) throw new KinetiqBusinessError('NOT_FOUND');

    const srv = draft.services.find((s) => s.id === session.serviceId)!;
    const targets =
      patch.applyToFutureInSeries && session.seriesId
        ? draft.sessions.filter(
            (s) =>
              s.seriesId === session.seriesId &&
              parseMs(s.startTime) >= parseMs(session.startTime) &&
              s.status !== 'CANCELLED',
          )
        : [session];

    for (const tgt of targets) {
      const nextTrainerId = patch.trainerId ?? tgt.trainerId;
      const nextAreaId = patch.areaId ?? tgt.areaId;
      const nextStart = tgt.id === session.id && patch.startTime ? patch.startTime : tgt.startTime;
      const nextEnd = addMinutesIso(nextStart, srv.durationMinutes);

      assertNoScheduleConflicts(draft, {
        excludeSessionId: tgt.id,
        disciplineId: tgt.disciplineId,
        areaId: nextAreaId,
        trainerId: nextTrainerId,
        startTime: nextStart,
        endTime: nextEnd,
        cleaningBufferMinutes: tgt.cleaningBufferMinutes,
        configuredCapacity: tgt.configuredCapacity,
        requiredEquipmentType: srv.requiresEquipmentType,
      });

      const activeBookings = draft.bookings.filter(
        (b) => b.sessionId === tgt.id && b.status === 'CONFIRMED',
      );
      if (activeBookings.length > 0 && !patch.confirmAffectedMembers) {
        throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
          overrideVi: `Lớp có ${activeBookings.length} học viên đã đặt chỗ. Vui lòng xác nhận thông báo cho học viên trước khi cập nhật.`,
          overrideEn: `Session has ${activeBookings.length} confirmed bookings. Explicit confirmation required.`,
        });
      }

      const prevTrainer = tgt.trainerId;
      tgt.trainerId = nextTrainerId;
      tgt.areaId = nextAreaId;
      tgt.startTime = nextStart;
      tgt.endTime = nextEnd;
      tgt.version += 1;

      if (prevTrainer !== nextTrainerId) {
        for (const bk of activeBookings) {
          this.addNotification(draft, {
            recipientActorId: this.findMemberAccountId(draft, bk.memberId),
            category: 'SCHEDULE',
            titleVi: 'Thay đổi huấn luyện viên lớp học',
            titleEn: 'Trainer Substitution Notice',
            bodyVi: `Lớp ${tgt.titleVi} có sự điều chỉnh huấn luyện viên phụ trách.`,
            bodyEn: `Trainer assignment updated for ${tgt.titleEn}.`,
            linkTo: '/member/bookings',
          });
        }
      }
    }

    this.addAudit(draft, auth, 'SESSION_UPDATED', 'ClassSession', session.id);
    this.commit(draft);
    return session;
  }

  cancelSessionByCenter(actor: UserAccount | null, sessionId: string, reason: string): ClassSession {
    const auth = assertCapability(actor, 'MANAGE_SCHEDULE');
    const draft = cloneState(this.state);
    const session = draft.sessions.find((s) => s.id === sessionId);
    if (!session) throw new KinetiqBusinessError('NOT_FOUND');

    const prevStatus = session.status;
    session.status = 'CANCELLED';
    session.notes = reason;
    session.version += 1;

    const affected = draft.bookings.filter(
      (b) => b.sessionId === session.id && b.status === 'CONFIRMED',
    );
    for (const bk of affected) {
      bk.status = 'CANCELLED_BY_CENTER';
      bk.cancelledAt = draft.demoClockIso;
      bk.cancellationReason = reason;
      const bucket = draft.creditBuckets.find((b) => b.id === bk.bucketId);
      const res = draft.creditReservations.find((r) => r.id === bk.creditReservationId);
      if (bucket) {
        releaseReservedCredit({
          bucket,
          reservation: res,
          bookingId: bk.id,
          actorId: auth.id,
          reason: `Center cancelled session: ${reason}`,
          nowIso: draft.demoClockIso,
          transactions: draft.entitlementTransactions,
        });
      }
      this.addNotification(draft, {
        recipientActorId: this.findMemberAccountId(draft, bk.memberId),
        category: 'SCHEDULE',
        titleVi: 'Thông báo hủy lớp từ trung tâm',
        titleEn: 'Session Cancelled by Center',
        bodyVi: `Lớp ${session.titleVi} đã bị hủy (${reason}). Lượt tập của bạn đã được hoàn lại đầy đủ.`,
        bodyEn: `${session.titleEn} was cancelled (${reason}). Your credit has been restored.`,
        linkTo: '/member/bookings',
      });
    }

    // Cancel waitlist entries & active offers
    draft.waitlistEntries
      .filter((w) => w.sessionId === session.id && (w.status === 'WAITING' || w.status === 'OFFERED'))
      .forEach((w) => {
        w.status = 'CANCELLED';
      });
    draft.waitlistOffers
      .filter((o) => o.sessionId === session.id && o.status === 'PENDING')
      .forEach((o) => {
        o.status = 'CANCELLED';
      });
    draft.bookingHolds
      .filter((h) => h.sessionId === session.id && h.status === 'ACTIVE')
      .forEach((h) => {
        h.status = 'RELEASED';
      });

    this.addAudit(draft, auth, 'SESSION_CANCELLED_BY_CENTER', 'ClassSession', session.id, prevStatus, 'CANCELLED', reason);
    this.commit(draft);
    return session;
  }

  checkBookingEligibility(
    actor: UserAccount | null,
    memberId: string,
    sessionId: string,
    preferredMembershipId?: string,
  ) {
    assertMemberReadScope(actor, memberId);
    return evaluateBookingEligibility(this.state, memberId, sessionId, preferredMembershipId);
  }

  createBooking(
    actor: UserAccount | null,
    input: {
      memberId: string;
      sessionId: string;
      preferredMembershipId?: string;
      idempotencyKey?: string;
    },
  ): Booking {
    if (actor?.role === 'MEMBER') {
      assertMemberReadScope(actor, input.memberId);
    } else {
      assertCapability(actor, 'BOOK_FOR_MEMBER');
    }

    if (input.idempotencyKey) {
      const existingBk = this.state.bookings.find((b) => b.idempotencyKey === input.idempotencyKey);
      if (existingBk) {
        if (existingBk.memberId !== input.memberId || existingBk.sessionId !== input.sessionId) {
          throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
            overrideVi: 'Idempotency key đã được sử dụng cho đặt chỗ khác.',
            overrideEn: 'Idempotency key conflict with a different booking payload.',
          });
        }
        return existingBk;
      }
    }

    const draft = cloneState(this.state);
    const evalResult = evaluateBookingEligibility(
      draft,
      input.memberId,
      input.sessionId,
      input.preferredMembershipId,
    );

    if (!evalResult.eligible || !evalResult.selectedMembership || !evalResult.selectedBucket) {
      const first = evalResult.reasons[0];
      throw new KinetiqBusinessError(first?.code ?? 'VALIDATION_ERROR', first?.messageVi, {
        overrideVi: first?.messageVi,
        overrideEn: first?.messageEn,
        allReasons: evalResult.reasons,
      });
    }

    const session = draft.sessions.find((s) => s.id === input.sessionId)!;

    // Pick operational equipment unit if session requires equipment
    let allocatedEquipmentId: string | undefined;
    const srv = draft.services.find((s) => s.id === session.serviceId);
    const disc = draft.disciplines.find((d) => d.id === session.disciplineId);
    const reqEqType = srv?.requiresEquipmentType ?? disc?.requiresSpecificEquipmentType;

    if (reqEqType) {
      const operationalList = getOperationalEquipmentForSession(draft, session);
      const alreadyUsedEqIds = new Set(
        draft.bookings
          .filter(
            (b) =>
              b.sessionId === session.id &&
              (b.status === 'CONFIRMED' || b.status === 'ATTENDED') &&
              b.allocatedEquipmentId,
          )
          .map((b) => b.allocatedEquipmentId!),
      );
      const freeEq = operationalList.find((e) => !alreadyUsedEqIds.has(e.id));
      if (!freeEq) {
        throw new KinetiqBusinessError('SESSION_FULL');
      }
      allocatedEquipmentId = freeEq.id;
    }

    const bookingId = uid('bkg');
    const reservation = reserveEntitlementCredit({
      bucket: evalResult.selectedBucket,
      bookingId,
      actorId: actor?.id ?? input.memberId,
      nowIso: draft.demoClockIso,
      reservations: draft.creditReservations,
      transactions: draft.entitlementTransactions,
    });

    // If booking converted an active waitlist offer, close offer & hold
    if (evalResult.activeOfferId) {
      const offer = draft.waitlistOffers.find((o) => o.id === evalResult.activeOfferId);
      if (offer) {
        offer.status = 'ACCEPTED';
        const wl = draft.waitlistEntries.find((w) => w.id === offer.waitlistEntryId);
        if (wl) wl.status = 'ACCEPTED';
        const hold = draft.bookingHolds.find((h) => h.id === offer.holdId);
        if (hold) hold.status = 'CONVERTED';
      }
    }

    const booking: Booking = {
      id: bookingId,
      memberId: input.memberId,
      sessionId: session.id,
      membershipId: evalResult.selectedMembership.id,
      bucketId: evalResult.selectedBucket.id,
      creditReservationId: reservation?.id,
      allocatedEquipmentId,
      status: 'CONFIRMED',
      bookedByActorId: actor?.id ?? input.memberId,
      bookedAt: draft.demoClockIso,
      attendanceStatus: 'PENDING',
      idempotencyKey: input.idempotencyKey,
      version: 1,
    };

    draft.bookings.unshift(booking);
    this.addNotification(draft, {
      recipientActorId: this.findMemberAccountId(draft, input.memberId),
      category: 'BOOKING',
      titleVi: `Đặt chỗ thành công: ${session.titleVi}`,
      titleEn: `Booking Confirmed: ${session.titleEn}`,
      bodyVi: `Đã giữ chỗ${allocatedEquipmentId ? ` (${allocatedEquipmentId.toUpperCase()})` : ''} cho lớp ${session.titleVi}.`,
      bodyEn: `Spot confirmed for ${session.titleEn}.`,
      linkTo: '/member/bookings',
    });
    this.addAudit(draft, actor, 'BOOKING_CREATED', 'Booking', booking.id, undefined, 'CONFIRMED', session.id);
    this.commit(draft);
    return booking;
  }

  bookPersonalTrainingAppointment(
    actor: UserAccount | null,
    input: {
      memberId: string;
      serviceId: string;
      trainerId: string;
      startTime: string;
      idempotencyKey?: string;
    },
  ): { session: ClassSession; booking: Booking } {
    if (actor?.role === 'MEMBER') {
      assertMemberReadScope(actor, input.memberId);
    } else {
      assertCapability(actor, 'BOOK_FOR_MEMBER');
    }

    if (input.idempotencyKey) {
      const existingBk = this.state.bookings.find((b) => b.idempotencyKey === input.idempotencyKey);
      if (existingBk) {
        const existingSes = this.state.sessions.find((s) => s.id === existingBk.sessionId);
        if (
          existingBk.memberId !== input.memberId ||
          !existingSes ||
          existingSes.serviceId !== input.serviceId ||
          existingSes.trainerId !== input.trainerId ||
          existingSes.startTime !== input.startTime
        ) {
          throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
            overrideVi: 'Idempotency key đã được sử dụng cho lịch hẹn PT khác.',
            overrideEn: 'Idempotency key conflict with a different PT appointment payload.',
          });
        }
        return { session: existingSes, booking: existingBk };
      }
    }

    // Create a temporary session via conflict engine + atomic booking check
    const draft = cloneState(this.state);
    const srv = draft.services.find((s) => s.id === input.serviceId && s.deliveryMode === 'APPOINTMENT');
    const member = draft.members.find((m) => m.id === input.memberId);
    const trainer = draft.trainers.find((t) => t.id === input.trainerId);
    if (!srv || !member || !trainer) throw new KinetiqBusinessError('NOT_FOUND');

    const areaId = srv.requiresEquipmentType === 'PILATES_REFORMER' ? 'area_pilates' : 'area_pt';
    const endTime = addMinutesIso(input.startTime, srv.durationMinutes);
    const conflict = assertNoScheduleConflicts(draft, {
      disciplineId: srv.disciplineId,
      areaId,
      trainerId: trainer.id,
      startTime: input.startTime,
      endTime,
      cleaningBufferMinutes: srv.cleaningBufferMinutes,
      configuredCapacity: 1,
      requiredEquipmentType: srv.requiresEquipmentType,
    });

    const session: ClassSession = {
      id: uid('ses_pt'),
      serviceId: srv.id,
      disciplineId: srv.disciplineId,
      deliveryMode: 'APPOINTMENT',
      areaId,
      trainerId: trainer.id,
      titleVi: `${srv.nameVi}: ${member.fullName} × ${trainer.fullName}`,
      titleEn: `${srv.nameEn}: ${member.fullName} × ${trainer.fullName}`,
      startTime: input.startTime,
      endTime,
      cleaningBufferMinutes: srv.cleaningBufferMinutes,
      configuredCapacity: 1,
      allocatedEquipmentIds: conflict.eligibleEquipmentIds,
      status: 'PUBLISHED',
      isTrialEligible: false,
      version: 1,
    };
    draft.sessions.push(session);

    // Evaluate eligibility against the newly staged session before committing
    const evalResult = evaluateBookingEligibility(draft, input.memberId, session.id);
    if (!evalResult.eligible || !evalResult.selectedMembership || !evalResult.selectedBucket) {
      const first = evalResult.reasons[0];
      throw new KinetiqBusinessError(first?.code ?? 'VALIDATION_ERROR', first?.messageVi, {
        overrideVi: first?.messageVi,
        overrideEn: first?.messageEn,
      });
    }

    const bookingId = uid('bkg');
    const reservation = reserveEntitlementCredit({
      bucket: evalResult.selectedBucket,
      bookingId,
      actorId: actor?.id ?? input.memberId,
      nowIso: draft.demoClockIso,
      reservations: draft.creditReservations,
      transactions: draft.entitlementTransactions,
    });

    const booking: Booking = {
      id: bookingId,
      memberId: input.memberId,
      sessionId: session.id,
      membershipId: evalResult.selectedMembership.id,
      bucketId: evalResult.selectedBucket.id,
      creditReservationId: reservation?.id,
      allocatedEquipmentId: conflict.eligibleEquipmentIds[0],
      status: 'CONFIRMED',
      bookedByActorId: actor?.id ?? input.memberId,
      bookedAt: draft.demoClockIso,
      attendanceStatus: 'PENDING',
      idempotencyKey: input.idempotencyKey,
      version: 1,
    };
    draft.bookings.unshift(booking);
    this.addAudit(draft, actor, 'PT_APPOINTMENT_BOOKED', 'Booking', booking.id, undefined, 'CONFIRMED');
    this.commit(draft);
    return { session, booking };
  }

  cancelBooking(
    actor: UserAccount | null,
    bookingId: string,
    reason?: string,
  ): { booking: Booking; policyApplied: 'TIMELY_RESTORED' | 'LATE_FORFEITED'; offerCreated?: WaitlistOffer } {
    const draft = cloneState(this.state);
    const booking = draft.bookings.find((b) => b.id === bookingId);
    if (!booking) throw new KinetiqBusinessError('NOT_FOUND');

    if (actor?.role === 'MEMBER') {
      assertMemberReadScope(actor, booking.memberId);
    } else {
      assertCapability(actor, 'BOOK_FOR_MEMBER');
    }

    if (booking.status !== 'CONFIRMED') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Chỉ có thể hủy đặt chỗ đang ở trạng thái CONFIRMED.',
        overrideEn: 'Only CONFIRMED bookings can be cancelled.',
      });
    }

    const session = draft.sessions.find((s) => s.id === booking.sessionId)!;
    const ms = draft.memberships.find((m) => m.id === booking.membershipId);
    const deadlineHours = ms?.policySnapshot.cancellationDeadlineHours ?? draft.settings.cancellationDeadlineHours;
    const cutoffIso = addHoursIso(session.startTime, -deadlineHours);
    const isTimely = parseMs(draft.demoClockIso) <= parseMs(cutoffIso);

    const bucket = draft.creditBuckets.find((b) => b.id === booking.bucketId);
    const res = draft.creditReservations.find((r) => r.id === booking.creditReservationId);

    if (isTimely) {
      booking.status = 'CANCELLED_TIMELY';
      if (bucket) {
        releaseReservedCredit({
          bucket,
          reservation: res,
          bookingId: booking.id,
          actorId: actor?.id ?? booking.memberId,
          reason: reason ?? 'Timely cancellation before cutoff',
          nowIso: draft.demoClockIso,
          transactions: draft.entitlementTransactions,
        });
      }
    } else {
      booking.status = 'CANCELLED_LATE';
      if (bucket && (ms?.policySnapshot.lateCancelForfeitsCredit ?? true)) {
        forfeitReservedCredit({
          bucket,
          reservation: res,
          bookingId: booking.id,
          actorId: actor?.id ?? booking.memberId,
          reason: reason ?? `Late cancellation within ${deadlineHours}h window`,
          nowIso: draft.demoClockIso,
          transactions: draft.entitlementTransactions,
        });
      } else if (bucket) {
        releaseReservedCredit({
          bucket,
          reservation: res,
          bookingId: booking.id,
          actorId: actor?.id ?? booking.memberId,
          reason: reason ?? 'Late cancellation policy allowed restore',
          nowIso: draft.demoClockIso,
          transactions: draft.entitlementTransactions,
        });
      }
    }

    booking.cancelledAt = draft.demoClockIso;
    booking.cancellationReason = reason;
    booking.version += 1;

    const offerCreated = this.evaluateWaitlistQueue(draft, session.id);

    this.addNotification(draft, {
      recipientActorId: this.findMemberAccountId(draft, booking.memberId),
      category: 'BOOKING',
      titleVi: isTimely ? 'Hủy lịch đúng hạn — Đã hoàn lượt tập' : 'Hủy lịch trễ hạn — Khấu trừ lượt',
      titleEn: isTimely ? 'Timely Cancellation — Credit Restored' : 'Late Cancellation — Credit Forfeited',
      bodyVi: isTimely
        ? `Đặt chỗ lớp ${session.titleVi} đã được hủy đúng hạn và hoàn lại lượt tập.`
        : `Hủy lớp ${session.titleVi} dưới ${deadlineHours} giờ trước giờ tập nên lượt đặt trước bị khấu trừ theo chính sách.`,
      bodyEn: isTimely
        ? `Booking for ${session.titleEn} cancelled in time; credit restored.`
        : `Cancelled within ${deadlineHours}h of start; credit forfeited per policy.`,
      linkTo: '/member/bookings',
    });

    this.addAudit(
      draft,
      actor,
      isTimely ? 'BOOKING_CANCELLED_TIMELY' : 'BOOKING_CANCELLED_LATE',
      'Booking',
      booking.id,
      'CONFIRMED',
      booking.status,
      reason,
    );
    this.commit(draft);
    return {
      booking,
      policyApplied: isTimely ? 'TIMELY_RESTORED' : 'LATE_FORFEITED',
      offerCreated,
    };
  }

  /**
   * Atomic rescheduling: only cancels the original booking and commits if the
   * replacement booking succeeds completely; any failure leaves original booking intact.
   */
  rescheduleBooking(
    actor: UserAccount | null,
    input: {
      bookingId: string;
      targetSessionId: string;
      preferredMembershipId?: string;
      reason?: string;
    },
  ): { cancelledBooking: Booking; newBooking: Booking } {
    const draft = cloneState(this.state);
    const oldBooking = draft.bookings.find((b) => b.id === input.bookingId);
    if (!oldBooking) throw new KinetiqBusinessError('NOT_FOUND');

    if (actor?.role === 'MEMBER') {
      assertMemberReadScope(actor, oldBooking.memberId);
    } else {
      assertCapability(actor, 'BOOK_FOR_MEMBER');
    }

    if (oldBooking.status !== 'CONFIRMED') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Chỉ có thể đổi lịch cho đặt chỗ đang ở trạng thái CONFIRMED.',
        overrideEn: 'Only CONFIRMED bookings can be rescheduled.',
      });
    }

    if (oldBooking.sessionId === input.targetSessionId) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Buổi tập đích phải khác buổi tập hiện tại.',
        overrideEn: 'Target session must differ from the current session.',
      });
    }

    const oldSession = draft.sessions.find((s) => s.id === oldBooking.sessionId);
    const targetSession = draft.sessions.find((s) => s.id === input.targetSessionId);
    if (!oldSession || !targetSession) throw new KinetiqBusinessError('NOT_FOUND');

    const ms = draft.memberships.find((m) => m.id === oldBooking.membershipId);
    const deadlineHours =
      ms?.policySnapshot.cancellationDeadlineHours ?? draft.settings.cancellationDeadlineHours;
    const cutoffIso = addHoursIso(oldSession.startTime, -deadlineHours);
    if (parseMs(draft.demoClockIso) > parseMs(cutoffIso)) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: `Đã quá hạn chót đổi lịch miễn phí (${deadlineHours} giờ trước giờ tập).`,
        overrideEn: `Rescheduling cutoff (${deadlineHours}h prior) has passed.`,
      });
    }

    // Tentatively release original booking in the draft so same-window rescheduling & credit reuse work cleanly.
    // If target booking fails below, draft is discarded and original booking remains untouched.
    oldBooking.status = 'CANCELLED_TIMELY';
    oldBooking.cancelledAt = draft.demoClockIso;
    oldBooking.cancellationReason = input.reason ?? `Rescheduled to ${input.targetSessionId}`;
    oldBooking.version += 1;
    const oldBucket = draft.creditBuckets.find((b) => b.id === oldBooking.bucketId);
    const oldRes = draft.creditReservations.find((r) => r.id === oldBooking.creditReservationId);
    if (oldBucket) {
      releaseReservedCredit({
        bucket: oldBucket,
        reservation: oldRes,
        bookingId: oldBooking.id,
        actorId: actor?.id ?? oldBooking.memberId,
        reason: `Rescheduled to ${input.targetSessionId}`,
        nowIso: draft.demoClockIso,
        transactions: draft.entitlementTransactions,
      });
    }

    const evalResult = evaluateBookingEligibility(
      draft,
      oldBooking.memberId,
      input.targetSessionId,
      input.preferredMembershipId ?? oldBooking.membershipId,
    );
    if (!evalResult.eligible || !evalResult.selectedMembership || !evalResult.selectedBucket) {
      const first = evalResult.reasons[0];
      throw new KinetiqBusinessError(first?.code ?? 'VALIDATION_ERROR', first?.messageVi, {
        overrideVi: first?.messageVi,
        overrideEn: first?.messageEn,
        allReasons: evalResult.reasons,
      });
    }

    let allocatedEquipmentId: string | undefined;
    const srv = draft.services.find((s) => s.id === targetSession.serviceId);
    const disc = draft.disciplines.find((d) => d.id === targetSession.disciplineId);
    const reqEqType = srv?.requiresEquipmentType ?? disc?.requiresSpecificEquipmentType;
    if (reqEqType) {
      const operationalList = getOperationalEquipmentForSession(draft, targetSession);
      const alreadyUsedEqIds = new Set(
        draft.bookings
          .filter(
            (b) =>
              b.sessionId === targetSession.id &&
              (b.status === 'CONFIRMED' || b.status === 'ATTENDED') &&
              b.allocatedEquipmentId,
          )
          .map((b) => b.allocatedEquipmentId!),
      );
      const freeEq = operationalList.find((e) => !alreadyUsedEqIds.has(e.id));
      if (!freeEq) {
        throw new KinetiqBusinessError('RESOURCE_UNAVAILABLE');
      }
      allocatedEquipmentId = freeEq.id;
    }

    const newBookingId = uid('bkg');
    const reservation = reserveEntitlementCredit({
      bucket: evalResult.selectedBucket,
      bookingId: newBookingId,
      actorId: actor?.id ?? oldBooking.memberId,
      nowIso: draft.demoClockIso,
      reservations: draft.creditReservations,
      transactions: draft.entitlementTransactions,
    });

    const newBooking: Booking = {
      id: newBookingId,
      memberId: oldBooking.memberId,
      sessionId: targetSession.id,
      membershipId: evalResult.selectedMembership.id,
      bucketId: evalResult.selectedBucket.id,
      creditReservationId: reservation?.id,
      allocatedEquipmentId,
      status: 'CONFIRMED',
      bookedByActorId: actor?.id ?? oldBooking.memberId,
      bookedAt: draft.demoClockIso,
      attendanceStatus: 'PENDING',
      version: 1,
    };
    draft.bookings.unshift(newBooking);

    this.evaluateWaitlistQueue(draft, oldSession.id);
    this.addNotification(draft, {
      recipientActorId: this.findMemberAccountId(draft, oldBooking.memberId),
      category: 'BOOKING',
      titleVi: 'Đổi lịch tập thành công',
      titleEn: 'Booking Rescheduled',
      bodyVi: `Đã chuyển từ ${oldSession.titleVi} sang ${targetSession.titleVi}.`,
      bodyEn: `Moved booking from ${oldSession.titleEn} to ${targetSession.titleEn}.`,
      linkTo: '/member/bookings',
    });
    this.addAudit(draft, actor, 'BOOKING_RESCHEDULED', 'Booking', newBooking.id, oldBooking.id, 'CONFIRMED', targetSession.id);
    this.commit(draft);
    return { cancelledBooking: oldBooking, newBooking };
  }

  joinWaitlist(actor: UserAccount | null, memberId: string, sessionId: string): WaitlistEntry {
    if (actor?.role === 'MEMBER') {
      assertMemberReadScope(actor, memberId);
    } else {
      assertCapability(actor, 'BOOK_FOR_MEMBER');
    }

    const draft = cloneState(this.state);
    const evalResult = evaluateBookingEligibility(draft, memberId, sessionId);
    if (!evalResult.canJoinWaitlist || !evalResult.selectedMembership) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Không thể tham gia danh sách chờ (lớp còn chỗ, đã đặt trước hoặc gói không hợp lệ).',
        overrideEn: 'Cannot join waitlist (spots open, duplicate entry, or invalid membership).',
      });
    }

    const activeQueue = draft.waitlistEntries.filter(
      (w) => w.sessionId === sessionId && (w.status === 'WAITING' || w.status === 'OFFERED'),
    );
    const entry: WaitlistEntry = {
      id: uid('wl'),
      sessionId,
      memberId,
      membershipId: evalResult.selectedMembership.id,
      joinedAt: draft.demoClockIso,
      position: activeQueue.length + 1,
      status: 'WAITING',
    };
    // NOTE: Joining waitlist MUST NOT deduct or reserve any credit!
    draft.waitlistEntries.push(entry);
    this.addAudit(draft, actor, 'WAITLIST_JOINED', 'WaitlistEntry', entry.id, undefined, 'WAITING');
    this.commit(draft);
    return entry;
  }

  leaveWaitlist(actor: UserAccount | null, waitlistEntryId: string): WaitlistEntry {
    const draft = cloneState(this.state);
    const entry = draft.waitlistEntries.find((w) => w.id === waitlistEntryId);
    if (!entry) throw new KinetiqBusinessError('NOT_FOUND');

    if (actor?.role === 'MEMBER') {
      assertMemberReadScope(actor, entry.memberId);
    } else {
      assertCapability(actor, 'BOOK_FOR_MEMBER');
    }

    const prev = entry.status;
    entry.status = 'LEFT';

    const pendingOffer = draft.waitlistOffers.find(
      (o) => o.waitlistEntryId === entry.id && o.status === 'PENDING',
    );
    if (pendingOffer) {
      pendingOffer.status = 'CANCELLED';
      const hold = draft.bookingHolds.find((h) => h.id === pendingOffer.holdId);
      if (hold) hold.status = 'RELEASED';
      this.evaluateWaitlistQueue(draft, entry.sessionId);
    }

    this.addAudit(draft, actor, 'WAITLIST_LEFT', 'WaitlistEntry', entry.id, prev, 'LEFT');
    this.commit(draft);
    return entry;
  }

  acceptWaitlistOffer(actor: UserAccount | null, offerId: string): Booking {
    const draft = cloneState(this.state);
    const offer = draft.waitlistOffers.find((o) => o.id === offerId);
    if (!offer) throw new KinetiqBusinessError('NOT_FOUND');

    if (actor?.role === 'MEMBER') {
      assertMemberReadScope(actor, offer.memberId);
    } else {
      assertCapability(actor, 'BOOK_FOR_MEMBER');
    }

    if (offer.status !== 'PENDING' || parseMs(offer.expiresAt) <= parseMs(draft.demoClockIso)) {
      if (offer.status === 'PENDING') {
        this.expireSingleOffer(draft, offer);
        this.commit(draft);
      }
      throw new KinetiqBusinessError('OFFER_EXPIRED');
    }

    // Revalidate eligibility before accepting
    const evalResult = evaluateBookingEligibility(draft, offer.memberId, offer.sessionId);
    if (!evalResult.eligible || !evalResult.selectedMembership || !evalResult.selectedBucket) {
      const first = evalResult.reasons[0];
      offer.status = 'CANCELLED';
      const wl = draft.waitlistEntries.find((w) => w.id === offer.waitlistEntryId);
      if (wl && wl.status === 'OFFERED') wl.status = 'CANCELLED';
      const hold = draft.bookingHolds.find((h) => h.id === offer.holdId);
      if (hold && hold.status === 'ACTIVE') hold.status = 'RELEASED';
      this.evaluateWaitlistQueue(draft, offer.sessionId);
      this.addAudit(
        draft,
        actor,
        'WAITLIST_OFFER_INVALIDATED',
        'WaitlistOffer',
        offer.id,
        'PENDING',
        'CANCELLED',
        first?.code,
      );
      this.commit(draft);
      throw new KinetiqBusinessError(first?.code ?? 'VALIDATION_ERROR', first?.messageVi, {
        overrideVi: first?.messageVi,
        overrideEn: first?.messageEn,
      });
    }

    const session = draft.sessions.find((s) => s.id === offer.sessionId)!;
    const hold = draft.bookingHolds.find((h) => h.id === offer.holdId);
    const wl = draft.waitlistEntries.find((w) => w.id === offer.waitlistEntryId);

    const bookingId = uid('bkg');
    const reservation = reserveEntitlementCredit({
      bucket: evalResult.selectedBucket,
      bookingId,
      actorId: actor?.id ?? offer.memberId,
      nowIso: draft.demoClockIso,
      reservations: draft.creditReservations,
      transactions: draft.entitlementTransactions,
    });

    offer.status = 'ACCEPTED';
    if (wl) wl.status = 'ACCEPTED';
    if (hold) hold.status = 'CONVERTED';

    const booking: Booking = {
      id: bookingId,
      memberId: offer.memberId,
      sessionId: session.id,
      membershipId: evalResult.selectedMembership.id,
      bucketId: evalResult.selectedBucket.id,
      creditReservationId: reservation?.id,
      allocatedEquipmentId: hold?.allocatedEquipmentId,
      status: 'CONFIRMED',
      bookedByActorId: actor?.id ?? offer.memberId,
      bookedAt: draft.demoClockIso,
      attendanceStatus: 'PENDING',
      version: 1,
    };
    draft.bookings.unshift(booking);

    this.addAudit(draft, actor, 'WAITLIST_OFFER_ACCEPTED', 'WaitlistOffer', offer.id, 'PENDING', 'ACCEPTED');
    this.commit(draft);
    return booking;
  }

  rejectWaitlistOffer(
    actor: UserAccount | null,
    offerId: string,
  ): { offer: WaitlistOffer; promotedOffer?: WaitlistOffer } {
    const draft = cloneState(this.state);
    const offer = draft.waitlistOffers.find((o) => o.id === offerId);
    if (!offer) throw new KinetiqBusinessError('NOT_FOUND');

    if (actor?.role === 'MEMBER') {
      assertMemberReadScope(actor, offer.memberId);
    } else {
      assertCapability(actor, 'BOOK_FOR_MEMBER');
    }

    if (offer.status !== 'PENDING' || parseMs(offer.expiresAt) <= parseMs(draft.demoClockIso)) {
      if (offer.status === 'PENDING') {
        this.expireSingleOffer(draft, offer);
        this.commit(draft);
      }
      throw new KinetiqBusinessError('OFFER_EXPIRED');
    }

    offer.status = 'DECLINED';
    const wl = draft.waitlistEntries.find((w) => w.id === offer.waitlistEntryId);
    if (wl && wl.status === 'OFFERED') wl.status = 'LEFT';
    const hold = draft.bookingHolds.find((h) => h.id === offer.holdId);
    if (hold && hold.status === 'ACTIVE') hold.status = 'RELEASED';

    const promotedOffer = this.evaluateWaitlistQueue(draft, offer.sessionId);
    this.addAudit(draft, actor, 'WAITLIST_OFFER_DECLINED', 'WaitlistOffer', offer.id, 'PENDING', 'DECLINED');
    this.commit(draft);
    return { offer, promotedOffer };
  }

  private evaluateWaitlistQueue(
    draft: KinetiqDatabaseState,
    sessionId: string,
  ): WaitlistOffer | undefined {
    const session = draft.sessions.find((s) => s.id === sessionId);
    if (!session || session.status !== 'PUBLISHED') return undefined;
    if (parseMs(session.startTime) <= parseMs(draft.demoClockIso)) return undefined;

    const cap = computeEffectiveSessionCapacity(draft, session);
    if (cap.remainingSpots <= 0) return undefined;

    const waitingList = draft.waitlistEntries
      .filter((w) => w.sessionId === sessionId && w.status === 'WAITING')
      .sort((a, b) => a.position - b.position);

    for (const candidate of waitingList) {
      const check = evaluateBookingEligibility(draft, candidate.memberId, sessionId);
      if (!check.eligible) continue;

      const offerMinutes = draft.settings.waitlistOfferDurationMinutes;
      const hold: BookingHold = {
        id: uid('hold'),
        sessionId,
        memberId: candidate.memberId,
        expiresAt: addMinutesIso(draft.demoClockIso, offerMinutes),
        status: 'ACTIVE',
      };
      draft.bookingHolds.push(hold);

      const offer: WaitlistOffer = {
        id: uid('off'),
        waitlistEntryId: candidate.id,
        sessionId,
        memberId: candidate.memberId,
        holdId: hold.id,
        offeredAt: draft.demoClockIso,
        expiresAt: hold.expiresAt,
        status: 'PENDING',
      };
      draft.waitlistOffers.push(offer);
      candidate.status = 'OFFERED';

      this.addNotification(draft, {
        recipientActorId: this.findMemberAccountId(draft, candidate.memberId),
        category: 'WAITLIST',
        titleVi: `Có chỗ trống lớp ${session.titleVi}!`,
        titleEn: `Waitlist Spot Offered: ${session.titleEn}`,
        bodyVi: `Bạn có ${offerMinutes} phút để xác nhận giữ chỗ từ danh sách chờ.`,
        bodyEn: `You have ${offerMinutes} minutes to accept your waitlist spot.`,
        linkTo: '/member/waitlist',
      });
      return offer;
    }
    return undefined;
  }

  private expireSingleOffer(draft: KinetiqDatabaseState, offer: WaitlistOffer): void {
    offer.status = 'EXPIRED';
    const wl = draft.waitlistEntries.find((w) => w.id === offer.waitlistEntryId);
    if (wl && wl.status === 'OFFERED') wl.status = 'EXPIRED';
    const hold = draft.bookingHolds.find((h) => h.id === offer.holdId);
    if (hold && hold.status === 'ACTIVE') hold.status = 'EXPIRED';

    this.addNotification(draft, {
      recipientActorId: this.findMemberAccountId(draft, offer.memberId),
      category: 'WAITLIST',
      titleVi: 'Đề nghị giữ chỗ danh sách chờ đã hết hạn',
      titleEn: 'Waitlist Offer Expired',
      bodyVi: 'Quá thời hạn 30 phút xác nhận. Chỗ trống đã được chuyển sang học viên tiếp theo.',
      bodyEn: 'The 30-minute offer window elapsed and capacity moved to the next member.',
      linkTo: '/member/waitlist',
    });
    this.evaluateWaitlistQueue(draft, offer.sessionId);
  }

  // Reception Facility Check-In / Check-Out (DEMO-12)
  checkInMember(
    actor: UserAccount | null,
    input: { memberIdOrQr: string; method: FacilityVisit['method']; bookingIdToArrive?: string },
  ): FacilityVisit {
    const auth = assertCapability(actor, 'CHECK_IN_FACILITY');
    const draft = cloneState(this.state);
    const key = input.memberIdOrQr.trim().toLowerCase();
    const member = draft.members.find(
      (m) =>
        m.id.toLowerCase() === key ||
        m.memberCode.toLowerCase() === key ||
        m.qrToken.toLowerCase() === key ||
        m.phone === input.memberIdOrQr.trim(),
    );
    if (!member) throw new KinetiqBusinessError('NOT_FOUND');
    if (member.status !== 'ACTIVE') {
      throw new KinetiqBusinessError('PERMISSION_DENIED', undefined, {
        overrideVi: 'Tài khoản hội viên đang bị khóa hoặc tạm ngưng, không thể check-in.',
        overrideEn: 'Member account is suspended or inactive and cannot check in.',
      });
    }

    // Reject duplicate active facility visit
    const activeVisit = draft.visits.find(
      (v) => v.memberId === member.id && v.status === 'IN_FACILITY',
    );
    if (activeVisit) {
      throw new KinetiqBusinessError('DUPLICATE_CHECK_IN');
    }

    // Validate facility access eligibility (at least one ACTIVE non-expired membership)
    const nowMs = parseMs(draft.demoClockIso);
    const activeMs = draft.memberships.find(
      (ms) =>
        ms.memberId === member.id &&
        ms.status === 'ACTIVE' &&
        parseMs(ms.startsAt) <= nowMs &&
        nowMs <= parseMs(ms.endsAt),
    );
    if (!activeMs) {
      const frozen = draft.memberships.some((ms) => ms.memberId === member.id && ms.status === 'FROZEN');
      throw new KinetiqBusinessError(frozen ? 'MEMBERSHIP_FROZEN' : 'MEMBERSHIP_EXPIRED');
    }

    const visit: FacilityVisit = {
      id: uid('vis'),
      memberId: member.id,
      checkedInAt: draft.demoClockIso,
      checkedInByStaffId: auth.staffId ?? auth.id,
      method: input.method,
      membershipIdUsed: activeMs.id,
      status: 'IN_FACILITY',
    };
    draft.visits.unshift(visit);

    // Optional class arrival marker (does NOT consume group class credit! Only marks ARRIVED)
    if (input.bookingIdToArrive) {
      const bk = draft.bookings.find((b) => b.id === input.bookingIdToArrive && b.memberId === member.id);
      const ses = bk ? draft.sessions.find((s) => s.id === bk.sessionId) : undefined;
      if (
        bk &&
        bk.status === 'CONFIRMED' &&
        ses &&
        ses.status === 'PUBLISHED' &&
        nowMs >= parseMs(addMinutesIso(ses.startTime, -60)) &&
        nowMs <= parseMs(ses.endTime)
      ) {
        bk.attendanceStatus = 'ARRIVED';
      }
    }

    this.addAudit(draft, auth, 'FACILITY_CHECK_IN', 'FacilityVisit', visit.id, undefined, 'IN_FACILITY', member.memberCode);
    this.commit(draft);
    return visit;
  }

  checkOutMember(actor: UserAccount | null, visitId: string): FacilityVisit {
    const auth = assertCapability(actor, 'CHECK_IN_FACILITY');
    const draft = cloneState(this.state);
    const visit = draft.visits.find((v) => v.id === visitId);
    if (!visit) throw new KinetiqBusinessError('NOT_FOUND');
    if (visit.status !== 'IN_FACILITY') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Phiên ra vào này đã được check-out trước đó.',
        overrideEn: 'Facility visit is already checked out.',
      });
    }
    visit.status = 'CHECKED_OUT';
    visit.checkedOutAt = draft.demoClockIso;
    this.addAudit(draft, auth, 'FACILITY_CHECK_OUT', 'FacilityVisit', visit.id, 'IN_FACILITY', 'CHECKED_OUT');
    this.commit(draft);
    return visit;
  }

  // Trainer Attendance (DEMO-13, DEMO-14, DEMO-17)
  markBookingAttendance(
    actor: UserAccount | null,
    bookingId: string,
    status: Extract<AttendanceStatus, 'PRESENT' | 'ABSENT' | 'EXCUSED_ABSENCE' | 'NO_SHOW'>,
    note?: string,
  ): Booking {
    const auth = assertCapability(actor, 'MARK_ATTENDANCE');
    const draft = cloneState(this.state);
    const booking = draft.bookings.find((b) => b.id === bookingId);
    if (!booking) throw new KinetiqBusinessError('NOT_FOUND');

    const session = draft.sessions.find((s) => s.id === booking.sessionId);
    if (!session) throw new KinetiqBusinessError('NOT_FOUND');

    // Enforce trainer assignment boundary (DEMO-17)
    assertTrainerSessionScope(auth, session);

    if (session.status === 'CANCELLED' || session.status === 'DRAFT') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Không thể điểm danh buổi tập đã hủy hoặc đang ở trạng thái nháp.',
        overrideEn: 'Cannot mark attendance on a cancelled or draft session.',
      });
    }

    if (
      booking.status === 'CANCELLED_TIMELY' ||
      booking.status === 'CANCELLED_LATE' ||
      booking.status === 'CANCELLED_BY_CENTER'
    ) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Không thể điểm danh cho đặt chỗ đã hủy.',
        overrideEn: 'Cannot mark attendance on a cancelled booking.',
      });
    }

    const sameOutcomeAlreadySettled =
      (booking.status === 'ATTENDED' && status === 'PRESENT') ||
      (booking.status === 'NO_SHOW' && status === 'NO_SHOW') ||
      (booking.status === 'EXCUSED_ABSENCE' && status === 'EXCUSED_ABSENCE');
    if (sameOutcomeAlreadySettled) {
      return booking;
    }

    if (booking.status !== 'CONFIRMED') {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Kết quả điểm danh của đặt chỗ này đã được chốt trước đó.',
        overrideEn: 'Attendance has already been finalized for this booking.',
      });
    }

    // Enforce attendance time window
    const nowMs = parseMs(draft.demoClockIso);
    const openMs = parseMs(addMinutesIso(session.startTime, -draft.settings.attendanceOpenBeforeMinutes));
    if (nowMs < openMs) {
      throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
        overrideVi: `Chỉ được điểm danh từ ${draft.settings.attendanceOpenBeforeMinutes} phút trước giờ bắt đầu lớp.`,
        overrideEn: `Attendance opens ${draft.settings.attendanceOpenBeforeMinutes} minutes before session start.`,
      });
    }

    const noShowEligibleMs = parseMs(addMinutesIso(session.startTime, draft.settings.noShowFinalizeAfterMinutes));
    if (status === 'NO_SHOW' && nowMs < noShowEligibleMs) {
      throw new KinetiqBusinessError('ATTENDANCE_WINDOW_CLOSED', undefined, {
        overrideVi: `Chỉ có thể chốt Vắng mặt (No-show) sau khi lớp bắt đầu ${draft.settings.noShowFinalizeAfterMinutes} phút.`,
        overrideEn: `No-show can be finalized ${draft.settings.noShowFinalizeAfterMinutes} minutes after session start.`,
      });
    }

    const bucket = draft.creditBuckets.find((b) => b.id === booking.bucketId);
    const res = draft.creditReservations.find((r) => r.id === booking.creditReservationId);
    const ms = draft.memberships.find((m) => m.id === booking.membershipId);

    const prevStatus = booking.status;
    booking.attendanceStatus = status;
    booking.attendanceMarkedAt = draft.demoClockIso;
    booking.attendanceMarkedByStaffId = auth.staffId ?? auth.id;
    booking.version += 1;

    if (status === 'PRESENT') {
      booking.status = 'ATTENDED';
      if (bucket) {
        consumeReservedCredit({
          bucket,
          reservation: res,
          bookingId: booking.id,
          actorId: auth.id,
          reason: `Attendance confirmed (${session.titleEn})`,
          nowIso: draft.demoClockIso,
          transactions: draft.entitlementTransactions,
        });
      }
    } else if (status === 'NO_SHOW') {
      booking.status = 'NO_SHOW';
      if (bucket && (ms?.policySnapshot.noShowForfeitsCredit ?? true)) {
        forfeitReservedCredit({
          bucket,
          reservation: res,
          bookingId: booking.id,
          actorId: auth.id,
          reason: `No-show forfeiture (${session.titleEn})`,
          nowIso: draft.demoClockIso,
          transactions: draft.entitlementTransactions,
        });
      }
    } else if (status === 'EXCUSED_ABSENCE') {
      booking.status = 'EXCUSED_ABSENCE';
      if (bucket) {
        releaseReservedCredit({
          bucket,
          reservation: res,
          bookingId: booking.id,
          actorId: auth.id,
          reason: `Excused absence credit release (${note ?? 'justified'})`,
          nowIso: draft.demoClockIso,
          transactions: draft.entitlementTransactions,
        });
      }
    }

    draft.attendanceRecords.unshift({
      id: uid('att'),
      bookingId: booking.id,
      sessionId: session.id,
      memberId: booking.memberId,
      trainerStaffId: auth.staffId ?? auth.id,
      status,
      markedAt: draft.demoClockIso,
      note,
    });

    this.addAudit(draft, auth, 'ATTENDANCE_MARKED', 'Booking', booking.id, prevStatus, booking.status, note);
    this.commit(draft);
    return booking;
  }

  // Equipment Maintenance & Impact Resolution (DEMO-11)
  setEquipmentMaintenance(
    actor: UserAccount | null,
    equipmentId: string,
    targetStatus: EquipmentTechnicalStatus,
    titleVi: string,
    description: string,
  ): { workOrder?: MaintenanceWorkOrder; impactCases: MaintenanceImpactCase[] } {
    const auth = assertCapability(
      actor,
      targetStatus === 'OPERATIONAL' ? 'MANAGE_MAINTENANCE' : 'REPORT_EQUIPMENT_ISSUE',
    );
    const draft = cloneState(this.state);
    const eq = draft.equipment.find((e) => e.id === equipmentId);
    if (!eq) throw new KinetiqBusinessError('NOT_FOUND');

    const prevTech = eq.technicalStatus;
    eq.technicalStatus = targetStatus;
    eq.notes = description;

    if (targetStatus === 'OPERATIONAL') {
      eq.lastServicedAt = draft.demoClockIso;
      draft.maintenanceOrders
        .filter((m) => m.equipmentId === eq.id && m.status !== 'RESOLVED')
        .forEach((m) => {
          m.status = 'RESOLVED';
          m.resolvedAt = draft.demoClockIso;
        });
      this.addAudit(draft, auth, 'EQUIPMENT_RESTORED', 'EquipmentItem', eq.id, prevTech, 'OPERATIONAL', description);
      this.commit(draft);
      return { impactCases: [] };
    }

    const workOrder: MaintenanceWorkOrder = {
      id: uid('mwo'),
      equipmentId: eq.id,
      reportedByStaffId: auth.staffId ?? auth.id,
      titleVi,
      titleEn: titleVi,
      description,
      status: 'OPEN',
      createdAt: draft.demoClockIso,
    };
    draft.maintenanceOrders.unshift(workOrder);

    const impactCases: MaintenanceImpactCase[] = [];
    const futureSessions = draft.sessions.filter(
      (s) =>
        s.status === 'PUBLISHED' &&
        parseMs(s.startTime) > parseMs(draft.demoClockIso) &&
        s.allocatedEquipmentIds.includes(eq.id),
    );

    for (const ses of futureSessions) {
      const prevCap = computeEffectiveSessionCapacity(draft, ses).effectiveCapacity;
      // Remove offline equipment from session
      ses.allocatedEquipmentIds = ses.allocatedEquipmentIds.filter((id) => id !== eq.id);
      const newCap = computeEffectiveSessionCapacity(draft, ses).effectiveCapacity;

      const confirmedBookings = draft.bookings.filter(
        (b) => b.sessionId === ses.id && b.status === 'CONFIRMED',
      );
      const impactedOnThisUnit = confirmedBookings.filter((b) => b.allocatedEquipmentId === eq.id);
      const operationalAlternatives = getOperationalEquipmentForSession(draft, ses);
      const usedAfterRemoval = new Set(
        confirmedBookings
          .filter((b) => b.allocatedEquipmentId && b.allocatedEquipmentId !== eq.id)
          .map((b) => b.allocatedEquipmentId!),
      );
      const freeSpareUnits = operationalAlternatives.filter((e) => !usedAfterRemoval.has(e.id));

      let reassigned = 0;
      const unresolvedBookingIds: string[] = [];

      for (const bk of impactedOnThisUnit) {
        const spare = freeSpareUnits.shift();
        if (spare) {
          bk.allocatedEquipmentId = spare.id;
          reassigned += 1;
        } else {
          unresolvedBookingIds.push(bk.id);
        }
      }

      if (impactedOnThisUnit.length > 0 || confirmedBookings.length > newCap) {
        const impactCase: MaintenanceImpactCase = {
          id: uid('mic'),
          workOrderId: workOrder.id,
          equipmentId: eq.id,
          sessionId: ses.id,
          impactedBookingIds:
            unresolvedBookingIds.length > 0
              ? unresolvedBookingIds
              : confirmedBookings.slice(newCap).map((b) => b.id),
          previousEffectiveCapacity: prevCap,
          newEffectiveCapacity: newCap,
          autoReassignedCount: reassigned,
          resolutionStatus:
            unresolvedBookingIds.length === 0 && confirmedBookings.length <= newCap
              ? 'REASSIGNED'
              : 'PENDING_MANAGER_DECISION',
          createdAt: draft.demoClockIso,
        };
        draft.maintenanceImpactCases.unshift(impactCase);
        impactCases.push(impactCase);
      }
    }

    this.addNotification(draft, {
      recipientActorId: 'acc_manager',
      category: 'MAINTENANCE',
      titleVi: `Thiết bị ${eq.code} chuyển sang ${targetStatus}`,
      titleEn: `Equipment ${eq.code} marked ${targetStatus}`,
      bodyVi: `Phát hiện ${impactCases.length} buổi tập tương lai cần rà soát phân bổ máy.`,
      bodyEn: `${impactCases.length} future session(s) evaluated for equipment reassignment.`,
      linkTo: '/management/maintenance',
    });

    this.addAudit(draft, auth, 'EQUIPMENT_MAINTENANCE_OPENED', 'EquipmentItem', eq.id, prevTech, targetStatus, titleVi);
    this.commit(draft);
    return { workOrder, impactCases };
  }

  resolveMaintenanceImpactCase(
    actor: UserAccount | null,
    caseId: string,
    action: 'CANCEL_EXCESS_BOOKINGS' | 'MARK_RESOLVED',
    notes: string,
  ): MaintenanceImpactCase {
    const auth = assertCapability(actor, 'MANAGE_MAINTENANCE');
    const draft = cloneState(this.state);
    const c = draft.maintenanceImpactCases.find((m) => m.id === caseId);
    if (!c) throw new KinetiqBusinessError('NOT_FOUND');

    if (action === 'CANCEL_EXCESS_BOOKINGS') {
      for (const bId of c.impactedBookingIds) {
        const bk = draft.bookings.find((b) => b.id === bId && b.status === 'CONFIRMED');
        if (!bk) continue;
        bk.status = 'CANCELLED_BY_CENTER';
        bk.cancelledAt = draft.demoClockIso;
        bk.cancellationReason = `Equipment maintenance (${notes})`;
        const bucket = draft.creditBuckets.find((b) => b.id === bk.bucketId);
        const res = draft.creditReservations.find((r) => r.id === bk.creditReservationId);
        if (bucket) {
          releaseReservedCredit({
            bucket,
            reservation: res,
            bookingId: bk.id,
            actorId: auth.id,
            reason: 'Equipment maintenance cancellation restore',
            nowIso: draft.demoClockIso,
            transactions: draft.entitlementTransactions,
          });
        }
        this.addNotification(draft, {
          recipientActorId: this.findMemberAccountId(draft, bk.memberId),
          category: 'MAINTENANCE',
          titleVi: 'Hủy đặt chỗ do bảo trì thiết bị',
          titleEn: 'Booking Cancelled Due to Equipment Maintenance',
          bodyVi: `Đặt chỗ đã được hủy và hoàn lại lượt tập do thiết bị đang bảo trì (${notes}).`,
          bodyEn: `Booking cancelled and credit restored due to equipment maintenance (${notes}).`,
          linkTo: '/member/bookings',
        });
      }
      c.resolutionStatus = 'PARTIAL_CANCELLED';
    } else {
      c.resolutionStatus = 'RESOLVED';
    }

    c.resolutionNotes = notes;
    c.resolvedByStaffId = auth.staffId ?? auth.id;
    c.resolvedAt = draft.demoClockIso;

    this.addAudit(draft, auth, 'MAINTENANCE_IMPACT_RESOLVED', 'MaintenanceImpactCase', c.id, 'PENDING_MANAGER_DECISION', c.resolutionStatus, notes);
    this.commit(draft);
    return c;
  }

  // =========================================================================
  // 4. BILLING & FINANCE SERVICE
  // =========================================================================

  processRefund(
    actor: UserAccount | null,
    input: { paymentId: string; amountVnd: number; reason: string; idempotencyKey?: string },
  ): RefundTransaction {
    const auth = assertCapability(actor, 'PROCESS_REFUND');
    assertCapability(actor, 'APPROVE_REFUND');

    if (input.idempotencyKey) {
      const existingRef = this.state.refunds.find((r) => r.idempotencyKey === input.idempotencyKey);
      if (existingRef) {
        if (existingRef.paymentId !== input.paymentId || existingRef.amountVnd !== input.amountVnd) {
          throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
            overrideVi: 'Idempotency key hoàn tiền xung đột với giao dịch khác.',
            overrideEn: 'Refund idempotency key conflict.',
          });
        }
        return existingRef;
      }
    }

    if (!input.reason.trim()) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Vui lòng nhập lý do hoàn tiền.',
        overrideEn: 'Refund reason is required.',
      });
    }

    const draft = cloneState(this.state);
    const payment = draft.payments.find((p) => p.id === input.paymentId);
    if (!payment) throw new KinetiqBusinessError('NOT_FOUND');

    const invoice = draft.invoices.find((i) => i.id === payment.invoiceId);
    if (!invoice) throw new KinetiqBusinessError('NOT_FOUND');

    if (payment.status !== 'SUCCEEDED' && payment.status !== 'PARTIALLY_REFUNDED') {
      throw new KinetiqBusinessError('REFUND_NOT_ALLOWED');
    }

    const existingRefunded = draft.refunds
      .filter((r) => r.paymentId === payment.id)
      .reduce((sum, r) => sum + r.amountVnd, 0);
    const remainingRefundable = payment.amountVnd - existingRefunded;

    if (input.amountVnd <= 0 || input.amountVnd > remainingRefundable) {
      throw new KinetiqBusinessError('REFUND_NOT_ALLOWED', undefined, {
        overrideVi: `Số tiền hoàn vượt quá hạn mức thực thu còn lại (${remainingRefundable.toLocaleString('vi-VN')} VND).`,
        overrideEn: `Refund exceeds remaining collected amount (${remainingRefundable.toLocaleString()} VND).`,
      });
    }

    const refundId = uid('ref');
    const approvalId = uid('rapp');
    draft.refundApprovals.unshift({
      id: approvalId,
      refundId,
      approvedByStaffId: auth.staffId ?? auth.id,
      reason: input.reason,
      approvedAt: draft.demoClockIso,
    });

    const refund: RefundTransaction = {
      id: refundId,
      paymentId: payment.id,
      invoiceId: invoice.id,
      memberId: payment.memberId,
      amountVnd: input.amountVnd,
      reason: input.reason.trim(),
      requestedByActorId: auth.id,
      approvalId,
      idempotencyKey: input.idempotencyKey,
      createdAt: draft.demoClockIso,
    };
    draft.refunds.unshift(refund);

    invoice.refundedAmountVnd += input.amountVnd;
    const totalRefundedOnPay = existingRefunded + input.amountVnd;
    if (totalRefundedOnPay >= payment.amountVnd) {
      payment.status = 'REFUNDED';
      invoice.status = 'REFUNDED';
      // Full refund terminates the associated membership and releases future reservations cleanly
      const ms = draft.memberships.find((m) => m.orderId === payment.orderId);
      if (ms && ms.status !== 'TERMINATED' && ms.status !== 'CANCELLED') {
        const futureBks = draft.bookings.filter(
          (b) =>
            b.membershipId === ms.id &&
            b.status === 'CONFIRMED' &&
            draft.sessions.some((s) => s.id === b.sessionId && parseMs(s.startTime) > parseMs(draft.demoClockIso)),
        );
        for (const bk of futureBks) {
          bk.status = 'CANCELLED_BY_CENTER';
          bk.cancelledAt = draft.demoClockIso;
          bk.cancellationReason = `Full refund processed (${refund.id})`;
          const bkt = draft.creditBuckets.find((b) => b.id === bk.bucketId);
          const cres = draft.creditReservations.find((r) => r.id === bk.creditReservationId);
          if (bkt) {
            releaseReservedCredit({
              bucket: bkt,
              reservation: cres,
              bookingId: bk.id,
              actorId: auth.id,
              reason: 'Released due to full membership refund',
              nowIso: draft.demoClockIso,
              transactions: draft.entitlementTransactions,
            });
          }
          this.evaluateWaitlistQueue(draft, bk.sessionId);
        }
        draft.creditBuckets
          .filter((b) => b.membershipId === ms.id)
          .forEach((b) =>
            expireBucketCredits({
              bucket: b,
              actorId: auth.id,
              nowIso: draft.demoClockIso,
              transactions: draft.entitlementTransactions,
            }),
          );
        ms.status = 'TERMINATED';
        ms.version += 1;
      }
    } else {
      payment.status = 'PARTIALLY_REFUNDED';
      invoice.status = 'PARTIALLY_REFUNDED';
    }

    // Note: Restoring credits is NOT automatically treated as a cash refund, and cash refund records are immutable.
    this.addNotification(draft, {
      recipientActorId: this.findMemberAccountId(draft, payment.memberId),
      category: 'BILLING',
      titleVi: 'Xác nhận hoàn tiền giao dịch',
      titleEn: 'Refund Processed',
      bodyVi: `Giao dịch hoàn ${input.amountVnd.toLocaleString('vi-VN')} VND cho hóa đơn ${invoice.invoiceNumber} đã được xử lý.`,
      bodyEn: `Refund of ${input.amountVnd.toLocaleString()} VND for invoice ${invoice.invoiceNumber} has been processed.`,
      linkTo: '/member/payments',
    });
    this.addAudit(draft, auth, 'REFUND_PROCESSED', 'RefundTransaction', refund.id, undefined, `${input.amountVnd}`, input.reason);
    this.commit(draft);
    return refund;
  }

  // =========================================================================
  // 5. NOTIFICATIONS, DEMO CLOCK & DETERMINISTIC TIME ENGINE
  // =========================================================================

  markNotificationRead(notificationId: string): void {
    const draft = cloneState(this.state);
    const n = draft.notifications.find((item) => item.id === notificationId);
    if (n) {
      n.isRead = true;
      this.commit(draft);
    }
  }

  markAllNotificationsRead(actorId: string): void {
    const draft = cloneState(this.state);
    draft.notifications
      .filter((n) => n.recipientActorId === actorId || n.recipientActorId === 'ALL')
      .forEach((n) => {
        n.isRead = true;
      });
    this.commit(draft);
  }

  advanceDemoClock(actor: UserAccount | null, minutesDelta: number): KinetiqDatabaseState {
    const auth = assertCapability(actor, 'CONTROL_DEMO_CLOCK');
    if (minutesDelta < 0) {
      throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
        overrideVi: 'Không hỗ trợ tua lùi đồng hồ trực tiếp. Hãy dùng Khôi phục Dữ liệu hoặc nạp Kịch bản.',
        overrideEn: 'Backwards clock shifts are disallowed directly; use Reset Demo Data or Scenario Loader.',
      });
    }

    const draft = cloneState(this.state);
    draft.demoClockIso = addMinutesIso(draft.demoClockIso, minutesDelta);
    const nowMs = parseMs(draft.demoClockIso);

    // 1. Deterministic Waitlist Offer Expiry
    const pendingOffers = draft.waitlistOffers.filter(
      (o) => o.status === 'PENDING' && parseMs(o.expiresAt) <= nowMs,
    );
    for (const offer of pendingOffers) {
      this.expireSingleOffer(draft, offer);
    }

    // 2. Auto-complete past sessions & finalize unresolved bookings after 2h post-class grace window
    for (const ses of draft.sessions) {
      if (ses.status === 'PUBLISHED' && parseMs(ses.endTime) + 120 * 60_000 < nowMs) {
        ses.status = 'COMPLETED';
        const noShowCutoff = parseMs(
          addMinutesIso(ses.startTime, draft.settings.noShowFinalizeAfterMinutes),
        );
        if (nowMs >= noShowCutoff) {
          const unresolved = draft.bookings.filter(
            (b) => b.sessionId === ses.id && b.status === 'CONFIRMED' && b.attendanceStatus === 'PENDING',
          );
          for (const bk of unresolved) {
            bk.status = 'NO_SHOW';
            bk.attendanceStatus = 'NO_SHOW';
            bk.attendanceMarkedAt = draft.demoClockIso;
            const bucket = draft.creditBuckets.find((b) => b.id === bk.bucketId);
            const res = draft.creditReservations.find((r) => r.id === bk.creditReservationId);
            if (bucket) {
              forfeitReservedCredit({
                bucket,
                reservation: res,
                bookingId: bk.id,
                actorId: auth.id,
                reason: 'Auto-finalized no-show on session completion',
                nowIso: draft.demoClockIso,
                transactions: draft.entitlementTransactions,
              });
            }
          }
        }
      }
    }

    // 3. Scheduled Membership Activation & Idempotent Membership Expiry
    for (const ms of draft.memberships) {
      if (ms.status === 'SCHEDULED' && parseMs(ms.startsAt) <= nowMs && nowMs <= parseMs(ms.endsAt)) {
        ms.status = 'ACTIVE';
        this.addAudit(draft, auth, 'MEMBERSHIP_AUTO_ACTIVATED', 'Membership', ms.id, 'SCHEDULED', 'ACTIVE');
      }
      if (ms.status === 'ACTIVE' && parseMs(ms.endsAt) < nowMs) {
        // Release any unfinalized/future confirmed bookings backed by this expiring membership first
        const remainingConfirmed = draft.bookings.filter(
          (b) => b.membershipId === ms.id && b.status === 'CONFIRMED',
        );
        for (const bk of remainingConfirmed) {
          bk.status = 'CANCELLED_BY_CENTER';
          bk.cancelledAt = draft.demoClockIso;
          bk.cancellationReason = 'Membership expired';
          const bucket = draft.creditBuckets.find((b) => b.id === bk.bucketId);
          const res = draft.creditReservations.find((r) => r.id === bk.creditReservationId);
          if (bucket) {
            releaseReservedCredit({
              bucket,
              reservation: res,
              bookingId: bk.id,
              actorId: auth.id,
              reason: 'Released on membership expiration',
              nowIso: draft.demoClockIso,
              transactions: draft.entitlementTransactions,
            });
          }
        }
        ms.status = 'EXPIRED';
        draft.creditBuckets
          .filter((b) => b.membershipId === ms.id)
          .forEach((b) =>
            expireBucketCredits({
              bucket: b,
              actorId: auth.id,
              nowIso: draft.demoClockIso,
              transactions: draft.entitlementTransactions,
            }),
          );
        this.addAudit(draft, auth, 'MEMBERSHIP_AUTO_EXPIRED', 'Membership', ms.id, 'ACTIVE', 'EXPIRED');
      }
    }

    this.addAudit(draft, auth, 'DEMO_CLOCK_ADVANCED', 'DemoClock', 'clock', undefined, draft.demoClockIso);
    return this.commit(draft);
  }

  syncDemoClockToNow(actor: UserAccount | null): KinetiqDatabaseState {
    const auth = assertCapability(actor, 'CONTROL_DEMO_CLOCK');
    const draft = cloneState(this.state);
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .formatToParts(now)
      .reduce<Record<string, string>>((acc, p) => {
        if (p.type !== 'literal') acc[p.type] = p.value;
        return acc;
      }, {});
    const vnIso = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}+07:00`;
    const deltaMinutes = Math.round((parseMs(vnIso) - parseMs(draft.demoClockIso)) / 60_000);
    if (deltaMinutes > 0) {
      return this.advanceDemoClock(actor, deltaMinutes);
    }
    const prev = draft.demoClockIso;
    draft.demoClockIso = vnIso;
    this.addAudit(draft, auth, 'DEMO_CLOCK_SYNCED_NOW', 'DemoClock', 'clock', prev, vnIso);
    return this.commit(draft);
  }

  resetToSeed(actor: UserAccount | null): KinetiqDatabaseState {
    if (actor) {
      assertCapability(actor, 'CONTROL_DEMO_CLOCK');
    }
    const fresh = createSeedDatabase();
    this.processedIdempotencyKeys.clear();
    this.replaceState(fresh, true);
    return fresh;
  }
}

export const serviceGateway = new KinetiqServiceGateway();
