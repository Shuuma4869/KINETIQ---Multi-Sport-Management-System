# KINETIQ — Canonical Spatial Model & Procedural PBR Asset Pipeline (Phase 6)

**Project:** KINETIQ — Multi-Sport Management System (Solar Velocity Edition)  
**Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn)  
**Branch:** `nguyen-trong-tuan/frontend-demo`  
**Geometry Revision:** `6.0.0-canonical`  

---

## 1. Canonical Single-Source Spatial Architecture

Prior to Phase 6, 3D zones (`area.spatial3D`), equipment placement (`equipment.spatialPos`), and the 2D SVG Floorplan (`FloorPlan2D`) could drift in layout proportions and camera framing. Phase 6 introduces a canonical coordinate truth module:

- **Canonical Model:** [`canonicalFacility.ts`](../../src/widgets/facility-viewer/spatial/model/canonicalFacility.ts) (`buildCanonicalSpatialFacility(areas, equipment)`)
- **Strict Orthographic Projection:** `projectWorldToPlan2D(worldX, worldZ, bounds, svgWidth, svgHeight, padding)` maps 3D floor coordinates $(x, z)$ directly into 2D SVG pixels $(u, v)$ while maintaining metric scale parity.
- **Asset Isolation:**
  - `SpatialEquipmentNode` (28 operational domain items from `db.equipment`) are clickable, bookable/maintainable, and reflect live domain allocation/technical state.
  - `SpatialFixtureNode` (12 non-bookable architectural elements: Stone & Oak Reception Counter, KINETIQ Brand Wall, 3 QR Speed Gates, East Lounge Bench, Planters, Dumbbell Rack, Yoga Prop Shelf, Shuffle Linear Light Cove, PT Conditioning Bench) enrich architectural context without creating synthetic domain entities.

### Architectural Zone Coordinate Map (1 unit = 1 meter)

| Area ID | Code | Footprint Center $(x, z)$ | Dimensions $(w \times d)$ | Floor Finish |
|---|---|---:|---:|---|
| `area_gym` | `Z1-GYM` | `(-7.5, -4.0)` | `12.0 m × 9.0 m` | `RUBBER_SPECKLED` |
| `area_yoga` | `Z2-YOGA` | `(4.0, -5.5)` | `8.0 m × 6.0 m` | `OAK_WARM` |
| `area_pilates` | `Z3-PIL` | `(4.0, 3.0)` | `8.0 m × 7.0 m` | `STUDIO_CONCRETE` |
| `area_dance` | `Z4-DANCE` | `(-8.5, 5.0)` | `8.0 m × 6.5 m` | `SPRUNG_OAK` |
| `area_pt` | `Z5-PT` | `(-2.2, 5.0)` | `4.0 m × 6.5 m` | `TURF_GRAPHITE` |

---

## 2. Procedural 3D Asset Pipeline & Blender Tooling Disclosure

Before starting Stage 6, the workspace environment was inspected (`Get-Command blender`, `where.exe blender`): **Blender is NOT installed in this Windows execution environment.**

In strict compliance with Phase 6 engineering integrity rules:
- **Zero fabricated `.glb` files or fake Cycles renders** were created.
- An authentic **Procedural Multi-Part Three.js + PBR CanvasTexture Pipeline** was implemented instead across:
  - [`pbrMaterials.ts`](../../src/widgets/facility-viewer/spatial/materials/pbrMaterials.ts): Deterministically synthesizes tileable diffuse `CanvasTexture` maps (European Oak wood grain planks, Honed Limestone/Concrete speckle, Commercial Speckled Gym Rubber, Brushed Anodized Steel streaks) plus `MeshPhysicalMaterial` architectural glazing and studio mirror surfaces.
  - [`geometryBuilders.ts`](../../src/widgets/facility-viewer/spatial/geometryBuilders.ts): Builds recognizable multi-part articulated equipment geometry with shared geometry reuse across repeated units:
    - **Pilates Reformer (`eq_ref_01..08`):** Oak frame & walnut legs, twin brushed chrome glide tracks, warm-sand padded carriage, headrest, dual shoulder blocks, 5 suspension springs beneath carriage, tubular 4-position footbar, and twin pulley risers.
    - **Power Squat Rack & PT Functional Rig (`eq_gym_01..06`, `eq_pt_01..04`):** 4 uprights, base stabilizer arms, top pull-up crossbar, knurled Olympic barbell, calibrated weight plates.
    - **Velocity Treadmill (`eq_gym_07..10`):** Tapered frame, slatted rubber belt, motor shroud, angled columns, tilted telemetry console with solar brass accent.
    - **Yoga Mat Stations & Shuffle Dance Audio Rigs (`eq_yoga_01..04`, `eq_dance_01..02`):** Woven mat + cylindrical bolster + twin cork blocks; subwoofer enclosure + upper array monitor + brass acoustic trim.
  - [`assetManifest.ts`](../../src/widgets/facility-viewer/spatial/assets/assetManifest.ts): Formal manifest documenting every asset ID, domain type binding, metric envelope, triangle budget, material count, PBR maps used, and geometry reuse strategy.

*(Future offline enhancement: if Blender + glTF-Transform is installed locally later, sculpted `.glb` replacements can drop directly into `geometryBuilders.ts` per `assetManifest.ts` without changing the canonical coordinate model or domain state contract.)*

---

## 3. WebGL Lifecycle, Shaders & Render-on-Demand Scheduler

- **GLSL Overlay & Selection Architecture ([`shaders.ts`](../../src/widgets/facility-viewer/spatial/shaders.ts)):**
  - `ZONE_OVERLAY_FRAG`: Renders crisp 1m architectural tile gridlines + honest uniform per-zone operational fill (`uPrevOverlayColor -> uOverlayColor` interpolated cleanly over a finite 400ms eased `uTransition`), perimeter capacity frame, and Crimson alert border when `isOverCapacity === true` (>100%). Does **not** fabricate synthetic per-person spatial heatmaps.
  - `SELECTION_RIM_FRAG`: Renders perimeter Solar Amber (`#F5B700`) highlight around the selected zone without overwriting underlying data colors.
  - `MAINTENANCE_STRIPE_FRAG`: Renders diagonal Amber/Crimson warning indicator plaques directly above maintenance-flagged equipment (`technicalStatus !== 'OPERATIONAL'`).
- **Scheduler & GPU Hygiene ([`ThreeFacilityScene.tsx`](../../src/widgets/facility-viewer/ThreeFacilityScene.tsx)):**
  - **No permanent idle `requestAnimationFrame` loop:** Renders only on camera interaction/flight, finite 400ms overlay transitions, or throttled ~18fps warning pulses when an active maintenance hazard or selection rim is visible and intersecting the viewport (`IntersectionObserver` + `document.visibilitychange`).
  - **Incremental updates:** Telemetry, selection, and equipment maintenance updates mutate uniforms and `eqStripMats` / `eqHazardPlanes` in place without rebuilding the WebGL scene.
  - **Resource disposal:** Every generated `BufferGeometry`, `Material`, `CanvasTexture`, `RoomEnvironment` PMREM target, `OrbitControls`, and `WebGLRenderer` is explicitly disposed on unmount or context loss (`webglcontextlost` triggers clean 2D fallback UI).
