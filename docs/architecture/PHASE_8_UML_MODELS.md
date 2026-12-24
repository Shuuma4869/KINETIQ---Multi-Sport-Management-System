# KINETIQ — Phase 8 Essential Architecture & Domain UML Models (`R7-23`)

- **Project:** KINETIQ — Multi-Sport Management System (`Solar Velocity Edition`)
- **Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

---

## 1. Layered Application Architecture (`Presentation -> Application -> Domain -> Persistence`)

```mermaid
flowchart LR
    UI["Presentation Layer\n(Public Pages, Workspaces, 3D Facility, Card Studio 360)"] --> GW["KinetiqServiceGateway\n(Transaction Boundary & Auth Guard)"]
    GW --> APP_OP["Operations Handlers\n(bookingHandlers, schedulingHandlers)"]
    GW --> APP_MEM["Membership & Tier Handlers\n(membershipHandlers, tierHandlers)"]
    GW --> APP_ID["Identity & Admin Handlers\n(identityHandlers, governanceHandlers)"]

    APP_OP --> POL_ALLOC["allocation.ts & conflicts.ts\n(Unified Resource Allocator & Half-Open Closures)"]
    APP_OP --> POL_BOOK["specifications.ts & ledger.ts\n(Unified Access & Credit Conservation)"]
    APP_MEM --> POL_TIER["tierDomain.ts\n(Standings, Distinct APEX, Offer Eval)"]
    APP_ID --> POL_ALLOC

    POL_ALLOC --> PERS["IndexedDB / Storage Adapter\n(validateSnapshotState + Version Migration)"]
    POL_BOOK --> PERS
    POL_TIER --> PERS
```

---

## 2. Core Membership, Identity & Operations Domain Model

```mermaid
classDiagram
    class Member {
      +string id
      +string memberCode
      +AccountStatus status
    }
    class Membership {
      +string id
      +MembershipStatus status
      +string planVersionId
      +string startsAt
      +string endsAt
    }
    class CreditBucket {
      +number availableCredits
      +number reservedCredits
      +number consumedCredits
      +number forfeitedCredits
      +number expiredCredits
    }
    class MembershipTierPolicyVersion {
      +MembershipTierCode tierCode
      +string[] eligiblePlanIds
      +number bookingAdvanceDays
      +number addonDiscountPercent
      +number monthlyGuestPassAllowance
    }
    class MembershipCard {
      +string cardNumber
      +MembershipTierCode tierCode
      +MembershipCardStatus status
      +string replacesCardId
    }
    class GuestPass {
      +string passCode
      +GuestPassMode passMode
      +GuestPassStatus status
      +string allocatedEquipmentId
      +string historicalEquipmentId
    }
    class TierServiceRequest {
      +TierServiceCategory category
      +TierServiceRequestStatus status
    }

    Member "1" --> "0..*" Membership : holds
    Membership "1" --> "1..*" CreditBucket : funds
    Member "1" --> "0..*" MembershipCard : issued
    Member "1" --> "0..*" GuestPass : sponsors
    Member "1" --> "0..*" TierServiceRequest : requests
    MembershipTierPolicyVersion "1" --> "0..*" MembershipCard : governs
```

---

## 3. Hardened Object State Machines (`MembershipCard` & `GuestPass`)

### 3.1 Membership Card Governance (`R7-06`)

```mermaid
stateDiagram-v2
    [*] --> ACTIVE : "Paid qualifying contract"
    ACTIVE --> SUSPENDED : "Manager/Admin SUSPEND (reason)"
    SUSPENDED --> ACTIVE : "RESTORE (active contract & validUntil)"
    ACTIVE --> REVOKED : "REVOKE (terminal on card serial)"
    SUSPENDED --> REVOKED : "REVOKE (terminal on card serial)"
    ACTIVE --> EXPIRED : "Contracts elapsed"
    ACTIVE --> REPLACED : "REPLACE -> new serial ACTIVE"
    SUSPENDED --> REPLACED : "REPLACE -> new serial ACTIVE"
```

### 3.2 Resource-Aware Guest Pass Lifecycle (`R7-03`)

```mermaid
stateDiagram-v2
    [*] --> ISSUED : "FACILITY_VISIT pass issued"
    [*] --> RESERVED : "SESSION_PASS w/ free equipment"
    ISSUED --> USED : "Reception check-in (hours + closure + active sponsor)"
    ISSUED --> CANCELLED : "Cancel before use"
    ISSUED --> EXPIRED : "DemoClock past expiresAt"

    RESERVED --> ARRIVED : "Reception check-in in arrival window"
    ARRIVED --> COMPLETED : "Trainer/Reception completes class"
    RESERVED --> NO_SHOW : "Past noShowFinalizeAfterMinutes (frees machine + FIFO)"
    RESERVED --> CANCELLED : "Cancel before start (frees machine + FIFO)"
    NO_SHOW --> ARRIVED : "Audited correction (capacity revalidated)"
```

---

## 4. Unified Resource Allocation & Discount Snapshot Sequence (`R7-01`, `R7-10`)

```mermaid
sequenceDiagram
    actor Actor as "Member / Reception"
    participant GW as "ServiceGateway"
    participant ALLOC as "allocation.ts"
    participant ENG as "tierDomain.ts"
    participant DB as "Transactional Draft"

    Actor->>GW: "reserve booking / trial / session guest pass"
    GW->>ALLOC: "findAvailableEquipmentUnitForSession(draft, ses)"
    ALLOC->>DB: "collect Bookings + Holds + Trials + GuestPasses + OutOfService"
    alt "Free Reformer available"
        ALLOC-->>GW: "eq_reformer_XX"
        GW->>DB: "Persist entity w/ exclusive allocatedEquipmentId"
        GW-->>Actor: "Confirmed w/ serial unit"
    else "All operational units busy"
        ALLOC-->>GW: "undefined"
        GW-->>Actor: "Reject SESSION_FULL (atomic zero leak)"
    end

    Actor->>GW: "purchaseMembership(planId, offerId)"
    GW->>ENG: "evaluatePurchaseBenefitDiscount()"
    ENG-->>GW: "Final VND + AppliedDiscountSnapshot"
    GW->>DB: "Freeze snapshot inside Order, Invoice & BenefitUsageRecord"
```

---

## 5. Canonical Spatial Dollhouse & Blender Runtime Pipeline (`R7-12`, `R7-13`, `R7-20`)

```mermaid
flowchart LR
    CANON["canonicalFacility.ts\n(Authoritative Meter Coordinates & 28 Domain IDs)"] --> EXP["Export JSON Spec\n(scripts/blender/kinetiq_canonical.json)"]
    CANON --> SVG2D["Floorplan2DCanvas.tsx\n(Synced 2D Top-Down Parity)"]
    EXP --> BPY["Blender 5.3.0 Headless Python\n(build_kinetiq_dollhouse.py)"]
    BPY --> GLB["Optimized Runtime Assets\n(public/assets/spatial/glb/)"]
    BPY --> REND["Cycles / EEVEE QA Renders\n(docs/screenshots/phase-8/blender-renders/)"]
    GLB --> THREE["ThreeFacilityScene.tsx\n(GLTFLoader + Layer-1 Raycast + Procedural Fallback)"]
    SVG2D -. "Shared Telemetry Selector" .- ANALYTICS["spatialAnalytics.ts\n(5 Authoritative Modes)"]
    THREE -. "Shared Telemetry Selector" .- ANALYTICS
```
