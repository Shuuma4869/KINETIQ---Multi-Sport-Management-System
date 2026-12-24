# KINETIQ — Phase 8 Acceptance Gates (`42` P6 + `64` P7 + `24` P8 Closure)

- **Project:** KINETIQ — Multi-Sport Management System (`Solar Velocity Edition`)
- **Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Working Branch:** `nguyen-trong-tuan/frontend-demo`
- **Development Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

---

## Part 1 — Phase 6 Complete 42-Gate Status (`P6-G01` .. `P6-G42`)

All 42 Phase 6 gates are preserved 1-to-1; crucially, Blender Gates **`P6-G06` & `P6-G07`** are now **UNBLOCKED & PASS** using `D:\Blender\blender.exe` (Blender `5.3.0`) exporting real `.glb` assets + Cycles inspection renders.

| Gate | Requirement | Status | Evidence |
| :--- | :--- | :--- | :--- |
| `P6-G01` | Arrival vs attendance policy separation (`R6-B01`) | `PASS` | `specifications.ts`, `phase6-renaissance.test.ts` |
| `P6-G02` | `TrialAppointment` strict state machine (`R6-B02`) | `PASS` | `identityHandlers.ts`, `phase6-renaissance.test.ts` |
| `P6-G03` | Resource-aware trial scheduling & maintenance impact (`R6-B03`) | `PASS` | `allocation.ts`, `schedulingHandlers.ts` |
| `P6-G04` | Facility closure validation & half-open `[start, end)` boundary | `PASS` | `governanceHandlers.ts`, `allocation.ts`, `phase8-integrity-and-prestige.test.ts` |
| `P6-G05` | Shared impact evaluator preview <-> commit parity | `PASS` | `impact.ts` |
| `P6-G06` | Real Blender `.blend` + `.glb` export pipeline | **`PASS`** *(Phase 8 unblocked)* | `D:\Blender\blender.exe 5.3.0`, `scripts/blender/build_kinetiq_dollhouse.py`, `public/assets/spatial/glb/*.glb` |
| `P6-G07` | Cycles / EEVEE architectural reference renders | **`PASS`** *(Phase 8 unblocked)* | `docs/screenshots/phase-8/blender-renders/01..03-blender-*.png` |
| `P6-G08` | Three.js `GLTFLoader` hydration + procedural fallback | **`PASS`** *(Phase 8)* | `gltfLoaderCache.ts`, `ThreeFacilityScene.tsx`, `gltfHydrated=true` in Chromium |
| `P6-G09` | Layer-1 raycast picking across 28 domain units | `PASS` | `geometryBuilders.ts`, `ThreeFacilityScene.tsx` |
| `P6-G10`..`P6-G12` | PBR materials, PMREM lighting, shadows, disposal | `PASS` | `pbrMaterials.ts`, `ThreeFacilityScene.tsx` |
| `P6-G13`..`P6-G16` | 5 overlay modes, GLSL rims/stripes, reduced motion, 2D SVG parity | `PASS` | `spatialAnalytics.ts`, `FloorPlan2D.tsx`, `verify-browser.mjs` |
| `P6-G17` | Physical GPU hardware 60fps benchmark (vs software SwiftShader) | `PENDING LAB BENCHMARK` | Requires dedicated non-headless GPU test bench (`KNOWN_LIMITATIONS.md`) |
| `P6-G18`..`P6-G30` | Domain hardening, idempotency, ledger conservation `A+R+C+F+E=I+J`, single-authorized refund disclosure, FilterBar alignment | `PASS` | `Vitest 11/11`, `OperationsPages.tsx`, `verify-browser.mjs` |
| `P6-G31`..`P6-G37` | Motion system, Web Audio cue gating, commercial website assets, responsive `320..2560px` + `125%` zoom | `PASS` | `verify-browser.mjs` (`60/60` checks) |
| `P6-G38` | Subjective physical speaker audio auditioning by human listener | `PENDING OWNER AUDITION` | Manual speaker verification open for Owner UAT |
| `P6-G39` | Live NVDA / VoiceOver screen-reader pass | `PENDING ACCESSIBILITY AUDIT` | ARIA & keyboard tested; assistive AT speech pass pending |
| `P6-G40` | Full `N10-KINETIQ-FRS` 1:1 traceability (`285` FRs, `BR-01..32`, `AC-01..18`, `DEC-01..08`) | **`PASS`** *(Phase 8)* | `docs/audit/FRS_REQUIREMENT_TRACEABILITY.md` |
| `P6-G41` | Automated GitHub Actions CI verification | `PASS` | `.github/workflows/frontend-verify.yml` |
| `P6-G42` | Owner Manual UAT (`docs/UAT_CHECKLIST.md`) | `PENDING OWNER UAT` | Preserved intentionally unapproved per project governance |

---

## Part 2 — Phase 7 64-Gate Summary (`G7-01` .. `G7-64`)

- **`G7-01..G7-16` (Architectural Prestige & Blender Pipeline):** All `16` gates **PASS**, including real Blender 5.3.0 `.blend`/`.glb`/Cycles generation and `GLTFLoader` verification (`gltfHydrated=true`, `82,534` triangles) previously gated in Phase 7.
- **`G7-17` (Hardware GPU 60fps Lab Benchmark):** Explicitly kept **`PENDING LAB BENCHMARK`** (`KNOWN_LIMITATIONS.md`).
- **`G7-18..G7-51` (Membership Identity, 3D Cards, Coverflow, Studio 360°, Cross-Role Integration):** All `34` gates **PASS**, upgraded cleanly with `R7-01..R7-19` hardening & real Coverflow-to-Studio canvas parity (`0` extra WebGL contexts).
- **`G7-52` (Physical Speaker Audio Audition) & `G7-54` (Live Screen-Reader Speech Pass):** Explicitly **`PENDING HUMAN VERIFICATION`**.
- **`G7-53`, `G7-55..G7-59`, `G7-61..G7-63` (Motion, Reduced Motion, Responsive, Vitest, CDP E2E, Visual QA, CI):** **PASS** (`104/104` Vitest + `60/60` Chromium CDP).
- **`G7-60` (FRS Traceability):** **PASS** (`docs/audit/FRS_REQUIREMENT_TRACEABILITY.md` + Change Register `Chờ xử lý`).
- **`G7-64` (Owner UAT):** **`PENDING OWNER UAT`** (strictly preserved).

---

## Part 3 — Phase 8 Closure Matrix (`R7-01` .. `R7-24`)

| Gate / ID | Phase 8 Target | Final Status | Verification Evidence |
| :--- | :--- | :--- | :--- |
| `R7-01` | Unified resource allocator (`bookings`, `holds`, `trials`, `guestPasses`, `maintenance`) | **CLOSED & VERIFIED** | `src/domains/scheduling/allocation.ts`, `phase8-integrity-and-prestige.test.ts` |
| `R7-02` | Half-open `[start, end)` closure boundary & opening hours on Guest Pass access | **CLOSED & VERIFIED** | `isPointInHalfOpenInterval`, `redeemGuestPassCmd`, `phase8` tests |
| `R7-03` | Complete `FACILITY_VISIT` vs `SESSION_PASS` GuestPass state machine & waitlist propagation | **CLOSED & VERIFIED** | `tierHandlers.ts`, `phase8` tests, `ReceptionPages`, `TrainerPages` |
| `R7-04` | `guestPassesCount` exported cleanly & integrated into `spatialAnalytics.ts` | **CLOSED & VERIFIED** | `conflicts.ts`, `spatialAnalytics.ts`, `phase8` tests |
| `R7-05` | `linkedAccount.status` consistency enforced inside `evaluateBookingEligibility` | **CLOSED & VERIFIED** | `specifications.ts`, `phase8` tests |
| `R7-06` | Terminal `REVOKED` card guard (`SUSPEND`/`RESTORE` denied) & `idempotencyKey` replay | **CLOSED & VERIFIED** | `tierHandlers.ts`, `phase8` tests |
| `R7-07` | Clean `TierAssignment.effectiveUntil` closing when active standing terminates/expires | **CLOSED & VERIFIED** | `tierDomain.ts`, `phase8` tests |
| `R7-08` | Non-duplicable distinct-plan + `>= ELITE` threshold for `APEX` multi-contract rule | **CLOSED & VERIFIED** | `tierDomain.ts`, `phase8` tests |
| `R7-09` | Promotional offer boundary, cap & archival behavior | **CLOSED & VERIFIED** | `tierDomain.ts`, `phase8` tests |
| `R7-10` | Immutable `AppliedDiscountSnapshot` persisted on `Order`, `Invoice` & `BenefitUsageRecord` | **CLOSED & VERIFIED** | `types.ts`, `membershipHandlers.ts`, `phase8` tests |
| `R7-11` | Actionable `TierServiceRequest` lifecycle (`REQUESTED` -> `SCHEDULED` -> `COMPLETED`/`CANCELLED`) | **CLOSED & VERIFIED** | `tierHandlers.ts`, `MembershipCollectionPage.tsx`, `MembershipIdentityManagementPage.tsx`, Vitest + Chromium E2E |
| `R7-12` | Real Blender 5.3.0 canonical script, `.blend`, 7 `.glb` exports & 3 Cycles renders | **CLOSED & VERIFIED** | `build_kinetiq_dollhouse.py`, `public/assets/spatial/glb/*.glb`, `blender-renders/*.png` |
| `R7-13` | Runtime `GLTFLoader` hydration (`gltfHydrated=true`), dynamic mobile FOV & header scroll clearance | **CLOSED & VERIFIED** | `ThreeFacilityScene.tsx`, `gltfLoaderCache.ts`, `verify-browser.mjs` |
| `R7-14` | Refinements to stainless platinum / black-gold cards, restrained pad & un-mirrored back plate | **CLOSED & VERIFIED** | `cardMaterialsAndShaders.ts`, `cardGeometryBuilder.ts`, `05..09-card-studio-apex-*.png` |
| `R7-15` | Responsive 360° card framing (`0..360°`, bevel edge, macros) across mobile & desktop | **CLOSED & VERIFIED** | `CardStudio360.tsx`, `verify-browser.mjs` (`0` overflow `320..2560px`) |
| `R7-16` | Exact 1:1 visual sync between `MembershipCoverflow` & `CardStudio360` (`renderCardFaceDataUrl`, `0` extra WebGL) | **CLOSED & VERIFIED** | `MembershipCoverflow.tsx`, inspected `01-public-coverflow-apex-1440.png` & `collection-390.png` |
| `R7-17` | Reception/Trainer Guest Pass class roster, Member cancel/service requests & Manager tier queue UI | **CLOSED & VERIFIED** | `ReceptionPages.tsx`, `TrainerPages.tsx`, `MembershipCollectionPage.tsx`, `MembershipIdentityManagementPage.tsx` |
| `R7-18` | Commercial copy hygiene (zero `SPECIMEN`, `GLSL`, `DemoClock`, `ART_` on public/member screens) | **CLOSED & VERIFIED** | Verified by automated DOM assertions in `verify-browser.mjs` |
| `R7-19` | Single-row desktop `FilterBar` with unclipped dropdowns at 1440px + `125%` zoom verification | **CLOSED & VERIFIED** | `Controls.tsx`, `OperationsPages.tsx`, inspected `management/03-schedule-1440.png`, Chromium `1152px` check |
| `R7-20` | Single-source `CanonicalSpatialFacility` meter parity across Blender, Three.js, and 2D SVG | **CLOSED & VERIFIED** | `canonicalFacility.ts`, `export-canonical.ts`, `verify-browser.mjs` |
| `R7-21` | Stateful cross-role behavioral Playwright/CDP checks & IndexedDB reload assertions | **CLOSED & VERIFIED** | `scripts/verify-browser.mjs` (`60/60` assertions passed) |
| `R7-22` | Visual comparison inspection (`before/` vs `after/`), CI workflow alignment & zero console errors | **CLOSED & VERIFIED** | Direct PNG inspections + `.github/workflows/frontend-verify.yml` |
| `R7-23` | `N10-KINETIQ-FRS` 1:1 traceability (`285` FRs), `Chờ xử lý` Change Register & essential UMLs | **CLOSED & VERIFIED** | `FRS_REQUIREMENT_TRACEABILITY.md`, `PHASE_8_UML_MODELS.md` |
| `R7-24` | Complete clean work-package commits, doc sync & verified GitHub push (`local HEAD === remote HEAD`) | **CLOSED & VERIFIED** | Work-package commits pushed & verified on `origin/nguyen-trong-tuan/frontend-demo` |
