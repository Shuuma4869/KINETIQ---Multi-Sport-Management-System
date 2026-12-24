# KINETIQ — Canonical Spatial Model, Blender 5.3.0 Asset Pipeline, Material-Batched PBR & Persistent GLSL Overlays (Phase 9)

**Project:** KINETIQ — Multi-Sport Management System (Solar Velocity Edition)  
**Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn)  
**Branch:** `nguyen-trong-tuan/frontend-demo`  
**Geometry Revision:** `9.0.0-blender53-batched-glsl`  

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

## 2. Real Blender 5.3.0 Asset Pipeline, Runtime Material Batching & Procedural Fallback

**Blender 5.3.0** (`D:\Blender\blender.exe`, release `02f0899d78e3`) is installed and actively executes the reproducible headless production pipeline:

1. **Canonical Export (`npx tsx scripts/blender/export-canonical.ts`):** Emits exact meter-scale zone footprints, 25 architectural walls, 12 non-bookable fixtures, 28 equipment placements, and non-clipping camera anchors into `scripts/blender/kinetiq_canonical.json`.
2. **Blender 5.3.0 Headless Build (`D:\Blender\blender.exe --background --python scripts/blender/build_kinetiq_dollhouse.py`):**
   - Builds `assets/blender/kinetiq_dollhouse_master.blend` with chamfered/beveled architectural shell, dark plinth skirt, brass reveal borders, glazed acoustic partitions, reception desk, lounge, and 6 distinct high-detail equipment kits (Reformer with oak rails/carriage/straps/pulleys/springs, Power Rack with calibrated bumper plates & bench, Treadmill, PT Rig, Yoga Station, Dance Audio Rig).
   - Exports **7 production `.glb` binaries** to `public/assets/spatial/glb/` (`kinetiq-architectural-shell.glb`, `eq-reformer.glb`, `eq-power-rack.glb`, `eq-treadmill.glb`, `eq-pt-rig.glb`, `eq-yoga-station.glb`, `eq-sound-console.glb`) totaling **83,164 triangles**.
   - Renders **4 Cycles reference stills** to `docs/screenshots/phase-9/blender-renders/` (`01-blender-dollhouse-overview.png`, `02-blender-pilates-studio.png`, `03-blender-gym-zone.png`, `04-blender-reformer-closeup.png`).
3. **Runtime GLTFLoader + Material-Level Draw-Call Batching ([`gltfLoaderCache.ts`](../../src/widgets/facility-viewer/spatial/assets/gltfLoaderCache.ts), [`ThreeFacilityScene.tsx`](../../src/widgets/facility-viewer/ThreeFacilityScene.tsx)):**
   - `mergeGlbHierarchyByMaterial` normalizes and merges all static meshes sharing each PBR material inside `kinetiq-architectural-shell.glb` and across all 28 positioned equipment GLB instances — slashing runtime draw calls by **91.4%** (**`1,613 → 139` draw calls**) while preserving 100% of the **83,164 beveled Blender triangles** and PBR shading.
   - If offline or in headless Vitest without HTTP serving, the scene retains its synchronized procedural PBR fallback (`fallbackStaticGroup`) seamlessly.
4. **Persistent GLSL Overlay Layer & Bidirectional Sync ([`geometryBuilders.ts`](../../src/widgets/facility-viewer/spatial/geometryBuilders.ts), [`shaders.ts`](../../src/widgets/facility-viewer/spatial/shaders.ts)):**
   - Zone overlays (`overlayMesh` at `y = 0.091`) and Solar selection rims (`rimMesh` at `y = 0.102`) live in a persistent `overlayLayerGroup` that is **never hidden** when Blender GLBs hydrate, using `depthTest: true`, `depthWrite: false`, and `polygonOffset` to float crisply over Blender studio floors without z-fighting.
   - Users can toggle operational GLSL overlays **ON / OFF** instantaneously via `[data-overlay-toggle="true"]` (`STANDARD` 0% wash vs semantic translucent `BOOKING_UTILIZATION`, `PHYSICAL_OCCUPANCY`, `EQUIPMENT_AVAILABILITY`, `MAINTENANCE_IMPACT` tints synced 1:1 with the toolbar legend).
   - Top zone pills, 3D camera preset dock, and 3D raycast clicks synchronize bidirectionally with clamped `OrbitControls`.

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
