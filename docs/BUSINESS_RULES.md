# Formal Business Rules & Domain Invariants

All 20 invariants below are enforced at the domain/service boundary inside `src/domains/*` and `KinetiqServiceGateway` (`src/mocks/handlers/serviceGateway.ts`), regardless of which UI route triggers the mutation.

---

## 1. Membership & Entitlement Invariants
- **BR-01 · Immutable Plan Version Snapshot**: Editing a plan creates a new `PlanVersion` (`v(n+1)`). Existing `Membership` contracts retain their original `planVersionId`, `pricePaidVnd`, `policySnapshot`, and `CreditBucket` allotments (`DEMO-16`).
- **BR-02 · Payment-Before-Activation**: `purchaseMembership` creates a `PENDING_PAYMENT` order/membership first. Payment failure (`ONLINE_DEMO_FAIL`) records a `FAILED` payment transaction and issues **zero** active memberships or credits (`DEMO-15`).
- **BR-03 · Append-Only Entitlement Ledger**: Balances in `CreditBucket` (`availableCredits`, `reservedCredits`, `consumedCredits`, `forfeitedCredits`) change strictly alongside an immutable `EntitlementTransaction` (`ISSUE`, `RESERVE`, `RELEASE`, `CONSUME`, `FORFEIT`, `ADJUST`, `EXPIRE`).
- **BR-04 · Dual-Check Session Validity**: Eligibility (`evaluateBookingEligibility`) validates that the selected `Membership` is `ACTIVE` (not `FROZEN`, `EXPIRED`, `PENDING_PAYMENT`, or `CANCELLED`) **at the session start time**, and matches both the session's `disciplineId` and `deliveryMode` (`DEMO-09`).
- **BR-05 · Multi-Membership Wallet Selection**: Members holding multiple active memberships (e.g., *All Access* + *Pilates Reformer 8*) have bookings matched automatically to the highest-specificity eligible `CreditBucket`, preferring finite matching discipline buckets expiring soonest.
- **BR-06 · Freeze & Resume Compensation**: Freezing a membership cancels affected future confirmed bookings, releases reserved credits back to available balance, opens a `FreezeRequest`, and shifts `endsAt` + bucket `validUntil` forward upon resume.

---

## 2. Scheduling, Capacity & Equipment Invariants
- **BR-07 · Machine-Capped Effective Capacity**:
  $$\text{EffectiveCapacity} = \min(\text{AreaCapacity},\; \text{ConfiguredCapacity},\; \text{OperationalAvailableEquipment})$$
  When 1 of 8 Pilates Reformers (`eq_ref_08`) is `UNDER_MAINTENANCE`, class capacity immediately drops from `8` to `7` (`DEMO-04`, `DEMO-05`).
- **BR-08 · Cleaning Buffer & Exclusive Room Collision**: Exclusive studios (`area_yoga`, `area_pilates`, `area_dance`) reject any overlapping `[startTime, endTime + cleaningBufferMinutes]` interval (`RESOURCE_UNAVAILABLE`).
- **BR-09 · Trainer Qualification, Availability & Single-Placement**: Coaches cannot be assigned to disciplines outside `qualifiedDisciplineIds`, outside configured `TrainerAvailability` hours, or across overlapping session buffers (`TRAINER_UNAVAILABLE`, `DEMO-10`).
- **BR-10 · Facility Closures**: No session can be published across an active `FacilityClosure` window (`RESOURCE_UNAVAILABLE`).
- **BR-11 · Maintenance Impact Propagation**: Marking an allocated equipment unit `UNDER_MAINTENANCE` creates a `MaintenanceWorkOrder`, scans future `PUBLISHED` sessions, automatically reassigns bookings to free operational spare machines where available, and opens a `MaintenanceImpactCase` (`PENDING_MANAGER_DECISION`) whenever excess confirmed bookings exceed remaining machines (`DEMO-11`).

---

## 3. Booking, Waitlist, Check-in & Attendance Invariants
- **BR-12 · Atomic Credit & Machine Reservation**: Confirming a booking simultaneously locks 1 credit (`available -> reserved`) and binds an available operational equipment ID (`allocatedEquipmentId`), rejecting duplicate confirmed bookings (`DUPLICATE_BOOKING`).
- **BR-13 · Schedule Overlap Protection for Members**: A member cannot confirm two bookings whose session intervals overlap (`MEMBER_SCHEDULE_CONFLICT`).
- **BR-14 · Timely vs. Late Cancellation Cutoff**: Cancelling more than `cancellationDeadlineHours` (`4h`) before `session.startTime` releases the reserved credit (`RELEASE`); cancelling inside `4h` transitions the reservation to `FORFEIT` (`DEMO-07`).
- **BR-15 · Zero-Credit Waitlist & 30-Minute Offer Holds**: Joining a waitlist reserves **zero** credits (`DEMO-06`). When a spot opens, FIFO eligible candidates receive a `BookingHold` + `WaitlistOffer` valid for `30` minutes. Advancing `DemoClock` past `expiresAt` (`DEMO-08`) expires the offer (`OFFER_EXPIRED`) and automatically promotes the next waiting eligible candidate.
- **BR-16 · Facility Check-In vs. Class Credit Isolation**: Front-desk check-in (`checkInMember`) creates a `FacilityVisit`, verifies an active non-expired membership, rejects concurrent `IN_FACILITY` duplicates (`DUPLICATE_CHECK_IN`, `DEMO-12`), and **consumes zero group-class credits**.
- **BR-17 · Idempotent Attendance Settlement**:
  - `PRESENT` settles `CreditReservation` -> `CONSUME` exactly once (`DEMO-13`).
  - `NO_SHOW` (enforced after `startTime + 30 min`) settles `CreditReservation` -> `FORFEIT` (`DEMO-14`).
  - `EXCUSED_ABSENCE` releases credit back to available balance.
  - Double-marking cannot double-consume an already settled reservation.

---

## 4. Finance & RBAC Security Invariants
- **BR-18 · Bounded Refunds & Credit Separation**: Refunds require `PROCESS_REFUND` + `APPROVE_REFUND` capabilities, cannot exceed `payment.amountVnd - sum(refunds)` (`REFUND_NOT_ALLOWED`), and update invoice/payment status (`PARTIALLY_REFUNDED` / `REFUNDED`) cleanly without corrupting audit trails.
- **BR-19 · Lead Deduplication**: Lead conversion checks phone/email matches against all existing `Member` profiles; collisions block blind duplicate insertion (`DUPLICATE_CONTACT`) and require explicit linking (`DEMO-02`).
- **BR-20 · Service-Boundary RBAC & Ownership Scope**: Every gateway command invokes `assertCapability`, `assertMemberReadScope` (members can only access/book/cancel their own data), or `assertTrainerSessionScope` (trainers cannot mark attendance on unassigned classes — `DEMO-17`).
- **BR-21 · Deterministic Membership Tiering & Card Lifecycle (`CORE → PRO → ELITE → APEX`)**: Membership tiers are derived deterministically from active paid contracts against the current `MembershipTierPolicyVersion` (including the single-source multi-contract portfolio rule `requiresMultiContractMinTierCode: 'ELITE'`, elevating `>= 2` concurrent active contracts with at least one `ELITE` contract (`rank >= 3`) to `APEX`), while keeping all 8 existing `MembershipPlan` products intact. Both `SUSPENDED` and `INACTIVE` accounts/members evaluate to suspended standing. Newly registered accounts without paid contracts (`REGISTERED`) or declined payments never receive a tier or active card. Replacing, suspending, revoking, or publishing 3D card artwork (`CardArtworkVersion`) never alters credit ledger balances or creates duplicate contracts.
- **BR-22 · Non-Stacking Tier Privileges, Capacity-Aware Guest Passes & Invoice Immutability**: Tier advance booking horizons (`7 / 10 / 14 / 21` days for `CORE / PRO / ELITE / APEX`) are aligned across `seedData.ts`, `tierDomain.ts`, and `specifications.ts` (including explicit `preferredMembershipId`) without bypassing studio/equipment capacity or FIFO waitlists. Promotional offers and tier renewal discounts validate standing, tier eligibility, plan scope, validity dates, and per-member redemption caps without automatic stacking; settled invoices snapshot `originalAmountVnd`, `discountAmountVnd`, and `memberTierSnapshot` immutably.
- **BR-23 · Centralized 14-Point Guest Pass Check-In & Lifecycle (`[validFrom, expiresAt)`)**: Guest Pass redemption (`redeemGuestPassCmd`) calls centralized `evaluateGuestPassCheckInEligibility` enforcing staff RBAC, derived pass status (`UNACTIVATED`, `ISSUED`, `RESERVED`, `ARRIVED`, `PARTIALLY_USED`, `USED`, `COMPLETED`, `NO_SHOW`, `EXPIRED`, `CANCELLED`, `REVOKED`), multi-use counters (`usedCount < maxUses`), sponsor & linked-account standing, opening hours, global/zone closures, discipline/area scope, arrival window, session `configuredCapacity`, live operational equipment verification/re-allocation (`[start, end)`), and open-floor capacity. Any failure aborts atomically with zero side effects.
- **BR-24 · Locked Consultation Lifecycle & Audited Amendment**: `TierServiceRequest` records transition through a strict matrix (`REQUESTED → SCHEDULED → COMPLETED / CANCELLED`). Once `COMPLETED` or `CANCELLED`, direct edits are locked at every entry point; post-completion adjustments require privileged `amendTierServiceRequestCmd` with mandatory audit reason and append-only `amendments[]` history preserving original data. Lead CRM consultations similarly lock on terminal states (`CONVERTED`, `CLOSED`, `CANCELLED`).
- **BR-25 · Post-Start Cancellation Guard, Attendance Closing Window & Object-Level Trainer Scope**: Members cannot self-cancel bookings once `nowMs >= session.startTime` (`FR-10.10`/`BR-16`). Regular Trainer attendance marking (`markBookingAttendanceCmd`, `markGuestPassAttendanceCmd`, `markTrialAttendanceCmd`) enforces `assertTrainerSessionScope` / `assertTrialAttendanceScope` (verifying active staff employment, active linked account, and exact session assignment) plus upper bound `attendanceCloseAfterMinutes` (default `120` min post-end); Manager overrides require an explicit audited `overrideReason`.
