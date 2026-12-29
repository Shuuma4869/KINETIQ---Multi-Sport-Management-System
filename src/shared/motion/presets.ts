export const MOTION_DURATION_MS = {
  press: 100,
  hover: 150,
  tab: 200,
  dialog: 240,
  drawer: 280,
  page: 240,
  editorial: 450,
  camera: 650,
} as const;

export const MOTION_TIMING = {
  pressSec: MOTION_DURATION_MS.press / 1000,
  hoverSec: MOTION_DURATION_MS.hover / 1000,
  tabSec: MOTION_DURATION_MS.tab / 1000,
  dialogSec: MOTION_DURATION_MS.dialog / 1000,
  drawerSec: MOTION_DURATION_MS.drawer / 1000,
  pageSec: MOTION_DURATION_MS.page / 1000,
  editorialSec: MOTION_DURATION_MS.editorial / 1000,
  cameraSec: MOTION_DURATION_MS.camera / 1000,
  // Legacy aliases kept for backwards compatibility
  pressMs: MOTION_DURATION_MS.press / 1000,
  hoverMs: MOTION_DURATION_MS.hover / 1000,
  tabMs: MOTION_DURATION_MS.tab / 1000,
  dialogMs: MOTION_DURATION_MS.dialog / 1000,
  drawerMs: MOTION_DURATION_MS.drawer / 1000,
  revealMs: MOTION_DURATION_MS.editorial / 1000,
  easeSolar: [0.16, 1, 0.3, 1] as const,
  easeStandard: [0.22, 1, 0.36, 1] as const,
  springSnappy: { type: 'spring' as const, stiffness: 420, damping: 32, mass: 0.8 },
  springGentle: { type: 'spring' as const, stiffness: 260, damping: 28, mass: 0.9 },
} as const;

import { useEffect, useState } from 'react';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => prefersReducedMotion());
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

export function getRevealVariants(reduced = prefersReducedMotion()) {
  if (reduced) {
    return {
      hidden: { opacity: 1, y: 0 },
      visible: { opacity: 1, y: 0, transition: { duration: 0 } },
    };
  }
  return {
    hidden: { opacity: 0, y: 16 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: MOTION_TIMING.editorialSec, ease: MOTION_TIMING.easeSolar },
    },
  };
}

export function getPageVariants(reduced = prefersReducedMotion()) {
  if (reduced) {
    return {
      initial: { opacity: 1, y: 0 },
      animate: { opacity: 1, y: 0, transition: { duration: 0 } },
    };
  }
  return {
    initial: { opacity: 0, y: 8 },
    animate: {
      opacity: 1,
      y: 0,
      transition: { duration: MOTION_TIMING.pageSec, ease: MOTION_TIMING.easeStandard },
    },
  };
}

export function getStaggerContainer(reduced = prefersReducedMotion()) {
  return {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: reduced ? 0 : 0.05,
      },
    },
  };
}

export const REVEAL_VARIANTS = getRevealVariants(false);
