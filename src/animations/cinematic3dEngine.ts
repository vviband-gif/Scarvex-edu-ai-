/**
 * SCARVEX Cinematic 3D Motion Engine (Pure Vanilla TypeScript / JavaScript)
 * ------------------------------------------------------------------------
 * Non-invasive, modular 60 FPS 3D animation layer using native CSS 3D transforms,
 * requestAnimationFrame spring-inertia physics, IntersectionObserver scroll reveals,
 * MutationObserver auto-binding, mouse/touch 3D tracking, and a lightweight 3D
 * perspective depth particle canvas.
 *
 * Strictly applies animations to existing DOM elements without modifying UI layout,
 * typography, colors, or component structure.
 */

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass?: number;
}

/** Reusable damped harmonic spring for inertia-based 60 FPS motion. */
export class SpringValue {
  public value: number;
  public target: number;
  public velocity = 0;
  private stiffness: number;
  private damping: number;
  private mass: number;

  constructor(initial = 0, config: SpringConfig = { stiffness: 150, damping: 18, mass: 1 }) {
    this.value = initial;
    this.target = initial;
    this.stiffness = config.stiffness;
    this.damping = config.damping;
    this.mass = config.mass ?? 1;
  }

  public setTarget(next: number): void {
    this.target = next;
  }

  public impulse(v: number): void {
    this.velocity += v;
  }

  public step(dt: number): number {
    const force = -this.stiffness * (this.value - this.target);
    const damper = -this.damping * this.velocity;
    const accel = (force + damper) / this.mass;
    this.velocity += accel * dt;
    this.value += this.velocity * dt;
    return this.value;
  }

  public isSettled(epsilon = 0.0008): boolean {
    return Math.abs(this.value - this.target) < epsilon && Math.abs(this.velocity) < epsilon;
  }
}

interface TrackedSurface {
  el: HTMLElement;
  rx: SpringValue;
  ry: SpringValue;
  rz: SpringValue;
  tx: SpringValue;
  tz: SpringValue;
  scale: SpringValue;
  shineX: SpringValue;
  shineY: SpringValue;
  shineOp: SpringValue;
  scrollP: SpringValue;
  hovered: boolean;
  phase: number;
  floatAmp: number;
  maxTilt: number;
}

interface DepthParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  alpha: number;
  phase: number;
}

/**
 * Lightweight 3D perspective particle backdrop (pointer-events: none).
 * Automatically scales count for mobile/Android vs desktop and reads current
 * theme accent color dynamically from CSS custom properties.
 */
class CinematicParticleField {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private particles: DepthParticle[] = [];
  private width = 0;
  private height = 0;
  private dpr = 1;
  private accentRgb = '255, 255, 255';
  private lastAccentCheck = 0;

  public mount(): void {
    if (typeof document === 'undefined' || this.canvas) return;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.setAttribute('data-c3d-particles', 'true');
    canvas.className = 'c3d-particle-canvas';
    document.body.appendChild(canvas);
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.resize();
    this.seedParticles();
    this.refreshAccentColor();
  }

  public resize(): void {
    if (!this.canvas) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(this.height * this.dpr));
    if (this.ctx) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
  }

  private seedParticles(): void {
    const isCompact = window.innerWidth < 768;
    const count = isCompact ? 22 : 42;
    this.particles = Array.from({ length: count }, (_, idx) => ({
      x: (Math.random() - 0.5) * 1.9,
      y: (Math.random() - 0.5) * 1.9,
      z: 0.25 + Math.random() * 1.45,
      vx: (Math.random() - 0.5) * 0.018,
      vy: -0.008 - Math.random() * 0.016,
      vz: (Math.random() - 0.5) * 0.025,
      size: 1.2 + Math.random() * 2.2,
      alpha: 0.14 + Math.random() * 0.28,
      phase: idx * 0.73,
    }));
  }

  private refreshAccentColor(): void {
    this.accentRgb = '255, 255, 255';
  }

  public render(dt: number, nowSec: number, camX: number, camY: number): void {
    const ctx = this.ctx;
    if (!ctx || this.width === 0 || this.height === 0) return;

    if (nowSec - this.lastAccentCheck > 2.5) {
      this.refreshAccentColor();
      this.lastAccentCheck = nowSec;
    }

    ctx.clearRect(0, 0, this.width, this.height);
    const halfW = this.width * 0.5;
    const halfH = this.height * 0.5;
    const fov = Math.min(this.width, this.height) * 0.92;

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.x += p.vx * dt + Math.sin(nowSec * 0.6 + p.phase) * 0.004 * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.y < -1.1) p.y = 1.1;
      if (p.x < -1.15) p.x = 1.15;
      if (p.x > 1.15) p.x = -1.15;
      if (p.z < 0.25) {
        p.z = 1.65;
      } else if (p.z > 1.7) {
        p.z = 0.28;
      }

      const invZ = 1 / p.z;
      const sx = halfW + (p.x - camX * 0.14 * invZ) * fov * invZ;
      const sy = halfH + (p.y - camY * 0.14 * invZ) * fov * invZ;

      if (sx < -24 || sx > this.width + 24 || sy < -24 || sy > this.height + 24) continue;

      const radius = Math.max(0.7, p.size * invZ);
      const twinkle = 0.68 + 0.32 * Math.sin(nowSec * 1.4 + p.phase);
      const depthFade = Math.min(1, Math.max(0.12, (1.75 - p.z) * 0.85));
      const a = p.alpha * twinkle * depthFade;

      ctx.beginPath();
      ctx.arc(sx, sy, radius * 2.0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${this.accentRgb}, ${(a * 0.22).toFixed(3)})`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${this.accentRgb}, ${(a * 0.72).toFixed(3)})`;
      ctx.fill();
    }
  }

  public destroy(): void {
    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
    this.canvas = null;
    this.ctx = null;
    this.particles = [];
  }
}

/**
 * Main non-invasive Cinematic 3D Animation Engine.
 */
export class Cinematic3DEngine {
  private surfaces = new Map<HTMLElement, TrackedSurface>();
  private observedReveal = new WeakSet<HTMLElement>();
  private particleField = new CinematicParticleField();
  private io: IntersectionObserver | null = null;
  private mo: MutationObserver | null = null;
  private rafId: number | null = null;
  private lastTime = 0;
  private active = false;
  private scanTimer: number | null = null;

  // Global camera parallax springs (-1..1 normalized screen coords)
  private camX = new SpringValue(0, { stiffness: 70, damping: 14 });
  private camY = new SpringValue(0, { stiffness: 70, damping: 14 });
  private activeHoverEl: HTMLElement | null = null;

  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerLeave: () => void;
  private boundTouchMove: (e: TouchEvent) => void;
  private boundTouchEnd: () => void;
  private boundScroll: () => void;
  private boundResize: () => void;
  private boundVisibility: () => void;

  private horizontalRails = new WeakSet<HTMLElement>();
  private activeDragRail: {
    el: HTMLElement;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  } | null = null;
  private boundWheel: (e: WheelEvent) => void;
  private boundPointerUp: () => void;

  constructor() {
    this.boundPointerMove = this.onPointerMove.bind(this);
    this.boundPointerDown = this.onPointerDown.bind(this);
    this.boundPointerLeave = this.onPointerLeave.bind(this);
    this.boundTouchMove = this.onTouchMove.bind(this);
    this.boundTouchEnd = this.onTouchEnd.bind(this);
    this.boundScroll = this.onScroll.bind(this);
    this.boundResize = this.onResize.bind(this);
    this.boundVisibility = this.onVisibilityChange.bind(this);
    this.boundWheel = this.onWheel.bind(this);
    this.boundPointerUp = this.onPointerUp.bind(this);
  }

  public start(): void {
    if (this.active || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    this.active = true;
    document.documentElement.classList.add('c3d-enabled');
    this.particleField.mount();

    // Scroll & Viewport Reveal Observer
    this.io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          if (entry.isIntersecting) {
            el.classList.add('c3d-in-view');
            el.classList.remove('c3d-out-view');
          } else if (entry.boundingClientRect.top > window.innerHeight * 0.98) {
            el.classList.remove('c3d-in-view');
            el.classList.add('c3d-out-view');
          }
        }
      },
      { threshold: 0.06, rootMargin: '0px 0px -12px 0px' },
    );

    // Watch React route switches & dynamic card mounts automatically
    this.mo = new MutationObserver(() => {
      if (this.scanTimer !== null) return;
      this.scanTimer = window.setTimeout(() => {
        this.scanTimer = null;
        this.scanDom();
      }, 65);
    });
    const root = document.getElementById('root') || document.body;
    this.mo.observe(root, { childList: true, subtree: true });

    window.addEventListener('pointermove', this.boundPointerMove, { passive: true });
    window.addEventListener('pointerdown', this.boundPointerDown, { passive: true });
    window.addEventListener('pointerup', this.boundPointerUp, { passive: true });
    window.addEventListener('pointercancel', this.boundPointerUp, { passive: true });
    window.addEventListener('wheel', this.boundWheel, { passive: false });
    document.addEventListener('pointerleave', this.boundPointerLeave, { passive: true });
    window.addEventListener('touchmove', this.boundTouchMove, { passive: true });
    window.addEventListener('touchend', this.boundTouchEnd, { passive: true });
    window.addEventListener('scroll', this.boundScroll, { passive: true, capture: true });
    window.addEventListener('resize', this.boundResize, { passive: true });
    document.addEventListener('visibilitychange', this.boundVisibility);

    this.scanDom();
    this.lastTime = performance.now();
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  public destroy(): void {
    this.active = false;
    document.documentElement.classList.remove('c3d-enabled');
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.scanTimer !== null) {
      window.clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
    this.io?.disconnect();
    this.io = null;
    this.mo?.disconnect();
    this.mo = null;

    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
    window.removeEventListener('wheel', this.boundWheel);
    document.removeEventListener('pointerleave', this.boundPointerLeave);
    window.removeEventListener('touchmove', this.boundTouchMove);
    window.removeEventListener('touchend', this.boundTouchEnd);
    window.removeEventListener('scroll', this.boundScroll, true);
    window.removeEventListener('resize', this.boundResize);
    document.removeEventListener('visibilitychange', this.boundVisibility);

    document.documentElement.style.removeProperty('--c3d-cam-x');
    document.documentElement.style.removeProperty('--c3d-cam-y');

    this.surfaces.forEach((_, el) => {
      el.classList.remove('c3d-surface', 'c3d-reveal', 'c3d-in-view', 'c3d-out-view', 'c3d-clicking');
      el.style.removeProperty('--c3d-rx');
      el.style.removeProperty('--c3d-ry');
      el.style.removeProperty('--c3d-rz');
      el.style.removeProperty('--c3d-tx');
      el.style.removeProperty('--c3d-tz');
      el.style.removeProperty('--c3d-ty');
      el.style.removeProperty('--c3d-scale');
      el.style.removeProperty('--c3d-shine-x');
      el.style.removeProperty('--c3d-shine-y');
      el.style.removeProperty('--c3d-shine-op');
      el.style.removeProperty('--c3d-shadow-x');
      el.style.removeProperty('--c3d-shadow-y');
      el.style.removeProperty('--c3d-stagger');
    });
    this.surfaces.clear();
    this.particleField.destroy();
  }

  /** Determines whether an existing DOM element is safe to animate in 3D without altering layout or breaking modals/flips. */
  private isSafeTarget(el: HTMLElement): boolean {
    if (!el.isConnected) return false;
    if (
      el.closest(
        'header, nav, aside, [role="menu"], [role="dialog"], .fixed, .preserve-3d, .perspective-1200, .no-c3d',
      )
    ) {
      return false;
    }
    if (el.querySelector('.preserve-3d, .perspective-1200, canvas')) {
      return false;
    }
    // Skip elements already using inline JS transform (e.g., Tilt3DCard or framer motion transforms)
    if (el.style.transform && !el.classList.contains('c3d-surface')) {
      return false;
    }
    // Never touch positioned overlays, sticky headers, or dropdown popovers
    const pos = window.getComputedStyle(el).position;
    if (pos === 'fixed' || pos === 'sticky' || pos === 'absolute') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width < 88 || rect.height < 48) return false;
    // Skip huge full-page wrapper containers so scroll/clip never shifts
    if (rect.height > window.innerHeight * 0.92 && rect.width > window.innerWidth * 0.88) {
      return false;
    }
    return true;
  }

  private scanDom(): void {
    if (!this.active) return;

    // Prune disconnected elements cleanly (prevents memory leaks on route switches)
    for (const [el] of this.surfaces) {
      if (!el.isConnected) {
        this.surfaces.delete(el);
      }
    }

    const candidates = document.querySelectorAll<HTMLElement>(
      'main section, main article, main [data-c3d], main .rounded-2xl, main .rounded-3xl',
    );

    let index = 0;
    for (const el of candidates) {
      // Avoid double-animating nested cards inside an already tracked card
      if (el.parentElement?.closest('.c3d-surface')) continue;

      if (!this.surfaces.has(el) && this.isSafeTarget(el)) {
        const isSmallTile = el.getBoundingClientRect().width < 320;
        const maxTilt = isSmallTile ? 6.5 : 4.2;
        const floatAmp = el.dataset.c3d === 'float' ? 3.2 : isSmallTile ? 1.4 : 0.9;

        const surface: TrackedSurface = {
          el,
          rx: new SpringValue(0, { stiffness: 170, damping: 19 }),
          ry: new SpringValue(0, { stiffness: 170, damping: 19 }),
          rz: new SpringValue(0, { stiffness: 140, damping: 18 }),
          tx: new SpringValue(0, { stiffness: 170, damping: 20 }),
          tz: new SpringValue(0, { stiffness: 180, damping: 20 }),
          scale: new SpringValue(1, { stiffness: 210, damping: 22 }),
          shineX: new SpringValue(50, { stiffness: 120, damping: 18 }),
          shineY: new SpringValue(50, { stiffness: 120, damping: 18 }),
          shineOp: new SpringValue(0, { stiffness: 140, damping: 20 }),
          scrollP: new SpringValue(0, { stiffness: 110, damping: 18 }),
          hovered: false,
          phase: index * 0.85 + Math.random() * 0.6,
          floatAmp,
          maxTilt,
        };

        el.classList.add('c3d-surface');
        this.surfaces.set(el, surface);

        if (!this.observedReveal.has(el)) {
          this.observedReveal.add(el);
          el.classList.add('c3d-reveal');
          el.style.setProperty('--c3d-stagger', `${Math.min(index, 8) * 38}ms`);
          // Cinematic 3D Z-depth spring arrival
          surface.tz.value = -24;
          surface.rx.value = 5.5;
          surface.scale.value = 0.968;
          this.io?.observe(el);

          // Immediate safeguard so visible elements in locked/still-mode containers always animate in
          const r = el.getBoundingClientRect();
          if (r.top < window.innerHeight * 1.05 && r.bottom > -20) {
            window.requestAnimationFrame(() => {
              if (el.isConnected) {
                el.classList.add('c3d-in-view');
                el.classList.remove('c3d-out-view');
              }
            });
          }
        }
      }
      index++;
    }

    // Subtle 3D float on brand logos / avatars that aren't inside fixed bars
    const logos = document.querySelectorAll<HTMLElement>('main img[alt*="SCARVEX"], [data-c3d="float"]');
    for (const logo of logos) {
      if (!logo.classList.contains('c3d-levitate')) {
        logo.classList.add('c3d-levitate');
      }
    }

    // Mark horizontally overflowing rails for smooth cursor grab & wheel horizontal gliding
    const rails = document.querySelectorAll<HTMLElement>('.overflow-x-auto, [data-hscroll="true"]');
    for (const rail of rails) {
      if (rail.scrollWidth > rail.clientWidth + 6) {
        if (!this.horizontalRails.has(rail)) {
          this.horizontalRails.add(rail);
        }
        rail.classList.add('c3d-hscroll-ready');
      } else {
        rail.classList.remove('c3d-hscroll-ready');
      }
    }

    this.updateScrollProgress();
  }

  private onPointerMove(e: PointerEvent): void {
    const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    this.camX.setTarget(nx);
    this.camY.setTarget(ny);

    if (this.activeDragRail && e.pointerType !== 'touch') {
      const dx = e.clientX - this.activeDragRail.startX;
      if (Math.abs(dx) > 5) {
        this.activeDragRail.moved = true;
        this.activeDragRail.el.classList.add('c3d-hscroll-dragging');
      }
      if (this.activeDragRail.moved) {
        this.activeDragRail.el.scrollLeft = this.activeDragRail.startScrollLeft - dx * 1.15;
      }
      return;
    }

    if (e.pointerType === 'touch') return;
    this.applySurfaceTiltAtPoint(e.clientX, e.clientY);
  }

  private onPointerUp(): void {
    if (!this.activeDragRail) return;
    const rail = this.activeDragRail.el;
    const wasMoved = this.activeDragRail.moved;
    rail.classList.remove('c3d-hscroll-dragging');
    this.activeDragRail = null;
    if (wasMoved) {
      const suppressClick = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      rail.addEventListener('click', suppressClick, { capture: true, once: true });
      window.setTimeout(() => rail.removeEventListener('click', suppressClick, { capture: true }), 80);
    }
  }

  private onWheel(e: WheelEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const rail = target.closest<HTMLElement>('.overflow-x-auto, [data-hscroll="true"]');
    if (!rail) return;
    const canScrollX = rail.scrollWidth > rail.clientWidth + 6;
    if (!canScrollX) return;
    // Only convert vertical wheel to horizontal glide when the rail doesn't scroll vertically (or Shift is held)
    const canScrollY = rail.scrollHeight > rail.clientHeight + 8;
    if (!canScrollY || e.shiftKey) {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        const atLeft = rail.scrollLeft <= 0 && e.deltaY < 0;
        const atRight =
          rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1 && e.deltaY > 0;
        if (!atLeft && !atRight) {
          e.preventDefault();
          rail.scrollLeft += e.deltaY * 0.9;
        }
      }
    }
  }

  private onTouchMove(e: TouchEvent): void {
    const t = e.touches[0];
    if (!t) return;
    const nx = (t.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = (t.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    this.camX.setTarget(nx);
    this.camY.setTarget(ny);
    this.applySurfaceTiltAtPoint(t.clientX, t.clientY);
  }

  private applySurfaceTiltAtPoint(clientX: number, clientY: number): void {
    const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    const surfaceEl = hit?.closest<HTMLElement>('.c3d-surface') ?? null;

    if (this.activeHoverEl && this.activeHoverEl !== surfaceEl) {
      this.resetSurface(this.activeHoverEl);
    }
    this.activeHoverEl = surfaceEl;

    if (!surfaceEl) return;
    const s = this.surfaces.get(surfaceEl);
    if (!s) return;

    const rect = surfaceEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const px = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    const dx = px - 0.5;
    const dy = py - 0.5;

    s.hovered = true;
    s.ry.setTarget(dx * s.maxTilt * 2);
    s.rx.setTarget(-dy * s.maxTilt * 2);
    s.rz.setTarget(dx * dy * 2.2);
    s.tx.setTarget(dx * 10);
    s.tz.setTarget(10);
    s.scale.setTarget(1.012);
    s.shineX.setTarget(px * 100);
    s.shineY.setTarget(py * 100);
    s.shineOp.setTarget(1);
  }

  private resetSurface(el: HTMLElement): void {
    const s = this.surfaces.get(el);
    if (!s) return;
    s.hovered = false;
    s.rx.setTarget(0);
    s.ry.setTarget(0);
    s.rz.setTarget(0);
    s.tx.setTarget(0);
    s.tz.setTarget(0);
    s.scale.setTarget(1);
    s.shineOp.setTarget(0);
  }

  private onPointerLeave(): void {
    this.camX.setTarget(0);
    this.camY.setTarget(0);
    this.onPointerUp();
    if (this.activeHoverEl) {
      this.resetSurface(this.activeHoverEl);
      this.activeHoverEl = null;
    }
  }

  private onTouchEnd(): void {
    this.camX.setTarget(0);
    this.camY.setTarget(0);
    if (this.activeHoverEl) {
      this.resetSurface(this.activeHoverEl);
      this.activeHoverEl = null;
    }
  }

  /** Click / tap kinetic 3D impulse + horizontal drag-to-scroll initiation. */
  private onPointerDown(e: PointerEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // 0. Mouse drag-to-scroll on horizontally overflowing rails
    if (
      e.pointerType === 'mouse' &&
      e.button === 0 &&
      !target.closest('input, textarea, select, [contenteditable="true"]')
    ) {
      const rail = target.closest<HTMLElement>('.overflow-x-auto, [data-hscroll="true"]');
      if (rail && rail.scrollWidth > rail.clientWidth + 6) {
        this.activeDragRail = {
          el: rail,
          startX: e.clientX,
          startScrollLeft: rail.scrollLeft,
          moved: false,
        };
      }
    }

    // 1. Kinetic 3D depth impulse on tracked surfaces
    const surfaceEl = target.closest<HTMLElement>('.c3d-surface');
    if (surfaceEl) {
      const s = this.surfaces.get(surfaceEl);
      if (s) {
        const rect = surfaceEl.getBoundingClientRect();
        const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)));
        s.rx.impulse((0.5 - py) * 58);
        s.ry.impulse((px - 0.5) * 58);
        s.tz.impulse(-95);
        s.scale.impulse(-0.26);
        s.shineX.setTarget(px * 100);
        s.shineY.setTarget(py * 100);
        s.shineOp.impulse(4.2);
      }
    }

    // 2. Crisp 3D tactile pulse on existing buttons (non-destructive CSS class pulse)
    const btn = target.closest<HTMLButtonElement>('button');
    if (btn && !btn.disabled && !btn.closest('.preserve-3d')) {
      btn.classList.remove('c3d-btn-pulse');
      // Force reflow only on clicked button to retrigger CSS keyframe cleanly
      void btn.offsetWidth;
      btn.classList.add('c3d-btn-pulse');
      window.setTimeout(() => btn.classList.remove('c3d-btn-pulse'), 380);
    }
  }

  private onScroll(): void {
    this.updateScrollProgress();
  }

  private updateScrollProgress(): void {
    const vh = Math.max(1, window.innerHeight);
    for (const [el, s] of this.surfaces) {
      if (!el.isConnected) continue;
      const rect = el.getBoundingClientRect();
      if (rect.bottom < -120 || rect.top > vh + 120) continue;
      const center = rect.top + rect.height * 0.5;
      const normalized = Math.max(-1, Math.min(1, (center - vh * 0.5) / (vh * 0.65)));
      s.scrollP.setTarget(normalized);
    }
  }

  private onResize(): void {
    this.particleField.resize();
    this.updateScrollProgress();
  }

  private onVisibilityChange(): void {
    if (document.hidden) {
      if (this.rafId !== null) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else if (this.active && this.rafId === null) {
      this.lastTime = performance.now();
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number): void => {
    if (!this.active) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const nowSec = now * 0.001;

    // 1. Step global camera parallax springs
    const cx = this.camX.step(dt);
    const cy = this.camY.step(dt);
    document.documentElement.style.setProperty('--c3d-cam-x', cx.toFixed(4));
    document.documentElement.style.setProperty('--c3d-cam-y', cy.toFixed(4));

    // 2. Render 3D depth particle backdrop
    this.particleField.render(dt, nowSec, cx, cy);

    // 3. Step tracked 3D surfaces with continuous subtle levitation + spring inertia + dynamic shadows
    const vh = window.innerHeight;
    for (const [el, s] of this.surfaces) {
      if (!el.isConnected) {
        this.surfaces.delete(el);
        continue;
      }

      const rect = el.getBoundingClientRect();
      if (rect.bottom < -60 || rect.top > vh + 60) continue;

      const rx = s.rx.step(dt);
      const ry = s.ry.step(dt);
      const rz = s.rz.step(dt);
      const tx = s.tx.step(dt);
      const tz = s.tz.step(dt);
      const scale = s.scale.step(dt);
      const shineX = s.shineX.step(dt);
      const shineY = s.shineY.step(dt);
      const shineOp = Math.max(0, Math.min(1, s.shineOp.step(dt)));
      const scrollP = s.scrollP.step(dt);

      // Continuous subtle 3D levitation + horizontal cursor parallax
      const idleFactor = s.hovered ? 0.15 : 1;
      const floatY = Math.sin(nowSec * 1.35 + s.phase) * s.floatAmp * idleFactor;
      const ambientRx = Math.cos(nowSec * 0.95 + s.phase) * 0.55 * idleFactor - cy * 0.7;
      const ambientRy = Math.sin(nowSec * 0.85 + s.phase) * 0.65 * idleFactor + cx * 0.8;
      const scrollTiltX = -scrollP * 1.6 * idleFactor;
      const scrollParallaxY = scrollP * 5.5;
      const horizontalParallax = tx + cx * 3.2;

      const finalRx = rx + ambientRx + scrollTiltX;
      const finalRy = ry + ambientRy;
      const shadowX = (-finalRy * 1.45).toFixed(2);
      const shadowY = (10 + finalRx * 1.15).toFixed(2);

      el.style.setProperty('--c3d-rx', `${finalRx.toFixed(2)}deg`);
      el.style.setProperty('--c3d-ry', `${finalRy.toFixed(2)}deg`);
      el.style.setProperty('--c3d-rz', `${rz.toFixed(2)}deg`);
      el.style.setProperty('--c3d-tx', `${horizontalParallax.toFixed(2)}px`);
      el.style.setProperty('--c3d-tz', `${tz.toFixed(2)}px`);
      el.style.setProperty('--c3d-ty', `${(floatY + scrollParallaxY).toFixed(2)}px`);
      el.style.setProperty('--c3d-scale', scale.toFixed(4));
      el.style.setProperty('--c3d-shine-x', `${shineX.toFixed(1)}%`);
      el.style.setProperty('--c3d-shine-y', `${shineY.toFixed(1)}%`);
      el.style.setProperty('--c3d-shine-op', shineOp.toFixed(3));
      el.style.setProperty('--c3d-shadow-x', `${shadowX}px`);
      el.style.setProperty('--c3d-shadow-y', `${shadowY}px`);
    }

    this.rafId = window.requestAnimationFrame(this.tick);
  };
}

let singletonEngine: Cinematic3DEngine | null = null;

/** Idempotent initializer for the modular Cinematic 3D Animation Engine. */
export function initCinematic3D(): Cinematic3DEngine {
  if (!singletonEngine) {
    singletonEngine = new Cinematic3DEngine();
    singletonEngine.start();
    if (typeof window !== 'undefined') {
      (window as unknown as { SCARVEX_3D?: Cinematic3DEngine }).SCARVEX_3D = singletonEngine;
    }
  }
  return singletonEngine;
}
