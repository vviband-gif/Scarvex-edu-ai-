/**
 * SCARVEX Advanced Physics Motion Engine (Vanilla TypeScript / JavaScript)
 * ------------------------------------------------------------------------
 * Reconstructs the fluid spring-morph, frosted blur-dissolve, gliding hover-pill,
 * contextual popover, staggered cascade, and cinematic theme-transition motion
 * language observed across the 0.0s–14.4s reference timeline.
 *
 * Animations only — zero UI redesign, zero layout/color/typography alterations.
 * GPU-composited (transform, opacity, filter), 60 FPS rAF spring physics,
 * reduced-motion accessible, and leak-free.
 */

export interface SpringOptions {
  stiffness?: number;
  damping?: number;
  mass?: number;
  precision?: number;
}

export interface MotionHandle {
  cancel: () => void;
  finished: Promise<void>;
}

export interface ExpandOptions {
  fromWidth?: number;
  toWidth?: number;
  fromScaleX?: number;
  toScaleX?: number;
  duration?: number;
  blurPx?: number;
  stiffness?: number;
  damping?: number;
  staggerChildrenSelector?: string;
}

export interface CollapseOptions {
  fromWidth?: number;
  toWidth?: number;
  duration?: number;
  blurPx?: number;
  stiffness?: number;
  damping?: number;
}

export interface RevealOptions {
  direction?: 'up' | 'down' | 'left' | 'right' | 'depth';
  distance?: number;
  duration?: number;
  delay?: number;
  fromScale?: number;
  blurPx?: number;
}

export interface FloatingOptions {
  amplitudeY?: number;
  amplitudeZ?: number;
  tiltDeg?: number;
  speed?: number;
  phase?: number;
}

export interface ScaleOptions {
  from?: number;
  to?: number;
  overshoot?: number;
  duration?: number;
  delay?: number;
}

export interface OpacityOptions {
  from?: number;
  to?: number;
  blurFrom?: number;
  blurTo?: number;
  duration?: number;
  delay?: number;
}

export interface RotationOptions {
  fromX?: number;
  toX?: number;
  fromY?: number;
  toY?: number;
  fromZ?: number;
  toZ?: number;
  perspective?: number;
  duration?: number;
  delay?: number;
}

export interface ThemeTransitionOptions {
  originX?: number;
  originY?: number;
  duration?: number;
}

export interface SequentialOptions {
  staggerMs?: number;
  duration?: number;
  direction?: 'up' | 'down' | 'left' | 'right';
  distance?: number;
  blurPx?: number;
  reverse?: boolean;
}

export interface SpringTarget {
  x?: number;
  y?: number;
  z?: number;
  scale?: number;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  opacity?: number;
}

export interface SpringMovementOptions extends SpringOptions {
  from?: SpringTarget;
  perspective?: number;
  onUpdate?: (current: Required<SpringTarget>) => void;
}

/** Reference motion curves calibrated to the 0.0s–14.4s video storyboard. */
export const MOTION_CURVES = {
  /** Elastic panel morph with subtle ~1.5% overshoot (1.3s–3.9s & 11.8s–13.1s) */
  springMorph: 'cubic-bezier(0.22, 1.12, 0.36, 1)',
  /** Natural iOS deceleration for staggered menu reveals (3.9s–5.2s) */
  fluidOut: 'cubic-bezier(0.16, 1, 0.3, 1)',
  /** Smooth reverse collapse & dismissal (9.2s–13.1s) */
  crispInOut: 'cubic-bezier(0.4, 0, 0.2, 1)',
  /** Theme surface crossfade (10.5s–11.8s) */
  themeMorph: 'cubic-bezier(0.22, 1, 0.36, 1)',
} as const;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Damped harmonic spring solver for natural inertia & subtle overshoot. */
export class SpringSolver {
  public value: number;
  public target: number;
  public velocity = 0;
  public readonly stiffness: number;
  public readonly damping: number;
  public readonly mass: number;
  public readonly precision: number;

  constructor(initial: number, target: number, options: SpringOptions = {}) {
    this.value = initial;
    this.target = target;
    this.stiffness = options.stiffness ?? 260;
    this.damping = options.damping ?? 24;
    this.mass = options.mass ?? 1;
    this.precision = options.precision ?? 0.002;
  }

  public step(dt: number): number {
    const force = -this.stiffness * (this.value - this.target);
    const damper = -this.damping * this.velocity;
    const accel = (force + damper) / this.mass;
    this.velocity += accel * dt;
    this.value += this.velocity * dt;
    return this.value;
  }

  public isSettled(): boolean {
    return (
      Math.abs(this.value - this.target) <= this.precision &&
      Math.abs(this.velocity) <= this.precision * 10
    );
  }
}

function makeResolvedHandle(): MotionHandle {
  return {
    cancel: () => {},
    finished: Promise.resolve(),
  };
}

function runWaapi(
  el: HTMLElement,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
): MotionHandle {
  if (prefersReducedMotion() || typeof el.animate !== 'function') {
    const last = keyframes[keyframes.length - 1];
    if (last?.opacity !== undefined) el.style.opacity = String(last.opacity);
    return makeResolvedHandle();
  }
  const anim = el.animate(keyframes, {
    fill: 'both',
    ...options,
  });
  const finished = anim.finished
    .then(() => {
      try {
        anim.cancel();
      } catch {
        // ignore
      }
    })
    .catch(() => {});
  return {
    cancel: () => {
      try {
        anim.cancel();
      } catch {
        // ignore
      }
    },
    finished,
  };
}

/**
 * 1. animateExpand()
 * Recreates the 1.3s–3.9s compact-rail -> expanded-panel spring expansion
 * with frosted blur-dissolve and optional staggered child cascade.
 */
export function animateExpand(el: HTMLElement, options: ExpandOptions = {}): MotionHandle {
  if (!el || prefersReducedMotion()) return makeResolvedHandle();

  const duration = options.duration ?? 460;
  const blurPx = options.blurPx ?? 6;
  const fromScaleX = options.fromScaleX ?? 0.88;
  const toScaleX = options.toScaleX ?? 1;

  const keyframes: Keyframe[] = [
    {
      transform: `perspective(1100px) scale3d(${fromScaleX}, 0.97, 1) translateZ(-14px)`,
      opacity: 0.72,
      filter: `blur(${blurPx}px)`,
    },
    {
      transform: `perspective(1100px) scale3d(${(toScaleX * 1.014).toFixed(4)}, 1.006, 1) translateZ(4px)`,
      opacity: 1,
      filter: `blur(${Math.max(0, blurPx * 0.18).toFixed(1)}px)`,
      offset: 0.72,
    },
    {
      transform: `perspective(1100px) scale3d(${toScaleX}, 1, 1) translateZ(0px)`,
      opacity: 1,
      filter: 'blur(0px)',
    },
  ];

  const handle = runWaapi(el, keyframes, {
    duration,
    easing: MOTION_CURVES.springMorph,
  });

  if (options.staggerChildrenSelector) {
    const children = Array.from(el.querySelectorAll<HTMLElement>(options.staggerChildrenSelector));
    if (children.length > 0) {
      animateSequentialElements(children, {
        staggerMs: 26,
        duration: 320,
        direction: 'left',
        distance: 10,
        blurPx: 3,
      });
    }
  }

  return handle;
}

/**
 * 2. animateCollapse()
 * Recreates the 11.8s–13.1s fluid reverse collapse from expanded panel
 * back to compact pill/rail with elastic settle.
 */
export function animateCollapse(el: HTMLElement, options: CollapseOptions = {}): MotionHandle {
  if (!el || prefersReducedMotion()) return makeResolvedHandle();

  const duration = options.duration ?? 380;
  const blurPx = options.blurPx ?? 5;

  return runWaapi(
    el,
    [
      {
        transform: 'perspective(1100px) scale3d(1, 1, 1) translateZ(0px)',
        opacity: 1,
        filter: 'blur(0px)',
      },
      {
        transform: 'perspective(1100px) scale3d(0.94, 0.985, 1) translateZ(-10px)',
        opacity: 0.82,
        filter: `blur(${blurPx}px)`,
        offset: 0.45,
      },
      {
        transform: 'perspective(1100px) scale3d(1, 1, 1) translateZ(0px)',
        opacity: 1,
        filter: 'blur(0px)',
      },
    ],
    {
      duration,
      easing: MOTION_CURVES.crispInOut,
    },
  );
}

/**
 * 3. animateReveal()
 * Cinematic blur-to-sharp + spatial slide/scale entrance for cards, popovers & overlays.
 */
export function animateReveal(el: HTMLElement, options: RevealOptions = {}): MotionHandle {
  if (!el || prefersReducedMotion()) return makeResolvedHandle();

  const direction = options.direction ?? 'up';
  const distance = options.distance ?? 14;
  const duration = options.duration ?? 420;
  const delay = options.delay ?? 0;
  const fromScale = options.fromScale ?? 0.955;
  const blurPx = options.blurPx ?? 4;

  let tx = 0;
  let ty = 0;
  let tz = 0;
  if (direction === 'up') ty = distance;
  else if (direction === 'down') ty = -distance;
  else if (direction === 'left') tx = distance;
  else if (direction === 'right') tx = -distance;
  else if (direction === 'depth') tz = -distance * 1.8;

  return runWaapi(
    el,
    [
      {
        opacity: 0,
        filter: `blur(${blurPx}px)`,
        transform: `perspective(1000px) translate3d(${tx}px, ${ty}px, ${tz}px) scale3d(${fromScale}, ${fromScale}, 1)`,
      },
      {
        opacity: 1,
        filter: 'blur(0px)',
        transform: 'perspective(1000px) translate3d(0px, 0px, 0px) scale3d(1, 1, 1)',
      },
    ],
    {
      duration,
      delay,
      easing: MOTION_CURVES.fluidOut,
    },
  );
}

/**
 * 4. animateFloating()
 * Continuous 60 FPS organic levitation & subtle breathing loop (0.0s–1.3s / 14.4s).
 */
export function animateFloating(el: HTMLElement, options: FloatingOptions = {}): MotionHandle {
  if (!el || prefersReducedMotion()) return makeResolvedHandle();

  const ampY = options.amplitudeY ?? 4;
  const ampZ = options.amplitudeZ ?? 8;
  const tilt = options.tiltDeg ?? 2.2;
  const speed = options.speed ?? 1.25;
  const phase = options.phase ?? Math.random() * Math.PI * 2;

  let rafId = 0;
  let cancelled = false;
  const start = performance.now();

  let resolveFinished!: () => void;
  const finished = new Promise<void>((res) => {
    resolveFinished = res;
  });

  const frame = (now: number) => {
    if (cancelled || !el.isConnected) {
      el.style.removeProperty('transform');
      resolveFinished();
      return;
    }
    const t = (now - start) * 0.001 * speed + phase;
    const ty = Math.sin(t) * ampY;
    const tz = (Math.cos(t * 0.85) * 0.5 + 0.5) * ampZ;
    const rx = Math.cos(t * 0.72) * tilt;
    const ry = Math.sin(t * 0.65) * tilt;
    el.style.transform = `perspective(950px) translate3d(0px, ${ty.toFixed(2)}px, ${tz.toFixed(2)}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    rafId = window.requestAnimationFrame(frame);
  };

  rafId = window.requestAnimationFrame(frame);

  return {
    cancel: () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      el.style.removeProperty('transform');
      resolveFinished();
    },
    finished,
  };
}

/**
 * 5. animateScale()
 * Elastic scale transition with subtle tactile overshoot.
 */
export function animateScale(el: HTMLElement, options: ScaleOptions = {}): MotionHandle {
  if (!el || prefersReducedMotion()) return makeResolvedHandle();

  const from = options.from ?? 0.92;
  const to = options.to ?? 1;
  const overshoot = options.overshoot ?? 1.022;
  const duration = options.duration ?? 320;
  const delay = options.delay ?? 0;

  return runWaapi(
    el,
    [
      { transform: `scale3d(${from}, ${from}, 1)` },
      { transform: `scale3d(${(to * overshoot).toFixed(4)}, ${(to * overshoot).toFixed(4)}, 1)`, offset: 0.68 },
      { transform: `scale3d(${to}, ${to}, 1)` },
    ],
    {
      duration,
      delay,
      easing: MOTION_CURVES.fluidOut,
    },
  );
}

/**
 * 6. animateOpacity()
 * Smooth natural-curve opacity crossfade with optional frosted blur.
 */
export function animateOpacity(el: HTMLElement, options: OpacityOptions = {}): MotionHandle {
  if (!el || prefersReducedMotion()) {
    if (el && options.to !== undefined) el.style.opacity = String(options.to);
    return makeResolvedHandle();
  }

  const from = options.from ?? 0;
  const to = options.to ?? 1;
  const blurFrom = options.blurFrom ?? 0;
  const blurTo = options.blurTo ?? 0;
  const duration = options.duration ?? 280;
  const delay = options.delay ?? 0;

  return runWaapi(
    el,
    [
      { opacity: from, filter: blurFrom ? `blur(${blurFrom}px)` : 'none' },
      { opacity: to, filter: blurTo ? `blur(${blurTo}px)` : 'none' },
    ],
    {
      duration,
      delay,
      easing: MOTION_CURVES.fluidOut,
    },
  );
}

/**
 * 7. animateRotation()
 * Smooth 3D/2D axis rotation with perspective depth.
 */
export function animateRotation(el: HTMLElement, options: RotationOptions = {}): MotionHandle {
  if (!el || prefersReducedMotion()) return makeResolvedHandle();

  const p = options.perspective ?? 1000;
  const fromX = options.fromX ?? 0;
  const toX = options.toX ?? 0;
  const fromY = options.fromY ?? 0;
  const toY = options.toY ?? 0;
  const fromZ = options.fromZ ?? 0;
  const toZ = options.toZ ?? 0;
  const duration = options.duration ?? 420;
  const delay = options.delay ?? 0;

  return runWaapi(
    el,
    [
      {
        transform: `perspective(${p}px) rotateX(${fromX}deg) rotateY(${fromY}deg) rotateZ(${fromZ}deg)`,
      },
      {
        transform: `perspective(${p}px) rotateX(${toX}deg) rotateY(${toY}deg) rotateZ(${toZ}deg)`,
      },
    ],
    {
      duration,
      delay,
      easing: MOTION_CURVES.springMorph,
    },
  );
}

/**
 * 8. animateThemeTransition()
 * Recreates the 10.5s–11.8s silky appearance/theme morph.
 * Uses native View Transitions API radial clip-path reveal when available,
 * and falls back cleanly to a synchronized CSS surface crossfade.
 */
let lastPointerOrigin = { x: 0.5, y: 0.08 };
let themeMorphTimeout: number | null = null;

export function animateThemeTransition(
  applyTheme: () => void,
  options: ThemeTransitionOptions = {},
): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    applyTheme();
    return;
  }

  const root = document.documentElement;
  const duration = options.duration ?? 440;
  const originX = options.originX ?? Math.round(lastPointerOrigin.x * window.innerWidth);
  const originY = options.originY ?? Math.round(lastPointerOrigin.y * window.innerHeight);

  root.style.setProperty('--theme-morph-x', `${originX}px`);
  root.style.setProperty('--theme-morph-y', `${originY}px`);

  // Compute max distance to viewport corner for radial iris expansion
  const maxR = Math.hypot(
    Math.max(originX, window.innerWidth - originX),
    Math.max(originY, window.innerHeight - originY),
  );
  root.style.setProperty('--theme-morph-r', `${Math.ceil(maxR)}px`);

  const docWithVT = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };

  if (typeof docWithVT.startViewTransition === 'function') {
    root.classList.add('scarvex-vt-theme');
    try {
      const vt = docWithVT.startViewTransition(() => {
        applyTheme();
      });
      vt.finished
        .catch(() => {})
        .finally(() => {
          root.classList.remove('scarvex-vt-theme');
        });
      return;
    } catch {
      root.classList.remove('scarvex-vt-theme');
    }
  }

  // Smooth CSS surface crossfade fallback
  root.classList.add('scarvex-theme-morphing');
  applyTheme();
  if (themeMorphTimeout !== null) {
    window.clearTimeout(themeMorphTimeout);
  }
  themeMorphTimeout = window.setTimeout(() => {
    root.classList.remove('scarvex-theme-morphing');
    themeMorphTimeout = null;
  }, duration + 40);
}

/**
 * 9. animateSequentialElements()
 * Recreates the 3.9s–5.2s staggered menu/card cascade (forward or reverse).
 */
export function animateSequentialElements(
  elements: Iterable<HTMLElement>,
  options: SequentialOptions = {},
): MotionHandle {
  const list = Array.from(elements).filter((el) => el && el.isConnected);
  if (list.length === 0 || prefersReducedMotion()) return makeResolvedHandle();

  const staggerMs = options.staggerMs ?? 28;
  const duration = options.duration ?? 340;
  const direction = options.direction ?? 'up';
  const distance = options.distance ?? 10;
  const blurPx = options.blurPx ?? 3;
  const ordered = options.reverse ? [...list].reverse() : list;

  const handles = ordered.map((el, idx) =>
    animateReveal(el, {
      direction,
      distance,
      duration,
      delay: Math.min(idx, 14) * staggerMs,
      fromScale: 0.97,
      blurPx,
    }),
  );

  return {
    cancel: () => handles.forEach((h) => h.cancel()),
    finished: Promise.all(handles.map((h) => h.finished)).then(() => undefined),
  };
}

/**
 * 10. animateSpringMovement()
 * Real-time requestAnimationFrame damped spring integrator for natural inertia
 * and velocity-preserving movement across X, Y, Z, scale, rotation, and opacity.
 */
export function animateSpringMovement(
  el: HTMLElement,
  target: SpringTarget,
  options: SpringMovementOptions = {},
): MotionHandle {
  if (!el || prefersReducedMotion()) {
    if (el && target.opacity !== undefined) el.style.opacity = String(target.opacity);
    return makeResolvedHandle();
  }

  const from = options.from ?? {};
  const p = options.perspective ?? 1100;

  const springs = {
    x: new SpringSolver(from.x ?? 0, target.x ?? from.x ?? 0, options),
    y: new SpringSolver(from.y ?? 0, target.y ?? from.y ?? 0, options),
    z: new SpringSolver(from.z ?? 0, target.z ?? from.z ?? 0, options),
    scale: new SpringSolver(from.scale ?? 1, target.scale ?? from.scale ?? 1, options),
    rotateX: new SpringSolver(from.rotateX ?? 0, target.rotateX ?? from.rotateX ?? 0, options),
    rotateY: new SpringSolver(from.rotateY ?? 0, target.rotateY ?? from.rotateY ?? 0, options),
    rotateZ: new SpringSolver(from.rotateZ ?? 0, target.rotateZ ?? from.rotateZ ?? 0, options),
    opacity: new SpringSolver(from.opacity ?? 1, target.opacity ?? from.opacity ?? 1, options),
  };

  let rafId = 0;
  let cancelled = false;
  let last = performance.now();

  let resolveFinished!: () => void;
  const finished = new Promise<void>((res) => {
    resolveFinished = res;
  });

  const tick = (now: number) => {
    if (cancelled || !el.isConnected) {
      resolveFinished();
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;

    const current: Required<SpringTarget> = {
      x: springs.x.step(dt),
      y: springs.y.step(dt),
      z: springs.z.step(dt),
      scale: springs.scale.step(dt),
      rotateX: springs.rotateX.step(dt),
      rotateY: springs.rotateY.step(dt),
      rotateZ: springs.rotateZ.step(dt),
      opacity: Math.max(0, Math.min(1, springs.opacity.step(dt))),
    };

    el.style.transform = `perspective(${p}px) translate3d(${current.x.toFixed(2)}px, ${current.y.toFixed(2)}px, ${current.z.toFixed(2)}px) rotateX(${current.rotateX.toFixed(2)}deg) rotateY(${current.rotateY.toFixed(2)}deg) rotateZ(${current.rotateZ.toFixed(2)}deg) scale3d(${current.scale.toFixed(4)}, ${current.scale.toFixed(4)}, 1)`;
    if (target.opacity !== undefined || from.opacity !== undefined) {
      el.style.opacity = current.opacity.toFixed(3);
    }

    options.onUpdate?.(current);

    const allSettled = Object.values(springs).every((s) => s.isSettled());
    if (allSettled) {
      resolveFinished();
      return;
    }

    rafId = window.requestAnimationFrame(tick);
  };

  rafId = window.requestAnimationFrame(tick);

  return {
    cancel: () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      resolveFinished();
    },
    finished,
  };
}

/**
 * Coordinated Motion Timeline with overlapping triggers and forward/reverse playback.
 */
interface TimelineStep {
  offsetMs: number;
  forward: () => MotionHandle | void;
  reverse?: () => MotionHandle | void;
}

export class MotionTimeline {
  private steps: TimelineStep[] = [];
  private timers: number[] = [];
  private activeHandles: MotionHandle[] = [];

  public add(
    forward: () => MotionHandle | void,
    offsetMs = 0,
    reverse?: () => MotionHandle | void,
  ): this {
    this.steps.push({ offsetMs, forward, reverse });
    this.steps.sort((a, b) => a.offsetMs - b.offsetMs);
    return this;
  }

  public play(): void {
    this.stop();
    for (const step of this.steps) {
      const id = window.setTimeout(() => {
        const res = step.forward();
        if (res) this.activeHandles.push(res);
      }, step.offsetMs);
      this.timers.push(id);
    }
  }

  public reverse(): void {
    this.stop();
    const maxOffset = this.steps.reduce((m, s) => Math.max(m, s.offsetMs), 0);
    for (const step of [...this.steps].reverse()) {
      const delay = Math.max(0, maxOffset - step.offsetMs);
      const id = window.setTimeout(() => {
        const res = step.reverse ? step.reverse() : undefined;
        if (res) this.activeHandles.push(res);
      }, delay);
      this.timers.push(id);
    }
  }

  public stop(): void {
    for (const id of this.timers) window.clearTimeout(id);
    this.timers = [];
    for (const h of this.activeHandles) h.cancel();
    this.activeHandles = [];
  }
}

/**
 * Helper timeline matching the reference video's expand -> stagger -> reverse collapse choreography.
 */
export function createPanelMorphTimeline(
  panelEl: HTMLElement,
  itemSelector = 'button, a',
): MotionTimeline {
  const tl = new MotionTimeline();
  tl.add(
    () => animateExpand(panelEl, { duration: 460, blurPx: 6 }),
    0,
    () => animateCollapse(panelEl, { duration: 360, blurPx: 5 }),
  );
  tl.add(
    () =>
      animateSequentialElements(panelEl.querySelectorAll<HTMLElement>(itemSelector), {
        staggerMs: 26,
        duration: 320,
        direction: 'left',
        distance: 10,
      }),
    120,
    () =>
      animateSequentialElements(panelEl.querySelectorAll<HTMLElement>(itemSelector), {
        staggerMs: 14,
        duration: 200,
        direction: 'right',
        distance: 6,
        reverse: true,
      }),
  );
  return tl;
}

/**
 * Non-invasive Global Interaction & Magnetic Physics Controller.
 * Attaches spring-damped magnetic hover to existing icon/action controls and
 * tracks pointer coordinates for radial theme transitions without altering DOM markup.
 */
interface MagneticNode {
  el: HTMLElement;
  x: SpringSolver;
  y: SpringSolver;
  active: boolean;
}

export class WebsiteMotionEngine {
  private magnetic = new Map<HTMLElement, MagneticNode>();
  private rafId: number | null = null;
  private lastTime = 0;
  private started = false;
  private activeMagEl: HTMLElement | null = null;

  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerLeave: () => void;
  private boundVisibility: () => void;

  constructor() {
    this.boundPointerMove = this.onPointerMove.bind(this);
    this.boundPointerDown = this.onPointerDown.bind(this);
    this.boundPointerLeave = this.onPointerLeave.bind(this);
    this.boundVisibility = this.onVisibilityChange.bind(this);
  }

  public start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;

    window.addEventListener('pointerdown', this.boundPointerDown, { passive: true });
    if (prefersReducedMotion()) return;

    window.addEventListener('pointermove', this.boundPointerMove, { passive: true });
    document.addEventListener('pointerleave', this.boundPointerLeave, { passive: true });
    document.addEventListener('visibilitychange', this.boundVisibility);

    this.lastTime = performance.now();
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  public destroy(): void {
    this.started = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerdown', this.boundPointerDown);
    document.removeEventListener('pointerleave', this.boundPointerLeave);
    document.removeEventListener('visibilitychange', this.boundVisibility);

    for (const [el] of this.magnetic) {
      el.classList.remove('scarvex-mag-active');
      el.style.removeProperty('--mag-x');
      el.style.removeProperty('--mag-y');
    }
    this.magnetic.clear();
  }

  private onPointerDown(e: PointerEvent): void {
    lastPointerOrigin = {
      x: Math.min(1, Math.max(0, e.clientX / Math.max(1, window.innerWidth))),
      y: Math.min(1, Math.max(0, e.clientY / Math.max(1, window.innerHeight))),
    };
  }

  private isMagneticCandidate(el: HTMLElement): boolean {
    if (!el.isConnected) return false;
    if (el.closest('.preserve-3d, [role="menu"]')) return false;
    const rect = el.getBoundingClientRect();
    // Apply magnetic hover only to compact icon/pill buttons (never wide cards or full rows)
    if (rect.width < 28 || rect.width > 220 || rect.height < 28 || rect.height > 64) return false;
    return Boolean(
      el.closest('header') ||
        el.classList.contains('scarvex-shimmer-btn') ||
        el.hasAttribute('data-magnetic'),
    );
  }

  private onPointerMove(e: PointerEvent): void {
    lastPointerOrigin = {
      x: Math.min(1, Math.max(0, e.clientX / Math.max(1, window.innerWidth))),
      y: Math.min(1, Math.max(0, e.clientY / Math.max(1, window.innerHeight))),
    };

    if (e.pointerType === 'touch') return;

    const hit = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const btn = hit?.closest<HTMLElement>('button') ?? null;
    const candidate = btn && this.isMagneticCandidate(btn) ? btn : null;

    if (this.activeMagEl && this.activeMagEl !== candidate) {
      const prev = this.magnetic.get(this.activeMagEl);
      if (prev) {
        prev.active = false;
        prev.x.target = 0;
        prev.y.target = 0;
      }
    }
    this.activeMagEl = candidate;

    if (!candidate) return;

    let node = this.magnetic.get(candidate);
    if (!node) {
      node = {
        el: candidate,
        x: new SpringSolver(0, 0, { stiffness: 280, damping: 20 }),
        y: new SpringSolver(0, 0, { stiffness: 280, damping: 20 }),
        active: true,
      };
      candidate.classList.add('scarvex-mag-active');
      this.magnetic.set(candidate, node);
    }

    const rect = candidate.getBoundingClientRect();
    const dx = (e.clientX - (rect.left + rect.width * 0.5)) / Math.max(1, rect.width * 0.5);
    const dy = (e.clientY - (rect.top + rect.height * 0.5)) / Math.max(1, rect.height * 0.5);
    const maxPull = 3.6;

    node.active = true;
    node.x.target = Math.max(-maxPull, Math.min(maxPull, dx * maxPull));
    node.y.target = Math.max(-maxPull, Math.min(maxPull, dy * maxPull));
  }

  private onPointerLeave(): void {
    if (this.activeMagEl) {
      const prev = this.magnetic.get(this.activeMagEl);
      if (prev) {
        prev.active = false;
        prev.x.target = 0;
        prev.y.target = 0;
      }
      this.activeMagEl = null;
    }
  }

  private onVisibilityChange(): void {
    if (document.hidden) {
      if (this.rafId !== null) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else if (this.started && this.rafId === null && !prefersReducedMotion()) {
      this.lastTime = performance.now();
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number): void => {
    if (!this.started) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    for (const [el, node] of this.magnetic) {
      if (!el.isConnected) {
        this.magnetic.delete(el);
        continue;
      }

      const x = node.x.step(dt);
      const y = node.y.step(dt);

      if (!node.active && node.x.isSettled() && node.y.isSettled()) {
        el.classList.remove('scarvex-mag-active');
        el.style.removeProperty('--mag-x');
        el.style.removeProperty('--mag-y');
        this.magnetic.delete(el);
        continue;
      }

      el.style.setProperty('--mag-x', `${x.toFixed(2)}px`);
      el.style.setProperty('--mag-y', `${y.toFixed(2)}px`);
    }

    this.rafId = window.requestAnimationFrame(this.tick);
  };
}

let motionEngineSingleton: WebsiteMotionEngine | null = null;

export const SCARVEX_MOTION_API = {
  MOTION_CURVES,
  SpringSolver,
  MotionTimeline,
  createPanelMorphTimeline,
  animateExpand,
  animateCollapse,
  animateReveal,
  animateFloating,
  animateScale,
  animateOpacity,
  animateRotation,
  animateThemeTransition,
  animateSequentialElements,
  animateSpringMovement,
};

/** Idempotent bootstrap for the Website Motion Engine & global reusable API. */
export function initMotionEngine(): WebsiteMotionEngine {
  if (!motionEngineSingleton) {
    motionEngineSingleton = new WebsiteMotionEngine();
    motionEngineSingleton.start();
    if (typeof window !== 'undefined') {
      (window as unknown as { SCARVEX_MOTION?: typeof SCARVEX_MOTION_API & { engine: WebsiteMotionEngine } }).SCARVEX_MOTION =
        {
          ...SCARVEX_MOTION_API,
          engine: motionEngineSingleton,
        };
    }
  }
  return motionEngineSingleton;
}
