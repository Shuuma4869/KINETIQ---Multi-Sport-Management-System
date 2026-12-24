# KINETIQ — Phase 8 Architectural & Domain Findings Register (`R7-01` .. `R7-24`)

- **Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Working Branch:** `nguyen-trong-tuan/frontend-demo`
- **Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

| ID | Workstream / Stage | Defect Summary at Phase 7 Head (`d9a92d0`) | Status | Authoritative Verification Reference |
| :--- | :--- | :--- | :--- | :--- |
| `R7-01` | S1 Business Integrity | Resource allocation checks fragmented across handlers, missing cross-holder checks w/ `GuestPass` | **CLOSED & VERIFIED** | `src/domains/scheduling/allocation.ts`, `phase8-integrity-and-prestige.test.ts` |
| `R7-02` | S1 Business Integrity | Zero-length closure check (`[now, now)`) missed exact `startTime`, skipped hours/zone closures/arrival window/sponsor standing | **CLOSED & VERIFIED** | `isPointInHalfOpenInterval`, `redeemGuestPassCmd`, `phase8` tests |
| `R7-03` | S2 Domain Hardening | `GuestPass` lacked `FACILITY_VISIT` vs `SESSION_PASS` split, reschedule, cancel allowance restoration & maintenance/closure propagation | **CLOSED & VERIFIED** | `tierHandlers.ts`, `phase8` tests |
| `R7-04` | S2 Domain Hardening | `computeEffectiveSessionCapacity` omitted `guestPassesCount` & `spatialAnalytics.ts` omitted active guest occupancy/utilization | **CLOSED & VERIFIED** | `conflicts.ts`, `spatialAnalytics.ts`, `phase8` tests |
| `R7-05` | S2 Domain Hardening | `evaluateBookingEligibility` omitted `linkedAccount.status` enforcement | **CLOSED & VERIFIED** | `specifications.ts`, `phase8` tests |
| `R7-06` | S2 Domain Hardening | `manageMemberCardCmd` lacked `REVOKED` guard against `SUSPEND`/`RESTORE` & `idempotencyKey` replay | **CLOSED & VERIFIED** | `tierHandlers.ts`, `phase8` tests |
| `R7-07` | S2 Domain Hardening | `syncMemberTierAndCardInDraft` left `TierAssignment.effectiveUntil` open after expiration/termination | **CLOSED & VERIFIED** | `tierDomain.ts`, `phase8` tests |
| `R7-08` | S2 Domain Hardening | `APEX` multi-contract portfolio rule allowed duplicate purchases of cheaper `PRO` plans | **CLOSED & VERIFIED** | `tierDomain.ts` (distinct plans + `>= ELITE`), `phase8` tests |
| `R7-09` | S2 Domain Hardening | Promotional offer lifecycle & archival boundaries | **CLOSED & VERIFIED** | `tierDomain.ts`, `phase8` tests |
| `R7-10` | S2 Domain Hardening | Historical `Order`/`Invoice`/`BenefitUsageRecord` lacked immutable `AppliedDiscountSnapshot` | **CLOSED & VERIFIED** | `types.ts`, `membershipHandlers.ts`, `phase8` tests |
| `R7-11` | S2 Domain & S7 UI | Tier consultation & concierge entitlements were passive copy instead of actionable requests | **CLOSED & VERIFIED** | `tierHandlers.ts`, `MembershipCollectionPage.tsx`, `MembershipIdentityManagementPage.tsx`, Vitest + Chromium E2E |
| `R7-12` | S4 Blender Pipeline | Blender 5.3.0 (`D:\Blender\blender.exe`) unblocked -> canonical `.blend`, 7 `.glb` exports, 3 Cycles renders | **CLOSED & VERIFIED** | `build_kinetiq_dollhouse.py`, `public/assets/spatial/glb/*.glb`, `blender-renders/*.png` |
| `R7-13` | S5 Three.js Viewer | `GLTFLoader` hydration (`gltfHydrated=true`), dynamic mobile FOV & header scroll clearance | **CLOSED & VERIFIED** | `ThreeFacilityScene.tsx`, `gltfLoaderCache.ts`, `verify-browser.mjs` |
| `R7-14` | S6 3D Metal Cards | Restrained precision pad, refined filigree contrast & clean back-plate copy | **CLOSED & VERIFIED** | `cardMaterialsAndShaders.ts`, `cardGeometryBuilder.ts`, inspected PNGs |
| `R7-15` | S6 Card Studio Camera | Dynamic responsive FOV across mobile/desktop + smooth `0..360°`, bevel edge & macro framing | **CLOSED & VERIFIED** | `CardStudio360.tsx`, inspected `05..09-card-studio-apex-*.png` |
| `R7-16` | S7 Coverflow & Cards | Unified Coverflow <-> Studio 360° appearance (`renderCardFaceDataUrl`), fixed `absolute` stacking & zero overlapping badges | **CLOSED & VERIFIED** | `MembershipCoverflow.tsx`, inspected `01-coverflow` & `collection-390.png` |
| `R7-17` | S7 Cross-Role UX | Reception Guest Pass queue, Trainer class guest attendance & Member/Manager `TierServiceRequest` workflows | **CLOSED & VERIFIED** | `ReceptionPages.tsx`, `TrainerPages.tsx`, `MembershipCollectionPage.tsx`, `MembershipIdentityManagementPage.tsx` |
| `R7-18` | S8 Copy & Brand Guard | Zero `SPECIMEN`, `GLSL`, `DemoClock`, `ART_` strings on public/member UI; preserved Solar Velocity | **CLOSED & VERIFIED** | Automated DOM check in `verify-browser.mjs` |
| `R7-19` | S8 Layout & Controls | Single-row desktop `FilterBar` with unclipped `"Mọi trạng thái"` at 1440px + `125%` zoom check | **CLOSED & VERIFIED** | `Controls.tsx`, `OperationsPages.tsx`, inspected `03-schedule-1440.png` |
| `R7-20` | S5–S8 Parity | Single-source `CanonicalSpatialFacility` meter coordinates shared by Blender, Three.js & 2D SVG | **CLOSED & VERIFIED** | `canonicalFacility.ts`, `export-canonical.ts` |
| `R7-21` | S9 Behavioral E2E | Stateful cross-role mutations, negative invariants, reload persistence & card/spatial telemetry verified | **CLOSED & VERIFIED** | `scripts/verify-browser.mjs` (`60/60` assertions passed) |
| `R7-22` | S10–S11 Visual QA & CI | Visual inspection (`before/` vs `after/` PNGs) & clean CI workflow | **CLOSED & VERIFIED** | Direct PNG reviews + `.github/workflows/frontend-verify.yml` |
| `R7-23` | S3 FRS & UML Docs | `N10-KINETIQ-FRS` 1:1 traceability (`285` FRs), `Chờ xử lý` Change Register & clean UMLs | **CLOSED & VERIFIED** | `FRS_REQUIREMENT_TRACEABILITY.md`, `PHASE_8_UML_MODELS.md` |
| `R7-24` | S12 Final Sync & Push | Clean work-package commits & verified GitHub sync (`local HEAD === remote HEAD`) | **CLOSED & VERIFIED** | Work-package commits pushed & verified on `origin/nguyen-trong-tuan/frontend-demo` |
