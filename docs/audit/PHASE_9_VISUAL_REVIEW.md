# KINETIQ — PHASE 9 VISUAL QA & BEFORE/AFTER REVIEW

All visual evidence was captured in headless Chromium (`vite preview` production bundle) at `1440×900` plus mobile/desktop sweeps (`320px..2560px`, including `430px`) and directly inspected before sign-off.

- **Baseline archive:** `docs/screenshots/phase-9/before/` (54 PNGs from commit `4fde4f2`)
- **Phase 9 verified captures:** `docs/screenshots/phase-9/after/` (62 PNGs)
- **Blender 5.3.0 Cycles reference renders:** `docs/screenshots/phase-9/blender-renders/` (4 PNGs)

---

## 1. Before vs. After Visual Transformations

| Area | Baseline (`before/`) Defect | Phase 9 (`after/`) Verified Result | Evidence Files |
|---|---|---|---|
| **Production Commercial Photography** | Raw `/src/assets/images/...` paths produced HTTP 404s in `vite preview` production builds. | All 9 studio/hero JPEGs hash-bundled in `dist/assets/`; `100%` decoded (`naturalWidth > 0`, `0` broken) on Home, Timetable, Trainers & Plans. | `after/public/01-home-1440.png`..`04-plans-1440.png`, `after/responsive/home-430.png` |
| **Membership Coverflow ↔ 3D Studio Parity** | Coverflow 2D cards lacked the metallic KINETIQ prism emblem, 6-pad chip, machined gold frame & octagonal rank crest present in `CardStudio360`. | `paint2DEmbossedReliefOverlay` renders 1:1 shaded metallic relief across all 4 tiers in Coverflow while `CardStudio360` uses true extruded 3D relief meshes (`19` meshes, `4,844` tris). | `after/membership/01-public-coverflow-apex-1440.png`..`04-coverflow-elite-1440.png`, `after/responsive/collection-430.png` |
| **Card Studio 360° Camera Framing** | `ANGLE_45` clipped the lower-right bevel corner of the metal card. | Pulled camera poses (`FRONT/BACK ±13.4`, `ANGLE_45 [8.8, 2.55, 10.4]`, `EDGE_90 [11.2, 0.42, 1.15]`, `minDistance 3.6`) frame all 4 bevel corners cleanly with generous margin. | `after/membership/05-card-studio-apex-front.png`..`10-card-studio-apex-macro-engraving.png` |
| **3D Spatial Persistent GLSL Overlay** | `overlayMesh` & `rimMesh` lived inside `fallbackStaticGroup` and vanished once Blender GLB hydrated; pale `#F7F8FA` blended invisibly into oak flooring. | Persistent `overlayLayerGroup` floats cleanly over Blender 5.3 studio floors (`depthTest: true`, `polygonOffset`) with unmistakable emerald/solar/crimson operational heatmap when ON (`BOOKING_UTILIZATION`) and 0% wash when toggled OFF (`STANDARD`). | `after/spatial/10-management-spatial-overlay-on-1440.png` vs `11-management-spatial-overlay-off-1440.png` |
| **Blender 5.3.0 Architectural Dollhouse** | Unmerged GLB children created `1,613` draw calls; tight `OVERVIEW` camera approached canvas corners. | Widened `OVERVIEW` anchor (`[18.0, 18.8, 23.2]`) frames full architectural plinth & brass reveal borders cleanly; `mergeGlbHierarchyByMaterial` preserves all `83,164` beveled triangles in `139` draw calls. | `after/spatial/01-spatial-3d-overview-1440.png`..`08-spatial-3d-reformer-closeup-1440.png`, `blender-renders/01..04` |
| **2D FloorPlan Accessibility** | Equipment maintenance & reserved indicators relied solely on color fill. | Added explicit `!` (maintenance) and `R` (reserved) SVG glyphs plus descriptive `aria-label` attributes synchronized 1:1 with canonical coordinates. | `after/spatial/09-spatial-2d-canonical-1440.png` |
| **Role Workspaces & Stability** | Inspecting `SUSPENDED` member `mem_045` crashed React; completed consultations remained editable; Reception Bookings cramped in narrow `max-w-2xl`; internal `(DEMO-XX)` tags visible in UI. | `mem_045` renders full 360° profile + unlock action cleanly; completed consultations display locked badge & audited `"Đính chính / Mở lại"`; Reception Bookings uses fluid 2-col layout with dark APEX Standing Card; zero internal tags outside `/admin`. | `after/management/04-suspended-member-detail-1440.png`, `after/membership/15-manager-tier-policies-1440.png`, `after/staff/01b-reception-bookings-1440.png`, `after/staff/02b-trainer-session-1440.png` |
| **Responsive Sweep (`320..2560px`)** | Needed verification on modern `430px` mobile & ultra-wide desktop. | Zero horizontal overflow (`scrollWidth <= innerWidth`) across all 12 tested viewports (`320, 360, 390, 430, 768, 1024, 1280, 1366, 1440, 1536, 1920, 2560`) and `125%` effective zoom (`1152px`). | `after/responsive/*` |
