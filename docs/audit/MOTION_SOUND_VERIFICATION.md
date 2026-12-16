# KINETIQ Phase 3 — Motion 2.0 & Web Audio Sound 2.0 Verification

## 1. Motion 2.0 (`src/shared/motion/presets.ts`)
- Consolidated timing tokens in `MOTION_DURATION_MS` (`press: 100`, `hover: 150`, `tab: 200`, `dialog: 240`, `drawer: 280`, `page: 240`, `editorial: 450`, `camera: 650`).
- Added reduced-motion preference helpers `prefersReducedMotion()`, `getRevealVariants(reduced)`, `getPageVariants(reduced)`, and `getStaggerContainer(reduced)` that collapse spatial translation (`y: 0`, `opacity: 1`) when `prefers-reduced-motion: reduce` is active.
- Preserved clean `AnimatePresence` / Framer-style `motion/react` choreography with zero bounce/elastic exaggeration.

## 2. Sound 2.0 (`src/shared/audio/soundEngine.ts`, `SoundLocaleBar.tsx`, `Primitives.tsx`)
- **Opt-In Safe Default**: `soundEngine` starts muted (`enabled: false`) with balanced `DEFAULT_VOLUME = 0.55` persisted under `kinetiq_sound_prefs_v1`. Rehydrates and updates reactively via `subscribe()` across header/toolbar controls (`SoundLocaleBar.tsx`).
- **Domain Cues**: Added differentiated synthesized cues for `ui.select`, `booking.confirmed`, `booking.rescheduled`, `booking.cancelled`, `waitlist.offer`, `attendance.marked`, `maintenance.warning`, `refund.confirmed`, `scanner.valid`, `scanner.invalid`, `action.success`, `action.warning`, `action.error`.
- **De-duplication & Concurrency Safety**: Enforced 260ms priority outcome deduplication and `MAX_CONCURRENT_TONES = 4`, tracking active `AudioNode` pairs with `onended` cleanup and exposing `stopPendingAudio()` when muted mid-cue.
- **Modal Trigger Integrity (`AUD-30`)**: `Dialog` and `Drawer` in `src/shared/ui/Primitives.tsx` record `prevOpenRef` so `ui.open` only fires on an actual `false -> true` open transition, never on parent re-renders. Dialogs also restore previous focus and trap `Tab` navigation cleanly.

## 3. Automated Checks & Honest Auditioning Scope
- **Automated Verification (`REG-32`, `REG-33`, `REG-34`)**: Verified opt-in default, volume bounds, `stopPendingAudio()`, duration constants, and reduced-motion variants via Vitest. Verified zero Web Audio runtime console exceptions during `npm run test:browser`.
- **Remaining Manual Check**: Objective acoustic balance (perceived loudness/timbre across speakers vs headphones) cannot be scored automatically in headless Chromium and remains part of **Owner Manual UAT**.
