# KINETIQ — PHASE 9 EXECUTION PLAN
## Ultimate Frontend Completion, Business Integrity & Premium Experience

- **Project:** KINETIQ — Multi-Sport Management System (*Solar Velocity Edition*)
- **Project Owner:** Nguyễn Trọng Tuấn (Nguyen Trong Tuan)
- **Working Branch:** `nguyen-trong-tuan/frontend-demo`
- **Baseline Commit:** `4fde4f2c7bfe3c0cb536e9ebe21a5574399fc3d2`
- **Execution Mode:** Autonomous Sequential Frontend Engineering (`Phase 9.0` → `Phase 9.9`)
- **Governance Constraint:** Frontend-only architecture with simulated domain/application boundaries; Owner UAT remains `PENDING OWNER UAT`.

---

## 1. Sequential Execution Workstreams

| Sub-Phase | Focus Area | Primary Deliverables & Verification Gates |
|---|---|---|
| **9.0** | Baseline & Forensic Audit | Full repo/route/domain/3D/UI audit, reproduction of all P0–P3 defects, `before/` visual baseline staging, issue register & traceability initialization |
| **9.1** | Business Integrity (P0/P1) | Unified Guest Pass check-in & equipment allocation policy (`evaluateGuestPassCheckInEligibility`), strict trainer object-level RBAC (`assertTrainerSessionScope` + audited Manager override), deterministic Guest Pass lifecycle (`deriveEffectiveGuestPassStatus`), locked Consultation state machine + audited amendment (`amendTierServiceRequestCmd`), single-source APEX & 4-tier/8-plan policy consistency, inactive/suspended account & trainer invariants, React render crash fix on suspended `MemberDetailPage` |
| **9.2** | Operational Excellence | Multi-sport operational differentiation (Open Gym, Group Class, Reformer Equipment Class, PT 1-1, Trial Appointment), post-start cancellation guard (`FR-10.10`/`BR-16`), attendance upper-bound window (`FR-14.5`/`BR-21`), Trial visitors visible & actionable on Trainer/Session rosters, CRM Lead profile/notes/timeline + terminal transitions + `NO_SHOW` recovery, `/management` Finance sub-routes (`invoices`, `payments`, `refunds`), integer VND financial ledger & live KPI alignment |
| **9.3** | Membership Experience & Unified Card Studio | 1:1 Coverflow ↔ 3D Card Studio face parity (shaded metallic emblem, 6-pad chip, rank crest rendered on Coverflow 2D face & WebGL fallback), `CardStudio360` camera clipping guard (`45°`/front/back/edge), keyboard controls (`Arrow` rotation, `R` reset, `Space` auto-rotate), controlled anisotropic GLSL sheen, non-color-only standing visibility across portals |
| **9.4** | Premium Design System & Commercial Experience | Warm *Solar Velocity* light palette refinement, Vite production image bundling fix (`src/shared/assets/manifest.ts` ES module imports eliminating `/src/assets/...` 404s in `dist/`), wide desktop workspace utilization (`ReceptionBookingsPage`, Member pages), deactivated plan filtering, dynamic settings/counts, complete table empty/filtered states across all 10+ tables |
| **9.5** | Spatial Experience, Blender 5.3.0, Three.js, WebGL & GLSL | Persistent `overlayLayerGroup` above hydrated Blender GLB (`depthTest: true`, `depthWrite: false`, `polygonOffset`), quick Overlay ON/OFF toggle, non-clipping `cameraAnchors` & cutaway wall framing, synchronized top zone pills ↔ 3D camera flight ↔ 2D floorplan, balanced natural architectural lighting & contact plinths, real Blender 5.3.0 (`D:\Blender\blender.exe`) regeneration of `.blend`, 7 `.glb` assets, and Cycles renders |
| **9.6** | Motion, Sound, Responsive & Accessibility | `prefers-reduced-motion` compliance, deduplicated muted-by-default sound cues, `320px..1920px` (incl. `430px`) overflow-free responsive layouts, `Drawer` + `Dialog` focus trap & initial focus/Escape handling, WCAG 2.2 AA contrast (`#858A93` → accessible slate) & `aria-label`/`aria-expanded`/`aria-pressed` completion, non-color-only SVG floorplan & Coverflow badges |
| **9.7** | Architecture, Persistence, Security & Performance | Domain/application boundary verification, schema migration & corrupted storage recovery, safe external link attributes, production bundle & frame-time measurements |
| **9.8** | Adversarial QA, Browser E2E, Visual QA & CI | `phase9-adversarial-and-scenarios.test.ts` (9 mandatory regressions + negative/boundary matrix + Scenarios `A..I`), expanded `scripts/verify-browser.mjs` across viewports & `vite preview` production assets, `before/` vs `after/` PNG inspection, upgraded `.github/workflows/frontend-verify.yml` running `npm run test:browser` with artifact uploads |
| **9.9** | Final Acceptance & Owner Handoff | Master prompt & `N10-KINETIQ-FRS` (`285` FRs) traceability closure, `PHASE_9_*` audit reports, policy/state/RBAC matrices, `OWNER_UAT_GUIDE.md`, clean logical commits & push to `origin/nguyen-trong-tuan/frontend-demo` |

---

## 2. Commit Packaging Strategy
1. `fix(domain): harden Phase 9.1-9.2 business integrity, RBAC scope, guest pass allocation and consultation lifecycle`
2. `feat(membership-ui): unify Coverflow and 3D Card Studio parity, fix production asset bundling and workspace UX`
3. `feat(spatial-3d): fix GLB GLSL overlay visibility, camera framing, zone sync and regenerate Blender 5.3 dollhouse`
4. `test(qa-ci): add Phase 9 adversarial scenarios, production browser Visual QA and GitHub Actions E2E gate`
5. `docs(phase-9): complete FRS traceability, audit matrices, visual review, scorecard and Owner UAT handoff`
