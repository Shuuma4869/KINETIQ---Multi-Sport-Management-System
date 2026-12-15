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

## 2. Typography & Tabular Precision
Configured in `/index.html` and `/src/index.css`:
- **Display & Headings**: `Be Vietnam Pro` / `Plus Jakarta Sans` (`700`–`800`, tight `-0.025em` letter-spacing) with complete Vietnamese diacritic rendering.
- **Body & Controls**: `Inter` (`400`–`600`) for clean operational table scannability.
- **Monospace Tabular Figures (`.font-mono-tabular`)**: `JetBrains Mono` (`tabular-nums`) for timestamps, capacities (`6/7`), VND currency amounts, member codes (`KNTQ-0001`), and equipment IDs (`REF-08`).

---

## 3. Spatial Facility Twin (3D + 2D)
Located in `src/widgets/facility-viewer/`:
- **3D Scene (`ThreeFacilityScene.tsx`)**: Procedural Three.js architectural floorplate representing the 5 zones (~850 m²) — Strength racks & cardio, Yoga Studio, Pilates Studio with all **8 individual Reformer stations** (`eq_ref_01..eq_ref_08`), Dance Studio, and PT Bay.
  - Operational Reformers highlight clearly (`#17181C` frame + subtle glow on selection), while units marked `UNDER_MAINTENANCE` dynamically shift to warning amber (`#D97706`) in real time whenever staff change maintenance state.
  - Supports orbit/pan/zoom + camera preset tabs (`Overview`, `Gym`, `Yoga`, `Pilates`, `Dance`, `PT`).
- **2D Interactive Floorplan (`FloorPlan2D.tsx`)**: Crisp architectural SVG grid synced bidirectionally with the 3D zone selection and live session occupancy.

---

## 4. Local Visual Assets & Tactile Audio / Motion
- **Local Assets (`src/shared/assets/manifest.ts`)**: 6 bespoke athletic photographs stored locally in `/src/assets/images/` wrapped in `MediaFrame.tsx` with error fallback to custom studio SVG geometry (`KinetiqLogo.tsx`, `TrainerAvatar.tsx`). Zero external stock URLs.
- **Tactile Web Audio (`src/shared/audio/soundEngine.ts`)**: Synthesized Web Audio cues (`ui.tap`, `booking.confirmed`, `scanner.valid`, `scanner.invalid`, `action.error`) controlled via `SoundLocaleBar` and persisted in `localStorage`.
- **Restrained Motion (`src/shared/motion/presets.ts`)**: Crisp, non-bouncy `motion/react` transitions obeying `prefers-reduced-motion`.
