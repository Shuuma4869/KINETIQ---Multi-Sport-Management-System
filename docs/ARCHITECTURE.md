# Software Architecture & Microservices Blueprint — KINETIQ

## 1. Architectural Strategy
Although delivered as a runnable, frontend-first single-page application for university evaluation, KINETIQ follows **Modular Microservices Decomposition**:
1. **Strict UI / Domain Separation**: React views never compute ledger mutations or conflict resolution inline; all commands flow through `KinetiqServiceGateway` (`src/mocks/handlers/serviceGateway.ts`).
2. **Bounded Domain Modules** (`src/domains/`): Pure TypeScript domain evaluators (`rbac.ts`, `ledger.ts`, `conflicts.ts`, `specifications.ts`, `analytics.ts`, `time.ts`, `errors.ts`).
3. **Target Production Topology**: In production deployment, an API Gateway routes requests by bounded context to 4 decoupled Spring Boot / NestJS / Node microservices communicating asynchronously via **Transactional Outbox + Kafka/RabbitMQ Event Bus** and **Saga Orchestration**.

---

## 2. Microservices Context Architecture

```mermaid
flowchart LR
  UI["React 19 SPA + Three.js Twin<br/>(Public · Member · Reception · Trainer · Finance · Admin)"] --> GW["API Gateway / BFF<br/>(RBAC JWT + Idempotency + Validation)"]

  GW --> ID["Identity, CRM & Leads Service<br/>(Users · RBAC · Members · Leads)"]
  GW --> MEM["Membership & Entitlement Ledger Service<br/>(Plans · PlanVersions · CreditBuckets · Ledger)"]
  GW --> OPS["Scheduling, Booking & Facility Service<br/>(Sessions · Bookings · Waitlist · Equipment · Check-In)"]
  GW --> BIL["Billing, Finance & Reporting Service<br/>(Orders · Invoices · Payments · Refunds · Analytics)"]

  ID --- DB1[(Identity DB)]
  MEM --- DB2[(Entitlement DB)]
  OPS --- DB3[(Operations DB)]
  BIL --- DB4[(Billing DB)]

  MEM -- "Outbox Events" --> BUS((Event Bus))
  OPS -- "Outbox Events" --> BUS
  BIL -- "PaymentSucceeded / Refunded" --> BUS
  BUS --> MEM
  BUS --> OPS
```

---

## 3. Core Domain Class Diagram

```mermaid
classDiagram
  class MembershipPlan {
    +string id
    +string code
    +string currentVersionId
  }
  class PlanVersion {
    +string id
    +number versionNumber
    +number priceVnd
    +number durationDays
    +PlanEntitlement[] entitlements
    +MembershipPolicyVersion policySnapshot
  }
  class Membership {
    +string id
    +string memberId
    +string planVersionId
    +MembershipStatus status
    +string startsAt
    +string endsAt
  }
  class CreditBucket {
    +string id
    +EntitlementModel model
    +number availableCredits
    +number reservedCredits
    +number consumedCredits
    +number forfeitedCredits
  }
  class EntitlementTransaction {
    +string id
    +LedgerType type
    +number amount
    +string createdAt
  }
  class ClassSession {
    +string id
    +string areaId
    +string trainerId
    +number configuredCapacity
    +string[] allocatedEquipmentIds
    +SessionStatus status
  }
  class Booking {
    +string id
    +string memberId
    +string sessionId
    +string allocatedEquipmentId
    +BookingStatus status
    +AttendanceStatus attendanceStatus
  }
  class EquipmentItem {
    +string id
    +string code
    +string areaId
    +EquipmentTechnicalStatus technicalStatus
  }

  MembershipPlan "1" *-- "*" PlanVersion
  PlanVersion "1" <-- "*" Membership : snapshot
  Membership "1" *-- "*" CreditBucket
  CreditBucket "1" *-- "*" EntitlementTransaction : append-only
  ClassSession "1" o-- "*" EquipmentItem : operational pool
  ClassSession "1" *-- "*" Booking
  CreditBucket "1" <-- "*" Booking : reserves 1 credit
```

---

## 4. Booking, Waitlist & Attendance Sequence Diagram

```mermaid
sequenceDiagram
  autonumber
  actor Member
  participant UI as MemberPortal
  participant GW as ServiceGateway
  participant Spec as BookingSpecifications
  participant Ledger as EntitlementLedger
  participant Cap as SchedulingCapacity

  Member->>UI: Click "Reserve Spot" (ses_pilates_demo04)
  UI->>GW: createBooking(actor, memberId, sessionId)
  GW->>GW: assertMemberReadScope(actor, memberId)
  GW->>Spec: evaluateBookingEligibility(state, memberId, sessionId)
  Spec->>Cap: computeEffectiveSessionCapacity()
  Cap-->>Spec: effectiveCapacity=7, confirmed=6, remaining=1
  Spec-->>GW: eligible=true, selectedBucket, freeEquipment='eq_ref_07'
  GW->>Ledger: reserveEntitlementCredit(bucket, bookingId)
  Ledger-->>GW: available -1, reserved +1, Tx(RESERVE)
  GW->>GW: Insert Booking(CONFIRMED, eq_ref_07) + Audit + Notify
  GW-->>UI: 201 Confirmed Booking

  Note over Member,Cap: Another member cancels >4h before start -> evaluateWaitlistQueue()
  GW->>GW: Create BookingHold (30m) + WaitlistOffer (PENDING)
  Note over GW: DemoClock advances +35m -> expireSingleOffer() -> promotes next FIFO member
```

---

## 5. Waitlist & CreditReservation State Machine

```mermaid
stateDiagram-v2
  [*] --> RESERVED : Booking CONFIRMED (available -1, reserved +1)
  RESERVED --> CONSUMED : Trainer marks PRESENT (reserved -1, consumed +1)
  RESERVED --> FORFEITED : Late cancel (<4h) OR Trainer marks NO_SHOW (reserved -1, forfeited +1)
  RESERVED --> RELEASED : Timely cancel (>4h) OR Center cancel / Freeze / Maintenance cancel (reserved -1, available +1)
  CONSUMED --> [*]
  FORFEITED --> [*]
  RELEASED --> [*]
```

---

## 6. Authoritative Relational Schema (Target Microservice ER Mapping)

| Bounded Context | Primary Tables / Entities | Consistency Pattern |
| :--- | :--- | :--- |
| **Identity & CRM** | `user_accounts`, `members`, `trainers`, `trainer_availabilities`, `staff_members`, `leads`, `lead_activities` | Optimistic `version` check; phone/email uniqueness index |
| **Entitlement** | `membership_plans`, `plan_versions`, `memberships`, `freeze_requests`, `credit_buckets`, `credit_reservations`, `entitlement_transactions` | Immutable `plan_versions`; append-only `entitlement_transactions`; atomic reserve/settle |
| **Operations & Facility** | `disciplines`, `services`, `training_areas`, `equipment_items`, `maintenance_work_orders`, `maintenance_impact_cases`, `schedule_series`, `class_sessions`, `bookings`, `waitlist_entries`, `booking_holds`, `waitlist_offers`, `facility_visits`, `attendance_records` | Distributed lock on `(session_id)` & `(equipment_id, interval)`; FIFO waitlist ordering |
| **Billing & Audit** | `orders`, `invoices`, `payment_transactions`, `refund_transactions`, `refund_approvals`, `audit_logs`, `notifications` | Idempotency keys (`idempotencyKey`); Saga choreography for checkout activation |
