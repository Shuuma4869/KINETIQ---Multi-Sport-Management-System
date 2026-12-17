# KINETIQ — Phase 6 Master Plan & Execution State

- **Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Branch:** `nguyen-trong-tuan/frontend-demo`
- **Baseline Commit:** `1680f77afb185744d9c28141071fc6328a07d676`
- **Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

## Execution Roadmap (Stages 0–14)
1. **Stage 0 (Complete):** Workspace recovery, Blender availability check (`not installed` -> procedural PBR pipeline), baseline tests (`81/81`) & `PHASE_6_INDEPENDENT_BASELINE.md`.
2. **Stage 1 & 2 (In Progress):**
   - `R6-B01`: Split `classArrivalOpenBeforeMinutes` (`45`) and `attendanceOpenBeforeMinutes` (`15`) in `CenterSettings`, `seedData.ts`, `storage.ts`, `specifications.ts`, `CenterSettingsPage.tsx`.
   - `R6-B02` & `R6-B03`: Enforce strict `TrialAppointment` state machine (`SCHEDULED -> ARRIVED -> COMPLETED`, `SCHEDULED -> NO_SHOW` after `noShowFinalizeAfterMinutes`, `SCHEDULED -> CANCELLED/RESCHEDULED`), add `correctTrialAttendanceCmd`, preserve `historicalEquipmentId`, and include impacted trials in `MaintenanceImpactCase` (`impactedTrialIds`).
   - `R6-B04` & `R6-B05`: Validate `areaId` existence and active visits in `createFacilityClosureCmd`; create unified `src/domains/scheduling/impact.ts` shared by `CenterSettings` and `FacilityClosure` preview & commit.
   - `R6-B06` & `R6-B07`: Extend canonical idempotency (`cancelBooking`, `correctTrialAttendance`, `updateCenterSettings`, `resolveMaintenanceImpactCase`) and honest single-authorized refund copy.
3. **Stage 3 & 4:** Fix `OperationsPages.tsx` `FilterBar` layout + Today/Upcoming default + History toggle; `SelectField` closed-typeahead safety (`allowClosedTypeahead` false by default); `WorkspaceLayout` 320px priority header; diversify `PublicPages.tsx` art direction & purify commercial copy.
4. **Stage 5–8 (Architectural Renaissance):**
   - Create `src/widgets/facility-viewer/spatial/model/canonicalFacility.ts` as single canonical geometry source projecting 3D `(x, z)` footprints directly to 2D `(u, v)`.
   - Create `src/widgets/facility-viewer/spatial/materials/pbrMaterials.ts` synthesizing tileable procedural PBR textures (oak, rubber, concrete, brushed steel, woven mat, leather upholstery) + roughness/bump maps.
   - Upgrade `geometryBuilders.ts` to multi-part high-fidelity Reformers (frame, rails, carriage, headrest, shoulder blocks, curved chrome footbar, pulleys, springs), Squat Racks (uprights, J-cups, spotter arms, barbell, calibrated plates), Treadmills (deck, belt, uprights, console), Yoga Studio (mats, bolsters, blocks, sconce lighting), Shuffle Dance Studio (full-height mirrors, LED ceiling strips, sprung hardwood), PT Zone (functional rig, benches, kettlebell rack), and Reception (stone counter, LED cove, turnstiles, KINETIQ signage).
   - Add finite render scheduler (`Idle` stops RAF cleanly; transitions settle in 350–650ms) and unified spatial toolbar (`Zone Navigation | View Mode | Overlay | Actions`).
5. **Stage 9–11:** Grouped `CenterSettingsPage`, honest Finance copy, Motion & Sound refinements, bundle/perf check, accessibility & `320px–2560px` responsiveness.
6. **Stage 12–14:** Comprehensive `phase6-renaissance.test.ts`, strengthened E2E assertions in `verify-browser.mjs`, visual QA across `docs/screenshots/phase-6/after/`, full docs (`docs/spatial/*`, `docs/audit/*`, `README.md`), clean package commits & GitHub push.
