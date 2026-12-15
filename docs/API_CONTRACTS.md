# Service Gateway & Microservices API Contracts — KINETIQ

All operations flow through `KinetiqServiceGateway` (`src/mocks/handlers/serviceGateway.ts`), which maps 1-to-1 to REST/JSON endpoints behind an API Gateway. Every mutating endpoint enforces RBAC capability & resource ownership checks before committing state transitions.

---

## 1. Identity, People & CRM Service

| Gateway Method | Equivalent REST Endpoint | Required Capability / Scope | Request Payload | Primary Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `authenticate` | `POST /api/v1/auth/login` | Public | `{ email, password }` | `VALIDATION_ERROR`, `PERMISSION_DENIED` |
| `registerMemberAccount` | `POST /api/v1/auth/register` | Public | `{ fullName, email, phone, password }` | `DUPLICATE_CONTACT`, `VALIDATION_ERROR` |
| `submitTrialLead` | `POST /api/v1/crm/leads` | Public | `{ fullName, phone, email, interestedDisciplineId, preferredTimeSlot, message?, consentAccepted }` | `VALIDATION_ERROR`, `DUPLICATE_CONTACT` |
| `updateLeadStatus` | `PATCH /api/v1/crm/leads/:id/status` | `MANAGE_LEADS` | `{ nextStatus, note, trialSessionId? }` | `NOT_FOUND`, `PERMISSION_DENIED` |
| `convertLeadToMember` | `POST /api/v1/crm/leads/:id/convert` | `MANAGE_LEADS` | `{ linkExistingMemberId? }` | `DUPLICATE_CONTACT`, `NOT_FOUND` |
| `createMemberByStaff` | `POST /api/v1/members` | `MANAGE_MEMBERS` | `{ fullName, phone, email, gender, dateOfBirth?, address? }` | `DUPLICATE_CONTACT`, `PERMISSION_DENIED` |
| `updateMemberProfile` | `PATCH /api/v1/members/:id` | `assertMemberReadScope` OR `MANAGE_MEMBERS` | `{ fullName?, phone?, address?, emergencyContact?, version? }` | `STALE_VERSION`, `NOT_FOUND` |
| `addMemberNote` | `POST /api/v1/members/:id/notes` | `MANAGE_MEMBERS` | `{ content, category }` | `NOT_FOUND`, `PERMISSION_DENIED` |

---

## 2. Membership Plans & Entitlement Ledger Service

| Gateway Method | Equivalent REST Endpoint | Required Capability / Scope | Request Payload | Primary Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `publishNewPlanVersion` | `POST /api/v1/plans/:id/versions` | `EDIT_PLANS` | `{ priceVnd, durationDays, entitlements, changeNote }` | `NOT_FOUND`, `PERMISSION_DENIED` |
| `purchaseMembership` | `POST /api/v1/memberships/purchase` | `MEMBER` (self) OR `SELL_MEMBERSHIP` | `{ memberId, planId, paymentMethod, startDate?, idempotencyKey? }` | `PAYMENT_FAILED`, `NOT_FOUND` |
| `freezeMembership` | `POST /api/v1/memberships/:id/freeze` | `assertMemberReadScope` OR `FREEZE_MEMBERSHIP` | `{ reason }` | `VALIDATION_ERROR`, `NOT_FOUND` |
| `resumeMembership` | `POST /api/v1/memberships/:id/resume` | `FREEZE_MEMBERSHIP` | `{ membershipId }` | `VALIDATION_ERROR`, `NOT_FOUND` |
| `adjustEntitlementBalance` | `POST /api/v1/entitlements/buckets/:id/adjust` | `ADJUST_CREDITS` | `{ delta, reason }` | `VALIDATION_ERROR`, `NOT_FOUND` |

---

## 3. Scheduling, Bookings, Waitlists & Maintenance Service

| Gateway Method | Equivalent REST Endpoint | Required Capability / Scope | Request Payload | Primary Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `createSession` | `POST /api/v1/sessions` | `MANAGE_SCHEDULE` | `{ serviceId, areaId, trainerId, startTime, configuredCapacity?, publishImmediately }` | `TRAINER_UNAVAILABLE`, `RESOURCE_UNAVAILABLE` |
| `createRecurringSeries` | `POST /api/v1/schedule-series` | `MANAGE_SCHEDULE` | `{ serviceId, areaId, trainerId, weekdays, startTimeLocal, effectiveFromDate, weeksCount }` | `TRAINER_UNAVAILABLE`, `RESOURCE_UNAVAILABLE` |
| `updateSessionWithScope` | `PATCH /api/v1/sessions/:id` | `MANAGE_SCHEDULE` | `{ trainerId?, areaId?, startTime?, applyToFutureInSeries?, confirmAffectedMembers? }` | `TRAINER_UNAVAILABLE`, `RESOURCE_UNAVAILABLE`, `VALIDATION_ERROR` |
| `cancelSessionByCenter` | `POST /api/v1/sessions/:id/cancel` | `MANAGE_SCHEDULE` | `{ reason }` | `NOT_FOUND`, `PERMISSION_DENIED` |
| `checkBookingEligibility` | `GET /api/v1/bookings/eligibility` | Authenticated scope | `{ memberId, sessionId }` | Returns `{ eligible, canJoinWaitlist, reasons, selectedBucket }` |
| `createBooking` | `POST /api/v1/bookings` | `MEMBER` (self) OR `BOOK_FOR_MEMBER` | `{ memberId, sessionId, idempotencyKey? }` | `MEMBERSHIP_EXPIRED`, `MEMBERSHIP_FROZEN`, `DISCIPLINE_NOT_ALLOWED`, `INSUFFICIENT_CREDITS`, `MEMBER_SCHEDULE_CONFLICT`, `SESSION_FULL`, `DUPLICATE_BOOKING` |
| `cancelBooking` | `POST /api/v1/bookings/:id/cancel` | `MEMBER` (self) OR `BOOK_FOR_MEMBER` | `{ reason }` | `NOT_FOUND`, `PERMISSION_DENIED` |
| `joinWaitlist` | `POST /api/v1/waitlists` | `MEMBER` (self) OR `BOOK_FOR_MEMBER` | `{ memberId, sessionId }` | `VALIDATION_ERROR` |
| `acceptWaitlistOffer` | `POST /api/v1/waitlist-offers/:id/accept` | `MEMBER` (self) OR `BOOK_FOR_MEMBER` | `{ offerId }` | `OFFER_EXPIRED`, `INSUFFICIENT_CREDITS` |
| `checkInMember` | `POST /api/v1/visits/check-in` | `CHECK_IN_FACILITY` | `{ memberIdOrQr, method, bookingIdToArrive? }` | `DUPLICATE_CHECK_IN`, `MEMBERSHIP_EXPIRED`, `MEMBERSHIP_FROZEN`, `NOT_FOUND` |
| `markBookingAttendance` | `POST /api/v1/bookings/:id/attendance` | `MARK_ATTENDANCE` + `assertTrainerSessionScope` | `{ status, note? }` | `PERMISSION_DENIED`, `ATTENDANCE_WINDOW_CLOSED` |
| `setEquipmentMaintenance` | `PATCH /api/v1/equipment/:id/maintenance` | `REPORT_EQUIPMENT_ISSUE` / `MANAGE_MAINTENANCE` | `{ targetStatus, titleVi, description }` | `NOT_FOUND`, `PERMISSION_DENIED` |
| `resolveMaintenanceImpactCase` | `POST /api/v1/maintenance-cases/:id/resolve` | `MANAGE_MAINTENANCE` | `{ action, notes }` | `NOT_FOUND`, `PERMISSION_DENIED` |

---

## 4. Billing, Refunds & Admin Simulation Engine

| Gateway Method | Equivalent REST Endpoint | Required Capability / Scope | Request Payload | Primary Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `processRefund` | `POST /api/v1/refunds` | `PROCESS_REFUND` + `APPROVE_REFUND` | `{ paymentId, amountVnd, reason }` | `REFUND_NOT_ALLOWED`, `VALIDATION_ERROR` |
| `advanceDemoClock` | `POST /api/v1/admin/demo-clock/advance` | `CONTROL_DEMO_CLOCK` | `{ minutesDelta }` | `VALIDATION_ERROR`, `PERMISSION_DENIED` |
| `resetToSeed` | `POST /api/v1/admin/seed/reset` | `CONTROL_DEMO_CLOCK` | — | `PERMISSION_DENIED` |
