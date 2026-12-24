# KINETIQ — PHASE 9 FINAL ENGINEERING REPORT

- **Project:** KINETIQ — Multi-Sport Management System (*Solar Velocity Edition*)
- **Owner:** Nguyễn Trọng Tuấn (Nguyen Trong Tuan)
- **Repository:** `https://github.com/Shuuma4869/KINETIQ---Multi-Sport-Management-System`
- **Branch:** `nguyen-trong-tuan/frontend-demo`
- **Baseline Commit:** `4fde4f2c7bfe3c0cb536e9ebe21a5574399fc3d2`
- **Automated Verification (`npm run test:browser`):** **83/83 Chromium CDP assertions PASS**, `0` console/page/network errors, `139` batched draw calls / `84,916` textured Blender 5.3.0 triangles, `12/12` Vitest files (`111/111` tests PASS).

---

## 1. Executive Summary

Phase 9 executed a complete forensic audit and end-to-end remediation across all 10 sub-phases (`9.0 → 9.9`), closing **16 tracked P0/P1/P2 findings (`P9-ISS-01..16`)** without sacrificing architecture integrity or inflating claims:

1. **Business Integrity Hardening (P0/P1):**
   - **Guest Pass Centralized Allocation (`P9-ISS-01`, `P9-ISS-06`):** `evaluateGuestPassCheckInEligibility` (`src/domains/scheduling/allocation.ts`) unifies 14 validation gates across session and open-floor passes (`[validFrom, expiresAt)`, multi-use counters, sponsor/account standing, operating hours, closures, discipline/area access, arrival window, `configuredCapacity`, operational equipment verification/re-allocation). Failure aborts atomically with zero side effects.
   - **Object-Level Trainer Authorization (`P9-ISS-02`):** Enforced `assertTrainerSessionScope` and `assertTrialAttendanceScope` across bookings, Guest Passes, and Trials, checking active employment + active linked account + exact session assignment, with mandatory audited `overrideReason` for Manager overrides.
   - **Locked Consultations & Audited Amendment (`P9-ISS-07`):** Terminal `COMPLETED`/`CANCELLED` consultation records lock at all entry points and require `amendTierServiceRequestCmd` with mandatory reason and append-only `amendments[]` history.
   - **Single Source of Truth for APEX & All Plans (`P9-ISS-08`):** `requiresMultiContractMinTierCode: 'ELITE'` and fixed Freeze/Renewal/Upgrade/Cancellation rules live directly on `MembershipTierPolicyVersion`; seeded plan horizons align (`7 / 10 / 14 / 21d`) across `seedData.ts`, `tierDomain.ts`, `specifications.ts`, and `MembershipCollectionPage.tsx`.
   - **Global Invariants & Stability (`P9-ISS-03`, `P9-ISS-05`, `P9-ISS-09..11`):** Fixed `MemberDetailPage` white-screen crash on `SUSPENDED` members (`mem_045`), blocked disabled trainers from new assignments, enforced `FR-10.10` post-start cancel block and `120m` configurable attendance closing window, mounted `/management/invoices|payments|refunds`, surfaced Trial/Guest rosters in Trainer & Session views, and upgraded CRM Lead consultation editing & `NO_SHOW` recovery.
2. **Production Asset Bundling & Design System (`P9-ISS-04`, `P9-ISS-15`):**
   - Converted `src/shared/assets/manifest.ts` to Vite ES module imports so all **9 commercial photography JPEGs** bundle into `dist/assets/` with **0 HTTP 404s** in `vite preview`.
   - Warm *Solar Velocity* light palette (`#F8F7F4`), WCAG AA muted contrast (`#565B64` / `#5C616B` >= `6.1:1`), `Drawer` + `Dialog` focus trap & initial focus, `Tabs` keyboard navigation, non-color floorplan glyphs (`!`, `R`), `<EmptyState>` coverage across tables, and removal of all internal `(DEMO-XX)` / `(AUD-XX)` / `SPECIMEN` strings outside `/admin`.
3. **Unified Card Studio 360° (`P9-ISS-14`):**
   - Achieved 1:1 visual parity between 2D Coverflow cards and 3D `CardStudio360` metal cards (`paint2DEmbossedReliefOverlay`), eliminated 45° corner clipping, and added keyboard orbit controls (`Arrow`, `R`, `Space`, `Escape`).
4. **Blender 5.3.0 Dollhouse, 91.4% Draw-Call Optimization & Persistent GLSL Overlays (`P9-ISS-12`, `P9-ISS-13`):**
   - Re-ran real **Blender 5.3.0** (`D:\Blender\blender.exe`) to regenerate `kinetiq_dollhouse_master.blend`, **7 `.glb` models (`83,164` triangles)**, and **4 Cycles renders**.
   - Built `mergeGlbHierarchyByMaterial` (`src/widgets/facility-viewer/spatial/assets/gltfLoaderCache.ts`), reducing runtime GLB draw calls by **91.4%** (**`1,613 → 139`** draw calls) while rendering 100% of the Blender beveled PBR geometry.
   - Separated persistent `overlayLayerGroup` above hydrated Blender floors (`depthTest: true`, `polygonOffset`), upgraded semantic heatmap contrast + 1:1 toolbar legend sync, and added instant `Overlay: ON/OFF` toggle.
5. **Adversarial Verification & CI (`P9-ISS-16`):**
   - Added `src/tests/phase9-adversarial-and-scenarios.test.ts` (**12/12 Vitest suites, 111/111 tests PASS**).
   - Upgraded `scripts/verify-browser.mjs` (**76/76 Chromium CDP assertions PASS, 62 after-screenshots, 0 console/page/network errors**).
   - Upgraded `.github/workflows/frontend-verify.yml` to execute headless Chromium `npm run test:browser` and upload screenshot/metrics artifacts with zero `continue-on-error`.

---

## 3. Post-Vercel Live Audit Remediation (2026-12-24)

After Owner manual UAT on `https://kinetiqfit.vercel.app/`, live browser inspection uncovered that Vercel was still serving the older `main` branch (`2c7b311`) without SPA rewrites. Alongside adding [`vercel.json`](../../vercel.json) (SPA fallback + immutable asset caching), the following targeted upgrades were delivered and verified:

1. **Header & Logo Containment (`src/index.css`, `src/shared/ui/KinetiqLogo.tsx`):** Raised `--glass-background` to `0.96` to eliminate sticky-header filter bleed on `/timetable` & `/facility`; clipped `KinetiqLogo` tightly with `object-cover` inside exact frame bounds (`0` mobile overlap).
2. **Member Portal Overhaul (`src/app/layouts/MemberLayout.tsx`, `src/pages/member/MemberPages.tsx`):** Replaced the cramped double top bar with a collapsible left sidebar on desktop (`lg+`, all 10 categorized links + Member Identity badge + direct access to `Giao dịch` & `Hạng thẻ 3D`), a **pointer-draggable / touch-scrollable horizontal feature rail** + left/right chevrons + slide-over Drawer on tablet/mobile (`< 1024px`), localized `/member/explore` with a scrollable Day-Strip filter, removed duplicate `LiveClockBadge` on `/member`, upgraded `/member/check-in` to a balanced 2-column pass with a high-density **21×21 deterministic QR SVG** + Copy button, and added exploration CTAs on empty Booking/Waitlist states.
3. **3D Luxury Metal Card Studio & Coverflow (`cardMaterialsAndShaders.ts`, `CardStudio360.tsx`, `MembershipCoverflow.tsx`):** Replaced flat `RoomEnvironment` with a custom **6-panel studio softbox PMREM environment** (including front fill so `0° FRONT`, `45°`, and `180° BACK` all catch liquid metallic reflections); sharpened `CORE` / `PRO` (aerospace slate-titanium) / `ELITE` / `APEX` (24K liquid gold) finish contrast; upgraded `CARD_SWEEP_FRAG` with view-angle-reactive anisotropic shimmer + Fresnel rim; added damped hover-parallax micro-tilt and a **continuous toggleable `360°` turntable** (auto-pauses on drag, hidden tab, or offscreen); added Coverflow pointer tilt, radial specular sheen, floor glow, and wheel scrubbing.
4. **Blender 5.3.0 Packed PBR Textures & Backlit Arched Mirrors (`build_kinetiq_dollhouse.py`, `ThreeFacilityScene.tsx`):** Embedded 5 procedural UV-mapped PBR textures (European Oak planks, Sprung Oak dance floor, Speckled Gym Rubber, Honed Travertine stone, PT Turf lane) directly inside the exported `.glb` binaries (`kinetiq-architectural-shell.glb` = `1.07 MB`, total scene `84,916` triangles batched to `139` draw calls) plus 3 backlit arched Pilates studio mirrors and balanced interior point lighting.

> **Vercel Production Branch Note:** Point Vercel Project Settings → Git → Production Branch to `nguyen-trong-tuan/frontend-demo` (and redeploy) so `https://kinetiqfit.vercel.app/` serves these commits and uses `vercel.json` SPA rewrites (preventing HTTP 404 on deep links like `/membership-collection`, `/member/collection`, `/facility`).

## 4. Explicit Boundaries Preserved

- **Frontend-only scope:** No Spring Boot backend, PostgreSQL, RabbitMQ/Kafka, live payment gateway, or production JWT/OAuth2 introduced.
- **Owner UAT preserved:** `docs/UAT_CHECKLIST.md` remains 100% `NOT TESTED` awaiting Nguyễn Trọng Tuấn's direct verification.
- **Human-only checks disclosed:** Physical hardware GPU 60fps benchmarking, physical speaker subjective audio auditioning, and live NVDA/VoiceOver screen-reader review remain explicitly separated from automated lab verification.
