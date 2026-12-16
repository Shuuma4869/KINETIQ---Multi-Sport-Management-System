# Solar Velocity Design System — KINETIQ

## 1. Visual Constitution & Surface Hierarchy
KINETIQ replaces generic dark/glass SaaS tropes and wellness pastels with **Solar Velocity**: a high-clarity athletic editorial foundation built around bright daylight whitespace, disciplined neutral chrome, crisp graphite typography, and high-signal Solar Yellow focus accents.

### Color Distribution Budget
- **~68% Clean Light Canvas & White Surfaces**: Pure White (`#FFFFFF`), Cloud Canvas (`#F7F8FA`).
- **~17% Neutral Gray Structure**: Subtle Panel (`#F0F1F3`), Hairline Border (`#E2E4E8` / `#E9EAEE`).
- **~8% Solar Yellow Highlights**: Primary Action & Brand Accent (`#FFD43B`), Hover (`#F5B700`), Soft Highlight (`#FFF7D6`).
- **~6% Graphite & Carbon Typography/Contrast**: Deep Graphite (`#17181C`), Carbon Secondary (`#25272C`), Muted Slate (`#686D76`).
- **<=1% Functional Blue / Semantic Badges**: Reserved strictly for neutral informational states; zero blue primary CTAs or generic blue dashboard headers.

### Contrast & Legibility Rules
- **NEVER place white text on `#FFD43B` Solar Yellow**: all Solar buttons, badges, and highlights pair with Deep Graphite (`#17181C`) text (`>= 12:1` AAA contrast).
- **NO `backdrop-filter` / `backdrop-blur` over WebGL**: `ThreeFacilityScene.tsx` uses solid opaque `#FFFFFF` HUD controls so frame rendering stays sharp without compositor blur artifacts.
- **No Wellness Beige / Champagne / Emerald Clutter**: semantic badges use strictly scoped status tokens (`#15803D` success, `#B42318` danger, `#B54708` warning).

---

## 2. Typography, Fluid Scale & Tabular Precision
Configured in `/index.html` and `/src/index.css`:
- **Adaptive Containers (`100%` Native Browser Zoom — Zero CSS `zoom`/`transform: scale` Hacks)**:
  - `.kinetiq-container-editorial` (`max-width: 1760px`), `.kinetiq-container-wide` (`max-width: 1840px`), `.kinetiq-container-workspace` (`max-width: 1920px`), `.kinetiq-container-reading` (`max-width: 1080px`).
  - `WorkspaceLayout.tsx` includes a collapsible desktop sidebar (`272px <-> 80px`) and `comfortable`/`compact` table density toggle.
- **Fluid Display Scale**: `.kinetiq-hero-headline` (`clamp(2.65rem, 4.4vw, 5.125rem)`), `.kinetiq-section-heading` (`clamp(1.8rem, 2.6vw, 2.85rem)`), `.kinetiq-page-title` (`clamp(1.55rem, 1.85vw, 2.15rem)`), `.kinetiq-kpi-value` (`clamp(1.4rem, 1.55vw, 1.95rem)`).
- **Display & Headings**: `Manrope`, `Be Vietnam Pro`, `Plus Jakarta Sans` (`700`–`800`, tight `-0.025em` letter-spacing) with complete Vietnamese diacritic rendering.
- **Body & Controls**: `Inter` (`400`–`600`) for clean operational table scannability.
- **Monospace Tabular Figures (`.font-mono-tabular`)**: `JetBrains Mono` (`tabular-nums`) for timestamps, capacities (`6/7`), VND currency amounts, member codes (`KNTQ-0001`), and equipment IDs (`REF-08`).

---

## 3. Spatial Facility Twin 3.0 (Modular 3D GLSL + 2D Parity)
Located in `src/widgets/facility-viewer/` + `src/widgets/facility-viewer/spatial/` backed by shared `src/domains/reporting/spatialAnalytics.ts` (`computeSpatialAreaMetrics`):
- **5 Unified Display Modes**: `STANDARD`, `PHYSICAL_OCCUPANCY`, `BOOKING_UTILIZATION`, `EQUIPMENT_AVAILABILITY`, `MAINTENANCE_IMPACT` — unified selector + dynamic legend + Public vs Staff data separation.
- **Modular 3D Architecture (`spatial/geometryBuilders.ts`, `spatial/shaders.ts`, `spatial/CameraController.ts`)**: Scaled ~850 m² floorplate with perimeter glass mullions, Reception desk & QR entry gates, calibrated barbell racks, detailed **Pilates Reformers** (`eq_ref_01..eq_ref_08` oak frame + sliding carriage + shoulder rests + footbar), smooth eased interruptible camera presets, and custom GLSL shaders:
  - Zone floor overlay shader (`createZoneOverlayShaderMaterial`)
  - Solar Gold perimeter selection rim shader (`createSelectionHalo`/`createSelectionRimShaderMaterial`) preserving underlying metric colors
  - Animated diagonal hazard stripe shader for maintenance stations (`createMaintenanceStripeMaterial`)
- **2D Interactive Floorplan (`FloorPlan2D.tsx`)**: Crisp architectural SVG grid with `100% / 125% / 150%` zoom, keyboard activation, and bidirectional selection sync.

---

## 4. Local Visual Assets, Controls, Motion & Sound 3.0
- **Local Assets (`src/shared/assets/manifest.ts`)**: 9 bespoke athletic & architectural photographs stored locally in `/src/assets/images/` (including dedicated Photo Heroes for `Timetable`, `Trainers`, and `Plans`), wrapped in `MediaFrame.tsx` & `CommercialPhotoHero.tsx`. Zero external stock URLs.
- **Shared Controls (`src/shared/ui/Controls.tsx`)**: Accessible portal `SelectField` (keyboard navigation, typeahead, optional search, collision-safe placement, `Escape`), `FilterBar` with active-filter reset + count, `PageHeader`, and `ConfirmDialog`.
- **Opt-In Sound 3.0 (`src/shared/audio/soundEngine.ts`)**: Synthesized Web Audio cues defaulting to muted opt-in (`enabled: false`), deduplicated across UI handlers and `ToastHost` (`silent: true` when domain cues already fired).
- **Motion 3.0 (`src/shared/motion/presets.ts`, `Primitives.tsx`)**: `AnimatePresence` + smooth exponential Solar easing on `Dialog`, `Drawer`, `ToastHost`, `SelectField`, and `CommercialPhotoHero`, honoring `prefers-reduced-motion`.
