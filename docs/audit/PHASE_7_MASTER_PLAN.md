# KINETIQ — Phase 7 Master Implementation Plan & Execution State

**Project:** KINETIQ — Multi-Sport Management System (Solar Velocity Edition)  
**Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn)  
**Working Branch:** `nguyen-trong-tuan/frontend-demo`  
**Baseline Commit:** `cc7c1ee36e4d7df53ac15d947c74ff98dfdc3ab2`  
**Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

---

## 1. Strategic Architecture Plan

### Workstream 1 — Phase 6 Completion & Architectural Prestige (Stages 1–6)
1. **Draw-Call Consolidation & Geometry Prestige (`geometryBuilders.ts`, `pbrMaterials.ts`):**
   - Synthesize tangent-space **Normal Maps**, **Roughness Maps**, and **Contact AO Maps** in `pbrMaterials.ts`.
   - Use `mergeGeometries` (`three/examples/jsm/utils/BufferGeometryUtils.js`) to batch static same-material sub-parts per equipment unit and per architectural wall group — cutting draw calls from `587` to `< 120` while adding curved `TubeGeometry` Reformer footbars, pulley wheels & ropes, gym benches, yoga storage credenzas, dance warmup barres, reception dual monitors & leather lounge seating, door frames, baseboards, and floor AO contact skirts.
   - Tighten camera FOV (`36°`) and distance in `canonicalFacility.ts` / `ThreeFacilityScene.tsx` so the dollhouse fills the canvas richly, add `ISOMETRIC` & `TOP_DOWN` presets, and separate **Public Spatial Explorer** (discovery, amenities, upcoming classes, trial CTA) from **Management Operational Digital Twin** (5 telemetry overlays, serials, maintenance console).
   - Provide reproducible Blender 4.x Python builder `scripts/blender/build_kinetiq_dollhouse.py` (documenting `Gate 06` as `BLOCKED` on host without `blender.exe`).

### Workstream 2 — KINETIQ Membership Identity Domain (Stages 7, 11, 12, 13)
1. **Domain Entities (`src/domains/shared/types.ts` & `src/domains/membership/tierDomain.ts`):**
   - Preserve all 8 existing `MembershipPlan` items.
   - Add `MembershipTier` (`CORE`, `PRO`, `ELITE`, `APEX`), `MembershipTierPolicyVersion` (mapping plan IDs & multi-contract rules deterministically), `MembershipCard` (`PENDING_ISSUANCE`, `ACTIVE`, `SUSPENDED`, `EXPIRED`, `REVOKED`, `REPLACED`), `CardArtworkVersion`, `TierAssignment`, `BenefitPolicy`, `PromotionalOffer` (`DRAFT`, `SCHEDULED`, `ACTIVE`, `PAUSED`, `EXPIRED`, `ARCHIVED`), `BenefitUsageRecord`, and `GuestPass`.
   - Build single authoritative selector `evaluateMemberIdentity(state, memberId)` computing `accountStatus`, `standing` (`REGISTERED`, `ACTIVE`, `EXPIRING_SOON`, `FROZEN`, `EXPIRED`, `SUSPENDED`, `TERMINATED`), `effectiveTier`, `pendingTier`, `activeCard`, `eligibleOffers`, and `guestPassRemaining`.
   - Integrate with:
     - `purchaseMembershipCmd`: supports optional `offerId` / tier renewal discount policy via `evaluateBenefitEligibility()`, snapshots `originalAmountVnd`, `discountAmountVnd`, `appliedPolicyId`, `appliedOfferId` onto `Order`/`Invoice`, auto-assigns tier & issues/upgrades digital `MembershipCard` upon paid activation.
     - `evaluateBookingEligibility`: applies tier `bookingAdvanceDays` (`7 / 10 / 14 / 21` days) without ever bypassing capacity, equipment, closures, or FIFO waitlist.
     - `checkInMemberCmd`: supports `cardNumber` lookup, checks revoked/suspended card status, and enforces full access rules regardless of tier.
     - `issueGuestPassCmd` / `redeemGuestPassCmd`: real monthly allowance enforcement + capacity/equipment reservation when attending a session.
     - Manager governance commands: `updateTierPolicyCmd`, `publishCardArtworkCmd`, `manageMemberCardCmd` (issue, replace, suspend, revoke, restore with mandatory reason & audit), `upsertPromotionalOfferCmd`, `transitionOfferStatusCmd`.
     - Forward-compatible `storage.ts` migration hydrating existing v1 snapshots deterministically without resetting user data.

### Workstream 3 — True 3D Metal Cards, GLSL Shaders, Coverflow & Card Studio 360° (Stages 8–10, 14–15)
1. **True 3D Extruded Metal Card & GLSL Shaders (`src/widgets/membership-card/`):**
   - `cardGeometryBuilder.ts`: ID-1 `8.56 × 5.40 × 0.18` extruded rounded slab with 4-segment chamfered bevel edge, **true 3D extruded raised KINETIQ geometric emblem**, **true 3D raised tier rank insignia** (1/2/3/sovereign-crest bars & machined bezel frame for `APEX`), recessed contact plate, and back-face serial/QR recess.
   - `cardShaders.ts`: Anisotropic brushed platinum (`CORE`, `PRO`) & obsidian black-gold (`ELITE`, `APEX`) PBR + procedural guilloché micro-engraving bump/normal map + finite 850ms GLSL specular light sweep (`uSweepProgress`).
   - `CardStudio360.tsx`: Single Three.js WebGL studio with 360° orbit, tilt, smooth 180° 3D card flip, `82°` bevel edge inspection, 4 macro camera targets (*Crest*, *Rank Insignia*, *Guilloché*, *Personalization*), interruptible 360° showcase spin, reduced-motion support, high-res 2D front/back fallback, and full **Sections A–H** detail & policy experience.
   - `MembershipCoverflow.tsx`: Full-width perspective 3D Coverflow showcase (center focal card + perspective-tilted side cards, drag/swipe/keyboard, zero multi-WebGL context leak).
2. **Cross-Role UI & Management Workspace (`Stages 12–15`):**
   - Shared `MembershipIdentityBadges.tsx` (`MembershipTierBadge`, `MembershipStatusBadge`, `MembershipStandingPanel`).
   - Public `/membership-collection` route (linked from Header, Homepage & `/membership-plans`) + Member Portal `/member/collection` & upgraded `/member` identity hero & `/member/check-in` card pass.
   - Reception Check-in & Lookup standing/card panel, Trainer roster tier/standing indicator (no financial leak), Finance discount & policy breakdown on Invoices, and Manager `/management/membership-identity` hub (Overview KPIs, Tier Governance, 3D Card Designer, Card Issuance/Replacement, Promotional Offers & Guest Passes).

### Workstream 4 — Audio, Performance, 30+ New Domain Regressions, E2E Visual QA & CI (Stages 16–19)
- Add subtle luxury metallic cues (`membership.card.select`, `membership.card.flip`, `membership.card.issued`, `membership.tier.upgraded`, `membership.benefit.applied`) in `soundEngine.ts`.
- Author `src/tests/phase7-prestige-membership.test.ts` covering all 30 mandatory membership, benefit, discount, guest-pass, card-replacement, migration, and 3D geometry/draw-call invariants.
- Expand `scripts/verify-browser.mjs` to test Journeys A–H and capture architectural, Coverflow (`CORE`, `PRO`, `ELITE`, `APEX`), Card Studio (`0°`, `45°`, `90° edge`, `180° back`, `macro`), and cross-role screenshots under `docs/screenshots/phase-7/after/`, inspecting them visually via `read_file`.
- Add `.github/workflows/frontend-verify.yml`, complete all 64 Phase 7 Acceptance Gates (`PHASE_7_ACCEPTANCE_GATES.md`), `docs/membership/*`, `docs/spatial/*`, commit in clean packages, and push to `origin/nguyen-trong-tuan/frontend-demo`.
