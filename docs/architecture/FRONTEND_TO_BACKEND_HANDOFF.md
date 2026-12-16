# KINETIQ — Frontend-to-Backend Handoff Specification

**Purpose:** Define the clean engineering boundary between the Frontend-First Prototype (`nguyen-trong-tuan/frontend-demo`, currently in `READY FOR OWNER UAT — ACTIVE FRONTEND DEVELOPMENT`) and the upcoming Backend Microservices implementation.  
**Scope Notice:** All distributed infrastructure patterns described below (*API Gateway, JWT RBAC, PostgreSQL per service, Saga orchestration, Transactional Outbox, Kafka/RabbitMQ*) are **target backend requirements** — they are **not** implemented in the current browser-based frontend demo.

---

## 1. Current Frontend Architecture & Replacement Point

The frontend SPA isolates UI components from domain mutations through a single replacement seam:

- **UI Layer (`src/pages/*`, `src/features/*`, `src/widgets/*`)**: Subscribes reactively to `useKinetiqStore` (`src/shared/api/clientStore.ts`) and dispatches mutations exclusively through `serviceGateway` (`src/mocks/handlers/serviceGateway.ts`).
- **Gateway Replacement Seam (`KinetiqServiceGateway`)**: In production integration, `serviceGateway` methods map 1-to-1 to REST/JSON endpoints behind an API Gateway (see [`docs/API_CONTRACTS.md`](../API_CONTRACTS.md)) via an HTTP/Fetch `ApiGatewayAdapter` without rewriting UI pages.
- **Current Persistence (`src/mocks/persistence/storage.ts`)**: Stores a single versioned `KinetiqDatabaseState` (`schemaVersion: 1`) in browser `IndexedDB` (`kinetiq_solar_db`) with controlled `localStorage` (`kinetiq_solar_fallback_v1`) and in-memory fallbacks.

---

## 2. Target Six-Service Architecture & Bounded Context Mapping

| Target Microservice | Owned Data / Tables | Frontend Source Counterpart | Core Responsibilities |
| :--- | :--- | :--- | :--- |
| **1. Identity & People** | `user_accounts`, `members`, `trainers`, `trainer_availabilities`, `staff_members`, `leads`, `lead_activities` | `src/domains/identity/rbac.ts`, CRM/Member/Auth methods in `serviceGateway.ts` | Authentication (JWT/OIDC), RBAC & ownership scopes, member registry, deduplicated trial lead conversion |
| **2. Membership** | `membership_plans`, `plan_versions`, `memberships`, `freeze_requests`, `credit_buckets`, `credit_reservations`, `entitlement_transactions` | `src/domains/entitlements/ledger.ts` | Immutable `PlanVersion` snapshots, finite/unlimited buckets, append-only ledger (`ISSUE/RESERVE/RELEASE/CONSUME/FORFEIT/ADJUST/EXPIRE`), freeze/resume |
| **3. Operations** | `disciplines`, `services`, `training_areas`, `equipment_items`, `maintenance_work_orders`, `maintenance_impact_cases`, `schedule_series`, `class_sessions`, `resource_allocations`, `bookings`, `booking_holds`, `waitlist_entries`, `waitlist_offers`, `facility_visits`, `attendance_records` | `src/domains/scheduling/conflicts.ts`, `src/domains/bookings/specifications.ts` | Multi-resource interval conflict checks, machine-capped capacity, atomic booking & machine binding, 30-min FIFO waitlist, maintenance impact, facility check-in & attendance |
| **4. Billing** | `orders`, `invoices`, `payment_transactions`, `refund_transactions`, `refund_approvals` | Billing & Refund methods in `serviceGateway.ts` | Order/invoice creation, payment idempotency, real gateway webhooks (VNPay/MoMo/Stripe), bounded refunds, full-refund termination triggers |
| **5. Notification** | `notifications`, `delivery_preferences`, `delivery_attempts` | `addNotification` in `serviceGateway.ts` | Consumes domain integration events (`BookingConfirmed`, `WaitlistOfferCreated`, `SessionCancelled`, `PaymentSucceeded`) to deliver in-app/email/SMS alerts |
| **6. Reporting** | `kpi_daily_snapshots`, `revenue_projections`, `attendance_projections` | `src/domains/reporting/analytics.ts` | Event-driven CQRS read models for unique active members, weighted fill rate, attendance/no-show rates, gross/net cash collections |

---

## 3. Domain Invariants That Backend Must Enforce Authoritatively

Frontend validations (`evaluateBookingEligibility`, `assertNoScheduleConflicts`, `assertBucketInvariants`, `rbac.ts`) are UX previews and simulator guards only. The backend **must** enforce:

1. **Entitlement Conservation & Non-Negativity:** `Available + Reserved + Consumed + Forfeited + Expired = Issued + NetAdjustments`, with all components non-negative integers and `UNLIMITED` buckets never holding finite balances.
2. **Idempotent Settlement:** Every `CreditReservation` transitions from `RESERVED` to `CONSUMED`, `RELEASED`, or `FORFEITED` at most once; repeated `markBookingAttendance`, `purchaseMembership`, `createBooking`, or `processRefund` calls with identical `idempotencyKey` must return the original result (and return `409 Conflict` if payload differs).
3. **Immutable Plan Snapshots:** `PlanVersion` updates create `v(n+1)` without altering existing `Membership` snapshots or issued `CreditBucket` allotments.
4. **Machine-Capped Effective Capacity & Concurrency Control:** `effectiveCapacity = min(area.capacity, session.configuredCapacity, operationalAvailableEquipmentCount)`. Under concurrent booking requests for the last Reformer machine, PostgreSQL row-level locking (`SELECT ... FOR UPDATE`), unique constraints (`UNIQUE(session_id, allocated_equipment_id)` for active bookings), or Redis/serializable locks must prevent overbooking.
5. **Interval Exclusion Constraints:** Exclusive rooms, trainers, and allocated equipment must use half-open `[start_time, end_time + cleaning_buffer)` overlap constraints (e.g., PostgreSQL `EXCLUDE USING gist` on `tstzrange`).
6. **Payment-Before-Activation & Bounded Refunds:** Memberships activate only on verified payment settlement; cumulative refunds cannot exceed `payment.amount_vnd` and full refunds must terminate membership & release future bookings.

---

## 4. Authorization & Transaction Boundaries

- **JWT & Gateway Enforcement:** Replace client `actor` parameter with cryptographically verified JWT claims extracted at the API Gateway and propagated via signed internal headers/context.
- **Object-Level Scope:** Preserve `assertMemberReadScope` (`MEMBER` accesses only own `memberId`) and `assertTrainerSessionScope` (`TRAINER` accesses only assigned `session.trainerId`).
- **Transaction & Distributed Coordination Strategy:**
  - **Local ACID Transactions:** Within *Membership* (bucket reserve/settle + ledger append + outbox row) and *Operations* (session conflict check, booking row + equipment binding + outbox row).
  - **Saga Orchestration / Choreography:**
    - *Purchase Saga:* Billing creates `PENDING_PAYMENT` Order/Invoice → Payment webhook confirms `SUCCEEDED` → Outbox emits `PaymentSucceeded` → Membership issues `Membership` + `CreditBucket` + `ISSUE` ledger row.
    - *Booking Saga:* Operations acquires seat/machine hold → requests `ReserveCredit` from Membership → confirms `Booking` (or compensates by releasing hold if credit reservation fails).
    - *Full Refund Saga:* Billing records `RefundTransaction` → emits `MembershipRefundedFull` → Membership terminates membership & expires credits → Operations cancels future bookings.
  - **Transactional Outbox:** Every service writes integration events to a local `outbox_events` table in the same ACID database transaction as domain state, published asynchronously to Kafka/RabbitMQ with consumer-side deduplication (`processed_event_ids`).

---

## 5. Expected Integration Events

- `TrialLeadCreated`, `LeadConvertedToMember`
- `OrderPaymentSucceeded`, `OrderPaymentFailed`, `RefundCompleted`
- `MembershipActivated`, `MembershipFrozen`, `MembershipResumed`, `MembershipExpired`, `MembershipTerminated`
- `BookingConfirmed`, `BookingCancelled`, `WaitlistOfferIssued`, `WaitlistOfferExpired`
- `FacilityCheckedIn`, `AttendanceFinalized`
- `EquipmentMarkedUnderMaintenance`, `MaintenanceImpactCaseOpened`, `SessionCancelledByCenter`
