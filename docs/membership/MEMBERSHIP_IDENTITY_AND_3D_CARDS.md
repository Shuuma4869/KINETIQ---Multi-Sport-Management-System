# KINETIQ Membership Identity, Tier Architecture & 3D Metal Card System

**Project:** KINETIQ — Multi-Sport Management System (Solar Velocity Edition)  
**Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn)  
**Phase:** Phase 9 — Ultimate Frontend Completion, Business Integrity & Premium Experience  
**Status:** `FRONTEND TECHNICAL ACCEPTANCE CANDIDATE — OWNER UAT PENDING`

---

## 1. Domain Model & Bounded Responsibilities

Phase 7 introduces **KINETIQ Membership Identity** without conflating training products, active contracts, loyalty tiers, or physical/digital card credentials:

| Domain Concept | Primary Type (`src/domains/shared/types.ts`) | Core Responsibility |
|---|---|---|
| **Member** | `Member` | Customer profile, contact details, account standing (`ACTIVE`, `SUSPENDED`, `INACTIVE`), QR token |
| **Membership Plan** | `MembershipPlan` + `PlanVersion` | All **8 existing commercial plans** (`plan_gym_essential`, `plan_offpeak_morning`, `plan_dance_pass`, `plan_yoga_flex`, `plan_all_access`, `plan_pilates_8`, `plan_pilates_pro_16`, `plan_pt_10`) with immutable versioned entitlements |
| **Membership Contract** | `Membership` | Purchased term (`startsAt` → `endsAt`), contract lifecycle (`SCHEDULED`, `ACTIVE`, `FROZEN`, `EXPIRED`, `TERMINATED`), locked `policySnapshot`, and `CreditBucket` ledger |
| **Membership Tier** | `MembershipTier` (`CORE`, `PRO`, `ELITE`, `APEX`) | Prestige rank (`1..4`) and active artwork binding (`PLATINUM_COLLECTION` vs `BLACK_GOLD_COLLECTION`) |
| **Tier Policy Version** | `MembershipTierPolicyVersion` | Versioned eligibility rules (`eligiblePlanIds`, `requiresMultiContractCount`) and privilege parameters (`bookingAdvanceDays`, `addonDiscountPercent`, `monthlyGuestPassAllowance`) |
| **Membership Card** | `MembershipCard` | Credential serial (`KNTQ-PL-...` / `KNTQ-BG-...`), lifecycle (`PENDING_ISSUANCE`, `ACTIVE`, `SUSPENDED`, `EXPIRED`, `REVOKED`, `REPLACED`), `replacesCardId` lineage |
| **Card Artwork Version** | `CardArtworkVersion` | Versioned 3D finish preset, raised emblem variant, tangent-space engraving pattern, and back-face QR toggle (`DRAFT` → `PUBLISHED` → `ARCHIVED`) |
| **Promotional Offer** | `PromotionalOffer` | Tier-gated campaign (`DRAFT`, `SCHEDULED`, `ACTIVE`, `PAUSED`, `EXPIRED`, `ARCHIVED`) with plan scope, `maxDiscountVnd` cap, and `usageLimitPerMember` |
| **Benefit Usage Record** | `BenefitUsageRecord` | Immutable ledger of settled purchase discounts and issued Guest Passes |
| **Guest Pass** | `GuestPass` | Companion voucher supporting full derived lifecycle (`UNACTIVATED`, `ISSUED`, `RESERVED`, `ARRIVED`, `PARTIALLY_USED`, `USED`, `COMPLETED`, `NO_SHOW`, `EXPIRED`, `CANCELLED`, `REVOKED`), half-open `[validFrom, expiresAt)` validity, multi-use counters, and centralized 14-point resource/equipment allocation |
| **Tier Service Request** | `TierServiceRequest` | Consultation/concierge request with locked terminal states (`COMPLETED`, `CANCELLED`) and append-only `amendments[]` history via `amendTierServiceRequestCmd` |

---

## 2. Deterministic Tier Assignment & Standing Rules

Implemented in [`tierDomain.ts`](file:///D:/Kinetiq%20Multi%20Sport%20Management%20System/src/domains/membership/tierDomain.ts) via `evaluateMemberIdentity(state, memberId)`:

1. **Zero Fake Issuance:** Newly registered members (`REGISTERED`) or members whose payment gateway declines (`ONLINE_DEMO_FAIL`) have `effectiveTier = null` and `activeCard = null`. Selecting a card in the public Coverflow is strictly informational and never mutates tier state.
2. **8-Plan Deterministic Mapping:**
   - **CORE — Platinum Essential (`Rank 1`):** `plan_gym_essential`, `plan_offpeak_morning`, `plan_dance_pass` (`7d` booking window, `0%` add-on discount, `0` monthly Guest Passes).
   - **PRO — Platinum Performance (`Rank 2`):** `plan_yoga_flex`, `plan_all_access` (`10d` booking window, `5%` add-on discount, `1` monthly Guest Pass).
   - **ELITE — Black Gold Exclusive (`Rank 3`):** `plan_pilates_8`, `plan_pilates_pro_16` (`14d` booking window, `10%` add-on discount, `2` monthly Guest Passes).
   - **APEX — Black Gold Prestige (`Rank 4`):** `plan_pt_10`, **OR** any active multi-contract portfolio (`>= 2` concurrent `ACTIVE` contracts where at least one contract meets `requiresMultiContractMinTierCode: 'ELITE'`, i.e., `rank >= 3`) (`21d` booking window, `15%` add-on discount, `4` monthly Guest Passes). All fixed tier rules (`freezePolicy`, `renewalPolicy`, `upgradePolicy`, `cancellationPolicy`) live on `MembershipTierPolicyVersion` as the single source of truth for both domain checks and UI cards.
3. **Lifecycle Synchronization (`syncMemberTierAndCardInDraft`):**
   - **Partial Contract Expiry:** When one contract expires while another remains `ACTIVE`, the member stays `ACTIVE` (or `EXPIRING_SOON`) and recomputes tier from remaining active contracts.
   - **Expiring Soon:** Within `settings.expiringSoonThresholdDays` (`14` days), standing reports `EXPIRING_SOON` with exact `daysRemaining`.
   - **Freeze (`FROZEN`):** If all active contracts are frozen, active tier privileges (discounts, Guest Passes) pause until `resumeMembership`.
   - **Full Expiry (`EXPIRED`):** Advancing `DemoClock` past all `endsAt` dates transitions standing and `activeCard.status` to `EXPIRED`, retaining `historicalTier` for renewal context.
   - **Account Suspension (`SUSPENDED`):** Suspending a member account immediately suspends `activeCard` and blocks facility check-in, class booking, promotional offers, and Guest Pass issuance regardless of contract dates.
4. **Privilege Integrity & Non-Stacking:**
   - Priority booking horizons (`7 / 10 / 14 / 21` days) govern how far ahead a member can reserve published classes, while **never** bypassing studio/Reformer capacity or FIFO waitlist ordering.
   - Promotional offers and tier renewal privileges do **not** stack automatically; invoices lock `originalAmountVnd`, `discountAmountVnd`, `amountVnd`, and `memberTierSnapshot` immutably at checkout so subsequent policy updates never alter historical financial records or allow over-refunding.

---

## 3. 3D Metal Card Pipeline (`Three.js + WebGL + GLSL`)

Implemented in [`cardGeometryBuilder.ts`](file:///D:/Kinetiq%20Multi%20Sport%20Management%20System/src/widgets/membership-card/cardGeometryBuilder.ts), [`cardMaterialsAndShaders.ts`](file:///D:/Kinetiq%20Multi%20Sport%20Management%20System/src/widgets/membership-card/cardMaterialsAndShaders.ts), [`CardStudio360.tsx`](file:///D:/Kinetiq%20Multi%20Sport%20Management%20System/src/widgets/membership-card/CardStudio360.tsx), and [`MembershipCoverflow.tsx`](file:///D:/Kinetiq%20Multi%20Sport%20Management%20System/src/widgets/membership-card/MembershipCoverflow.tsx):

- **Physical ID-1 Beveled Metal Slab:** Built via `THREE.ExtrudeGeometry` at `8.56 × 5.40 × 0.196` units with 4-segment machined chamfered edges (never a flat `PlaneGeometry`).
- **True 3D Extruded Relief & Tier Insignia:**
  - Raised 3D KINETIQ geometric prism mark + machined metallic contact chip pads on the front face, plus a raised circular emblem medallion on the back face.
  - Distinct 3D raised rank crests per tier: `MINIMAL_BAR` (`CORE`), `TWIN_CHEVRON` (`PRO`), `HEX_CREST` (`ELITE`), and `SOVEREIGN_APEX` (`APEX`, featuring multi-layered sovereign crest + full perimeter machined gold bezel frame).
- **Anisotropic Metal & Tangent-Space Engraving Normals:** Procedural brushed metallic grain + mathematical security engraving patterns (`LINEAR_PRECISION`, `ANISOTROPIC_GRID`, `RADIAL_STRATA`, `GUILLOCHE_WAVE`) converted into RGB tangent-space normal maps (`THREE.NoColorSpace`) paired with `MeshPhysicalMaterial` clearcoat and `RoomEnvironment` PMREM reflections.
- **Controlled GLSL Specular Sweep:** `createCardLightSweepShaderMaterial` executes a finite `850ms` Ease-Out metallic light band on card selection, camera preset switch, or flip — stopping render-on-demand immediately upon completion (`0` idle RAF loops; bypassed when `prefers-reduced-motion` is active).
- **1:1 Coverflow ↔ 3D Studio Visual Parity & Camera Precision:** `renderCardFaceDataUrl` paints shaded 2D metallic relief (`paint2DEmbossedReliefOverlay`: KINETIQ emblem, 6-pad chip, tier crest & machined gold frame) for Coverflow cards & 2D fallbacks while `createCardFrontFaceTexture` omits flat 2D relief under true extruded 3D meshes in `CardStudio360`. Camera presets (`FRONT/BACK ±13.4`, `ANGLE_45 [8.8, 2.55, 10.4]`, `EDGE_90 [11.2, 0.42, 1.15]`, `minDistance = 3.6`) prevent corner clipping and support keyboard orbit (`Arrow` keys, `R`, `Space`, `Escape`).
- **Privacy-Safe Dynamic Personalization:** Public visitors on `/membership-collection` strictly view commercial `KINETIQ MEMBER` preview credentials (zero `SPECIMEN`/internal leaks); authenticated members on `/member/collection` view their own name, `memberCode`, issued card serial, validity window, and simulated QR matrix.

---

## 4. Cross-Role Visibility & RBAC Matrix

| Workspace / Route | Tier & Card Capabilities | Privacy & Boundary Guardrails |
|---|---|---|
| **Public (`/membership-collection`)** | 3D Coverflow (`CORE..APEX`), 360° Card Studio (`0°`, `45°`, `90° Edge`, `180° Back`, 4 Macro views), 8-plan eligibility mapping, active campaign showcase | Strictly `KINETIQ SPECIMEN` card face; selecting a tier never upgrades an account |
| **Member (`/member`, `/member/collection`, `/member/checkout`)** | Authoritative `MembershipStandingPanel`, personalized 3D Card Studio, Guest Pass issuance modal, live Checkout privilege/offer selector | Scoped strictly to own `memberId` |
| **Reception (`/reception/check-in`, `/reception/members/:id`)** | Instant lookup by QR, `memberCode`, phone, or **card serial** (`KNTQ-...`), compact `MembershipStandingPanel`, single-use **Guest Pass redemption** (`GP-...`) | Revoked/suspended/replaced card serials are blocked at gate check-in |
| **Trainer (`/trainer/classes/:id`)** | Class roster displays `MembershipTierBadge` and `MembershipStandingBadge` for coaching context | Zero invoice, payment, discount, or sensitive contact leakage |
| **Finance (`/finance/invoices`)** | Invoice table & detail modal display `memberTierSnapshot`, `originalAmountVnd`, `discountAmountVnd`, and applied offer/policy IDs | Refund ceiling strictly capped at net collected discounted amount |
| **Manager (`/management/membership-identity`, `/management/members`)** | Standing KPIs, Tier Policy version editor with impact preview, live **3D Card Artwork Designer** (`DRAFT` / `PUBLISH`), Card lifecycle (`ISSUE`, `REPLACE`, `SUSPEND`, `REVOKE`, `RESTORE`), Promotional Offer manager | Protected by `MANAGE_TIERS_AND_CARDS` & `MANAGE_OFFERS`; every mutation audited; replacing a card never creates duplicate credits |
