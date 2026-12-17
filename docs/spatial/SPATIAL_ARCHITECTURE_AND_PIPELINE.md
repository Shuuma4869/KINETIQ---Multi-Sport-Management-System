# KINETIQ — Canonical Spatial Model, Batched Architectural PBR & Hybrid Asset Pipeline (Phase 7)

**Project:** KINETIQ — Multi-Sport Management System (Solar Velocity Edition)  
**Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn)  
**Branch:** `nguyen-trong-tuan/frontend-demo`  
**Geometry Revision:** `7.0.0-architectural-prestige`  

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

## 2. Hybrid 3D Asset Pipeline, Static Draw-Call Batching & Blender Tooling Disclosure

Before executing Phase 7 Stage 4, the Windows host environment was re-inspected (`Get-Command blender`, `where.exe blender`, `C:\Program Files\Blender Foundation`): **Blender is NOT installed in this execution environment.**

In strict compliance with Phase 7 engineering integrity rules:
- **Zero fabricated `.blend` / `.glb` binaries or fake Cycles renders** were created (`Gate 06` remains honestly classified as `BLOCKED` pending local Blender installation).
- A reproducible offline Blender 4.x Python generator script is provided at [`scripts/blender/build_kinetiq_dollhouse.py`](../../scripts/blender/build_kinetiq_dollhouse.py) so high-poly beveled `.glb` assets can be baked and exported whenever Blender 4.x is installed.
- At WebGL runtime, Phase 7 upgrades the **Architectural Prestige Procedural PBR + Tangent-Space Normal & Static Batching Pipeline**:
  - **88.8% Draw-Call Reduction (`587 → 66` draw calls) & +91% Geometry Detail (`12,428 → 23,782` triangles):** [`geometryBuilders.ts`](../../src/widgets/facility-viewer/spatial/geometryBuilders.ts) introduces `StaticMaterialBatcher` (`BufferGeometryUtils.mergeGeometries`) across world-transformed static architectural shell, interior gallery walls, baseboards, doorway frames, and equipment sub-parts, while placing all 28 interactive equipment bounding boxes on **Three.js Layer `1`** (`collider.layers.set(1)`, `raycaster.layers.enableAll()`). This eliminates collider draw calls completely while preserving 1-to-1 raycast picking.
  - **Tangent-Space RGB Normal Maps & Contact-AO Shadows ([`pbrMaterials.ts`](../../src/widgets/facility-viewer/spatial/materials/pbrMaterials.ts)):** Synthesizes heightfield-derived tangent-space RGB normal textures (`THREE.NoColorSpace`) for European Oak planks, Honed Limestone/Concrete, Speckled Commercial Gym Rubber, Brushed Anodized Steel, and Warm Gallery Plaster, paired with baked radial floor contact-AO shadow quads beneath every machine and fixture.
  - **High-Silhouette Equipment & Interior Architecture:** Curved `CatmullRomCurve3` `TubeGeometry` Reformer footbars & Treadmill handrails, Reformer pulley ropes & spring carriages, Gym flat benches & crimson/gold bumper plates, Yoga cubby credenza, Dance mirror warm LED halo & brass warmup barre, Reception dual terminals, fluted oak desk & lounge sofa.
  - **Architectural Camera Framing (`FOV 36°`):** Tightened focal framing + `OVERVIEW`, `ISOMETRIC`, `TOP_DOWN`, `RECEPTION`, `GYM`, `YOGA`, `PILATES`, `DANCE`, `PT`, and `Equipment Focus` presets, with clean separation between Public architectural exploration (`STANDARD` default) and Management 5-layer operational telemetry.
  - **Material-Preserving GLSL Overlays ([`shaders.ts`](../../src/widgets/facility-viewer/spatial/shaders.ts)):** Translucent zone shader (`0.08` tint in `STANDARD` mode, `0.56` in operational telemetry modes) preserves underlying wood grain and speckled rubber normal reflections beneath semantic data colors.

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
