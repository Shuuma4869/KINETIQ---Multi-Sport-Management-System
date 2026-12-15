export const MOTION_TIMING = {
  pressMs: 0.11,
  hoverMs: 0.14,
  tabMs: 0.18,
  dialogMs: 0.22,
  drawerMs: 0.26,
  revealMs: 0.36,
  easeSolar: [0.16, 1, 0.3, 1] as const,
};

export const REVEAL_VARIANTS = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION_TIMING.revealMs, ease: MOTION_TIMING.easeSolar },
  },
};

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
