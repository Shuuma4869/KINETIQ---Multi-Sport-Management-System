export type Locale = 'vi' | 'en';

export type Role =
  | 'PUBLIC'
  | 'MEMBER'
  | 'RECEPTIONIST'
  | 'TRAINER'
  | 'ACCOUNTANT'
  | 'MANAGER'
  | 'SYSTEM_ADMIN';

export type DeliveryMode = 'OPEN_ACCESS' | 'GROUP_CLASS' | 'APPOINTMENT';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';

export type LeadStatus =
  | 'NEW'
  | 'CONTACTED'
  | 'TRIAL_SCHEDULED'
  | 'TRIAL_COMPLETED'
  | 'CONVERTED'
  | 'NOT_INTERESTED'
  | 'CLOSED'
  | 'CANCELLED';

export type MembershipStatus =
  | 'PENDING_PAYMENT'
  | 'SCHEDULED'
  | 'ACTIVE'
  | 'FROZEN'
  | 'EXPIRED'
  | 'TERMINATED'
  | 'CANCELLED';

export type EntitlementModel = 'UNLIMITED' | 'FIXED_CREDITS' | 'SHARED_CREDITS';

export type LedgerTxType =
  | 'ISSUE'
  | 'RESERVE'
  | 'RELEASE'
  | 'CONSUME'
  | 'FORFEIT'
  | 'ADJUST'
  | 'EXPIRE';

export type SessionStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED' | 'COMPLETED';

export type BookingStatus =
  | 'CONFIRMED'
  | 'CANCELLED_TIMELY'
  | 'CANCELLED_LATE'
  | 'CANCELLED_BY_CENTER'
  | 'ATTENDED'
  | 'NO_SHOW'
  | 'EXCUSED_ABSENCE';

export type WaitlistStatus =
  | 'WAITING'
  | 'OFFERED'
  | 'ACCEPTED'
  | 'EXPIRED'
  | 'LEFT'
  | 'CANCELLED';

export type EquipmentTechnicalStatus =
  | 'OPERATIONAL'
  | 'OUT_OF_SERVICE'
  | 'UNDER_MAINTENANCE'
  | 'RETIRED';

export type EquipmentAllocationStatus = 'AVAILABLE' | 'HELD' | 'RESERVED' | 'IN_USE';

export type PaymentMethod =
  | 'CASH'
  | 'BANK_TRANSFER'
  | 'ONLINE_DEMO_SUCCESS'
  | 'ONLINE_DEMO_FAIL';

export type PaymentStatus =
  | 'PENDING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED';

export type InvoiceStatus = 'UNPAID' | 'PAID' | 'FAILED' | 'VOID' | 'REFUNDED' | 'PARTIALLY_REFUNDED';

export type AttendanceStatus =
  | 'PENDING'
  | 'ARRIVED'
  | 'PRESENT'
  | 'ABSENT'
  | 'EXCUSED_ABSENCE'
  | 'NO_SHOW';

export type BusinessErrorCode =
  | 'MEMBERSHIP_EXPIRED'
  | 'MEMBERSHIP_FROZEN'
  | 'DISCIPLINE_NOT_ALLOWED'
  | 'INSUFFICIENT_CREDITS'
  | 'MEMBER_SCHEDULE_CONFLICT'
  | 'TRAINER_UNAVAILABLE'
  | 'RESOURCE_UNAVAILABLE'
  | 'SESSION_FULL'
  | 'DUPLICATE_BOOKING'
  | 'OFFER_EXPIRED'
  | 'DUPLICATE_CHECK_IN'
  | 'PAYMENT_FAILED'
  | 'REFUND_NOT_ALLOWED'
  | 'PERMISSION_DENIED'
  | 'STALE_VERSION'
  | 'VALIDATION_ERROR'
  | 'ATTENDANCE_WINDOW_CLOSED'
  | 'DUPLICATE_CONTACT'
  | 'NOT_FOUND';

export interface Discipline {
  id: string;
  slug: string;
  nameVi: string;
  nameEn: string;
  taglineVi: string;
  taglineEn: string;
  descriptionVi: string;
  descriptionEn: string;
  colorHex: string;
  softColorHex: string;
  supportedModes: DeliveryMode[];
  requiresSpecificEquipmentType?: string;
  defaultDifficulty: 'BEGINNER' | 'INTERMEDIATE' | 'ALL_LEVELS' | 'ADVANCED';
  isActive: boolean;
  assetKey: string;
}

export interface ServiceOffering {
  id: string;
  disciplineId: string;
  code: string;
  nameVi: string;
  nameEn: string;
  descriptionVi: string;
  descriptionEn: string;
  deliveryMode: DeliveryMode;
  durationMinutes: number;
  cleaningBufferMinutes: number;
  defaultCapacity: number;
  creditCost: number;
  requiresEquipmentType?: string;
  difficulty: 'BEGINNER' | 'INTERMEDIATE' | 'ALL_LEVELS' | 'ADVANCED';
  isActive: boolean;
}

export interface TrainingArea {
  id: string;
  code: string;
  nameVi: string;
  nameEn: string;
  areaSqm: number;
  capacity: number;
  exclusiveForGroupClass: boolean;
  supportedDisciplineIds: string[];
  floorBounds: { x: number; y: number; w: number; h: number };
  spatial3D: { x: number; z: number; w: number; d: number; color: string };
  descriptionVi: string;
  descriptionEn: string;
  assetKey: string;
}

export interface EquipmentItem {
  id: string;
  code: string;
  nameVi: string;
  nameEn: string;
  equipmentType: string;
  areaId: string;
  technicalStatus: EquipmentTechnicalStatus;
  allocationStatus: EquipmentAllocationStatus;
  serialNumber: string;
  lastServicedAt: string;
  notes?: string;
  spatialPos: { x: number; y: number; z: number; rotY?: number };
}

export interface ResourceAllocation {
  id: string;
  resourceKind: 'ROOM' | 'EQUIPMENT' | 'TRAINER';
  resourceId: string;
  sessionId?: string;
  bookingId?: string;
  holdId?: string;
  startTime: string;
  endTime: string;
  bufferEndTime: string;
  status: 'HELD' | 'RESERVED' | 'RELEASED';
}

export interface MaintenanceWorkOrder {
  id: string;
  equipmentId: string;
  reportedByStaffId: string;
  titleVi: string;
  titleEn: string;
  description: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  createdAt: string;
  resolvedAt?: string;
  estimatedCompletionAt?: string;
}

export interface MaintenanceImpactCase {
  id: string;
  workOrderId: string;
  equipmentId: string;
  sessionId: string;
  impactedBookingIds: string[];
  impactedTrialIds?: string[];
  impactedGuestPassIds?: string[];
  previousEffectiveCapacity: number;
  newEffectiveCapacity: number;
  autoReassignedCount: number;
  resolutionStatus: 'PENDING_MANAGER_DECISION' | 'REASSIGNED' | 'PARTIAL_CANCELLED' | 'RESOLVED';
  resolutionNotes?: string;
  createdAt: string;
  resolvedByStaffId?: string;
  resolvedAt?: string;
}

export interface FacilityClosure {
  id: string;
  titleVi: string;
  titleEn: string;
  areaId?: string;
  startTime: string;
  endTime: string;
  reason: string;
}

export interface AccessWindowRule {
  allowedStartHm: string; // e.g. "06:00"
  allowedEndHm: string;   // e.g. "16:00"
  allowedWeekdays?: number[]; // 0 = Sun .. 6 = Sat
}

export interface TrainerAvailability {
  id: string;
  trainerId: string;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  startHour: string; // "07:00"
  endHour: string; // "20:00"
  breakStartHour?: string; // e.g. "12:00"
  breakEndHour?: string;   // e.g. "13:00"
  isAvailableForPT: boolean;
}

export interface TrainerUnavailability {
  id: string;
  trainerId: string;
  startTime: string;
  endTime: string;
  reason: string;
  createdAt?: string;
}

export interface TrainerProfile {
  id: string;
  staffId: string;
  fullName: string;
  email: string;
  phone: string;
  bioVi: string;
  bioEn: string;
  yearsExperience: number;
  qualifiedDisciplineIds: string[];
  certifications: string[];
  specialtiesVi: string[];
  specialtiesEn: string[];
  avatarCode: string;
  ratingDemo: number;
  isFeatured: boolean;
  status?: AccountStatus;
}

export interface StaffMember {
  id: string;
  accountId: string;
  fullName: string;
  role: Exclude<Role, 'PUBLIC' | 'MEMBER'>;
  email: string;
  phone: string;
  departmentVi: string;
  departmentEn: string;
  status: AccountStatus;
  joinedAt: string;
}

export interface UserAccount {
  id: string;
  email: string;
  passwordDemo: string;
  role: Role;
  displayName: string;
  memberId?: string;
  staffId?: string;
  trainerId?: string;
  status: AccountStatus;
  passwordUpdatedAt?: string;
  failedLoginAttempts?: number;
  lockedUntil?: string;
  lastLoginAt?: string;
}

export interface MemberNote {
  id: string;
  authorStaffId: string;
  content: string;
  createdAt: string;
}

export interface Member {
  id: string;
  memberCode: string;
  fullName: string;
  phone: string;
  email: string;
  gender: 'F' | 'M' | 'OTHER';
  dateOfBirth: string;
  address: string;
  status: AccountStatus;
  joinedAt: string;
  qrToken: string;
  emergencyContact: string;
  preferredDisciplineIds: string[];
  leadOriginId?: string;
  notes: MemberNote[];
  version: number;
}

export interface LeadActivity {
  id: string;
  actorId: string;
  note: string;
  fromStatus?: LeadStatus;
  toStatus: LeadStatus;
  createdAt: string;
}

export interface Lead {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  interestedDisciplineId: string;
  preferredTimeSlot: string;
  message?: string;
  consentAccepted: boolean;
  status: LeadStatus;
  source: 'WEBSITE_TRIAL' | 'WALK_IN' | 'PHONE' | 'REFERRAL';
  trialSessionId?: string;
  trialScheduledAt?: string;
  trialAssignedTrainerId?: string;
  convertedMemberId?: string;
  assignedStaffId?: string;
  createdAt: string;
  updatedAt: string;
  activities: LeadActivity[];
}

export interface PlanEntitlement {
  id: string;
  model: EntitlementModel;
  disciplineIds: string[];
  deliveryModes: DeliveryMode[];
  totalCredits: number | null; // null when UNLIMITED
  accessWindow?: AccessWindowRule;
  labelVi: string;
  labelEn: string;
}

export interface MembershipPolicyVersion {
  id: string;
  cancellationDeadlineHours: number;
  lateCancelForfeitsCredit: boolean;
  noShowForfeitsCredit: boolean;
  waitlistOfferDurationMinutes: number;
  allowFreeze: boolean;
  maxFreezeDays: number;
  bookingAdvanceDays: number;
}

export interface PlanVersion {
  id: string;
  planId: string;
  versionNumber: number;
  priceVnd: number;
  durationDays: number;
  entitlements: PlanEntitlement[];
  policy: MembershipPolicyVersion;
  effectiveFrom: string;
  isCurrent: boolean;
  changeNote?: string;
}

export interface MembershipPlan {
  id: string;
  code: string;
  nameVi: string;
  nameEn: string;
  summaryVi: string;
  summaryEn: string;
  badgeText?: string;
  badgeTextVi?: string;
  badgeTextEn?: string;
  isFeatured: boolean;
  isActive: boolean;
  currentVersionId: string;
  versions: PlanVersion[];
}

export interface Membership {
  id: string;
  memberId: string;
  planId: string;
  planVersionId: string;
  planNameSnapshotVi: string;
  planNameSnapshotEn: string;
  pricePaidSnapshotVnd: number;
  policySnapshot: MembershipPolicyVersion;
  status: MembershipStatus;
  purchasedAt: string;
  startsAt: string;
  endsAt: string;
  frozenAt?: string;
  freezeDaysAccumulated: number;
  orderId: string;
  version: number;
}

export interface CreditBucket {
  id: string;
  membershipId: string;
  memberId: string;
  entitlementId: string;
  model: EntitlementModel;
  disciplineIds: string[];
  deliveryModes: DeliveryMode[];
  initialCredits: number | null;
  availableCredits: number | null;
  reservedCredits: number;
  consumedCredits: number;
  forfeitedCredits: number;
  expiredCredits: number;
  accessWindow?: AccessWindowRule;
  validFrom: string;
  validUntil: string;
}

export interface CreditReservation {
  id: string;
  bucketId: string;
  bookingId: string;
  memberId: string;
  amount: number;
  status: 'RESERVED' | 'CONSUMED' | 'RELEASED' | 'FORFEITED';
  createdAt: string;
  updatedAt: string;
}

export interface EntitlementTransaction {
  id: string;
  bucketId: string;
  membershipId: string;
  memberId: string;
  type: LedgerTxType;
  amount: number;
  bookingId?: string;
  actorId: string;
  reason: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface FreezeRequest {
  id: string;
  membershipId: string;
  memberId: string;
  requestedByActorId: string;
  reason: string;
  startsAt: string;
  resumedAt?: string;
  affectedBookingIds: string[];
  status: 'ACTIVE_FREEZE' | 'RESUMED';
}

export interface ScheduleSeries {
  id: string;
  serviceId: string;
  disciplineId: string;
  areaId: string;
  trainerId: string;
  weekdays: number[];
  startTimeLocal: string; // "18:00"
  durationMinutes: number;
  effectiveFrom: string;
  effectiveUntil: string;
  configuredCapacity: number;
  status: 'ACTIVE' | 'PAUSED';
}

export interface ClassSession {
  id: string;
  seriesId?: string;
  serviceId: string;
  disciplineId: string;
  deliveryMode: DeliveryMode;
  areaId: string;
  trainerId: string;
  titleVi: string;
  titleEn: string;
  startTime: string;
  endTime: string;
  cleaningBufferMinutes: number;
  configuredCapacity: number;
  allocatedEquipmentIds: string[];
  status: SessionStatus;
  isTrialEligible: boolean;
  notes?: string;
  version: number;
}

export interface Booking {
  id: string;
  memberId: string;
  sessionId: string;
  membershipId: string;
  bucketId: string;
  creditReservationId?: string;
  allocatedEquipmentId?: string;
  status: BookingStatus;
  bookedByActorId: string;
  bookedAt: string;
  cancelledAt?: string;
  cancellationReason?: string;
  attendanceStatus: AttendanceStatus;
  attendanceMarkedAt?: string;
  attendanceMarkedByStaffId?: string;
  idempotencyKey?: string;
  version: number;
}

export interface BookingHold {
  id: string;
  sessionId: string;
  memberId: string;
  allocatedEquipmentId?: string;
  expiresAt: string;
  status: 'ACTIVE' | 'CONVERTED' | 'EXPIRED' | 'RELEASED';
}

export interface WaitlistEntry {
  id: string;
  sessionId: string;
  memberId: string;
  membershipId: string;
  joinedAt: string;
  position: number;
  status: WaitlistStatus;
}

export interface WaitlistOffer {
  id: string;
  waitlistEntryId: string;
  sessionId: string;
  memberId: string;
  holdId: string;
  offeredAt: string;
  expiresAt: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED';
}

export interface FacilityVisit {
  id: string;
  memberId: string;
  checkedInAt: string;
  checkedOutAt?: string;
  checkedInByStaffId: string;
  method: 'QR_SCAN' | 'MANUAL_CODE' | 'RECEPTION_SEARCH';
  membershipIdUsed: string;
  status: 'IN_FACILITY' | 'CHECKED_OUT';
}

export interface ZoneAccess {
  id: string;
  visitId: string;
  memberId: string;
  areaId: string;
  disciplineId?: string;
  membershipIdUsed?: string;
  bookingId?: string;
  enteredAt: string;
  exitedAt?: string;
  status?: 'IN_ZONE' | 'EXITED';
}

export interface AttendanceRecord {
  id: string;
  bookingId: string;
  sessionId: string;
  memberId: string;
  trainerStaffId: string;
  status: AttendanceStatus;
  markedAt: string;
  note?: string;
}

export interface AppliedDiscountSnapshot {
  offerCode?: string;
  offerTitleVi?: string;
  offerTitleEn?: string;
  discountType?: 'PERCENT' | 'FIXED_VND';
  discountValue?: number;
  maxDiscountVnd?: number;
  stackableWithTierDiscount?: boolean;
  addonDiscountPercent?: number;
  explanationVi: string;
  explanationEn: string;
}

export interface Order {
  id: string;
  memberId: string;
  planId: string;
  planVersionId: string;
  originalAmountVnd?: number;
  discountAmountVnd?: number;
  appliedOfferId?: string;
  appliedTierPolicyVersionId?: string;
  memberTierSnapshot?: MembershipTierCode;
  appliedDiscountSnapshot?: AppliedDiscountSnapshot;
  amountVnd: number;
  status: 'OPEN' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  createdByActorId: string;
  createdAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  orderId: string;
  memberId: string;
  originalAmountVnd?: number;
  discountAmountVnd?: number;
  appliedOfferId?: string;
  appliedTierPolicyVersionId?: string;
  memberTierSnapshot?: MembershipTierCode;
  appliedDiscountSnapshot?: AppliedDiscountSnapshot;
  amountVnd: number;
  collectedAmountVnd: number;
  refundedAmountVnd: number;
  status: InvoiceStatus;
  issuedAt: string;
  dueAt: string;
  descriptionVi: string;
  descriptionEn: string;
}

export interface PaymentTransaction {
  id: string;
  invoiceId: string;
  orderId: string;
  memberId: string;
  method: PaymentMethod;
  amountVnd: number;
  status: PaymentStatus;
  idempotencyKey?: string;
  failureReason?: string;
  processedByActorId: string;
  createdAt: string;
}

export interface RefundApproval {
  id: string;
  refundId: string;
  approvedByStaffId: string;
  reason: string;
  approvedAt: string;
}

export interface RefundTransaction {
  id: string;
  paymentId: string;
  invoiceId: string;
  memberId: string;
  amountVnd: number;
  reason: string;
  requestedByActorId: string;
  approvalId: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  recipientActorId: string;
  category:
    | 'BOOKING'
    | 'WAITLIST'
    | 'MEMBERSHIP'
    | 'BILLING'
    | 'SCHEDULE'
    | 'MAINTENANCE'
    | 'SYSTEM';
  titleVi: string;
  titleEn: string;
  bodyVi: string;
  bodyEn: string;
  linkTo: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorRole: Role;
  action: string;
  entityType: string;
  entityId: string;
  previousState?: string;
  newState?: string;
  reason?: string;
  timestamp: string;
}

export type TrialAppointmentStatus =
  | 'REQUESTED'
  | 'SCHEDULED'
  | 'ARRIVED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW'
  | 'RESCHEDULED';

export interface TrialAppointment {
  id: string;
  leadId: string;
  sessionId?: string;
  serviceId?: string;
  disciplineId: string;
  areaId?: string;
  trainerId?: string;
  allocatedEquipmentId?: string;
  historicalEquipmentId?: string;
  startTime: string;
  endTime: string;
  status: TrialAppointmentStatus;
  attendanceOutcome?: 'ARRIVED' | 'COMPLETED' | 'NO_SHOW';
  arrivedAt?: string;
  completedAt?: string;
  noShowMarkedAt?: string;
  createdByActorId: string;
  convertedMemberId?: string;
  cancellationReason?: string;
  rescheduledToId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CommandIdempotencyRecord {
  key: string;
  command: string;
  actorId: string;
  payloadDigest: string;
  status: 'SUCCEEDED' | 'FAILED';
  resultSummary?: {
    entityId?: string;
    secondaryId?: string;
    tertiaryId?: string;
    errorCode?: BusinessErrorCode;
  };
  createdAt: string;
}

export interface CenterSettings {
  centerName: string;
  addressVi: string;
  addressEn: string;
  timezone: 'Asia/Ho_Chi_Minh';
  openHour: string;
  closeHour: string;
  cancellationDeadlineHours: number;
  waitlistOfferDurationMinutes: number;
  classArrivalOpenBeforeMinutes: number;
  attendanceOpenBeforeMinutes: number;
  attendanceCloseAfterMinutes?: number;
  noShowFinalizeAfterMinutes: number;
  cleaningBufferDefaultMinutes: number;
  expiringSoonThresholdDays?: number;
  contactEmail?: string;
  contactPhone?: string;
}

// ============================================================================
// PHASE 7 — KINETIQ MEMBERSHIP IDENTITY, TIER, CARD & BENEFIT DOMAIN
// ============================================================================

export type MembershipTierCode = 'CORE' | 'PRO' | 'ELITE' | 'APEX';

export type MembershipCollectionId = 'PLATINUM_COLLECTION' | 'BLACK_GOLD_COLLECTION';

export type MembershipStanding =
  | 'REGISTERED'
  | 'ACTIVE'
  | 'EXPIRING_SOON'
  | 'FROZEN'
  | 'EXPIRED'
  | 'SUSPENDED'
  | 'TERMINATED';

export type MembershipCardStatus =
  | 'PENDING_ISSUANCE'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'EXPIRED'
  | 'REVOKED'
  | 'REPLACED';

export type PromotionalOfferStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'ACTIVE'
  | 'PAUSED'
  | 'EXPIRED'
  | 'ARCHIVED';

export type GuestPassStatus =
  | 'UNACTIVATED'
  | 'ISSUED'
  | 'RESERVED'
  | 'ARRIVED'
  | 'PARTIALLY_USED'
  | 'COMPLETED'
  | 'USED'
  | 'CANCELLED'
  | 'REVOKED'
  | 'NO_SHOW'
  | 'EXPIRED';

export type GuestPassMode = 'FACILITY_VISIT' | 'SESSION_PASS';

export type CardFinishPreset =
  | 'SATIN_PLATINUM'
  | 'BRUSHED_TITANIUM'
  | 'CARBON_BRUSHED_GOLD'
  | 'OBSIDIAN_MIRROR_GOLD';

export type CardEmblemVariant =
  | 'MINIMAL_BAR'
  | 'TWIN_CHEVRON'
  | 'HEX_CREST'
  | 'SOVEREIGN_APEX';

export type CardEngravingPattern =
  | 'LINEAR_PRECISION'
  | 'ANISOTROPIC_GRID'
  | 'RADIAL_STRATA'
  | 'GUILLOCHE_WAVE';

export interface MembershipTier {
  id: string;
  code: MembershipTierCode;
  rank: number;
  collection: MembershipCollectionId;
  nameVi: string;
  nameEn: string;
  subtitleVi: string;
  subtitleEn: string;
  descriptionVi: string;
  descriptionEn: string;
  activeArtworkVersionId: string;
  isActive: boolean;
}

export interface MembershipTierPolicyVersion {
  id: string;
  tierId: string;
  tierCode: MembershipTierCode;
  versionNumber: number;
  eligiblePlanIds: string[];
  requiresMultiContractCount?: number;
  requiresMultiContractMinTierCode?: MembershipTierCode;
  bookingAdvanceDays: number;
  addonDiscountPercent: number;
  monthlyGuestPassAllowance: number;
  consultationVi: string;
  consultationEn: string;
  supportVi: string;
  supportEn: string;
  freezePolicyVi?: string;
  freezePolicyEn?: string;
  renewalPolicyVi?: string;
  renewalPolicyEn?: string;
  upgradePolicyVi?: string;
  upgradePolicyEn?: string;
  cancellationPolicyVi?: string;
  cancellationPolicyEn?: string;
  effectiveFrom: string;
  effectiveUntil?: string;
  isCurrent: boolean;
  createdByActorId: string;
  changeReason: string;
}

export interface CardArtworkVersion {
  id: string;
  tierId: string;
  tierCode: MembershipTierCode;
  versionNumber: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  finishPreset: CardFinishPreset;
  emblemVariant: CardEmblemVariant;
  engravingPattern: CardEngravingPattern;
  showMemberCode: boolean;
  showValidUntil: boolean;
  showQrOnBack: boolean;
  accentHex: string;
  note: string;
  createdByActorId: string;
  createdAt: string;
  publishedAt?: string;
}

export interface MembershipCard {
  id: string;
  cardNumber: string;
  memberId: string;
  tierId: string;
  tierCode: MembershipTierCode;
  status: MembershipCardStatus;
  issuedAt: string;
  validUntil?: string;
  artworkVersionId: string;
  replacesCardId?: string;
  statusReason?: string;
  updatedAt: string;
}

export interface TierAssignment {
  id: string;
  memberId: string;
  tierId: string;
  tierCode: MembershipTierCode;
  policyVersionId: string;
  sourceMembershipIds: string[];
  effectiveFrom: string;
  effectiveUntil?: string;
  reason: string;
  createdAt: string;
}

export interface PromotionalOffer {
  id: string;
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
  totalRedeemedCount: number;
  stackableWithTierDiscount: boolean;
  validFrom: string;
  validUntil: string;
  status: PromotionalOfferStatus;
  createdByActorId: string;
  createdAt: string;
  updatedAt: string;
}

export interface BenefitUsageRecord {
  id: string;
  memberId: string;
  tierCode: MembershipTierCode;
  benefitKind: 'TIER_DISCOUNT' | 'PROMO_OFFER' | 'GUEST_PASS' | 'PRIORITY_BOOKING';
  policyVersionId?: string;
  offerId?: string;
  guestPassId?: string;
  orderId?: string;
  invoiceId?: string;
  bookingId?: string;
  originalAmountVnd?: number;
  discountAmountVnd?: number;
  finalAmountVnd?: number;
  appliedDiscountSnapshot?: AppliedDiscountSnapshot;
  summaryVi: string;
  summaryEn: string;
  usedAt: string;
}

export interface GuestPass {
  id: string;
  passCode: string;
  passMode?: GuestPassMode;
  sponsorMemberId: string;
  tierCodeAtIssue: MembershipTierCode;
  guestFullName: string;
  guestPhone: string;
  guestEmail?: string;
  sessionId?: string;
  targetAreaId?: string;
  allowedDisciplineIds?: string[];
  allocatedEquipmentId?: string;
  historicalEquipmentId?: string;
  status: GuestPassStatus;
  validFrom?: string;
  issuedAt: string;
  expiresAt: string;
  maxUses?: number;
  usedCount?: number;
  usedAt?: string;
  arrivedAt?: string;
  completedAt?: string;
  noShowMarkedAt?: string;
  cancelledAt?: string;
  cancelledReason?: string;
  revokedAt?: string;
  revokedReason?: string;
  rescheduledFromPassId?: string;
  rescheduledToPassId?: string;
  updatedAt?: string;
}

export type TierServiceCategory = 'CONSULTATION' | 'CONCIERGE_SUPPORT';
export type TierServiceRequestStatus = 'REQUESTED' | 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';

export interface TierServiceAmendment {
  id: string;
  actorId: string;
  reason: string;
  previousStatus: TierServiceRequestStatus;
  newStatus: TierServiceRequestStatus;
  previousResolutionNote?: string;
  newResolutionNote: string;
  amendedAt: string;
}

export interface TierServiceRequest {
  id: string;
  memberId: string;
  tierCode: MembershipTierCode;
  policyVersionId?: string;
  category: TierServiceCategory;
  preferredSlotIso?: string;
  topicVi: string;
  topicEn: string;
  notes?: string;
  assignedStaffId?: string;
  status: TierServiceRequestStatus;
  resolutionNote?: string;
  completedAt?: string;
  cancelledAt?: string;
  lockedAt?: string;
  amendments?: TierServiceAmendment[];
  createdAt: string;
  updatedAt: string;
}

// ===========================================================================
// ENTERPRISE DEPARTMENT WORKFLOWS (RECEPTION / FINANCE / MANAGER / TRAINER)
// ===========================================================================

export type ShiftSlot = 'MORNING' | 'AFTERNOON' | 'EVENING';

export interface ReceptionShiftHandover {
  id: string;
  shiftDate: string; // YYYY-MM-DD
  shiftSlot: ShiftSlot;
  handedByActorId: string;
  handedByName: string;
  receivedByName: string;
  openingCashVnd: number;
  systemCashCollectedVnd: number;
  actualCashCountedVnd: number;
  varianceVnd: number;
  bankTransferTotalVnd: number;
  onlineTotalVnd: number;
  activeLockersCount: number;
  notes: string;
  status: 'HANDED_OVER' | 'MATCHED' | 'VARIANCE';
  createdAt: string;
}

export interface MemberDossierRecord {
  id: string;
  memberId: string;
  contractCode: string;
  contractSigned: boolean;
  contractSignedAt?: string;
  idCardVerified: boolean;
  idCardLast4?: string;
  parqCompleted: boolean;
  parqSignedAt?: string;
  medicalNotes?: string;
  physicalCardIssued: boolean;
  updatedByActorId: string;
  updatedAt: string;
}

export interface LockerAssignment {
  id: string;
  lockerCode: string; // L-01 .. L-40
  memberId: string;
  visitId?: string;
  towelsIssued: number;
  status: 'IN_USE' | 'RETURNED';
  assignedByActorId: string;
  assignedAt: string;
  returnedAt?: string;
}

export interface VatInvoiceRecord {
  id: string;
  invoiceId: string; // Links to Invoice.id
  serial: string; // e.g., 1C26TKN
  vatInvoiceNumber: string; // e.g., 0000124
  buyerCompanyName: string;
  taxCode: string;
  buyerAddress: string;
  buyerEmail: string;
  vatRatePercent: 8 | 10;
  preTaxAmountVnd: number;
  vatAmountVnd: number;
  totalAmountVnd: number;
  status: 'ISSUED' | 'VOIDED';
  issuedByActorId: string;
  issuedAt: string;
}

export interface AccountingPeriodClosing {
  id: string;
  periodLabel: string;
  dateFrom: string; // YYYY-MM-DD
  dateTo: string; // YYYY-MM-DD
  cashCollectedVnd: number;
  bankTransferCollectedVnd: number;
  onlineCollectedVnd: number;
  refundedTotalVnd: number;
  netCollectedVnd: number;
  totalExpensesVnd?: number;
  netCashMovementVnd?: number;
  transactionCount: number;
  note: string;
  closedByActorId: string;
  closedAt: string;
}

export interface TrainerFitnessAssessment {
  id: string;
  memberId: string;
  trainerId: string;
  recordedAt: string;
  weightKg: number;
  heightCm?: number;
  bmi?: number;
  bodyFatPercent: number;
  muscleMassKg: number;
  visceralFatLevel?: number;
  goalVi: string;
  injuryPrecautions?: string;
  trainingPlanNote: string;
  createdByActorId: string;
}

export type OperatingExpenseCategory =
  | 'RENT'
  | 'UTILITIES'
  | 'PAYROLL_COMMISSION'
  | 'EQUIPMENT_MAINTENANCE'
  | 'MARKETING'
  | 'SUPPLIES'
  | 'OTHER';

export interface OperatingExpenseRecord {
  id: string;
  voucherNumber: string; // PC-2026-0001
  expenseDate: string; // YYYY-MM-DD
  category: OperatingExpenseCategory;
  paymentMethod: 'CASH' | 'BANK_TRANSFER';
  vendorName: string;
  description: string;
  amountVnd: number;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'PAID' | 'REJECTED';
  createdByActorId: string;
  approvedByActorId?: string;
  approvedAt?: string;
  paidAt?: string;
  rejectionReason?: string;
  createdAt: string;
}

export interface SystemFeatureFlags {
  selfRegistration: boolean;
  memberCardSelfService: boolean;
  cardStudio3D: boolean;
  guestPasses: boolean;
  memberSelfFreeze: boolean;
  trialLeadPortal: boolean;
}

export interface SystemGovernanceConfig {
  legalEntityName: string;
  taxCode: string;
  legalAddressVi: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankName: string;
  vatInvoiceSerialPrefix: string;
  passwordMinLength: number;
  passwordRequireUppercase: boolean;
  passwordRequireNumber: boolean;
  passwordRequireSpecial: boolean;
  maxFailedLoginAttempts: number;
  sessionTimeoutMinutes: number;
  maintenanceModeEnabled: boolean;
  maintenanceBannerVi: string;
  featureFlags: SystemFeatureFlags;
  updatedAt?: string;
  updatedByActorId?: string;
}

export interface SecurityAccessEvent {
  id: string;
  actorId?: string;
  actorEmail: string;
  actorRole?: Role;
  eventType:
    | 'LOGIN_SUCCESS'
    | 'LOGIN_FAILED'
    | 'ACCOUNT_LOCKED'
    | 'PASSWORD_CHANGED'
    | 'ADMIN_PASSWORD_RESET'
    | 'GOVERNANCE_UPDATED'
    | 'BROADCAST_SENT';
  summaryVi: string;
  createdAt: string;
}

export interface BroadcastAnnouncementRecord {
  id: string;
  targetScope: 'ALL' | 'MEMBERS' | 'ALL_STAFF' | Role;
  category: NotificationItem['category'];
  titleVi: string;
  titleEn: string;
  bodyVi: string;
  bodyEn: string;
  recipientCount: number;
  sentByActorId: string;
  sentAt: string;
}

export type PersistenceStatus =
  | 'IDLE'
  | 'SAVING'
  | 'SAVED'
  | 'SAVE_FAILED'
  | 'RECOVERY_REQUIRED'
  | 'MEMORY_ONLY';

export interface KinetiqDatabaseState {
  schemaVersion: number;
  seedRevision?: number;
  demoClockIso: string; // Authoritative Asia/Ho_Chi_Minh ISO timestamp
  activeScenarioId: string | null;
  settings: CenterSettings;
  accounts: UserAccount[];
  staff: StaffMember[];
  trainers: TrainerProfile[];
  trainerAvailabilities: TrainerAvailability[];
  trainerUnavailabilities?: TrainerUnavailability[];
  disciplines: Discipline[];
  services: ServiceOffering[];
  areas: TrainingArea[];
  equipment: EquipmentItem[];
  resourceAllocations: ResourceAllocation[];
  maintenanceOrders: MaintenanceWorkOrder[];
  maintenanceImpactCases: MaintenanceImpactCase[];
  closures: FacilityClosure[];
  plans: MembershipPlan[];
  members: Member[];
  leads: Lead[];
  memberships: Membership[];
  creditBuckets: CreditBucket[];
  creditReservations: CreditReservation[];
  entitlementTransactions: EntitlementTransaction[];
  freezeRequests: FreezeRequest[];
  scheduleSeries: ScheduleSeries[];
  sessions: ClassSession[];
  bookings: Booking[];
  trialAppointments: TrialAppointment[];
  bookingHolds: BookingHold[];
  waitlistEntries: WaitlistEntry[];
  waitlistOffers: WaitlistOffer[];
  visits: FacilityVisit[];
  zoneAccesses: ZoneAccess[];
  attendanceRecords: AttendanceRecord[];
  orders: Order[];
  invoices: Invoice[];
  payments: PaymentTransaction[];
  refundApprovals: RefundApproval[];
  refunds: RefundTransaction[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
  commandRecords: CommandIdempotencyRecord[];
  membershipTiers?: MembershipTier[];
  tierPolicies?: MembershipTierPolicyVersion[];
  cardArtworks?: CardArtworkVersion[];
  membershipCards?: MembershipCard[];
  tierAssignments?: TierAssignment[];
  promotionalOffers?: PromotionalOffer[];
  benefitUsages?: BenefitUsageRecord[];
  guestPasses?: GuestPass[];
  tierServiceRequests?: TierServiceRequest[];
  shiftHandovers?: ReceptionShiftHandover[];
  memberDossiers?: MemberDossierRecord[];
  lockerAssignments?: LockerAssignment[];
  vatInvoices?: VatInvoiceRecord[];
  accountingClosings?: AccountingPeriodClosing[];
  fitnessAssessments?: TrainerFitnessAssessment[];
  operatingExpenses?: OperatingExpenseRecord[];
  governanceConfig?: SystemGovernanceConfig;
  securityEvents?: SecurityAccessEvent[];
  broadcastHistory?: BroadcastAnnouncementRecord[];
}
