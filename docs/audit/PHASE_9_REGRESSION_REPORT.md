# KINETIQ — PHASE 9 REGRESSION & VERIFICATION REPORT

## 1. Automated Command Matrix (Observed Results)

| Gate | Command | Result | Scope & Exact Counts |
|---|---|---|---|
| **Static Type Safety** | `npm run typecheck` | **PASS (0 errors)** | TypeScript `5.9.3` across `src/` |
| **Lint & React Hooks** | `npm run lint` | **PASS (0 errors, 0 warnings)** | ESLint flat config + `react-hooks` strict rules |
| **Unit, Domain & Graphics Tests** | `npm run test` | **PASS (12/12 files, 111/111 tests)** | Includes all Phase 3–8 suites + new `phase9-adversarial-and-scenarios.test.ts` (`REG-P9-01..07`) |
| **Production Build & Asset Bundling** | `npm run build` | **PASS (~1.1s, 2,858 modules)** | Emits all 9 commercial `.jpg` photos into `dist/assets/` |
| **Blender 5.3.0 Asset Pipeline** | `D:\Blender\blender.exe --background --python scripts/blender/build_kinetiq_dollhouse.py` | **PASS (exit 0)** | `kinetiq_dollhouse_master.blend`, 7 `.glb` files (`83,164` tris), 4 Cycles renders |
| **Browser E2E, Visual & Responsive** | `npm run test:browser` | **PASS (76/76 assertions, 62 PNGs)** | `0` console errors, `0` page exceptions, `0` failed HTTP requests; `320px..2560px` (incl. `430px`) + `125%` zoom |

---

## 2. Phase 9 Adversarial Suite (`src/tests/phase9-adversarial-and-scenarios.test.ts`)

| Test Case | Target Issue(s) | Scenario Verified | Outcome |
|---|---|---|---|
| **REG-P9-01** | `P9-ISS-01`, `P9-ISS-06` | Guest Pass bound to 7th Reformer blocked atomically when allocated machine enters maintenance (0 side effects, 0 audit mutations); succeeds once machine restores; open-floor pass blocks non-open studio (`area_pilates`), enforces multi-use (`maxUses=2`: `PARTIALLY_USED → USED → DUPLICATE_CHECK_IN`). | **PASS** |
| **REG-P9-02** | `P9-ISS-02`, `P9-ISS-05` | Unassigned trainer blocked from marking Guest Pass, Booking & Trial attendance; disabled/suspended trainer blocked from receiving new schedules & marking attendance; Manager override without `overrideReason` rejected, succeeds with reason + audit trail. | **PASS** |
| **REG-P9-03** | `P9-ISS-06` | Derived Guest Pass status transitions cleanly across `UNACTIVATED` (`now < validFrom`), `ISSUED` (`validFrom <= now < expiresAt`), exact `EXPIRED` boundary (`now >= expiresAt`), and `REVOKED` (releases allocated Reformer slot). | **PASS** |
| **REG-P9-04** | `P9-ISS-07`, `P9-ISS-10` | Completed `TierServiceRequest` rejects direct `updateTierServiceRequest` edits/cancellations; `amendTierServiceRequest` preserves original data and appends audited `amendments[]` record; CRM `NO_SHOW` lead cannot jump straight to `TRIAL_COMPLETED`; `updateLeadConsultation` locks on `CONVERTED`. | **PASS** |
| **REG-P9-05** | `P9-ISS-08` | `PRO + CORE` multi-contract does **not** elevate to `APEX`; `ELITE + CORE` (`>= 2` contracts with `ELITE`) elevates to `APEX`; `CORE (7d)`, `PRO (10d)`, `ELITE (14d)`, `APEX (21d)` advance booking boundaries enforced consistently including explicit `preferredMembershipId`. | **PASS** |
| **REG-P9-06** | `P9-ISS-03`, `P9-ISS-05`, `P9-ISS-09` | Staff queries `getMemberOverview` for `SUSPENDED` member `mem_045` without crash while suspended member self-read is blocked; `INACTIVE` member evaluates to suspended standing; post-start member self-cancel rejected; financial KPIs reconcile to exact VND across sale + partial refund; bucket conservation holds across all seeded + mutated buckets. | **PASS** |
| **REG-P9-07** | `P9-ISS-12`, `P9-ISS-14` | `overlayLayerGroup` & Solar rim remain visible after `fallbackStaticGroup.visible = false` (Blender GLB swap); all 4 3D Metal Cards (`CORE`, `PRO`, `ELITE`, `APEX`) construct with physical extruded thickness (`0.196`) & embossed relief meshes. | **PASS** |

---

## 3. Regressions Caught & Fixed During Phase 9

1. **ESLint `react-hooks/set-state-in-effect` in `ThreeFacilityScene.tsx`:** Refactored zone-fly camera sync to pure derived preset state + imperative Three.js camera effect (0 errors, 0 warnings).
2. **`REG-01` Off-Peak Morning Slot Horizon (`phase3-audit-regressions.test.ts`):** Aligning seeded `CORE` plan `bookingAdvanceDays` from `14d → 7d` honestly exposed that `10:30` wasn't free until day +8; updated test helper slot to `'11:30'` within the authentic 7-day CORE window.
3. **`REG-29` Walk-in Lead Transition (`identityHandlers.ts`):** Refined `TRIAL_COMPLETED` guard to block `NO_SHOW` bypass when `lead.status === 'TRIAL_SCHEDULED' || leadTrials.length > 0` with zero active/completed trials, preserving walk-in `CONTACTED → TRIAL_COMPLETED` flow.
4. **GLSL Overlay Contrast Over Blender Floors (`spatialAnalytics.ts`, `shaders.ts`):** Visual inspection of `spatial/10` vs `11` revealed pale `#F7F8FA` blended invisibly over pale oak flooring; upgraded semantic heatmap colors + translucent shader mix + synced legend swatches so ON vs OFF is unmistakable.
5. **Blender GLB Draw-Call Spike (`1,613 → 139`):** Browser telemetry caught unmerged multi-mesh GLB child primitives; adding `mergeGlbHierarchyByMaterial` dropped runtime draw calls by **91.4%**.
