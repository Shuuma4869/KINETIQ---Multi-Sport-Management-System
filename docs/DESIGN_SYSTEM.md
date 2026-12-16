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

## 3. Spatial Facility Twin (3D + 2D Parity)
Located in `src/widgets/facility-viewer/` backed by shared `src/domains/reporting/spatialAnalytics.ts` (`computeSpatialAreaMetrics`):
- **4 Live Overlay Modes**: `PHYSICAL_OCCUPANCY`, `BOOKING_UTILIZATION`, `EQUIPMENT_AVAILABILITY`, `MAINTENANCE_IMPACT` — zero hardcoded metrics.
- **3D Scene (`ThreeFacilityScene.tsx`)**: Procedural Three.js architectural floorplate representing the 5 zones (`850 m²`) with studio glass walls, Power Racks, and all **8 individual Reformer stations** (`eq_ref_01..eq_ref_08`), camera presets, fullscreen & collapsible inspector, `ResizeObserver`, and `webglcontextlost` graceful downgrade.
- **2D Interactive Floorplan (`FloorPlan2D.tsx`)**: Crisp architectural SVG grid with `100% / 125% / 150%` zoom synced bidirectionally with the 3D inspector.

---

## 4. Local Visual Assets, Opt-In Sound 2.0 & Motion 2.0
- **Local Assets (`src/shared/assets/manifest.ts`)**: 6 bespoke athletic photographs stored locally in `/src/assets/images/` wrapped in `MediaFrame.tsx` with error fallback to custom studio SVG geometry (`KinetiqLogo.tsx`, `TrainerAvatar.tsx`). Zero external stock URLs.
- **Opt-In Sound 2.0 (`src/shared/audio/soundEngine.ts`)**: Synthesized Web Audio cues (`ui.open`, `booking.confirmed`, `booking.rescheduled`, `scanner.valid`, `scanner.invalid`, `action.error`, etc.) defaulting to muted opt-in (`enabled: false`, `volume: 0.55`) with 260ms priority deduplication and `MAX_CONCURRENT_TONES = 4`.
- **Restrained Motion 2.0 (`src/shared/motion/presets.ts`)**: Synchronized `MOTION_DURATION_MS` timings and `prefersReducedMotion()` variants (`getRevealVariants`, `getPageVariants`).
