# KINETIQ Phase 3 — Spatial 3D & 2D Experience Audit (`AUD-31`, `AUD-32`)

## 1. Unified Authoritative Data Parity (`src/domains/reporting/spatialAnalytics.ts`)
Previously, 3D (`ThreeFacilityScene.tsx`) and 2D (`FloorPlan2D.tsx`) computed status summaries separately. Phase 3 unified both views on a single selector: `computeSpatialAreaMetrics(state, area, mode)`.

Supported Live Overlay Modes:
1. `PHYSICAL_OCCUPANCY`: Live in-zone occupancy from active `zoneAccesses` (`status !== 'EXITED'`) relative to `area.capacity`.
2. `BOOKING_UTILIZATION`: Today's published/completed session bookings vs `computeEffectiveSessionCapacity`.
3. `EQUIPMENT_AVAILABILITY`: Count of `OPERATIONAL` equipment vs total equipment assigned to the zone.
4. `MAINTENANCE_IMPACT`: Active `UNDER_MAINTENANCE` / `OUT_OF_SERVICE` units and active `PENDING_MANAGER_DECISION` impact cases.

Every percentage, color tint, status badge, and station card (`REF-01..REF-08`, etc.) in both 3D and 2D surfaces reflects the exact same domain snapshot (`calculatedAtIso: state.demoClockIso`) with **zero hardcoded metrics**.

## 2. 3D Three.js & 2D Floorplan Upgrades
- **Three.js (`ThreeFacilityScene.tsx`)**: Procedural studio glass dividers, recognizable Pilates Reformer carriage beds (`#17181C` operational vs `#F59E0B` maintenance) and Gym power racks, responsive `ResizeObserver` camera aspect sync, fullscreen + collapsible inspector panel, `webglcontextlost` event handling with graceful downgrade, and React ref updates separated cleanly from render (`eslint` clean).
- **2D SVG Floorplan (`FloorPlan2D.tsx`)**: Crisp architectural grid with `100% / 125% / 150%` interactive zoom controls, zone highlight matching 3D overlay colors, and instant click selection synchronized bidirectionally with the shared inspector (`FacilitySpatialViewer.tsx`).

## 3. Verified Evidence
- Unit invariants: `REG-35`, `REG-36` (`phase3-audit-regressions.test.ts`).
- Browser WebGL (SwiftShader) + 2D toggle screenshots: [`03-spatial-3d-1440.png`](../screenshots/phase-3/03-spatial-3d-1440.png) & [`04-spatial-2d-1440.png`](../screenshots/phase-3/04-spatial-2d-1440.png).
