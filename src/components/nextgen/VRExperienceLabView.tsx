import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Compass,
  Eye,
  Flame,
  Hand,
  Keyboard,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Tag,
  Trophy,
  Zap,
  AlertTriangle,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { generateVrMission, type VrMissionData } from '../../lib/nextGenClient';
import { recordVerifiedProgressEvent } from '../../lib/progressTracker';
import { updateProjectedLabelEl } from '../../lib/lab3dLabels';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { WebGLFallbackView } from '../WebGLFallbackView';
import { ViewportFullscreenHud } from '../lab3d/ViewportFullscreenHud';

import {
  buildVrScene,
  VR_ENVIRONMENTS,
  type BuiltVrScene,
} from '../../lib/vrLabScenes';

const _vrRaycaster = new THREE.Raycaster();
const _vrPointer = new THREE.Vector2();

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function findVrObjectId(obj: THREE.Object3D | null): string {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (typeof curr.userData?.vrObjId === 'string' && curr.userData.vrObjId) {
      return curr.userData.vrObjId;
    }
    curr = curr.parent;
  }
  return '';
}

export function VRExperienceLabView() {
  const { activeUid, awardXp } = useStudy();

  const [activeEnvId, setActiveEnvId] = useState<string>(VR_ENVIRONMENTS[0].id);
  const activeEnv = useMemo(
    () => VR_ENVIRONMENTS.find((e) => e.id === activeEnvId) || VR_ENVIRONMENTS[0],
    [activeEnvId],
  );

  const [playing, setPlaying] = useState(true);
  const [selectedObjId, setSelectedObjId] = useState<string | null>(null);
  const [xrSupported, setXrSupported] = useState<boolean | null>(null);
  const [xrSessionActive, setXrSessionActive] = useState(false);
  const [xrStatusMsg, setXrStatusMsg] = useState<string | null>(null);

  // Camera Hand-Gesture Recognition (Permission-Gated)
  const [gestureEnabled, setGestureEnabled] = useState(false);
  const [gestureError, setGestureError] = useState<string | null>(null);
  const [gestureSensitivity, setGestureSensitivity] = useState(50);
  const [detectedGesture, setDetectedGesture] = useState<string>('Idle (No gesture)');
  const [calibratedBaseline, setCalibratedBaseline] = useState(12);

  // AI Gamified VR Missions
  const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [mission, setMission] = useState<VrMissionData | null>(null);
  const [missionLoading, setMissionLoading] = useState(false);
  const [missionError, setMissionError] = useState<string | null>(null);
  const [checkedObjectives, setCheckedObjectives] = useState<Record<string, boolean>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [missionSubmitted, setMissionSubmitted] = useState(false);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [webglRetryNonce, setWebglRetryNonce] = useState(0);
  const [showLabels, setShowLabels] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Instant Gamification inside every VR room (XP + Discovery + Spot-the-Object Challenge)
  const [vrXp, setVrXp] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(`scarvex_vr_xp_${activeUid || 'guest'}`) || 0) || 0;
    } catch {
      return 0;
    }
  });
  const [discoveredIds, setDiscoveredIds] = useState<Record<string, boolean>>({});
  const [questActive, setQuestActive] = useState(false);
  const [questTargetId, setQuestTargetId] = useState<string | null>(null);
  const [questSolvedIds, setQuestSolvedIds] = useState<string[]>([]);
  const [questStreak, setQuestStreak] = useState(0);
  const [questToast, setQuestToast] = useState<{ kind: 'hit' | 'miss' | 'bonus'; text: string } | null>(null);

  const earnVrXp = (pts: number, reason: string) => {
    setVrXp((prev) => {
      const next = prev + pts;
      try {
        localStorage.setItem(`scarvex_vr_xp_${activeUid || 'guest'}`, String(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
    void awardXp(pts, { reason });
  };

  const handleSelectVrObject = (objId: string) => {
    if (!objId) return;
    setSelectedObjId(objId);
    const obj = activeEnv.objects.find((o) => o.id === objId);
    if (!discoveredIds[objId]) {
      setDiscoveredIds((prev) => ({ ...prev, [objId]: true }));
      earnVrXp(10, `VR inspected ${obj?.name || objId}`);
      if (!questActive) {
        setQuestToast({ kind: 'hit', text: `+10 XP · Discovered ${obj?.name || 'object'}` });
        window.setTimeout(() => setQuestToast((t) => (t?.text.includes('Discovered') ? null : t)), 2200);
      }
    }

    if (questActive && questTargetId) {
      const target = activeEnv.objects.find((o) => o.id === questTargetId);
      if (objId === questTargetId) {
        const nextStreak = questStreak + 1;
        setQuestStreak(nextStreak);
        const nextSolved = Array.from(new Set([...questSolvedIds, objId]));
        setQuestSolvedIds(nextSolved);
        const pts = 15 + Math.min(20, nextStreak * 5);
        earnVrXp(pts, `VR Quest hit: ${target?.name || objId}`);
        const remaining = activeEnv.objects.filter((o) => !nextSolved.includes(o.id));
        if (remaining.length === 0) {
          setQuestActive(false);
          setQuestTargetId(null);
          earnVrXp(40, `VR Mastery Bonus: ${activeEnv.name}`);
          setQuestToast({ kind: 'bonus', text: `Room Mastered! +${pts + 40} XP Bonus` });
        } else {
          const next = remaining[Math.floor(Math.random() * remaining.length)];
          setQuestTargetId(next.id);
          setQuestToast({ kind: 'hit', text: `Spot on! +${pts} XP (${nextStreak}x streak)` });
          window.setTimeout(() => setQuestToast(null), 2000);
        }
      } else {
        setQuestStreak(0);
        setQuestToast({
          kind: 'miss',
          text: `That's ${obj?.name || 'another object'} — find ${target?.name || 'the target'}!`,
        });
        window.setTimeout(() => setQuestToast(null), 2300);
      }
    }
  };

  const handleStartVrQuest = () => {
    if (activeEnv.objects.length === 0) return;
    setQuestSolvedIds([]);
    setQuestStreak(0);
    const pick = activeEnv.objects[Math.floor(Math.random() * activeEnv.objects.length)];
    setQuestTargetId(pick.id);
    setQuestActive(true);
    setQuestToast(null);
  };

  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelElsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const handleSelectVrObjectRef = useRef(handleSelectVrObject);
  handleSelectVrObjectRef.current = handleSelectVrObject;
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rootGroupRef = useRef<THREE.Group | null>(null);
  const builtSceneRef = useRef<BuiltVrScene | null>(null);
  const lightsRef = useRef<{
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    floorMat: THREE.MeshStandardMaterial;
    gridHolder: THREE.Group;
    maxAniso: number;
    isSoftwareGl: boolean;
  } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const activeEnvRef = useRef(activeEnv);
  activeEnvRef.current = activeEnv;
  const stateRef = useRef({
    playing,
    showLabels,
    selectedObjId,
    rotVelY: 0,
    rotVelX: 0,
    zoomDelta: 0,
  });
  stateRef.current.playing = playing;
  stateRef.current.showLabels = showLabels;
  stateRef.current.selectedObjId = selectedObjId;

  // Honest WebXR detection
  useEffect(() => {
    let mounted = true;
    const xr = (navigator as unknown as { xr?: { isSessionSupported?: (m: string) => Promise<boolean> } }).xr;
    if (!xr?.isSessionSupported) {
      setXrSupported(false);
      return;
    }
    xr.isSessionSupported('immersive-vr')
      .then((ok) => {
        if (mounted) setXrSupported(Boolean(ok));
      })
      .catch(() => {
        if (mounted) setXrSupported(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Track real elapsed seconds in VR lab
  useEffect(() => {
    const id = window.setInterval(() => setSessionSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeEnvId]);

  // Keyboard navigation fallback (Arrows rotate, +/- zoom, Space pause/play, R reset)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'ArrowLeft') {
        if (rootGroupRef.current) rootGroupRef.current.rotation.y -= 0.14;
      } else if (e.code === 'ArrowRight') {
        if (rootGroupRef.current) rootGroupRef.current.rotation.y += 0.14;
      } else if (e.code === 'ArrowUp') {
        if (cameraRef.current) cameraRef.current.position.y = Math.min(7, cameraRef.current.position.y + 0.25);
      } else if (e.code === 'ArrowDown') {
        if (cameraRef.current) cameraRef.current.position.y = Math.max(0.6, cameraRef.current.position.y - 0.25);
      } else if (e.key === '+' || e.key === '=') {
        if (cameraRef.current) cameraRef.current.position.z = Math.max(2.2, cameraRef.current.position.z - 0.4);
      } else if (e.key === '-') {
        if (cameraRef.current) cameraRef.current.position.z = Math.min(12, cameraRef.current.position.z + 0.4);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key.toLowerCase() === 'r') {
        if (cameraRef.current && controlsRef.current) {
          const env = activeEnvRef.current;
          cameraRef.current.position.set(...env.cameraPos);
          controlsRef.current.target.set(...env.targetPos);
          controlsRef.current.update();
          if (rootGroupRef.current) rootGroupRef.current.rotation.y = 0;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 1) Initialize persistent WebGLRenderer + studio rig ONCE per mount (prevents context-loss crashes on room switch)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const safe = createSafeWebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    if (!safe.renderer) {
      setWebglError(safe.reason);
      return;
    }
    setWebglError(null);

    const renderer = safe.renderer;
    const isSoftwareGl = safe.isSoftwareGl;
    const initW = Math.max(240, container.clientWidth || 640);
    const initH = Math.max(260, container.clientHeight || 420);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH);
    renderer.xr.enabled = true;
    renderer.domElement.className = 'block w-full h-full';
    rendererRef.current = renderer;

    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const initialEnv = activeEnvRef.current;
    scene.background = new THREE.Color(initialEnv.backgroundHex);
    scene.fog = new THREE.Fog(initialEnv.fogHex, initialEnv.fogNear, initialEnv.fogFar);
    sceneRef.current = scene;

    // Create RoomEnvironment and dispose its source meshes immediately after PMREM bake
    const roomEnvSource = new RoomEnvironment();
    const env = createSafeRoomEnvironment(renderer, scene, roomEnvSource);
    roomEnvSource.dispose();

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setWebglError('WebGL context lost in browser GPU process.'),
      () => setWebglError(null),
    );

    const camera = new THREE.PerspectiveCamera(48, initW / initH, 0.1, 80);
    camera.position.set(...initialEnv.cameraPos);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.target.set(...initialEnv.targetPos);
    controls.minDistance = 1.8;
    controls.maxDistance = 16;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.update();
    controlsRef.current = controls;

    // Warm/cool 3-point lighting rig
    const hemi = new THREE.HemisphereLight(initialEnv.hemiSkyHex, initialEnv.hemiGroundHex, initialEnv.hemiIntensity);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(initialEnv.keyColorHex, initialEnv.keyIntensity);
    key.position.set(5, 9, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(initialEnv.rimColorHex, 1.1);
    rim.position.set(-6, 5, -5);
    scene.add(rim);

    // Grounded studio floor disc + soft radial contact shadow + non-Z-fighting coordinate grid
    const floorGeo = new THREE.CircleGeometry(14, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: initialEnv.floorHex,
      roughness: 0.88,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.025;
    scene.add(floor);

    const shadowTex = createContactShadowTexture();
    const shadowPlaneGeo = new THREE.PlaneGeometry(8.5, 8.5);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.012;
    scene.add(shadowPlane);

    const gridHolder = new THREE.Group();
    const initialGrid = new THREE.GridHelper(18, 28, initialEnv.gridMajorHex, initialEnv.gridMinorHex);
    initialGrid.position.y = -0.008;
    gridHolder.add(initialGrid);
    scene.add(gridHolder);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);
    rootGroupRef.current = rootGroup;

    const maxAniso = renderer.capabilities?.getMaxAnisotropy?.() || 4;
    lightsRef.current = { hemi, key, rim, floorMat, gridHolder, maxAniso, isSoftwareGl };

    // Group-aware raycasting (clicking any sub-mesh selects its parent educational assembly)
    let downX = 0;
    let downY = 0;
    const onDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };
    const onUp = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;
      const built = builtSceneRef.current;
      if (!built) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      _vrPointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _vrPointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      _vrRaycaster.setFromCamera(_vrPointer, camera);
      const hits = _vrRaycaster.intersectObjects(built.root.children, true);
      if (hits.length > 0) {
        const hitId = findVrObjectId(hits[0].object);
        if (hitId) handleSelectVrObjectRef.current(hitId);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Safe animation loop: WebGL2 fenceSync afterDraw pacing on software WebGL, rAF on hardware GPU
    const clock = new THREE.Clock();
    let disposed = false;
    let frameId = 0;
    let timerId = 0;
    let lastSelectedId: string | null = null;
    const _baseEmissive = new THREE.Color(0x5b21b6);

    const renderFrame = () => {
      if (disposed) return;
      const t = clock.getElapsedTime();
      const st = stateRef.current;

      if (Math.abs(st.rotVelY) > 0.0005) {
        rootGroup.rotation.y += st.rotVelY;
        st.rotVelY *= 0.88;
      }
      if (Math.abs(st.zoomDelta) > 0.001) {
        camera.position.z = Math.max(2.0, Math.min(14, camera.position.z + st.zoomDelta));
        st.zoomDelta *= 0.85;
      }

      const built = builtSceneRef.current;
      if (built) {
        const selChanged = st.selectedObjId !== lastSelectedId;
        if (selChanged) lastSelectedId = st.selectedObjId;

        for (const obj of built.objects) {
          if (selChanged) {
            const isSel = st.selectedObjId === obj.id;
            for (const mat of obj.materials) {
              if (!mat.emissive) continue;
              if (mat.userData.__vrOrigEmissive === undefined) {
                mat.userData.__vrOrigEmissive = mat.emissive.getHex();
                mat.userData.__vrOrigEmissiveInt = mat.emissiveIntensity;
              }
              if (isSel) {
                mat.emissive.copy(_baseEmissive);
                mat.emissiveIntensity = Math.max(0.45, Number(mat.userData.__vrOrigEmissiveInt || 0));
              } else {
                mat.emissive.setHex(Number(mat.userData.__vrOrigEmissive));
                mat.emissiveIntensity = Number(mat.userData.__vrOrigEmissiveInt || 0);
              }
            }
          }

          if (st.playing) {
            if (obj.extraAnim) {
              obj.extraAnim(t);
            }
            if (obj.animate === 'bob' && !obj.extraAnim) {
              obj.group.position.y = obj.basePos.y + Math.sin(t * 2.0) * 0.07;
            } else if (obj.animate === 'orbit' && obj.orbitRadius && obj.orbitCenter) {
              const ang = (obj.orbitAngle || 0) + t * (obj.orbitSpeed || 0.35);
              obj.group.position.x = obj.orbitCenter.x + Math.cos(ang) * obj.orbitRadius;
              obj.group.position.z = obj.orbitCenter.z + Math.sin(ang) * obj.orbitRadius;
            }
          }
        }
      }

      controls.update();
      try {
        renderer.render(scene, camera);
      } catch (err) {
        disposed = true;
        setWebglError(err instanceof Error ? err.message : 'WebGL render error.');
        return;
      }

      if (built) {
        const cw = container.clientWidth || initW;
        const ch = container.clientHeight || initH;
        for (const obj of built.objects) {
          updateProjectedLabelEl(
            labelElsRef.current[obj.id],
            obj.group,
            camera,
            cw,
            ch,
            st.showLabels,
            obj.labelOffsetY,
          );
        }
      }
    };

    const scheduleAfterDraw = (cb: () => void) => {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              timerId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              timerId = window.setTimeout(cb, 80);
            }
          };
          timerId = window.setTimeout(poll, 5);
          return;
        }
      } catch {
        // Fallback if WebGL1 lacks fenceSync
      }
      timerId = window.setTimeout(cb, 120);
    };

    const tick = () => {
      if (disposed) return;
      renderFrame();
      if (renderer.xr.isPresenting) return;
      if (isSoftwareGl) {
        scheduleAfterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      timerId = window.setTimeout(tick, 16);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }

    // Only hand off to renderer.setAnimationLoop if a real WebXR headset session begins
    const onXrStart = () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(timerId);
      renderer.setAnimationLoop(renderFrame);
    };
    const onXrEnd = () => {
      renderer.setAnimationLoop(null);
      if (!disposed) {
        if (isSoftwareGl) scheduleAfterDraw(tick);
        else frameId = window.requestAnimationFrame(tick);
      }
    };
    renderer.xr.addEventListener('sessionstart', onXrStart);
    renderer.xr.addEventListener('sessionend', onXrEnd);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(timerId);
      renderer.xr.removeEventListener('sessionstart', onXrStart);
      renderer.xr.removeEventListener('sessionend', onXrEnd);
      renderer.setAnimationLoop(null);
      ro.disconnect();
      detachCtxListeners();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      if (builtSceneRef.current) {
        builtSceneRef.current.dispose();
        builtSceneRef.current = null;
      }
      gridHolder.children.forEach((child) => {
        const g = child as THREE.GridHelper;
        g.geometry?.dispose();
        if (Array.isArray(g.material)) g.material.forEach((m) => m.dispose());
        else g.material?.dispose();
      });
      floorGeo.dispose();
      floorMat.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      shadowTex.dispose();
      controls.dispose();
      env.dispose();
      disposeSafeWebGLRenderer(renderer, container);
      rendererRef.current = null;
      sceneRef.current = null;
      rootGroupRef.current = null;
      lightsRef.current = null;
    };
  }, [webglRetryNonce]);

  // 2) Dynamically swap VR room geometry, lighting & camera WITHOUT destroying the WebGL context
  useEffect(() => {
    const scene = sceneRef.current;
    const rootGroup = rootGroupRef.current;
    const lights = lightsRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!scene || !rootGroup || !lights || !camera || !controls) return;

    if (builtSceneRef.current) {
      rootGroup.remove(builtSceneRef.current.root);
      builtSceneRef.current.dispose();
      builtSceneRef.current = null;
    }

    rootGroup.rotation.set(0, 0, 0);
    scene.background = new THREE.Color(activeEnv.backgroundHex);
    scene.fog = new THREE.Fog(activeEnv.fogHex, activeEnv.fogNear, activeEnv.fogFar);
    lights.hemi.color.setHex(activeEnv.hemiSkyHex);
    lights.hemi.groundColor.setHex(activeEnv.hemiGroundHex);
    lights.hemi.intensity = activeEnv.hemiIntensity;
    lights.key.color.setHex(activeEnv.keyColorHex);
    lights.key.intensity = activeEnv.keyIntensity;
    lights.rim.color.setHex(activeEnv.rimColorHex);
    lights.floorMat.color.setHex(activeEnv.floorHex);

    // Swap grid helper cleanly with disposal
    lights.gridHolder.children.forEach((c) => {
      const gh = c as THREE.GridHelper;
      gh.geometry?.dispose();
      if (Array.isArray(gh.material)) gh.material.forEach((m) => m.dispose());
      else gh.material?.dispose();
    });
    lights.gridHolder.clear();
    const nextGrid = new THREE.GridHelper(18, 28, activeEnv.gridMajorHex, activeEnv.gridMinorHex);
    nextGrid.position.y = -0.008;
    lights.gridHolder.add(nextGrid);

    camera.position.set(...activeEnv.cameraPos);
    controls.target.set(...activeEnv.targetPos);
    controls.update();

    try {
      const built = buildVrScene(activeEnv.id, {
        maxAnisotropy: lights.maxAniso,
        isSoftwareGl: lights.isSoftwareGl,
      });
      // Tag every descendant mesh with its parent object's ID for accurate group raycasting
      for (const obj of built.objects) {
        obj.group.userData.vrObjId = obj.id;
      }
      rootGroup.add(built.root);
      builtSceneRef.current = built;
      setWebglError(null);
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Unable to load VR environment.');
    }
  }, [activeEnv, webglRetryNonce]);

  // Real Camera Optical Hand-Gesture Tracker (Permission-Gated)
  useEffect(() => {
    if (!gestureEnabled) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let prevFrame: Uint8ClampedArray | null = null;
    let lastOpenPalmMs = 0;

    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 72;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const startCamera = async () => {
      setGestureError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setGestureError('Camera API is not supported in this browser. Use mouse, touch, or keyboard controls.');
        setGestureEnabled(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, facingMode: 'user' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const analyze = () => {
          if (cancelled) return;
          if (videoRef.current && ctx && videoRef.current.readyState >= 2) {
            ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            if (prevFrame) {
              const threshold = Math.max(14, 48 - Math.round(gestureSensitivity * 0.35));
              let motionPixels = 0;
              let sumX = 0;
              let sumY = 0;
              for (let i = 0; i < img.length; i += 4) {
                const diff =
                  Math.abs(img[i] - prevFrame[i]) +
                  Math.abs(img[i + 1] - prevFrame[i + 1]) +
                  Math.abs(img[i + 2] - prevFrame[i + 2]);
                if (diff > threshold * 3) {
                  motionPixels += 1;
                  const px = (i / 4) % canvas.width;
                  const py = Math.floor(i / 4 / canvas.width);
                  sumX += px;
                  sumY += py;
                }
              }

              const motionRatio = (motionPixels / (canvas.width * canvas.height)) * 100;
              if (motionRatio > calibratedBaseline * 2.4) {
                // Wide Open Palm Motion -> Toggle Pause / Interact
                const now = Date.now();
                if (now - lastOpenPalmMs > 1800) {
                  lastOpenPalmMs = now;
                  setPlaying((p) => !p);
                  setDetectedGesture('Open Palm — Toggled Play/Pause');
                }
              } else if (motionRatio > calibratedBaseline * 0.65 && motionPixels > 12) {
                const cx = sumX / motionPixels;
                const cy = sumY / motionPixels;
                const normX = (cx / canvas.width - 0.5) * 2; // -1..1
                const normY = (cy / canvas.height - 0.5) * 2;
                if (Math.abs(normX) > 0.22) {
                  stateRef.current.rotVelY = -normX * 0.045;
                  setDetectedGesture(normX < 0 ? 'Hand Swipe Right — Rotating View' : 'Hand Swipe Left — Rotating View');
                } else if (Math.abs(normY) > 0.25) {
                  stateRef.current.zoomDelta = normY * 0.14;
                  setDetectedGesture(normY < 0 ? 'Hand Raised — Zooming In' : 'Hand Lowered — Zooming Out');
                } else {
                  // Focused center pinch-like motion -> select next object
                  setDetectedGesture('Pinch / Point Center — Inspecting Object');
                  if (activeEnv.objects.length > 0) {
                    setSelectedObjId(activeEnv.objects[0].id);
                  }
                }
              } else {
                setDetectedGesture('Camera Active — Ready for Hand Gesture');
              }
            }
            prevFrame = new Uint8ClampedArray(img);
          }
          rafId = requestAnimationFrame(analyze);
        };
        rafId = requestAnimationFrame(analyze);
      } catch (err) {
        setGestureError(
          err instanceof Error
            ? `Camera permission denied or unavailable (${err.message}). Mouse, touch, and keyboard controls remain active.`
            : 'Camera unavailable.',
        );
        setGestureEnabled(false);
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [gestureEnabled, gestureSensitivity, calibratedBaseline, activeEnv.objects]);

  const handleEnterWebXR = async () => {
    setXrStatusMsg(null);
    const xr = (navigator as unknown as { xr?: { requestSession?: (m: string) => Promise<XRSession> } }).xr;
    if (!xr?.requestSession || !rendererRef.current) {
      setXrStatusMsg('No compatible WebXR VR headset detected. Continue exploring in interactive 3D mode.');
      return;
    }
    try {
      const session = await xr.requestSession('immersive-vr');
      await rendererRef.current.xr.setSession(session);
      setXrSessionActive(true);
      session.addEventListener('end', () => setXrSessionActive(false));
    } catch (err) {
      setXrStatusMsg(
        `Could not start WebXR headset session: ${err instanceof Error ? err.message : 'No headset connected.'}`,
      );
    }
  };

  const handleGenerateMission = async () => {
    setMissionLoading(true);
    setMissionError(null);
    setMissionSubmitted(false);
    setCheckedObjectives({});
    setQuizAnswers({});
    try {
      const res = await generateVrMission({
        environmentName: activeEnv.name,
        difficulty,
        focusTopic: activeEnv.summary,
      });
      setMission(res.mission);
    } catch (err) {
      setMissionError(err instanceof Error ? err.message : 'Failed to generate VR mission.');
    } finally {
      setMissionLoading(false);
    }
  };

  const handleCompleteMission = async () => {
    if (!mission) return;
    setMissionSubmitted(true);
    const qs = mission.verificationQuiz || [];
    let correct = 0;
    qs.forEach((q, idx) => {
      if (quizAnswers[idx] === q.correctIndex) correct += 1;
    });
    const accuracy = qs.length > 0 ? Math.round((correct / qs.length) * 100) : 100;
    const completedObjCount = Object.values(checkedObjectives).filter(Boolean).length;

    if (activeUid) {
      recordVerifiedProgressEvent(activeUid, {
        category: 'vr_lab',
        title: `${activeEnv.name}: ${mission.missionTitle}`,
        subject: activeEnv.category,
        durationSeconds: sessionSeconds,
        correctCount: correct,
        incorrectCount: Math.max(0, qs.length - correct),
        accuracy,
        completedSteps: completedObjCount,
        totalSteps: mission.objectives.length,
        completed: true,
      });
    }
    await awardXp(Math.max(20, Math.round(accuracy * 0.45)), {
      lessonCompleted: true,
      reason: `VR Lab Mission: ${activeEnv.name}`,
    });
  };

  const selectedObj = activeEnv.objects.find((o) => o.id === selectedObjId) || null;

  return (
    <div className="space-y-5 pb-10">
      {/* Header Banner */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Eye className="w-5 h-5 text-[#FFFFFF]" />
            <h1 className="text-xl font-bold text-[#FFFFFF]">AI VR Experience Lab</h1>
            <span className="px-2.5 py-0.5 rounded-md text-[10px] font-mono uppercase bg-[#181818] border border-[#292929] text-[#E4E4E7]">
              {xrSessionActive
                ? 'WebXR Headset Active'
                : xrSupported
                  ? 'WebXR Headset Ready'
                  : 'Interactive 3D Preview (No VR Headset Detected)'}
            </span>
          </div>
          <p className="text-xs text-[#A1A1AA]">
            Explore 10 interactive 3D/VR educational environments with WebXR headset support, optional camera hand-gesture controls, and full mouse/touch/keyboard fallbacks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleEnterWebXR()}
            disabled={!xrSupported}
            className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7] disabled:opacity-40"
          >
            <Eye className="w-4 h-4" />
            {xrSupported ? 'Enter WebXR VR Headset' : 'VR Headset Required for WebXR'}
          </button>
          <button
            type="button"
            onClick={() => setGestureEnabled((v) => !v)}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
              gestureEnabled
                ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                : 'bg-[#181818] text-[#FFFFFF] border-[#292929] hover:border-[#FFFFFF]'
            }`}
          >
            {gestureEnabled ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            {gestureEnabled ? 'Stop Hand Gestures' : 'Enable Camera Hand Gestures'}
          </button>
        </div>
      </div>

      {(xrStatusMsg || gestureError) && (
        <div className="rounded-xl bg-[#181818] border border-[#52525B] px-4 py-3 text-xs text-[#FFFFFF] flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{xrStatusMsg || gestureError}</span>
        </div>
      )}

      {/* 10 VR Environment Selector Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {VR_ENVIRONMENTS.map((env) => {
          const active = env.id === activeEnvId;
          return (
            <button
              key={env.id}
              type="button"
              onClick={() => {
                setActiveEnvId(env.id);
                setSelectedObjId(null);
                setDiscoveredIds({});
                setQuestActive(false);
                setQuestTargetId(null);
                setQuestSolvedIds([]);
                setQuestStreak(0);
                setQuestToast(null);
                setMission(null);
                setMissionSubmitted(false);
                setSessionSeconds(0);
              }}
              className={`p-3 rounded-xl border text-left transition-colors ${
                active
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : 'bg-[#111111] text-[#FFFFFF] border-[#292929] hover:border-[#71717A]'
              }`}
            >
              <p className={`text-[10px] font-mono uppercase ${active ? 'text-[#27272A]' : 'text-[#A1A1AA]'}`}>
                {env.category}
              </p>
              <p className="text-xs font-bold mt-0.5 truncate">{env.name}</p>
            </button>
          );
        })}
      </div>

      {/* Main 3D Viewport + Spatial Inspector & Gesture Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          className={`lg:col-span-8 bg-[#111111] border border-[#292929] overflow-hidden flex flex-col ${
            isFullscreen ? 'fixed inset-0 z-[70] w-screen h-dvh rounded-none border-0' : 'rounded-2xl'
          }`}
        >
          <div className="px-4 py-3 border-b border-[#292929] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#FFFFFF]">{activeEnv.name}</h2>
              <p className="text-[11px] text-[#A1A1AA]">
                {Object.keys(discoveredIds).length}/{activeEnv.objects.length} discovered · {vrXp} VR XP
                {questStreak > 1 ? ` · ${questStreak}x streak` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleStartVrQuest}
                className="px-2.5 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-xs font-semibold text-white inline-flex items-center gap-1"
              >
                <Zap className="w-3.5 h-3.5" />
                {questActive ? 'Restart Quest' : 'Play Quest'}
              </button>
              <button
                type="button"
                onClick={() => setShowLabels((v) => !v)}
                aria-pressed={showLabels}
                className={`px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 ${
                  showLabels
                    ? 'bg-white text-black border-white font-semibold'
                    : 'bg-[#181818] text-[#FFFFFF] border-[#292929]'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                Labels
              </button>
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="px-2.5 py-1.5 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] inline-flex items-center gap-1"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (cameraRef.current && controlsRef.current) {
                    cameraRef.current.position.set(...activeEnv.cameraPos);
                    controlsRef.current.target.set(...activeEnv.targetPos);
                    controlsRef.current.update();
                    if (rootGroupRef.current) rootGroupRef.current.rotation.y = 0;
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#E4E4E7] inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => setIsFullscreen((f) => !f)}
                className="p-1.5 rounded-lg bg-[#181818] border border-[#292929] text-[#FFFFFF]"
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen VR Lab'}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen VR Lab'}
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className={`relative bg-[#000000] overflow-hidden ${isFullscreen ? 'flex-1 min-h-0' : 'h-[400px] sm:h-[460px]'}`}>
            <div ref={mountRef} className="w-full h-full" />

            {/* Clickable 3D-Projected Object Labels */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
              {activeEnv.objects.map((o) => {
                const isSel = selectedObjId === o.id;
                const found = Boolean(discoveredIds[o.id]);
                return (
                  <button
                    key={o.id}
                    type="button"
                    ref={(node) => {
                      labelElsRef.current[o.id] = node;
                    }}
                    onClick={() => handleSelectVrObject(o.id)}
                    style={{ opacity: 0, left: 0, top: 0 }}
                    className={`absolute inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10.5px] font-medium whitespace-nowrap shadow-md transition-colors ${
                      isSel
                        ? 'bg-[#6D28D9] border-[#C4B5FD] text-white'
                        : 'bg-[#0a0a0f]/90 border-white/20 text-white hover:border-[#A78BFA]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        found ? 'bg-emerald-400' : 'bg-sky-400'
                      }`}
                    />
                    {o.name}
                  </button>
                );
              })}
            </div>

            {/* Active VR Quest Banner & XP Toast */}
            {(questActive || questToast) && (
              <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-col items-center gap-1.5">
                {questActive && questTargetId && (
                  <div className="pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-amber-400/50 bg-[#0a0a0f]/92 px-3.5 py-2 text-xs text-white shadow-xl">
                    <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>
                      Find & tap:{' '}
                      <strong className="text-amber-200 font-semibold">
                        {activeEnv.objects.find((o) => o.id === questTargetId)?.name}
                      </strong>{' '}
                      <span className="text-white/60 tabular-nums">
                        ({questSolvedIds.length}/{activeEnv.objects.length})
                      </span>
                    </span>
                    {questStreak > 1 && (
                      <span className="inline-flex items-center gap-0.5 text-rose-300 font-semibold">
                        <Flame className="w-3 h-3" />
                        {questStreak}x
                      </span>
                    )}
                  </div>
                )}
                {questToast && (
                  <div
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-lg ${
                      questToast.kind === 'bonus'
                        ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                        : questToast.kind === 'hit'
                          ? 'border-emerald-400/60 bg-emerald-950/90 text-emerald-200'
                          : 'border-rose-400/60 bg-rose-950/90 text-rose-200'
                    }`}
                  >
                    {questToast.text}
                  </div>
                )}
              </div>
            )}

            {webglError && (
              <div className="absolute inset-0 z-10 p-3">
                <WebGLFallbackView
                  title={`VR Environment: ${activeEnv.name}`}
                  subtitle="Interactive 2D Spatial Overview"
                  reason={webglError}
                  schematic="vr"
                  metrics={[
                    { label: 'Category', value: activeEnv.category },
                    { label: 'Objects', value: String(activeEnv.objects.length) },
                  ]}
                  onRetry={() => setWebglRetryNonce((n) => n + 1)}
                />
              </div>
            )}

            <ViewportFullscreenHud
              isFullscreen={isFullscreen}
              onToggleFullscreen={() => setIsFullscreen((f) => !f)}
              showFullscreenButton={false}
              toolsPositionClass="bottom-3 right-3"
              title="VR Adjustments & Tools"
              showLabels={showLabels}
              onToggleLabels={() => setShowLabels((v) => !v)}
              autoRotate={playing}
              onToggleAutoRotate={() => setPlaying((p) => !p)}
              onResetView={() => {
                if (cameraRef.current && controlsRef.current) {
                  cameraRef.current.position.set(...activeEnv.cameraPos);
                  controlsRef.current.target.set(...activeEnv.targetPos);
                  controlsRef.current.update();
                  if (rootGroupRef.current) rootGroupRef.current.rotation.y = 0;
                }
              }}
            >
              <div className="space-y-1">
                <label htmlFor="vr-room-switch" className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  Switch VR Room
                </label>
                <select
                  id="vr-room-switch"
                  value={activeEnvId}
                  onChange={(e) => {
                    setActiveEnvId(e.target.value);
                    setSelectedObjId(null);
                    setDiscoveredIds({});
                    setQuestActive(false);
                    setQuestTargetId(null);
                    setQuestSolvedIds([]);
                    setQuestStreak(0);
                    setQuestToast(null);
                    setMission(null);
                    setMissionSubmitted(false);
                    setSessionSeconds(0);
                  }}
                  className="w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-white"
                >
                  {VR_ENVIRONMENTS.map((env) => (
                    <option key={env.id} value={env.id}>
                      {env.name} ({env.category})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleStartVrQuest}
                  className="rounded-lg bg-[#7C3AED] px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-[#6D28D9]"
                >
                  {questActive ? 'Restart Quest' : 'Play Quest'}
                </button>
                <button
                  type="button"
                  onClick={() => setGestureEnabled((v) => !v)}
                  className={`rounded-lg border px-2.5 py-2 text-[11px] font-medium ${
                    gestureEnabled
                      ? 'border-white/50 bg-white text-black'
                      : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  {gestureEnabled ? 'Stop Gestures' : 'Hand Gestures'}
                </button>
              </div>
            </ViewportFullscreenHud>
          </div>

          <div className="px-4 py-2.5 border-t border-[#292929] bg-[#111111] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
            <span className="inline-flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5" />
              Controls: Drag to Orbit · Scroll to Zoom · Click Object to Inspect · Arrows/Space/+/−/R
            </span>
            <span className="font-mono">
              Session: {Math.floor(sessionSeconds / 60)}m {sessionSeconds % 60}s
            </span>
          </div>
        </div>

        {/* Right Side Panel: Object Inspector + Hand Gesture Calibration */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl bg-[#111111] border border-[#292929] p-4 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA] flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" />
              Interactive Scene Objects
            </h3>
            {selectedObj ? (
              <div className="rounded-xl bg-[#181818] border border-[#52525B] p-3 space-y-1">
                <p className="text-sm font-bold text-[#FFFFFF]">{selectedObj.name}</p>
                <p className="text-xs text-[#E4E4E7]">{selectedObj.detail}</p>
              </div>
            ) : (
              <p className="text-xs text-[#A1A1AA]">Click any 3D element in the room or pick below to inspect.</p>
            )}
            <div className="space-y-1.5">
              {activeEnv.objects.map((o) => {
                const seen = Boolean(discoveredIds[o.id]);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => handleSelectVrObject(o.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs border transition-colors flex items-center justify-between gap-2 ${
                      selectedObjId === o.id
                        ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-semibold'
                        : 'bg-[#181818] text-[#E4E4E7] border-[#292929] hover:border-[#71717A]'
                    }`}
                  >
                    <span className="truncate">{o.name}</span>
                    {seen && (
                      <CheckCircle2
                        className={`w-3.5 h-3.5 shrink-0 ${
                          selectedObjId === o.id ? 'text-emerald-700' : 'text-emerald-400'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl bg-[#111111] border border-[#292929] p-4 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA] flex items-center gap-1.5">
              <Hand className="w-3.5 h-3.5" />
              Hand-Gesture Tracking & Calibration
            </h3>
            <p className="text-[11px] text-[#A1A1AA]">
              Optional webcam motion tracking maps Open Palm (pause/resume), Left/Right Swipe (rotate), Up/Down (zoom), and Center Pinch (inspect). Camera stays 100% local in your browser.
            </p>
            {gestureEnabled && (
              <div className="space-y-2">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className="w-full h-28 object-cover rounded-xl border border-[#292929] grayscale bg-[#000000]"
                />
                <div className="rounded-lg bg-[#181818] border border-[#292929] px-3 py-1.5 text-[11px] font-mono text-[#FFFFFF]">
                  {detectedGesture}
                </div>
              </div>
            )}
            <div>
              <div className="flex justify-between text-[11px] text-[#E4E4E7] mb-1">
                <span className="inline-flex items-center gap-1">
                  <Sliders className="w-3 h-3" /> Sensitivity
                </span>
                <span className="font-mono">{gestureSensitivity}%</span>
              </div>
              <input
                type="range"
                min={15}
                max={95}
                value={gestureSensitivity}
                onChange={(e) => setGestureSensitivity(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <button
              type="button"
              onClick={() => setCalibratedBaseline((b) => (b === 12 ? 16 : 12))}
              className="w-full py-1.5 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#E4E4E7] hover:border-[#FFFFFF]"
            >
              Calibrate Room Lighting Threshold ({calibratedBaseline}%)
            </button>
          </div>
        </div>
      </div>

      {/* Gamified AI VR Mission Builder & Verified Progress */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#FFFFFF] flex items-center gap-2">
              <Trophy className="w-4 h-4" />
              Gamified VR Educational Mission
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              Generate an interactive spatial challenge for {activeEnv.name} and record verified completion XP.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')}
              className="rounded-lg bg-[#181818] border border-[#292929] px-2.5 py-1.5 text-xs text-[#FFFFFF]"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
            <button
              type="button"
              onClick={() => void handleGenerateMission()}
              disabled={missionLoading}
              className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {missionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {missionLoading ? 'Generating Mission...' : 'Generate AI VR Mission'}
            </button>
          </div>
        </div>

        {missionError && (
          <div className="rounded-xl bg-[#181818] border border-[#52525B] px-3.5 py-2 text-xs text-[#FFFFFF]">
            {missionError}
          </div>
        )}

        {mission && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-[#292929]">
            <div className="space-y-2.5">
              <h4 className="text-sm font-bold text-[#FFFFFF]">{mission.missionTitle}</h4>
              <p className="text-xs text-[#A1A1AA]">{mission.briefing}</p>
              <div className="space-y-2">
                {mission.objectives.map((obj) => (
                  <label
                    key={obj.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#181818] border border-[#292929] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(checkedObjectives[obj.id])}
                      onChange={() =>
                        setCheckedObjectives((prev) => ({ ...prev, [obj.id]: !prev[obj.id] }))
                      }
                      className="mt-0.5"
                    />
                    <div>
                      <p className="text-xs text-[#FFFFFF]">{obj.instruction}</p>
                      {obj.hint && <p className="text-[11px] text-[#71717A] mt-0.5">Hint: {obj.hint}</p>}
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">
                Mission Verification Assessment
              </h4>
              {mission.verificationQuiz.map((q, idx) => (
                <div key={idx} className="rounded-xl bg-[#181818] border border-[#292929] p-3 space-y-2">
                  <p className="text-xs font-semibold text-[#FFFFFF]">
                    {idx + 1}. {q.question}
                  </p>
                  <div className="space-y-1">
                    {q.options.map((opt, oIdx) => (
                      <button
                        key={oIdx}
                        type="button"
                        onClick={() => setQuizAnswers((prev) => ({ ...prev, [idx]: oIdx }))}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs border ${
                          quizAnswers[idx] === oIdx
                            ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-semibold'
                            : 'bg-[#111111] text-[#E4E4E7] border-[#292929]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  {missionSubmitted && (
                    <p className="text-[11px] text-[#A1A1AA] border-t border-[#292929] pt-1.5">
                      {quizAnswers[idx] === q.correctIndex ? 'Correct — ' : 'Review — '}
                      {q.explanation}
                    </p>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => void handleCompleteMission()}
                disabled={missionSubmitted}
                className="w-full py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[#E4E4E7] disabled:opacity-40"
              >
                <CheckCircle2 className="w-4 h-4" />
                {missionSubmitted ? 'Mission Recorded to Verified Progress' : 'Complete Mission & Record Progress'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default VRExperienceLabView;
