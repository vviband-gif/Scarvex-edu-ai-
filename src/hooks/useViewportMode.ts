import { useEffect, useState } from 'react';
import { ViewportMode } from '../types/study';

export const DESKTOP_BREAKPOINT = 1200;
export const TABLET_BREAKPOINT = 768;

function detectMode(width: number): ViewportMode {
  if (width >= DESKTOP_BREAKPOINT) return 'desktop';
  if (width >= TABLET_BREAKPOINT) return 'tablet';
  return 'mobile';
}

function readViewportSnapshot() {
  if (typeof window === 'undefined') {
    return {
      width: 1440,
      height: 900,
      isTouch: false,
    };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const isTouch =
    window.matchMedia?.('(pointer: coarse)').matches ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  return { width, height, isTouch };
}

export function useViewportMode(): {
  mode: ViewportMode;
  width: number;
  isTouch: boolean;
  orientation: 'portrait' | 'landscape';
} {
  const [snapshot, setSnapshot] = useState(readViewportSnapshot);

  useEffect(() => {
    const update = () => setSnapshot(readViewportSnapshot());
    const desktopMq = window.matchMedia(`(min-width: ${DESKTOP_BREAKPOINT}px)`);
    const tabletMq = window.matchMedia(`(min-width: ${TABLET_BREAKPOINT}px)`);
    const touchMq = window.matchMedia('(pointer: coarse)');

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    desktopMq.addEventListener?.('change', update);
    tabletMq.addEventListener?.('change', update);
    touchMq.addEventListener?.('change', update);

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      desktopMq.removeEventListener?.('change', update);
      tabletMq.removeEventListener?.('change', update);
      touchMq.removeEventListener?.('change', update);
    };
  }, []);

  return {
    mode: detectMode(snapshot.width),
    width: snapshot.width,
    isTouch: snapshot.isTouch,
    orientation: snapshot.width >= snapshot.height ? 'landscape' : 'portrait',
  };
}
