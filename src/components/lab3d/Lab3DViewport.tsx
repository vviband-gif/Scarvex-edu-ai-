import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Table2,
  X,
} from 'lucide-react';
import { buildLab3DScene, type BuiltLabScene, type SceneInspectionInfo } from './lab3dSceneBuilders';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import type {
  ArduinoRuntimeState,
  CameraPresetId,
  LabGraphSeries,
  LabSceneFamily,
  LabTelemetryMetric,
} from '../../types/lab3d';

export interface Lab3DViewportHandle {
  captureScreenshot: () => string | null;
  resetCamera: () => void;
}

interface Lab3DViewportProps {
  sceneFamily: LabSceneFamily;
  experimentTitle: string;
  params: Record<string, number>;
  arduinoState?: ArduinoRuntimeState;
  playing: boolean;
  speed: number;
  metrics: LabTelemetryMetric[];
  onTogglePlay: () => void;
  onReset: () => void;
  onStep: () => void;
  onSpeedChange: (speed: number) => void;
  onSimTimeTick: (simTime: number) => void;
  onScreenshot?: (dataUrl: string) => void;
  onInspectPart?: (part: SceneInspectionInfo | null) => void;
}

const CAMERA_PRESETS: Array<{ id: CameraPresetId; label: string }> = [
  { id: 'isometric', label: '3D Iso' },
  { id: 'front', label: 'Front' },
  { id: 'top', label: 'Top' },
  { id: 'side', label: 'Side' },
  { id: 'closeup', label: 'Close-Up' },
];

export const Lab3DViewport = React.forwardRef<Lab3DViewportHandle, Lab3DViewportProps>(
  function Lab3DViewport(
    {
      sceneFamily,
      experimentTitle,
      params,
      arduinoState,
      playing,
      speed,
      metrics,
      onTogglePlay,
      onReset,
      onStep,
      onSpeedChange,
      onSimTimeTick,
      onScreenshot,
      onInspectPart,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const paramsRef = useRef(params);
    const arduinoRef = useRef(arduinoState);
    const playingRef = useRef(playing);
    const speedRef = useRef(speed);
    const simTimeRef = useRef(0);

    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const camAnimRef = useRef<{
      targetPos: THREE.Vector3;
      targetLook: THREE.Vector3;
      active: boolean;
    }>({
      targetPos: new THREE.Vector3(0, 4, 8),
      targetLook: new THREE.Vector3(0, 1.5, 0),
      active: false,
    });
    const recommendedCamRef = useRef<{ pos: [number, number, number]; target: [number, number, number] }>({
      pos: [0, 4, 8],
      target: [0, 1.5, 0],
    });

    const [dockCollapsed, setDockCollapsed] = useState(false);
    const [activePreset, setActivePreset] = useState<CameraPresetId>('isometric');
    const [accessibleTableMode, setAccessibleTableMode] = useState(false);
    const [webglLost, setWebglLost] = useState(false);
    const [webglRetryNonce, setWebglRetryNonce] = useState(0);
    const [selectedPart, setSelectedPart] = useState<SceneInspectionInfo | null>(null);

    paramsRef.current = params;
    arduinoRef.current = arduinoState;
    playingRef.current = playing;
    speedRef.current = speed;

    const applyCameraPreset = (preset: CameraPresetId) => {
      setActivePreset(preset);
      const base = recommendedCamRef.current;
      const dist = Math.hypot(base.pos[0] - base.target[0], base.pos[1] - base.target[1], base.pos[2] - base.target[2]) || 8;
      const [tx, ty, tz] = base.target;
      let nextPos: [number, number, number] = base.pos;
      if (preset === 'front') nextPos = [tx, ty + dist * 0.16, tz + dist];
      else if (preset === 'top') nextPos = [tx, ty + dist * 1.15, tz + 0.01];
      else if (preset === 'side') nextPos = [tx + dist, ty + dist * 0.18, tz];
      else if (preset === 'closeup') {
        nextPos = [
          tx + (base.pos[0] - tx) * 0.58,
          ty + (base.pos[1] - ty) * 0.58,
          tz + (base.pos[2] - tz) * 0.58,
        ];
      }
      camAnimRef.current.targetPos.set(...nextPos);
      camAnimRef.current.targetLook.set(tx, ty, tz);
      camAnimRef.current.active = true;
    };

    useImperativeHandle(ref, () => ({
      captureScreenshot: () => {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        if (!renderer || !scene || !camera) return null;
        renderer.render(scene, camera);
        try {
          return renderer.domElement.toDataURL('image/png');
        } catch {
          return null;
        }
      },
      resetCamera: () => applyCameraPreset('isometric'),
    }));

    useEffect(() => {
      const container = containerRef.current;
      if (!container || accessibleTableMode) return;

      const safe = createSafeWebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      if (!safe.renderer) {
        setWebglLost(true);
        return;
      }
      setWebglLost(false);

      const renderer = safe.renderer;
      const isSoftwareGl = safe.isSoftwareGl;

      const width = Math.max(300, container.clientWidth);
      const height = Math.max(280, container.clientHeight);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0a0a0a);
      scene.fog = new THREE.FogExp2(0x0a0a0a, 0.022);
      sceneRef.current = scene;

      const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 120);
      cameraRef.current = camera;

      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      rendererRef.current = renderer;

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // Studio PBR reflections on EVERY device via RoomEnvironment
      const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

      // 3-Point Monochrome Studio Lighting + Grounded Lab Grid
      const hemi = new THREE.HemisphereLight(0xffffff, 0x1c1c1c, 0.78);
      const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
      keyLight.position.set(7, 11, 8);
      if (!isSoftwareGl) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
      }
      const rimLight = new THREE.DirectionalLight(0xd0d0d0, 0.75);
      rimLight.position.set(-8, 6, -7);
      scene.add(hemi, keyLight, rimLight);

      const grid = new THREE.GridHelper(24, 24, 0x303030, 0x1c1c1c);
      grid.position.y = -0.02;
      scene.add(grid);

      // Build active scientific 3D apparatus
      const built: BuiltLabScene = buildLab3DScene(sceneFamily, paramsRef.current, isSoftwareGl);
      scene.add(built.root);
      recommendedCamRef.current = built.recommendedCamera;

      camera.position.set(...built.recommendedCamera.pos);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
      controls.maxDistance = 32;
      controls.minDistance = 2.0;
      controls.target.set(...built.recommendedCamera.target);
      controls.update();
      controlsRef.current = controls;

      // Cancel camera preset lerp if user manually grabs OrbitControls
      const onControlStart = () => {
        camAnimRef.current.active = false;
      };
      controls.addEventListener('start', onControlStart);

      // Click Raycasting for Interactive Object Inspection
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downPos = { x: 0, y: 0 };

      const onPointerDown = (e: PointerEvent) => {
        downPos = { x: e.clientX, y: e.clientY };
      };
      const onPointerUp = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(built.clickables, true);
        if (hits.length > 0) {
          let cur: THREE.Object3D | null = hits[0].object;
          while (cur) {
            if (cur.userData?.inspect) {
              const info = cur.userData.inspect as SceneInspectionInfo;
              setSelectedPart(info);
              onInspectPart?.(info);
              return;
            }
            cur = cur.parent;
          }
        }
      };
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      const detachCtxListeners = attachWebGLContextListeners(
        renderer.domElement,
        () => setWebglLost(true),
        () => setWebglLost(false),
      );

      // Resize observer
      const ro = new ResizeObserver(() => {
        if (!container) return;
        const w = Math.max(240, container.clientWidth);
        const h = Math.max(240, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      });
      ro.observe(container);

      // Render loop with software-WebGL pacing
      let disposed = false;
      let rafId = 0;
      let timeoutId = 0;
      let lastNow = performance.now();
      let lastReportMs = 0;

      const afterDraw = (fn: () => void) => {
        if (isSoftwareGl) {
          timeoutId = window.setTimeout(fn, 16);
        } else {
          rafId = requestAnimationFrame(fn);
        }
      };

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
        lastNow = now;

        if (playingRef.current) {
          simTimeRef.current += dt * speedRef.current;
          if (now - lastReportMs > 180) {
            lastReportMs = now;
            onSimTimeTick(simTimeRef.current);
          }
        }

        if (camAnimRef.current.active) {
          camera.position.lerp(camAnimRef.current.targetPos, 0.12);
          controls.target.lerp(camAnimRef.current.targetLook, 0.12);
          if (
            camera.position.distanceTo(camAnimRef.current.targetPos) < 0.04 &&
            controls.target.distanceTo(camAnimRef.current.targetLook) < 0.04
          ) {
            camAnimRef.current.active = false;
          }
        }

        built.update(simTimeRef.current, dt, paramsRef.current, arduinoRef.current);
        controls.update();
        renderer.render(scene, camera);
        afterDraw(tick);
      };

      // Initial render frame
      built.update(simTimeRef.current, 0.016, paramsRef.current, arduinoRef.current);
      renderer.render(scene, camera);
      afterDraw(tick);

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        clearTimeout(timeoutId);
        ro.disconnect();
        controls.removeEventListener('start', onControlStart);
        controls.dispose();
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        detachCtxListeners();
        built.dispose();
        env.dispose();
        disposeSafeWebGLRenderer(renderer, container);
        rendererRef.current = null;
        sceneRef.current = null;
        cameraRef.current = null;
        controlsRef.current = null;
      };
    }, [sceneFamily, accessibleTableMode, webglRetryNonce]);

    const handleCaptureClick = () => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (!renderer || !scene || !camera) return;
      renderer.render(scene, camera);
      const dataUrl = renderer.domElement.toDataURL('image/png');
      onScreenshot?.(dataUrl);
    };

    const handleLocalReset = () => {
      simTimeRef.current = 0;
      onSimTimeTick(0);
      applyCameraPreset('isometric');
      onReset();
    };

    const handleLocalStep = () => {
      simTimeRef.current += 0.25 * speedRef.current;
      onSimTimeTick(simTimeRef.current);
      onStep();
    };

    return (
      <div className="relative w-full h-[390px] sm:h-[460px] lg:h-[520px] rounded-2xl overflow-hidden bg-[#111111] border border-[var(--border-hairline)] select-none">
        {accessibleTableMode ? (
          <div className="w-full h-full overflow-y-auto p-5 bg-[var(--bg-surface)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-mono uppercase text-[#D0D0D0]">Accessible Scientific Data View</p>
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">{experimentTitle}</h3>
              </div>
              <button
                type="button"
                onClick={() => setAccessibleTableMode(false)}
                className="px-3 py-1.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                Return to 3D Canvas
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {metrics.map((m) => (
                <div
                  key={m.key}
                  className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
                >
                  <p className="text-[11px] text-[var(--text-muted)]">{m.label}</p>
                  <p className="text-lg font-mono font-semibold text-[var(--text-primary)] mt-0.5">
                    {m.value} <span className="text-xs text-[var(--text-secondary)]">{m.unit || ''}</span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

            {webglLost && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#111111] z-20 p-6 text-center">
                <div className="space-y-3 max-w-sm">
                  <p className="text-sm font-semibold text-[#FFFFFF]">3D WebGL Context Paused</p>
                  <p className="text-xs text-[#A1A1AA]">
                    Your browser could not allocate or temporarily reclaimed the 3D GPU context. Open Accessible Data View or retry initializing the 3D canvas.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAccessibleTableMode(true)}
                      className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium"
                    >
                      Open Accessible Data View
                    </button>
                    <button
                      type="button"
                      onClick={() => setWebglRetryNonce((n) => n + 1)}
                      className="px-3.5 py-2 rounded-xl border border-[#292929] bg-[#181818] hover:border-[#FFFFFF] text-[#FFFFFF] text-xs font-medium"
                    >
                      Retry 3D View
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Minimal Top-Left Scene Hint */}
            <div className="absolute top-3 left-3 z-10 flex items-center gap-2 pointer-events-auto">
              <div className="px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] text-[11px] text-[#D0D0D0] font-medium">
                Drag to orbit · Scroll to zoom · Click apparatus to inspect
              </div>
            </div>

            {/* Top-Right Quick Actions */}
            <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={handleCaptureClick}
                title="Capture 3D Lab Screenshot"
                className="px-2.5 py-1.5 rounded-lg bg-[#181818] hover:bg-[#222222] border border-[#292929] text-[#D0D0D0] text-xs inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5 text-[#FFFFFF]" />
                <span className="hidden sm:inline">Snapshot</span>
              </button>
              <button
                type="button"
                onClick={() => setAccessibleTableMode(true)}
                title="Accessible Non-3D Data Summary"
                className="px-2.5 py-1.5 rounded-lg bg-[#181818] hover:bg-[#222222] border border-[#292929] text-[#D0D0D0] text-xs inline-flex items-center gap-1.5"
              >
                <Table2 className="w-3.5 h-3.5 text-[#D0D0D0]" />
                <span className="hidden sm:inline">Data View</span>
              </button>
            </div>

            {/* Raycasted Part Inspection Callout */}
            {selectedPart && (
              <div className="absolute top-14 left-3 z-10 max-w-xs p-3 rounded-xl bg-[#181818] border border-[#808080] shadow-xl pointer-events-auto">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-mono uppercase text-[#D0D0D0]">{selectedPart.role}</p>
                    <p className="text-xs font-semibold text-[#FFFFFF] mt-0.5">{selectedPart.name}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPart(null);
                      onInspectPart?.(null);
                    }}
                    className="p-0.5 text-[#A1A1AA] hover:text-[#FFFFFF]"
                    aria-label="Close inspection card"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-[#D0D0D0] mt-1.5 leading-relaxed">{selectedPart.description}</p>
              </div>
            )}

            {/* Collapsible Bottom Control Dock (Unobstructed 3D viewport) */}
            <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-col items-center pointer-events-none">
              <div className="pointer-events-auto rounded-xl bg-[#181818] border border-[#292929] px-2.5 py-2 shadow-xl max-w-full">
                <div className="flex items-center gap-1.5 flex-wrap justify-center">
                  <button
                    type="button"
                    onClick={onTogglePlay}
                    className="min-h-[32px] px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {playing ? 'Pause' : 'Play'}
                  </button>
                  <button
                    type="button"
                    onClick={handleLocalStep}
                    title="Step Forward"
                    className="min-h-[32px] px-2.5 rounded-lg bg-[#222222] hover:bg-[#303030] text-[#D0D0D0] text-xs inline-flex items-center gap-1"
                  >
                    <StepForward className="w-3.5 h-3.5" />
                    Step
                  </button>
                  <button
                    type="button"
                    onClick={handleLocalReset}
                    title="Reset Simulation & Camera"
                    className="min-h-[32px] px-2.5 rounded-lg bg-[#222222] hover:bg-[#303030] text-[#D0D0D0] text-xs inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </button>

                  {!dockCollapsed && (
                    <>
                      <div className="h-4 w-px bg-[#303030] mx-1 hidden sm:block" />
                      <div className="flex items-center gap-1">
                        {[0.5, 1, 2].map((sp) => (
                          <button
                            key={sp}
                            type="button"
                            onClick={() => onSpeedChange(sp)}
                            className={`px-2 py-1 rounded-md text-[11px] font-mono ${
                              speed === sp ? 'bg-[#FFFFFF] text-[#000000] font-semibold' : 'bg-[#222222] text-[#D0D0D0] hover:text-[#FFFFFF]'
                            }`}
                          >
                            {sp}×
                          </button>
                        ))}
                      </div>
                      <div className="h-4 w-px bg-[#303030] mx-1 hidden md:block" />
                      <div className="hidden md:flex items-center gap-1">
                        {CAMERA_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => applyCameraPreset(preset.id)}
                            className={`px-2 py-1 rounded-md text-[11px] ${
                              activePreset === preset.id
                                ? 'bg-[#FFFFFF] text-[#000000] font-semibold border border-[#FFFFFF]'
                                : 'bg-[#222222] text-[#D0D0D0] hover:text-[#FFFFFF]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setDockCollapsed((v) => !v)}
                    aria-label="Toggle dock details"
                    className="p-1.5 rounded-lg bg-[#222222] text-[#D0D0D0] hover:text-[#FFFFFF]"
                  >
                    {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    );
  },
);

// ============================================================================
// CRISP REAL-TIME SCIENTIFIC SVG GRAPH COMPONENT
// ============================================================================
export function LabLiveChart({ series }: { series: LabGraphSeries }) {
  const pts = series.points;
  if (!pts || pts.length < 2) return null;

  const w = 440;
  const h = 156;
  const padL = 40;
  const padR = 14;
  const padT = 14;
  const padB = 26;

  const xs = pts.map((p) => p.x);
  const ys = pts.flatMap((p) => (p.y2 !== undefined ? [p.y, p.y2] : [p.y]));
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs) === minX ? minX + 1 : Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys) === minY ? minY + 1 : Math.max(...ys);

  const mapX = (x: number) => padL + ((x - minX) / (maxX - minX)) * (w - padL - padR);
  const mapY = (y: number) => h - padB - ((y - minY) / (maxY - minY)) * (h - padT - padB);

  const path1 = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.x).toFixed(1)} ${mapY(p.y).toFixed(1)}`)
    .join(' ');
  const hasY2 = pts.some((p) => p.y2 !== undefined);
  const path2 = hasY2
    ? pts
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.x).toFixed(1)} ${mapY(p.y2 ?? p.y).toFixed(1)}`)
        .join(' ')
    : '';

  return (
    <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs font-semibold text-[var(--text-primary)]">{series.title}</p>
        <div className="flex items-center gap-3 text-[10px] font-mono text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-0.5 inline-block bg-[var(--text-primary)]" />
            {series.yLabel}
          </span>
          {hasY2 && series.y2Label && (
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-0.5 inline-block bg-[var(--text-muted)]" />
              {series.y2Label}
            </span>
          )}
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36 overflow-visible">
        {[0, 0.5, 1].map((f) => {
          const yPx = padT + f * (h - padT - padB);
          const val = maxY - f * (maxY - minY);
          return (
            <g key={f}>
              <line x1={padL} x2={w - padR} y1={yPx} y2={yPx} stroke="var(--border-hairline)" strokeDasharray="3 3" />
              <text x={padL - 5} y={yPx + 3} textAnchor="end" fontSize="9" fill="var(--text-muted)" fontFamily="monospace">
                {val.toFixed(1)}
              </text>
            </g>
          );
        })}
        <line x1={padL} x2={w - padR} y1={h - padB} y2={h - padB} stroke="var(--border-strong)" />
        <line x1={padL} x2={padL} y1={padT} y2={h - padB} stroke="var(--border-strong)" />
        {path2 && (
          <path d={path2} fill="none" stroke="var(--text-muted)" strokeWidth="1.8" strokeDasharray="4 3" />
        )}
        <path d={path1} fill="none" stroke="var(--text-primary)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <text x={(padL + w - padR) / 2} y={h - 4} textAnchor="middle" fontSize="9.5" fill="var(--text-muted)" fontFamily="monospace">
          {series.xLabel} ({minX.toFixed(1)} → {maxX.toFixed(1)})
        </text>
      </svg>
    </div>
  );
}
