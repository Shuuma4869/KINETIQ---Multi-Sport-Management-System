# KINETIQ — PHASE 9 PERFORMANCE & GRAPHICS TELEMETRY REPORT

> **Measurement Environment Disclosure:** All runtime metrics below were recorded from the production `vite build` bundle (`dist/`) served over local `vite preview` inside headless Chromium (`ANGLE / SwiftShader` software WebGL renderer) via `scripts/verify-browser.mjs` and archived in [`docs/audit/phase-9-browser-metrics.json`](./phase-9-browser-metrics.json). They represent deterministic lab benchmarks and are **not** substitutes for real-device hardware GPU 60fps or field Core Web Vitals telemetry.

---

## 1. Production Bundle Footprint (`vite build`, 2,858 modules, ~1.1s)

| Asset / Chunk | Raw Size | Gzip Size | Notes |
|---|---:|---:|---|
| `dist/index.html` | `2.22 kB` | `0.96 kB` | Entry HTML |
| `dist/assets/index-*.css` | `64.78 kB` | `12.14 kB` | Tailwind v4 + Solar Velocity tokens |
| `dist/assets/index-*.js` | `425.39 kB` | `127.32 kB` | Core React + Router + Shared Primitives |
| `dist/assets/clientStore-*.js` | `282.57 kB` | `74.08 kB` | Domain simulation + IndexedDB persistence + Seed data |
| `dist/assets/motion-vendor-*.js` | `121.21 kB` | `39.38 kB` | Lazy-loaded Framer Motion vendor chunk |
| `dist/assets/charts-vendor-*.js` | `444.58 kB` | `126.14 kB` | Lazy-loaded Recharts chunk (Management/Finance routes only) |
| `dist/assets/three-vendor-*.js` | `680.73 kB` | `170.93 kB` | Lazy-loaded Three.js + GLTFLoader + OrbitControls (3D routes only) |
| `dist/assets/ThreeFacilityScene-*.js` | `39.60 kB` | `14.27 kB` | Lazy-loaded 3D Spatial Viewer chunk |
| `dist/assets/CardStudio360-*.js` | `18.78 kB` | `7.01 kB` | Lazy-loaded 360° 3D Metal Card Studio |
| Commercial Photography (9 `.jpg` files) | `655–956 kB` ea | N/A | Static Vite ES imports, 100% cache-busted, `loading="lazy"` below fold |

---

## 2. 3D WebGL & Blender 5.3.0 Runtime Telemetry

| Scene | Mode / Asset Kit | Draw Calls | Triangles | Key Optimization |
|---|---|---:|---:|---|
| **Facility Dollhouse (Pre-Batching)** | Blender 5.3.0 (`7` `.glb` files, unmerged child primitives) | `1,613` | `83,164` | Baseline before Phase 9.5 batching |
| **Facility Dollhouse (Phase 9 Final)** | Blender 5.3.0 (`7` `.glb` files + `mergeGlbHierarchyByMaterial` + persistent GLSL overlay layer) | **`139`** (**-91.4%**) | **`83,164`** | Material-level geometry merging across shell & 28 equipment instances; Layer-1 invisible colliders; render-on-demand scheduler (0 idle RAF loops when static) |
| **3D Metal Card Studio (`APEX`)** | Extruded ID-1 bevel billet + `19` raised 3D metallic relief meshes + GLSL specular sweep | Low single-object pass | **`4,844`** | Cached 2D Coverflow data-URLs (`dataUrlCache`); finite 850ms GLSL sheen stopping cleanly at rest |

---

## 3. Headless Lab Route Metrics (`phase-9-browser-metrics.json`)

| Route | Viewport | DOM Nodes | Images Decoded | Overflow | Console / Network Errors |
|---|---:|---:|---:|:---:|:---:|
| `/` (Home) | `1440` | `685` | `5/5` (`0` broken) | `false` | `0 / 0` |
| `/membership-collection` | `1440` | `417` | `2/2` (`0` broken) | `false` | `0 / 0` |
| `/facility` (3D Dollhouse) | `1440` | `318` | `2/2` (`0` broken) | `false` | `0 / 0` |
| `/management` (Dashboard) | `1440` | `617` | `1/1` (`0` broken) | `false` | `0 / 0` |
| `/management/membership-identity` | `1440` | `934` | `1/1` (`0` broken) | `false` | `0 / 0` |
| `/reception/bookings` | `1440` | `241` | `1/1` (`0` broken) | `false` | `0 / 0` |
| `/trainer/classes/ses_pilates_demo13` | `1440` | `247` | `1/1` (`0` broken) | `false` | `0 / 0` |
| Initial Navigation FCP / DCL (SwiftShader Lab) | `1440` | — | — | — | `FCP: 644–1080ms` · `DCL: 381–416ms` |

---

## 4. Open Performance Recommendations (Non-Blocking)
- Converting the 9 studio `.jpg` photos (`655–956 kB` each) to AVIF/WebP (`~120–180 kB`) would further improve mobile cellular LCP once an image optimization pipeline is approved by the owner.
- Physical discrete/integrated GPU frame-time profiling (`60fps` orbit drag) should be executed by the owner during UAT on target presentation hardware.
