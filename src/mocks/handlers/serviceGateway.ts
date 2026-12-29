import {
  advanceDemoClockCmd,
  broadcastSystemAnnouncementCmd,
  createFacilityClosureCmd,
  deleteFacilityClosureCmd,
  markAllNotificationsReadCmd,
  markNotificationReadCmd,
  previewCenterSettingsImpactQuery,
  previewFacilityClosureImpactQuery,
  processRefundCmd,
  resetAccountPasswordByAdminCmd,
  syncDemoClockToNowCmd,
  unlockAccountByAdminCmd,
  updateCenterSettingsCmd,
  updateDisciplineCmd,
  updateServiceOfferingCmd,
  updateSystemGovernanceConfigCmd,
} from '../../application/admin/governanceHandlers';
import {
  addTrainerUnavailabilityCmd,
  assignLockerCmd,
  cancelPendingInvoiceCmd,
  closeAccountingPeriodCmd,
  collectOutstandingInvoiceCmd,
  issueVatInvoiceCmd,
  logShiftHandoverCmd,
  recordFitnessAssessmentCmd,
  recordOperatingExpenseCmd,
  returnLockerCmd,
  transitionOperatingExpenseCmd,
  upsertMemberDossierCmd,
  voidVatInvoiceCmd,
} from '../../application/enterprise/enterpriseHandlers';
import {
  addMemberNoteCmd,
  authenticateAccount,
  authenticateAccountWithLoggingCmd,
  cancelTrialAppointmentCmd,
  changeOwnPasswordCmd,
  convertLeadToMemberCmd,
  correctTrialAttendanceCmd,
  createMemberCmd,
  getMemberOverviewQuery,
  markTrialAttendanceCmd,
  previewAccountRoleChangeImpactQuery,
  registerMemberAccountCmd,
  rescheduleTrialAppointmentCmd,
  scheduleTrialAppointmentCmd,
  submitTrialLeadCmd,
  updateAccountRoleCmd,
  updateAccountStatusCmd,
  updateLeadConsultationCmd,
  updateLeadStatusCmd,
  updateMemberProfileCmd,
  updateOwnProfileCmd,
} from '../../application/identity/identityHandlers';
import {
  adjustEntitlementBalanceCmd,
  freezeMembershipCmd,
  memberSelfFreezeMembershipCmd,
  memberSelfResumeMembershipCmd,
  publishNewPlanVersionCmd,
  purchaseMembershipCmd,
  resumeMembershipCmd,
  updatePlanStatusCmd,
} from '../../application/membership/membershipHandlers';
import {
  amendTierServiceRequestCmd,
  cancelGuestPassCmd,
  correctGuestPassAttendanceCmd,
  issueGuestPassCmd,
  manageMemberCardCmd,
  markGuestPassAttendanceCmd,
  memberSelfManageCardCmd,
  memberUpgradeTierCmd,
  previewTierPolicyChangeImpactQuery,
  previewTierUpgradeQuery,
  publishCardArtworkVersionCmd,
  publishTierPolicyVersionCmd,
  redeemGuestPassCmd,
  requestTierServiceCmd,
  rescheduleGuestPassCmd,
  revokeGuestPassCmd,
  saveCardArtworkDraftCmd,
  transitionPromotionalOfferStatusCmd,
  updateTierServiceRequestCmd,
  upsertPromotionalOfferCmd,
} from '../../application/membership/tierHandlers';
import {
  acceptWaitlistOfferCmd,
  bookPersonalTrainingAppointmentCmd,
  cancelBookingCmd,
  checkBookingEligibilityQuery,
  createBookingCmd,
  evaluateWaitlistQueueInDraft,
  joinWaitlistCmd,
  leaveWaitlistCmd,
  rejectWaitlistOfferCmd,
  rescheduleBookingCmd,
} from '../../application/operations/bookingHandlers';
import {
  cancelSessionByCenterCmd,
  checkInMemberCmd,
  checkOutMemberCmd,
  correctBookingAttendanceCmd,
  createRecurringSeriesCmd,
  createSessionCmd,
  enterZoneCmd,
  exitZoneCmd,
  markBookingAttendanceCmd,
  previewSessionModificationImpactQuery,
  resolveMaintenanceImpactCaseCmd,
  setEquipmentMaintenanceCmd,
  updateSessionWithScopeCmd,
} from '../../application/operations/schedulingHandlers';
import { MutationContext } from '../../application/shared/transactionBoundary';
import { assertCapability } from '../../domains/identity/rbac';
import {
  AccountingPeriodClosing,
  AttendanceStatus,
  Booking,
  CenterSettings,
  ClassSession,
  CreditBucket,
  Discipline,
  EquipmentTechnicalStatus,
  FacilityClosure,
  FacilityVisit,
  Invoice,
  KinetiqDatabaseState,
  Lead,
  LeadStatus,
  LockerAssignment,
  MaintenanceImpactCase,
  MaintenanceWorkOrder,
  Member,
  MemberDossierRecord,
  Membership,
  MembershipPolicyVersion,
  PaymentMethod,
  PaymentTransaction,
  PlanEntitlement,
  PlanVersion,
  ReceptionShiftHandover,
  RefundTransaction,
  Role,
  ScheduleSeries,
  ServiceOffering,
  ShiftSlot,
  TrainerFitnessAssessment,
  TrialAppointment,
  UserAccount,
  VatInvoiceRecord,
  WaitlistEntry,
  WaitlistOffer,
  ZoneAccess,
} from '../../domains/shared/types';
import { createSeedDatabase } from '../fixtures/seedData';
import { saveAuthoritativeState } from '../persistence/storage';

/**
 * Compatibility Application Service Facade.
 * Orchestrates modular bounded-context command & query handlers under `src/application/`
 * behind one atomic state/persistence boundary.
 */
export class KinetiqServiceGateway implements MutationContext {
  private state: KinetiqDatabaseState;
  private listeners = new Set<(state: KinetiqDatabaseState) => void>();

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

  commit(draft: KinetiqDatabaseState): KinetiqDatabaseState {
    this.state = draft;
    void saveAuthoritativeState(this.state);
    this.notify();
    return this.state;
  }

  // =========================================================================
  // 1. IDENTITY, CRM & TRIAL APPOINTMENTS
  // =========================================================================

  authenticate(email: string, password: string): UserAccount {
    return authenticateAccount(this.state, email, password);
  }

  authenticateWithLogging(email: string, password: string): UserAccount {
    return authenticateAccountWithLoggingCmd(this, email, password);
  }

  updateOwnProfile(
    actor: UserAccount | null,
    patch: Parameters<typeof updateOwnProfileCmd>[2],
  ): UserAccount {
    return updateOwnProfileCmd(this, actor, patch);
  }

  changeOwnPassword(
    actor: UserAccount | null,
    input: Parameters<typeof changeOwnPasswordCmd>[2],
  ): UserAccount {
    return changeOwnPasswordCmd(this, actor, input);
  }

  registerMemberAccount(input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
  }): { account: UserAccount; member: Member } {
    return registerMemberAccountCmd(this, input);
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
    return submitTrialLeadCmd(this, input);
  }

  scheduleTrialAppointment(
    actor: UserAccount | null,
    input: {
      leadId: string;
      sessionId?: string;
      startTime?: string;
      trainerId?: string;
      areaId?: string;
      note?: string;
      idempotencyKey?: string;
    },
  ): TrialAppointment {
    return scheduleTrialAppointmentCmd(this, actor, input);
  }

  rescheduleTrialAppointment(
    actor: UserAccount | null,
    trialAppointmentId: string,
    input: {
      sessionId?: string;
      startTime?: string;
      trainerId?: string;
      areaId?: string;
      note?: string;
    },
  ): { cancelledAppointment: TrialAppointment; newAppointment: TrialAppointment } {
    return rescheduleTrialAppointmentCmd(this, actor, trialAppointmentId, input);
  }

  cancelTrialAppointment(
    actor: UserAccount | null,
    trialAppointmentId: string,
    reason: string,
  ): TrialAppointment {
    return cancelTrialAppointmentCmd(this, actor, trialAppointmentId, reason, (draft, sessionId) => {
      evaluateWaitlistQueueInDraft(draft, sessionId);
    });
  }

  markTrialAttendance(
    actor: UserAccount | null,
    trialAppointmentId: string,
    outcome: 'ARRIVED' | 'COMPLETED' | 'NO_SHOW',
    note?: string,
  ): TrialAppointment {
    return markTrialAttendanceCmd(this, actor, trialAppointmentId, outcome, note, (draft, sessionId) => {
      evaluateWaitlistQueueInDraft(draft, sessionId);
    });
  }

  correctTrialAttendance(
    actor: UserAccount | null,
    input: {
      trialAppointmentId: string;
      targetOutcome: 'ARRIVED' | 'COMPLETED';
      reason: string;
      idempotencyKey?: string;
    },
  ): TrialAppointment {
    return correctTrialAttendanceCmd(this, actor, input);
  }

  updateLeadStatus(
    actor: UserAccount | null,
    leadId: string,
    nextStatus: LeadStatus,
    note: string,
    trialSessionId?: string,
    trialScheduledAt?: string,
    trialAssignedTrainerId?: string,
  ): Lead {
    return updateLeadStatusCmd(
      this,
      actor,
      leadId,
      nextStatus,
      note,
      trialSessionId,
      trialScheduledAt,
      trialAssignedTrainerId,
      (draft, sessionId) => {
        evaluateWaitlistQueueInDraft(draft, sessionId);
      },
    );
  }

  updateLeadConsultation(
    actor: UserAccount | null,
    input: Parameters<typeof updateLeadConsultationCmd>[2],
  ): Lead {
    return updateLeadConsultationCmd(this, actor, input);
  }

  convertLeadToMember(
    actor: UserAccount | null,
    leadId: string,
    options?: { linkExistingMemberId?: string },
  ): { lead: Lead; member: Member; linkedExisting: boolean } {
    return convertLeadToMemberCmd(this, actor, leadId, options);
  }

  getMemberOverview(actor: UserAccount | null, memberId: string) {
    return getMemberOverviewQuery(this.state, actor, memberId);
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
    return createMemberCmd(this, actor, input);
  }

  updateMemberProfile(
    actor: UserAccount | null,
    memberId: string,
    patch: Partial<Pick<Member, 'fullName' | 'phone' | 'address' | 'status' | 'emergencyContact'>>,
  ): Member {
    return updateMemberProfileCmd(this, actor, memberId, patch);
  }

  addMemberNote(actor: UserAccount | null, memberId: string, content: string): Member {
    return addMemberNoteCmd(this, actor, memberId, content);
  }

  previewAccountRoleChangeImpact(actor: UserAccount | null, accountId: string, newRole: Role) {
    return previewAccountRoleChangeImpactQuery(this.state, actor, accountId, newRole);
  }

  updateAccountRole(
    actor: UserAccount | null,
    accountId: string,
    newRole: Role,
    reason?: string,
  ): UserAccount {
    return updateAccountRoleCmd(this, actor, accountId, newRole, reason);
  }

  updateAccountStatus(
    actor: UserAccount | null,
    accountId: string,
    status: UserAccount['status'],
  ): UserAccount {
    return updateAccountStatusCmd(this, actor, accountId, status);
  }

  // =========================================================================
  // 2. MEMBERSHIP & ENTITLEMENT SERVICE
  // =========================================================================

  updatePlanStatus(actor: UserAccount | null, planId: string, isActive: boolean): void {
    updatePlanStatusCmd(this, actor, planId, isActive);
  }

  publishNewPlanVersion(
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
    return publishNewPlanVersionCmd(this, actor, planId, input);
  }

  purchaseMembership(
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
    return purchaseMembershipCmd(this, actor, input);
  }

  previewTierPolicyChangeImpact(
    actor: UserAccount | null,
    input: Parameters<typeof previewTierPolicyChangeImpactQuery>[2],
  ) {
    return previewTierPolicyChangeImpactQuery(this.state, actor, input);
  }

  publishTierPolicyVersion(
    actor: UserAccount | null,
    input: Parameters<typeof publishTierPolicyVersionCmd>[2],
  ) {
    return publishTierPolicyVersionCmd(this, actor, input);
  }

  saveCardArtworkDraft(
    actor: UserAccount | null,
    input: Parameters<typeof saveCardArtworkDraftCmd>[2],
  ) {
    return saveCardArtworkDraftCmd(this, actor, input);
  }

  publishCardArtworkVersion(actor: UserAccount | null, artworkId: string) {
    return publishCardArtworkVersionCmd(this, actor, artworkId);
  }

  manageMemberCard(
    actor: UserAccount | null,
    input: Parameters<typeof manageMemberCardCmd>[2],
  ) {
    return manageMemberCardCmd(this, actor, input);
  }

  memberSelfManageCard(
    actor: UserAccount | null,
    input: Parameters<typeof memberSelfManageCardCmd>[2],
  ) {
    return memberSelfManageCardCmd(this, actor, input);
  }

  previewTierUpgrade(
    actor: UserAccount | null,
    input: Parameters<typeof previewTierUpgradeQuery>[2],
  ) {
    return previewTierUpgradeQuery(this.state, actor, input);
  }

  memberUpgradeTier(
    actor: UserAccount | null,
    input: Parameters<typeof memberUpgradeTierCmd>[2],
  ) {
    return memberUpgradeTierCmd(this, actor, input);
  }

  memberSelfFreezeMembership(
    actor: UserAccount | null,
    membershipId: string,
    reason: string,
  ): { membership: Membership; affectedBookingIds: string[] } {
    return memberSelfFreezeMembershipCmd(this, actor, membershipId, reason, (draft, sessionId) => {
      evaluateWaitlistQueueInDraft(draft, sessionId);
    });
  }

  memberSelfResumeMembership(actor: UserAccount | null, membershipId: string): Membership {
    return memberSelfResumeMembershipCmd(this, actor, membershipId);
  }

  upsertPromotionalOffer(
    actor: UserAccount | null,
    input: Parameters<typeof upsertPromotionalOfferCmd>[2],
  ) {
    return upsertPromotionalOfferCmd(this, actor, input);
  }

  transitionPromotionalOfferStatus(
    actor: UserAccount | null,
    offerId: string,
    nextStatus: Parameters<typeof transitionPromotionalOfferStatusCmd>[3],
    reason: string,
  ) {
    return transitionPromotionalOfferStatusCmd(this, actor, offerId, nextStatus, reason);
  }

  issueGuestPass(
    actor: UserAccount | null,
    input: Parameters<typeof issueGuestPassCmd>[2],
  ) {
    return issueGuestPassCmd(this, actor, input);
  }

  redeemGuestPass(
    actor: UserAccount | null,
    passOrInput: Parameters<typeof redeemGuestPassCmd>[2],
  ) {
    return redeemGuestPassCmd(this, actor, passOrInput);
  }

  cancelGuestPass(actor: UserAccount | null, passId: string, reason: string) {
    return cancelGuestPassCmd(this, actor, passId, reason, (draft, sessionId) => {
      evaluateWaitlistQueueInDraft(draft, sessionId);
    });
  }

  revokeGuestPass(actor: UserAccount | null, passId: string, reason: string) {
    return revokeGuestPassCmd(this, actor, passId, reason, (draft, sessionId) => {
      evaluateWaitlistQueueInDraft(draft, sessionId);
    });
  }

  rescheduleGuestPass(actor: UserAccount | null, passId: string, targetSessionId: string) {
    return rescheduleGuestPassCmd(this, actor, passId, targetSessionId, (draft, sessionId) => {
      evaluateWaitlistQueueInDraft(draft, sessionId);
    });
  }

  markGuestPassAttendance(
    actor: UserAccount | null,
    passId: string,
    outcome: 'COMPLETED' | 'NO_SHOW',
    overrideNote?: string,
  ) {
    return markGuestPassAttendanceCmd(
      this,
      actor,
      passId,
      outcome,
      (draft, sessionId) => {
        evaluateWaitlistQueueInDraft(draft, sessionId);
      },
      overrideNote,
    );
  }

  correctGuestPassAttendance(
    actor: UserAccount | null,
    passId: string,
    targetOutcome: 'ARRIVED' | 'COMPLETED',
    reason: string,
  ) {
    return correctGuestPassAttendanceCmd(this, actor, passId, targetOutcome, reason);
  }

  requestTierService(
    actor: UserAccount | null,
    input: Parameters<typeof requestTierServiceCmd>[2],
  ) {
    return requestTierServiceCmd(this, actor, input);
  }

  updateTierServiceRequest(
    actor: UserAccount | null,
    input: Parameters<typeof updateTierServiceRequestCmd>[2],
  ) {
    return updateTierServiceRequestCmd(this, actor, input);
  }

  amendTierServiceRequest(
    actor: UserAccount | null,
    input: Parameters<typeof amendTierServiceRequestCmd>[2],
  ) {
    return amendTierServiceRequestCmd(this, actor, input);
  }

  freezeMembership(
    actor: UserAccount | null,
    membershipId: string,
    reason: string,
  ): { membership: Membership; affectedBookingIds: string[] } {
    return freezeMembershipCmd(this, actor, membershipId, reason, (draft, sessionId) => {
      evaluateWaitlistQueueInDraft(draft, sessionId);
    });
  }

  resumeMembership(actor: UserAccount | null, membershipId: string): Membership {
    return resumeMembershipCmd(this, actor, membershipId);
  }

  adjustEntitlementBalance(
    actor: UserAccount | null,
    bucketId: string,
    delta: number,
    reason: string,
  ): CreditBucket {
    return adjustEntitlementBalanceCmd(this, actor, bucketId, delta, reason);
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
    return createSessionCmd(this, actor, input);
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
      skipConflicts?: boolean;
    },
  ): { series: ScheduleSeries; createdSessions: ClassSession[]; skippedDates: string[] } {
    return createRecurringSeriesCmd(this, actor, input);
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
    return updateSessionWithScopeCmd(this, actor, sessionId, patch);
  }

  previewSessionModificationImpact(
    sessionId: string,
    patch: { trainerId?: string; areaId?: string; startTime?: string; applyToFutureInSeries?: boolean },
  ) {
    return previewSessionModificationImpactQuery(this.state, sessionId, patch);
  }

  cancelSessionByCenter(actor: UserAccount | null, sessionId: string, reason: string): ClassSession {
    return cancelSessionByCenterCmd(this, actor, sessionId, reason);
  }

  checkBookingEligibility(
    actor: UserAccount | null,
    memberId: string,
    sessionId: string,
    preferredMembershipId?: string,
  ) {
    return checkBookingEligibilityQuery(this.state, actor, memberId, sessionId, preferredMembershipId);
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
    return createBookingCmd(this, actor, input);
  }

  bookPersonalTrainingAppointment(
    actor: UserAccount | null,
    input: {
      memberId: string;
      serviceId: string;
      trainerId: string;
      startTime: string;
      preferredMembershipId?: string;
      idempotencyKey?: string;
    },
  ): { session: ClassSession; booking: Booking } {
    return bookPersonalTrainingAppointmentCmd(this, actor, input);
  }

  cancelBooking(
    actor: UserAccount | null,
    bookingId: string,
    reason?: string,
    idempotencyKey?: string,
  ): { booking: Booking; policyApplied: 'TIMELY_RESTORED' | 'LATE_FORFEITED'; offerCreated?: WaitlistOffer } {
    return cancelBookingCmd(this, actor, bookingId, reason, idempotencyKey);
  }

  rescheduleBooking(
    actor: UserAccount | null,
    input: {
      bookingId: string;
      targetSessionId: string;
      preferredMembershipId?: string;
      reason?: string;
      idempotencyKey?: string;
    },
  ): { cancelledBooking: Booking; newBooking: Booking } {
    return rescheduleBookingCmd(this, actor, input);
  }

  joinWaitlist(actor: UserAccount | null, memberId: string, sessionId: string): WaitlistEntry {
    return joinWaitlistCmd(this, actor, memberId, sessionId);
  }

  leaveWaitlist(actor: UserAccount | null, waitlistEntryId: string): WaitlistEntry {
    return leaveWaitlistCmd(this, actor, waitlistEntryId);
  }

  acceptWaitlistOffer(actor: UserAccount | null, offerId: string): Booking {
    return acceptWaitlistOfferCmd(this, actor, offerId);
  }

  rejectWaitlistOffer(
    actor: UserAccount | null,
    offerId: string,
  ): { offer: WaitlistOffer; promotedOffer?: WaitlistOffer } {
    return rejectWaitlistOfferCmd(this, actor, offerId);
  }

  checkInMember(
    actor: UserAccount | null,
    input: { memberIdOrQr: string; method: FacilityVisit['method']; bookingIdToArrive?: string },
  ): FacilityVisit & {
    classArrivalResult?: { status: 'ARRIVED' | 'REJECTED'; messageVi: string; messageEn: string };
  } {
    return checkInMemberCmd(this, actor, input);
  }

  enterZone(
    actor: UserAccount | null,
    input: { visitId: string; areaId: string; bookingId?: string },
  ): ZoneAccess {
    return enterZoneCmd(this, actor, input);
  }

  exitZone(actor: UserAccount | null, zoneAccessId: string): ZoneAccess {
    return exitZoneCmd(this, actor, zoneAccessId);
  }

  checkOutMember(actor: UserAccount | null, visitId: string): FacilityVisit {
    return checkOutMemberCmd(this, actor, visitId);
  }

  markBookingAttendance(
    actor: UserAccount | null,
    bookingId: string,
    status: Extract<AttendanceStatus, 'PRESENT' | 'ABSENT' | 'EXCUSED_ABSENCE' | 'NO_SHOW'>,
    note?: string,
  ): Booking {
    return markBookingAttendanceCmd(this, actor, bookingId, status, note);
  }

  correctBookingAttendance(
    actor: UserAccount | null,
    bookingId: string,
    targetStatus: 'PRESENT' | 'EXCUSED_ABSENCE',
    reason: string,
  ): Booking {
    return correctBookingAttendanceCmd(this, actor, bookingId, targetStatus, reason);
  }

  setEquipmentMaintenance(
    actor: UserAccount | null,
    equipmentId: string,
    targetStatus: EquipmentTechnicalStatus,
    titleVi: string,
    description: string,
  ): { workOrder?: MaintenanceWorkOrder; impactCases: MaintenanceImpactCase[] } {
    return setEquipmentMaintenanceCmd(this, actor, equipmentId, targetStatus, titleVi, description);
  }

  resolveMaintenanceImpactCase(
    actor: UserAccount | null,
    caseId: string,
    action: 'CANCEL_EXCESS_BOOKINGS' | 'MARK_RESOLVED',
    notes: string,
  ): MaintenanceImpactCase {
    return resolveMaintenanceImpactCaseCmd(this, actor, caseId, action, notes);
  }

  // =========================================================================
  // 4. BILLING, CATALOG, SETTINGS, CLOSURES & DEMO CLOCK
  // =========================================================================

  processRefund(
    actor: UserAccount | null,
    input: { paymentId: string; amountVnd: number; reason: string; idempotencyKey?: string },
  ): RefundTransaction {
    return processRefundCmd(this, actor, input);
  }

  markNotificationRead(actor: UserAccount | null, notificationId: string): void {
    markNotificationReadCmd(this, actor, notificationId);
  }

  markAllNotificationsRead(actor: UserAccount | null): void {
    markAllNotificationsReadCmd(this, actor);
  }

  updateDiscipline(
    actor: UserAccount | null,
    disciplineId: string,
    patch: Partial<Pick<Discipline, 'nameVi' | 'nameEn' | 'isActive'>>,
  ): Discipline {
    return updateDisciplineCmd(this, actor, disciplineId, patch);
  }

  updateServiceOffering(
    actor: UserAccount | null,
    serviceId: string,
    patch: Partial<Pick<ServiceOffering, 'durationMinutes' | 'cleaningBufferMinutes' | 'defaultCapacity' | 'isActive'>>,
  ): ServiceOffering {
    return updateServiceOfferingCmd(this, actor, serviceId, patch);
  }

  previewCenterSettingsImpact(patch: Partial<Pick<CenterSettings, 'openHour' | 'closeHour'>>) {
    return previewCenterSettingsImpactQuery(this.state, patch);
  }

  updateCenterSettings(
    actor: UserAccount | null,
    patch: Partial<Omit<CenterSettings, 'timezone'>>,
    resolutionStrategy: 'BLOCK_IF_CONFLICT' | 'CANCEL_AND_RESTORE_IMPACTED' = 'BLOCK_IF_CONFLICT',
    idempotencyKey?: string,
  ): CenterSettings {
    return updateCenterSettingsCmd(this, actor, patch, resolutionStrategy, idempotencyKey);
  }

  previewFacilityClosureImpact(input: { areaId?: string; startTime: string; endTime: string }) {
    return previewFacilityClosureImpactQuery(this.state, input);
  }

  createFacilityClosure(
    actor: UserAccount | null,
    input: Omit<FacilityClosure, 'id'> & {
      handleAffectedSessions?: 'CANCEL_AND_RESTORE' | 'BLOCK_IF_CONFLICT';
    },
  ): FacilityClosure & { cancelledSessionIds: string[] } {
    return createFacilityClosureCmd(this, actor, input);
  }

  deleteFacilityClosure(actor: UserAccount | null, closureId: string): void {
    deleteFacilityClosureCmd(this, actor, closureId);
  }

  advanceDemoClock(actor: UserAccount | null, minutesDelta: number): KinetiqDatabaseState {
    return advanceDemoClockCmd(this, actor, minutesDelta);
  }

  syncDemoClockToNow(actor: UserAccount | null): KinetiqDatabaseState {
    return syncDemoClockToNowCmd(this, actor);
  }

  // =========================================================================
  // 5. ENTERPRISE DEPARTMENT WORKFLOWS
  // =========================================================================

  logShiftHandover(
    actor: UserAccount | null,
    input: {
      shiftDate: string;
      shiftSlot: ShiftSlot;
      receivedByName: string;
      openingCashVnd: number;
      actualCashCountedVnd: number;
      notes?: string;
    },
  ): ReceptionShiftHandover {
    return logShiftHandoverCmd(this, actor, input);
  }

  upsertMemberDossier(
    actor: UserAccount | null,
    input: {
      memberId: string;
      contractSigned: boolean;
      idCardVerified: boolean;
      idCardLast4?: string;
      parqCompleted: boolean;
      medicalNotes?: string;
      physicalCardIssued: boolean;
    },
  ): MemberDossierRecord {
    return upsertMemberDossierCmd(this, actor, input);
  }

  assignLocker(
    actor: UserAccount | null,
    input: {
      lockerCode: string;
      memberId: string;
      visitId?: string;
      towelsIssued?: number;
    },
  ): LockerAssignment {
    return assignLockerCmd(this, actor, input);
  }

  returnLocker(actor: UserAccount | null, assignmentId: string): LockerAssignment {
    return returnLockerCmd(this, actor, assignmentId);
  }

  issueVatInvoice(
    actor: UserAccount | null,
    input: {
      invoiceId: string;
      buyerCompanyName: string;
      taxCode: string;
      buyerAddress: string;
      buyerEmail: string;
      vatRatePercent: 8 | 10;
    },
  ): VatInvoiceRecord {
    return issueVatInvoiceCmd(this, actor, input);
  }

  closeAccountingPeriod(
    actor: UserAccount | null,
    input: {
      periodLabel: string;
      dateFrom: string;
      dateTo: string;
      note?: string;
    },
  ): AccountingPeriodClosing {
    return closeAccountingPeriodCmd(this, actor, input);
  }

  recordFitnessAssessment(
    actor: UserAccount | null,
    input: Parameters<typeof recordFitnessAssessmentCmd>[2],
  ): TrainerFitnessAssessment {
    return recordFitnessAssessmentCmd(this, actor, input);
  }

  recordOperatingExpense(
    actor: UserAccount | null,
    input: Parameters<typeof recordOperatingExpenseCmd>[2],
  ) {
    return recordOperatingExpenseCmd(this, actor, input);
  }

  transitionOperatingExpense(
    actor: UserAccount | null,
    expenseId: string,
    action: Parameters<typeof transitionOperatingExpenseCmd>[3],
    note?: string,
  ) {
    return transitionOperatingExpenseCmd(this, actor, expenseId, action, note);
  }

  collectOutstandingInvoice(
    actor: UserAccount | null,
    input: Parameters<typeof collectOutstandingInvoiceCmd>[2],
  ) {
    return collectOutstandingInvoiceCmd(this, actor, input);
  }

  cancelPendingInvoice(
    actor: UserAccount | null,
    input: Parameters<typeof cancelPendingInvoiceCmd>[2],
  ) {
    return cancelPendingInvoiceCmd(this, actor, input);
  }

  voidVatInvoice(
    actor: UserAccount | null,
    input: Parameters<typeof voidVatInvoiceCmd>[2],
  ) {
    return voidVatInvoiceCmd(this, actor, input);
  }

  addTrainerUnavailability(
    actor: UserAccount | null,
    input: Parameters<typeof addTrainerUnavailabilityCmd>[2],
  ) {
    return addTrainerUnavailabilityCmd(this, actor, input);
  }

  updateSystemGovernanceConfig(
    actor: UserAccount | null,
    patch: Parameters<typeof updateSystemGovernanceConfigCmd>[2],
    reason: string,
  ) {
    return updateSystemGovernanceConfigCmd(this, actor, patch, reason);
  }

  resetAccountPasswordByAdmin(
    actor: UserAccount | null,
    input: Parameters<typeof resetAccountPasswordByAdminCmd>[2],
  ) {
    return resetAccountPasswordByAdminCmd(this, actor, input);
  }

  unlockAccountByAdmin(
    actor: UserAccount | null,
    input: Parameters<typeof unlockAccountByAdminCmd>[2],
  ) {
    return unlockAccountByAdminCmd(this, actor, input);
  }

  broadcastSystemAnnouncement(
    actor: UserAccount | null,
    input: Parameters<typeof broadcastSystemAnnouncementCmd>[2],
  ) {
    return broadcastSystemAnnouncementCmd(this, actor, input);
  }

  resetToSeed(actor: UserAccount | null): KinetiqDatabaseState {
    if (actor) {
      assertCapability(actor, 'CONTROL_DEMO_CLOCK');
    }
    const fresh = createSeedDatabase();
    this.replaceState(fresh, true);
    return fresh;
  }
}

export const serviceGateway = new KinetiqServiceGateway();
