# KINETIQ — Phase 6 Independent Baseline & Gap Audit

- **Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Branch:** `nguyen-trong-tuan/frontend-demo`
- **Phase 5 Baseline Commit:** `1680f77afb185744d9c28141071fc6328a07d676`
- **Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

---

## 1. Automated Baseline Verification (`1680f77`)

| Check | Command | Observed Result | Notes |
|---|---|---|---|
| Toolchain Check | `Get-Command blender` / `node` / `npm` | Node `v25.8.1`, npm `11.11.0`, **Blender not installed** | Procedural Three.js + PBR CanvasTexture/DataTexture pipeline required; zero fake GLBs or Cycles claims. |
| TypeScript | `npm run typecheck` | **PASS** (0 errors) | Clean compilation across `src/`. |
| ESLint | `npm run lint` | **PASS** (0 errors, 0 warnings) | React hooks & TS rules clean. |
| Vitest | `npm run test` | **PASS** (`8` files / `81` tests, `7.25s`) | All Phase 1–5 suites passing. |
| Vite Build | `npm run build` | **PASS** (`653ms`, `2,832` modules) | Main `index` `425.60 kB`, `three-vendor` `566.92 kB`, `charts-vendor` `444.58 kB`. |

---

## 2. Independent Findings Audited for Phase 6 Remediation

### Business Integrity (`R6-B01` .. `R6-B08`)
1. **`R6-B01` Coupled Arrival Policy (`src/domains/bookings/specifications.ts:53-58`):** `getClassArrivalWindowMinutes` derives arrival window from `attendanceOpenBeforeMinutes * 3`. Must separate `classArrivalOpenBeforeMinutes` (default `45`) and `attendanceOpenBeforeMinutes` (default `15`) as independent `CenterSettings` fields with schema migration & UI controls.
2. **`R6-B02` Permissive Trial State Machine (`src/application/identity/identityHandlers.ts:671-722`):** `markTrialAttendanceCmd` permits marking `COMPLETED` or `NO_SHOW` prematurely (before arrival/session window), allows transitioning backwards (`COMPLETED` → `ARRIVED`), and clears `allocatedEquipmentId` without preserving `historicalEquipmentId` trace; lacks explicit `correctTrialAttendanceCmd`.
3. **`R6-B03` Trial Resource Lifecycle & Maintenance Coupling:** `setEquipmentMaintenanceCmd` reassigns or clears `trialAppointment.allocatedEquipmentId` silently without adding impacted trial appointments to `MaintenanceImpactCase` (`impactedTrialIds`) or surfacing them to managers.
4. **`R6-B04` Closure `areaId` Validation (`src/application/admin/governanceHandlers.ts:519-607`):** `createFacilityClosureCmd` does not validate that a provided `areaId` actually exists in `draft.areas`, nor handle active `IN_FACILITY` visits / `ARRIVED` trial appointments explicitly.
5. **`R6-B05` Split Operational Impact Evaluation:** `previewCenterSettingsImpactQuery` and `previewFacilityClosureImpactQuery` duplicate overlapping window checks independently instead of sharing a single authoritative `src/domains/scheduling/impact.ts` evaluator (covering sessions, PT, trials, active holds, cleaning buffers, and active visits).
6. **`R6-B06` & `R6-B07` Idempotency & Financial Honesty:** Ensure `cancelBooking`, `correctTrialAttendance`, `updateCenterSettings`, and `resolveMaintenanceImpactCase` support canonical idempotency where appropriate, and ensure Finance views honestly describe single-authorized audited refunds (`APPROVE_REFUND` + `PROCESS_REFUND`) without implying independent dual-person sign-off.

### UX, Commercial Art Direction & Responsive (`Stage 3–4, 9–11`)
7. **Scheduling FilterBar Wrapping & View UX (`src/pages/management/OperationsPages.tsx:214-310`):** At `1440px`, `Search | Discipline | Area | Status` wraps `Status` onto a second row due to `rightSlot` width and fixed input widths; default list includes historical past sessions from day -18 instead of prioritizing Today / Upcoming with an explicit History toggle.
8. **320px Header Truncation (`src/app/layouts/WorkspaceLayout.tsx:348`):** On `320px` mobile viewports, `centerName` truncates excessively; responsive priority should display a clean mobile badge/short name and tuck secondary header controls gracefully.
9. **SelectField Closed-Typeahead Safety (`src/shared/ui/Controls.tsx:190-198`):** Typing a character while a closed `SelectField` is focused triggers immediate `onChange(found.value)`—dangerous for governance or financial controls. Closed typeahead must be opt-in or disabled when `requiresConfirmation` / destructive actions are bound, or open the menu to preview selection without mutating state!
10. **Public Art Direction Variety (`src/pages/public/PublicPages.tsx`):** Disciplines, Timetable, Trainers, Plans, Facility, About, Contact, FAQ, Policies share overly similar dark hero banners (`CommercialPhotoHero`). Diversify layouts (editorial split light headers, asymmetric gallery cards, clean minimal index bands) and remove any remaining technical jargon.

### Architectural Renaissance & Spatial 3D/2D (`Stage 5–8`)
11. **Non-Canonical 3D/2D Geometry (`src/mocks/fixtures/seedData.ts` & `FloorPlan2D.tsx`):** 3D uses `area.spatial3D` + `equipment.spatialPos` while `FloorPlan2D` uses separate `area.floorBounds` and lays out equipment in an index-based grid (`col = idx % cols`). Must introduce a single `CanonicalSpatialFacility` model (`src/widgets/facility-viewer/spatial/model/canonicalFacility.ts`) projecting 3D `(x, z)` footprints directly into 2D architectural floorplan coordinates `(u, v)`!
12. **Low-Fidelity Box Geometry & Flat Materials (`geometryBuilders.ts`):** Squat racks, treadmills, yoga mats, dance mirrors, and Reformers currently rely on basic `BoxGeometry` with solid hex colors. Upgrade to multi-part high-fidelity procedural assemblies (detailed Reformer with frame, twin rails, upholstered carriage, headrest, shoulder blocks, curved chrome footbar, pulleys, springs; detailed Squat Rack with uprights, J-cups, spotter arms, barbell, calibrated plates; Treadmills with deck, belt, uprights, console; Studio Mirror Walls, Acoustic Oak Slats, Reception Stone & LED Cove, Yoga Bolster/Mat layouts) paired with procedural PBR `CanvasTexture` maps (oak grain, speckled rubber, brushed steel, matte concrete, woven mat, normal/roughness maps).
13. **Toolbar Redundancy & Always-On Shader Loop (`ThreeFacilityScene.tsx` & `FacilitySpatialViewer.tsx`):** Toolbar mixes zone buttons, overlay select, 3D/2D toggle, and dock camera buttons (`Overview` + `Reset` duplicate); `shaderActiveRef` stays `true` forever when `selectedAreaId` is non-null. Refactor into a clean finite-duration render scheduler (`Idle` stops RAF completely; transitions run 350–650ms then settle!) and unified spatial toolbar (`Zone Navigation | View Mode | Operational Overlay | Contextual Actions`).

---

## 3. Classification Summary

| Category | Status at Baseline | Target in Phase 6 |
|---|---|---|
| Domain Core & Application Handlers | Verified (`81/81` tests) | Harden `R6-B01..R6-B08`, add shared impact engine |
| Shared Controls & Workspace UX | Verified (`0` raw `<select>`) | Fix `FilterBar` wrapping, closed typeahead safety, `320px` header, `CenterSettings` grouped UX |
| Spatial 3D/2D Graphics & Parity | Technical `8.3`, Art `4.8` | Canonical 3D↔2D model, procedural PBR textures, high-fidelity multi-part architectural & equipment models, finite render scheduler |
| Owner UAT & External FRS | `PENDING OWNER UAT` | Preserve honest boundary (`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`) |
