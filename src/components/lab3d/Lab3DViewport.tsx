import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  Footprints,
  Hand,
  Maximize2,
  Minimize2,
  Moon,
  MousePointerClick,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  StepForward,
  Sun,
  Table2,
  Tag,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { buildLab3DScene, type BuiltLabScene, type SceneInspectionInfo } from './lab3dSceneBuilders';
import {
  buildLabFacilityEnv,
  type BuiltFacilityEnv,
  type LabLightingMode,
} from './labFacilityEnv';
import { labAmbientAudio } from '../../lib/labAmbientAudio';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { ViewportFullscreenHud } from './ViewportFullscreenHud';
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

type ToolMode = 'inspect' | 'move' | 'rotate';
type CameraMode = 'orbit' | 'walk';
type QualityMode = 'auto' | 'high' | 'eco';

interface ProjectedLabel {
  id: string;
  label: string;
  role: string;
  x: number;
  y: number;
  visible: boolean;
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

// Reusable module-scope math helpers (zero per-frame GC allocations)
const _projVec = new THREE.Vector3();
const _moveForward = new THREE.Vector3();
const _moveRight = new THREE.Vector3();
const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.44);
const _dragHit = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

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
    const outerRef = useRef<HTMLDivElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const paramsRef = useRef(params);
    const arduinoRef = useRef(arduinoState);
    const playingRef = useRef(playing);
    const speedRef = useRef(speed);
    const simTimeRef = useRef(0);

    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const facilityRef = useRef<BuiltFacilityEnv | null>(null);
    const customGltfGroupRef = useRef<THREE.Group | null>(null);

    const lightingRef = useRef<LabLightingMode>('day');
    const toolModeRef = useRef<ToolMode>('inspect');
    const cameraModeRef = useRef<CameraMode>('orbit');
    const showLabelsRef = useRef(true);
    const walkKeysRef = useRef({ w: false, s: false, a: false, d: false });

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

    // Upgraded facility controls
    const [lightingMode, setLightingMode] = useState<LabLightingMode>('day');
    const [toolMode, setToolMode] = useState<ToolMode>('inspect');
    const [cameraMode, setCameraMode] = useState<CameraMode>('orbit');
    const [qualityMode, setQualityMode] = useState<QualityMode>('auto');
    const [showLabels, setShowLabels] = useState(true);
    const [soundOn, setSoundOn] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [projectedLabels, setProjectedLabels] = useState<ProjectedLabel[]>([]);
    const [gltfNotice, setGltfNotice] = useState<string | null>(null);

    paramsRef.current = params;
    arduinoRef.current = arduinoState;
    playingRef.current = playing;
    speedRef.current = speed;
    lightingRef.current = lightingMode;
    toolModeRef.current = toolMode;
    cameraModeRef.current = cameraMode;
    showLabelsRef.current = showLabels;

    const applyCameraPreset = (preset: CameraPresetId) => {
      setActivePreset(preset);
      setCameraMode('orbit');
      const base = recommendedCamRef.current;
      const dist =
        Math.hypot(
          base.pos[0] - base.target[0],
          base.pos[1] - base.target[1],
          base.pos[2] - base.target[2],
        ) || 8;
      const [tx, ty, tz] = base.target;
      let nextPos: [number, number, number] = base.pos;
      if (preset === 'front') nextPos = [tx, ty + dist * 0.16, tz + dist];
      else if (preset === 'top') nextPos = [tx, ty + dist * 1.12, tz + 0.01];
      else if (preset === 'side') nextPos = [tx + dist, ty + dist * 0.18, tz];
      else if (preset === 'closeup') {
        nextPos = [
          tx + (base.pos[0] - tx) * 0.56,
          ty + (base.pos[1] - ty) * 0.56,
          tz + (base.pos[2] - tz) * 0.56,
        ];
      }
      camAnimRef.current.targetPos.set(...nextPos);
      camAnimRef.current.targetLook.set(tx, ty, tz);
      camAnimRef.current.active = true;
    };

    const toggleCameraMode = () => {
      const next: CameraMode = cameraMode === 'orbit' ? 'walk' : 'orbit';
      setCameraMode(next);
      if (next === 'walk' && cameraRef.current && controlsRef.current) {
        camAnimRef.current.targetPos.set(0, 2.3, 6.2);
        camAnimRef.current.targetLook.set(0, 2.0, 0);
        camAnimRef.current.active = true;
      } else {
        applyCameraPreset('isometric');
      }
    };

    const toggleSound = () => {
      if (soundOn) {
        labAmbientAudio.stopAmbience();
        setSoundOn(false);
      } else {
        const ok = labAmbientAudio.startAmbience();
        setSoundOn(ok);
      }
    };

    const toggleFullscreen = async () => {
      const el = outerRef.current;
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          setIsFullscreen(false);
        }
        return;
      }
      if (el?.requestFullscreen) {
        try {
          await el.requestFullscreen();
          return;
        } catch {
          // Fallback to edge-to-edge CSS fullscreen inside iframes / mobile browsers
        }
      }
      setIsFullscreen((v) => !v);
    };

    useEffect(() => {
      const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
      document.addEventListener('fullscreenchange', onFs);
      return () => {
        document.removeEventListener('fullscreenchange', onFs);
        labAmbientAudio.stopAmbience();
      };
    }, []);

    // Live apply lighting mode without tearing down WebGL context
    useEffect(() => {
      if (facilityRef.current && sceneRef.current) {
        facilityRef.current.applyLightingMode(lightingMode, sceneRef.current);
      }
    }, [lightingMode]);

    // Live apply quality/LOD pixel ratio & shadows without recreating scene
    useEffect(() => {
      const renderer = rendererRef.current;
      if (!renderer) return;
      if (qualityMode === 'eco') {
        renderer.setPixelRatio(1);
        renderer.shadowMap.enabled = false;
      } else if (qualityMode === 'high') {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.shadowMap.enabled = true;
      } else {
        const isSmall = window.innerWidth < 768;
        renderer.setPixelRatio(isSmall ? 1.25 : Math.min(window.devicePixelRatio || 1, 2));
        renderer.shadowMap.enabled = !isSmall;
      }
    }, [qualityMode]);

    // Keyboard WASD + Arrow support for First-Person Walk mode
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        const k = e.key.toLowerCase();
        if (k === 'w' || e.key === 'ArrowUp') walkKeysRef.current.w = true;
        if (k === 's' || e.key === 'ArrowDown') walkKeysRef.current.s = true;
        if (k === 'a' || e.key === 'ArrowLeft') walkKeysRef.current.a = true;
        if (k === 'd' || e.key === 'ArrowRight') walkKeysRef.current.d = true;
        if (k === 'h') setDockCollapsed((v) => !v);
      };
      const onKeyUp = (e: KeyboardEvent) => {
        const k = e.key.toLowerCase();
        if (k === 'w' || e.key === 'ArrowUp') walkKeysRef.current.w = false;
        if (k === 's' || e.key === 'ArrowDown') walkKeysRef.current.s = false;
        if (k === 'a' || e.key === 'ArrowLeft') walkKeysRef.current.a = false;
        if (k === 'd' || e.key === 'ArrowRight') walkKeysRef.current.d = false;
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      };
    }, []);

    // Client-side GLTF/GLB model import into the active 3D Lab
    const handleGltfFile = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || !customGltfGroupRef.current || !facilityRef.current) return;
      if (!/\.(glb|gltf)$/i.test(file.name)) {
        setGltfNotice('Select a .glb or .gltf 3D model file.');
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        setGltfNotice('Model exceeds 20 MB mobile safety limit.');
        return;
      }
      const url = URL.createObjectURL(file);
      const loader = new GLTFLoader();
      setGltfNotice(`Loading ${file.name}...`);
      loader.load(
        url,
        (gltf) => {
          URL.revokeObjectURL(url);
          const root = gltf.scene;
          // Auto-normalize scale & ground flush on the right lab bench
          const box = new THREE.Box3().setFromObject(root);
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          const s = 1.6 / maxDim;
          root.scale.setScalar(s);
          const scaledBox = new THREE.Box3().setFromObject(root);
          root.position.set(6.8, 1.44 - scaledBox.min.y, -7.7);
          root.userData.draggable = true;
          root.userData.inspect = {
            id: `custom_gltf_${Date.now()}`,
            name: file.name,
            role: 'Imported GLTF/GLB Model',
            description: 'Custom 3D model imported locally in your browser (not uploaded to any server). Switch to Move or Rotate to position it.',
          } as SceneInspectionInfo;

          const holder = customGltfGroupRef.current;
          if (holder) {
            holder.clear();
            holder.add(root);
            facilityRef.current?.draggableProps.push(root);
            facilityRef.current?.clickables.push(root);
          }
          setGltfNotice(`Loaded ${file.name} on the right workstation.`);
          window.setTimeout(() => setGltfNotice(null), 4000);
        },
        undefined,
        () => {
          URL.revokeObjectURL(url);
          setGltfNotice(`Could not parse ${file.name}. Ensure valid binary .glb or embedded .gltf.`);
          window.setTimeout(() => setGltfNotice(null), 4000);
        },
      );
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
      sceneRef.current = scene;

      const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 140);
      cameraRef.current = camera;

      renderer.setSize(width, height);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      rendererRef.current = renderer;

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // Studio PBR reflections via RoomEnvironment on EVERY device
      const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());
      const maxAniso = isSoftwareGl ? 1 : renderer.capabilities.getMaxAnisotropy();

      // Build realistic modern science research facility environment
      const facility = buildLabFacilityEnv(sceneFamily, maxAniso, isSoftwareGl);
      facilityRef.current = facility;
      scene.add(facility.lights.hemi, facility.lights.key, facility.lights.fill, facility.lights.accent);
      scene.add(facility.root);
      facility.applyLightingMode(lightingRef.current, scene);

      const customHolder = new THREE.Group();
      customHolder.name = 'custom_gltf_models';
      customGltfGroupRef.current = customHolder;
      scene.add(customHolder);

      // Subtle grounded scientific bench grid centered beneath apparatus
      const grid = new THREE.GridHelper(16, 16, 0x334155, 0x1e293b);
      grid.position.y = -0.02;
      scene.add(grid);

      // Build active scientific 3D experiment apparatus
      const built: BuiltLabScene = buildLab3DScene(sceneFamily, paramsRef.current, isSoftwareGl);
      scene.add(built.root);
      recommendedCamRef.current = built.recommendedCamera;

      camera.position.set(...built.recommendedCamera.pos);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.maxDistance = 30;
      controls.minDistance = 1.6;
      controls.maxPolarAngle = Math.PI * 0.495;
      controls.target.set(...built.recommendedCamera.target);
      controls.update();
      controlsRef.current = controls;

      const onControlStart = () => {
        camAnimRef.current.active = false;
      };
      controls.addEventListener('start', onControlStart);

      // Raycasting + Drag/Move/Rotate Equipment Interaction
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downPos = { x: 0, y: 0 };
      let activeDragProp: THREE.Object3D | null = null;
      let dragStartX = 0;
      let dragStartRotY = 0;
      let dragOffsetX = 0;
      let dragOffsetZ = 0;

      const getAllClickables = () => [...built.clickables, ...facility.clickables];
      const findDraggableAncestor = (obj: THREE.Object3D | null): THREE.Object3D | null => {
        let cur = obj;
        while (cur) {
          if (cur.userData?.draggable) return cur;
          cur = cur.parent;
        }
        return null;
      };

      const setPointerNdc = (e: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      };

      const onPointerDown = (e: PointerEvent) => {
        downPos = { x: e.clientX, y: e.clientY };
        if (toolModeRef.current === 'move' || toolModeRef.current === 'rotate') {
          setPointerNdc(e);
          raycaster.setFromCamera(pointer, camera);
          const hits = raycaster.intersectObjects(facility.draggableProps, true);
          if (hits.length > 0) {
            const prop = findDraggableAncestor(hits[0].object);
            if (prop) {
              activeDragProp = prop;
              controls.enabled = false;
              dragStartX = e.clientX;
              dragStartRotY = prop.rotation.y;
              _dragPlane.constant = -prop.position.y;
              if (raycaster.ray.intersectPlane(_dragPlane, _dragHit)) {
                dragOffsetX = prop.position.x - _dragHit.x;
                dragOffsetZ = prop.position.z - _dragHit.z;
              }
            }
          }
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (!activeDragProp) return;
        if (toolModeRef.current === 'move') {
          setPointerNdc(e);
          raycaster.setFromCamera(pointer, camera);
          if (raycaster.ray.intersectPlane(_dragPlane, _dragHit)) {
            activeDragProp.position.x = THREE.MathUtils.clamp(_dragHit.x + dragOffsetX, -10.5, 10.5);
            activeDragProp.position.z = THREE.MathUtils.clamp(_dragHit.z + dragOffsetZ, -9.5, 7.5);
          }
        } else if (toolModeRef.current === 'rotate') {
          activeDragProp.rotation.y = dragStartRotY + (e.clientX - dragStartX) * 0.015;
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (activeDragProp) {
          labAmbientAudio.playInteractionChime('drop');
          activeDragProp = null;
          controls.enabled = true;
          return;
        }
        if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
        setPointerNdc(e);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(getAllClickables(), true);
        if (hits.length > 0) {
          let cur: THREE.Object3D | null = hits[0].object;
          while (cur) {
            // Check interactive doors & drawers first
            const interId = cur.userData?.interactiveId as string | undefined;
            if (interId) {
              const target = facility.interactives.find((i) => i.id === interId);
              if (target) {
                target.isOpen = !target.isOpen;
                if (target.kind === 'door') {
                  target.targetRotY = target.isOpen ? Math.PI * 0.48 : 0;
                  labAmbientAudio.playInteractionChime('door');
                } else if (target.kind === 'drawer') {
                  target.targetZ = (target.baseZ ?? 0) + (target.isOpen ? 0.56 : 0);
                  labAmbientAudio.playInteractionChime('drawer');
                }
              }
            }
            if (cur.userData?.inspect) {
              const info = cur.userData.inspect as SceneInspectionInfo;
              setSelectedPart(info);
              onInspectPart?.(info);
              if (!interId) labAmbientAudio.playInteractionChime('inspect');
              return;
            }
            cur = cur.parent;
          }
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);

      const detachCtxListeners = attachWebGLContextListeners(
        renderer.domElement,
        () => setWebglLost(true),
        () => setWebglLost(false),
      );

      const ro = new ResizeObserver(() => {
        if (!container) return;
        const w = Math.max(240, container.clientWidth);
        const h = Math.max(240, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      });
      ro.observe(container);

      let disposed = false;
      let rafId = 0;
      let timeoutId = 0;
      let lastNow = performance.now();
      let lastReportMs = 0;
      let lastLabelMs = 0;

      const afterDraw = (fn: () => void) => {
        if (isSoftwareGl) {
          const gl = renderer.getContext() as WebGL2RenderingContext;
          const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
          gl.flush();
          const poll = () => {
            if (disposed) return;
            const state = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
            if (sync && state === gl.UNSIGNALED) {
              timeoutId = window.setTimeout(poll, 6);
            } else {
              if (sync && gl.deleteSync) gl.deleteSync(sync);
              timeoutId = window.setTimeout(fn, 80);
            }
          };
          timeoutId = window.setTimeout(poll, 6);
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

        // First-Person / WASD Walk movement
        if (cameraModeRef.current === 'walk') {
          const keys = walkKeysRef.current;
          if (keys.w || keys.s || keys.a || keys.d) {
            camAnimRef.current.active = false;
            camera.getWorldDirection(_moveForward);
            _moveForward.y = 0;
            if (_moveForward.lengthSq() > 0.0001) _moveForward.normalize();
            _moveRight.crossVectors(_moveForward, _upAxis).normalize();
            const moveSpeed = 5.2 * dt;
            if (keys.w) {
              camera.position.addScaledVector(_moveForward, moveSpeed);
              controls.target.addScaledVector(_moveForward, moveSpeed);
            }
            if (keys.s) {
              camera.position.addScaledVector(_moveForward, -moveSpeed);
              controls.target.addScaledVector(_moveForward, -moveSpeed);
            }
            if (keys.d) {
              camera.position.addScaledVector(_moveRight, moveSpeed);
              controls.target.addScaledVector(_moveRight, moveSpeed);
            }
            if (keys.a) {
              camera.position.addScaledVector(_moveRight, -moveSpeed);
              controls.target.addScaledVector(_moveRight, -moveSpeed);
            }
            camera.position.x = THREE.MathUtils.clamp(camera.position.x, -10.8, 10.8);
            camera.position.z = THREE.MathUtils.clamp(camera.position.z, -9.8, 9.8);
          }
        }

        // Smooth exponentially damped camera transitions
        if (camAnimRef.current.active) {
          const lambda = 7.5;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, camAnimRef.current.targetPos.x, lambda, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, camAnimRef.current.targetPos.y, lambda, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, camAnimRef.current.targetPos.z, lambda, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, camAnimRef.current.targetLook.x, lambda, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, camAnimRef.current.targetLook.y, lambda, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, camAnimRef.current.targetLook.z, lambda, dt);
          if (
            camera.position.distanceTo(camAnimRef.current.targetPos) < 0.04 &&
            controls.target.distanceTo(camAnimRef.current.targetLook) < 0.04
          ) {
            camAnimRef.current.active = false;
          }
        }

        facility.update(simTimeRef.current + now * 0.001, dt, lightingRef.current);
        built.update(simTimeRef.current, dt, paramsRef.current, arduinoRef.current);
        controls.update();
        renderer.render(scene, camera);

        // Throttled 3D-to-2D projection for floating 3D model part labels + facility anchors
        if (showLabelsRef.current && now - lastLabelMs > 100) {
          lastLabelMs = now;
          const cw = container.clientWidth;
          const ch = container.clientHeight;
          const nextLabels: ProjectedLabel[] = [];
          const seenIds = new Set<string>();

          for (const meshObj of built.clickables) {
            if (nextLabels.length >= 10) break;
            const info = meshObj.userData?.inspect as SceneInspectionInfo | undefined;
            if (!info || !info.name || seenIds.has(info.id)) continue;
            seenIds.add(info.id);
            meshObj.getWorldPosition(_projVec);
            _projVec.y += 0.35;
            _projVec.project(camera);
            const inView = _projVec.z >= -1 && _projVec.z <= 1;
            nextLabels.push({
              id: `part_${info.id}`,
              label: info.name,
              role: info.role || 'Part',
              x: (_projVec.x * 0.5 + 0.5) * cw,
              y: (-_projVec.y * 0.5 + 0.5) * ch,
              visible: inView,
            });
          }

          if (nextLabels.length === 0 && facility.labels.length > 0) {
            for (const item of facility.labels) {
              item.anchor.getWorldPosition(_projVec);
              _projVec.y += 1.4;
              _projVec.project(camera);
              const inView = _projVec.z >= -1 && _projVec.z <= 1;
              nextLabels.push({
                id: item.id,
                label: item.label,
                role: item.role,
                x: (_projVec.x * 0.5 + 0.5) * cw,
                y: (-_projVec.y * 0.5 + 0.5) * ch,
                visible: inView,
              });
            }
          }
          setProjectedLabels(nextLabels);
        }

        afterDraw(tick);
      };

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
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        detachCtxListeners();
        facility.dispose();
        built.dispose();
        env.dispose();
        disposeSafeWebGLRenderer(renderer, container);
        rendererRef.current = null;
        sceneRef.current = null;
        cameraRef.current = null;
        controlsRef.current = null;
        facilityRef.current = null;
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

    const setWalkBtn = (dir: 'w' | 's' | 'a' | 'd', active: boolean) => {
      walkKeysRef.current[dir] = active;
    };

    return (
      <div
        ref={outerRef}
        className={`w-full ${
          isFullscreen
            ? 'fixed inset-0 z-[70] w-screen h-dvh rounded-none border-0'
            : 'relative h-[400px] sm:h-[480px] lg:h-[540px] rounded-2xl border border-[var(--border)]'
        } overflow-hidden bg-[#000000] select-none`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf"
          className="hidden"
          onChange={handleGltfFile}
        />

        {accessibleTableMode ? (
          <div className="w-full h-full overflow-y-auto p-5 bg-[var(--bg-surface)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-mono uppercase text-[var(--accent)]">
                  Accessible Scientific Data View
                </p>
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {experimentTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAccessibleTableMode(false)}
                className="px-3 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium inline-flex items-center gap-1.5"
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
                    {m.value}{' '}
                    <span className="text-xs text-[var(--text-secondary)]">{m.unit || ''}</span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div
              ref={containerRef}
              className={`w-full h-full ${
                toolMode === 'move'
                  ? 'cursor-move'
                  : toolMode === 'rotate'
                    ? 'cursor-ew-resize'
                    : 'cursor-grab active:cursor-grabbing'
              }`}
            />

            {/* Floating 3D Model Part Labels (projected cleanly, click-through) */}
            {showLabels &&
              projectedLabels.map(
                (lbl) =>
                  lbl.visible && (
                    <div
                      key={lbl.id}
                      style={{ left: `${lbl.x}px`, top: `${lbl.y}px` }}
                      className="pointer-events-none absolute -translate-x-1/2 -translate-y-full z-10 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0a0a0f]/90 border border-white/15 text-[10px] font-medium text-[#FFFFFF] whitespace-nowrap shadow-lg"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shadow-[0_0_6px_#38bdf8] shrink-0" />
                      {lbl.label}
                    </div>
                  ),
              )}

            {webglLost && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#000000] z-20 p-6 text-center">
                <div className="space-y-3 max-w-sm">
                  <p className="text-sm font-semibold text-[#FFFFFF]">3D WebGL Context Paused</p>
                  <p className="text-xs text-[#BDBDBD]">
                    Your browser temporarily reclaimed the 3D GPU context. Switch to Eco Data View or retry initializing the laboratory.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAccessibleTableMode(true)}
                      className="px-3.5 py-2 rounded-xl bg-[#087BFF] hover:bg-[#0056CC] text-[#FFFFFF] text-xs font-medium"
                    >
                      Open Data View
                    </button>
                    <button
                      type="button"
                      onClick={() => setWebglRetryNonce((n) => n + 1)}
                      className="px-3.5 py-2 rounded-xl border border-[#303030] bg-[#171717] text-[#FFFFFF] text-xs font-medium"
                    >
                      Retry 3D View
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Minimal Top-Left Scene Mode Badge */}
            <div className="absolute top-3 left-3 z-10 flex items-center gap-2 pointer-events-auto max-w-[60%]">
              <div className="px-2.5 py-1 rounded-lg bg-[#101010]/90 border border-[#303030] text-[11px] text-[#FFFFFF] font-medium truncate">
                {cameraMode === 'walk'
                  ? 'First-Person Walk · WASD / Touch Pad'
                  : toolMode === 'move'
                    ? 'Move Mode · Drag bench equipment'
                    : toolMode === 'rotate'
                      ? 'Rotate Mode · Drag equipment sideways'
                      : 'Orbit · Click equipment, door or drawer'}
              </div>
            </div>

            {/* Top-Right Compact Utility Controls */}
            <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={() => setLightingMode((m) => (m === 'day' ? 'night' : 'day'))}
                title={lightingMode === 'day' ? 'Switch to Night Lighting' : 'Switch to Day Lighting'}
                className="p-1.5 rounded-lg bg-[#101010]/90 hover:bg-[#171717] border border-[#303030] text-[#FFFFFF]"
              >
                {lightingMode === 'day' ? (
                  <Sun className="w-3.5 h-3.5 text-[#60A5FA]" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-[#087BFF]" />
                )}
              </button>
              <button
                type="button"
                onClick={toggleSound}
                title={soundOn ? 'Mute Lab Ambience' : 'Enable Lab Ambience'}
                className="p-1.5 rounded-lg bg-[#101010]/90 hover:bg-[#171717] border border-[#303030] text-[#FFFFFF]"
              >
                {soundOn ? (
                  <Volume2 className="w-3.5 h-3.5 text-[#087BFF]" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-[#BDBDBD]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowLabels((v) => !v)}
                title="Toggle Equipment Labels"
                className={`p-1.5 rounded-lg border ${
                  showLabels
                    ? 'bg-[#087BFF]/20 border-[#087BFF] text-[#60A5FA]'
                    : 'bg-[#101010]/90 border-[#303030] text-[#FFFFFF] hover:bg-[#171717]'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Import Local GLTF / GLB Model"
                className="p-1.5 rounded-lg bg-[#101010]/90 hover:bg-[#171717] border border-[#303030] text-[#FFFFFF]"
              >
                <Upload className="w-3.5 h-3.5 text-[#60A5FA]" />
              </button>
              <button
                type="button"
                onClick={handleCaptureClick}
                title="Capture 3D Lab Screenshot"
                className="px-2.5 py-1.5 rounded-lg bg-[#101010]/90 hover:bg-[#171717] border border-[#303030] text-[#FFFFFF] text-xs inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span className="hidden sm:inline">Shot</span>
              </button>
              <button
                type="button"
                onClick={() => setAccessibleTableMode(true)}
                title="Accessible Non-3D Data Summary"
                className="p-1.5 rounded-lg bg-[#101010]/90 hover:bg-[#171717] border border-[#303030] text-[#FFFFFF]"
              >
                <Table2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                className="p-1.5 rounded-lg bg-[#101010]/90 hover:bg-[#171717] border border-[#303030] text-[#FFFFFF]"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {gltfNotice && (
              <div className="absolute top-14 right-3 z-20 px-3 py-1.5 rounded-lg bg-[#101010]/95 border border-[#087BFF]/60 text-[11px] text-[#FFFFFF]">
                {gltfNotice}
              </div>
            )}

            {/* Raycasted Part Inspection Callout */}
            {selectedPart && (
              <div className="absolute top-14 left-3 z-10 max-w-xs p-3 rounded-xl bg-[#101010]/95 border border-[#087BFF]/60 shadow-xl pointer-events-auto">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-mono uppercase text-[#60A5FA]">
                      {selectedPart.role}
                    </p>
                    <p className="text-xs font-semibold text-[#FFFFFF] mt-0.5">
                      {selectedPart.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPart(null);
                      onInspectPart?.(null);
                    }}
                    className="p-0.5 text-[#BDBDBD] hover:text-[#FFFFFF]"
                    aria-label="Close inspection card"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-[#BDBDBD] mt-1.5 leading-relaxed">
                  {selectedPart.description}
                </p>
              </div>
            )}

            {/* Mobile/Tablet Touch D-Pad (shown in Walk mode) */}
            {cameraMode === 'walk' && (
              <div className="absolute bottom-20 left-3 z-10 grid grid-cols-3 gap-1 pointer-events-auto">
                <div />
                <button
                  type="button"
                  onPointerDown={() => setWalkBtn('w', true)}
                  onPointerUp={() => setWalkBtn('w', false)}
                  onPointerLeave={() => setWalkBtn('w', false)}
                  className="w-9 h-9 rounded-lg bg-[#101010]/90 border border-[#303030] text-[#FFFFFF] text-xs font-mono"
                >
                  W
                </button>
                <div />
                <button
                  type="button"
                  onPointerDown={() => setWalkBtn('a', true)}
                  onPointerUp={() => setWalkBtn('a', false)}
                  onPointerLeave={() => setWalkBtn('a', false)}
                  className="w-9 h-9 rounded-lg bg-[#101010]/90 border border-[#303030] text-[#FFFFFF] text-xs font-mono"
                >
                  A
                </button>
                <button
                  type="button"
                  onPointerDown={() => setWalkBtn('s', true)}
                  onPointerUp={() => setWalkBtn('s', false)}
                  onPointerLeave={() => setWalkBtn('s', false)}
                  className="w-9 h-9 rounded-lg bg-[#101010]/90 border border-[#303030] text-[#FFFFFF] text-xs font-mono"
                >
                  S
                </button>
                <button
                  type="button"
                  onPointerDown={() => setWalkBtn('d', true)}
                  onPointerUp={() => setWalkBtn('d', false)}
                  onPointerLeave={() => setWalkBtn('d', false)}
                  className="w-9 h-9 rounded-lg bg-[#101010]/90 border border-[#303030] text-[#FFFFFF] text-xs font-mono"
                >
                  D
                </button>
              </div>
            )}

            {/* Collapsible Unified Bottom Control Dock */}
            <div className="absolute bottom-3 left-3 right-24 sm:right-3 z-10 flex flex-col items-start sm:items-center pointer-events-none">
              <div className="pointer-events-auto rounded-xl bg-[#101010]/92 border border-[#303030] px-2.5 py-2 shadow-xl max-w-full">
                <div className="flex items-center gap-1.5 flex-wrap justify-center">
                  <button
                    type="button"
                    onClick={onTogglePlay}
                    className="min-h-[30px] px-3 rounded-lg bg-[#087BFF] hover:bg-[#0056CC] text-[#FFFFFF] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {playing ? 'Pause' : 'Play'}
                  </button>
                  <button
                    type="button"
                    onClick={handleLocalStep}
                    title="Step Forward"
                    className="min-h-[30px] px-2 rounded-lg bg-[#171717] hover:bg-[#303030] text-[#FFFFFF] text-xs inline-flex items-center gap-1"
                  >
                    <StepForward className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleLocalReset}
                    title="Reset Simulation & Camera"
                    className="min-h-[30px] px-2 rounded-lg bg-[#171717] hover:bg-[#303030] text-[#FFFFFF] text-xs inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>

                  {!dockCollapsed && (
                    <>
                      <div className="h-4 w-px bg-[#303030] mx-0.5 hidden sm:block" />
                      {/* Interaction Tool Switcher */}
                      {(
                        [
                          { id: 'inspect' as const, label: 'Inspect', icon: MousePointerClick },
                          { id: 'move' as const, label: 'Move', icon: Hand },
                          { id: 'rotate' as const, label: 'Rotate', icon: RotateCw },
                        ]
                      ).map((t) => {
                        const Icon = t.icon;
                        const active = toolMode === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setToolMode(t.id)}
                            title={`${t.label} bench equipment`}
                            className={`px-2 py-1 rounded-md text-[11px] inline-flex items-center gap-1 ${
                              active
                                ? 'bg-[#087BFF]/20 text-[#60A5FA] border border-[#087BFF]/70 font-medium'
                                : 'bg-[#171717] text-[#BDBDBD] border border-transparent hover:text-[#FFFFFF]'
                            }`}
                          >
                            <Icon className="w-3 h-3" />
                            <span className="hidden sm:inline">{t.label}</span>
                          </button>
                        );
                      })}

                      {/* Orbit / First-Person Walk */}
                      <button
                        type="button"
                        onClick={toggleCameraMode}
                        className={`px-2 py-1 rounded-md text-[11px] inline-flex items-center gap-1 ${
                          cameraMode === 'walk'
                            ? 'bg-[#087BFF] text-[#FFFFFF] border border-[#087BFF] font-medium'
                            : 'bg-[#171717] text-[#BDBDBD] border border-transparent hover:text-[#FFFFFF]'
                        }`}
                      >
                        <Footprints className="w-3 h-3" />
                        <span className="hidden sm:inline">
                          {cameraMode === 'walk' ? 'Walk ON' : '1st Person'}
                        </span>
                      </button>

                      <div className="h-4 w-px bg-[#303030] mx-0.5 hidden md:block" />
                      {/* Speed */}
                      <div className="hidden sm:flex items-center gap-1">
                        {[0.5, 1, 2].map((sp) => (
                          <button
                            key={sp}
                            type="button"
                            onClick={() => onSpeedChange(sp)}
                            className={`px-1.5 py-1 rounded-md text-[11px] font-mono ${
                              speed === sp
                                ? 'bg-[#087BFF] text-[#FFFFFF] font-semibold'
                                : 'bg-[#171717] text-[#BDBDBD] hover:text-[#FFFFFF]'
                            }`}
                          >
                            {sp}×
                          </button>
                        ))}
                      </div>

                      {/* Camera Presets */}
                      <div className="hidden lg:flex items-center gap-1">
                        {CAMERA_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => applyCameraPreset(preset.id)}
                            className={`px-2 py-1 rounded-md text-[11px] ${
                              activePreset === preset.id && cameraMode === 'orbit'
                                ? 'bg-[#087BFF]/20 text-[#60A5FA] border border-[#087BFF]/70 font-medium'
                                : 'bg-[#171717] text-[#BDBDBD] border border-transparent hover:text-[#FFFFFF]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      {/* Quality / LOD Toggle for Android performance */}
                      <select
                        value={qualityMode}
                        onChange={(e) => setQualityMode(e.target.value as QualityMode)}
                        aria-label="Rendering quality"
                        className="px-1.5 py-1 rounded-md bg-[#171717] border border-[#303030] text-[10px] font-mono text-[#BDBDBD] focus:outline-none"
                      >
                        <option value="auto">LOD: Auto</option>
                        <option value="high">LOD: High</option>
                        <option value="eco">LOD: Android Eco</option>
                      </select>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setDockCollapsed((v) => !v)}
                    aria-label="Toggle dock details"
                    className="p-1.5 rounded-lg bg-[#171717] text-[#BDBDBD] hover:text-[#FFFFFF]"
                  >
                    {dockCollapsed ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <ViewportFullscreenHud
              isFullscreen={isFullscreen}
              onToggleFullscreen={() => void toggleFullscreen()}
              showFullscreenButton={false}
              toolsPositionClass="bottom-3 right-3"
              title="Lab Adjustments & Tools"
              showLabels={showLabels}
              onToggleLabels={() => setShowLabels((v) => !v)}
              autoRotate={playing}
              onToggleAutoRotate={onTogglePlay}
              onResetView={handleLocalReset}
            >
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setLightingMode((m) => (m === 'day' ? 'night' : 'day'))}
                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
                >
                  Light: {lightingMode === 'day' ? 'Day' : 'Night'}
                </button>
                <button
                  type="button"
                  onClick={toggleCameraMode}
                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
                >
                  {cameraMode === 'walk' ? 'Orbit Mode' : 'Walk Mode'}
                </button>
              </div>
              <div className="space-y-1">
                <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">Tool &amp; Speed</p>
                <div className="grid grid-cols-3 gap-1">
                  {(['inspect', 'move', 'rotate'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setToolMode(t)}
                      className={`rounded-lg border py-1.5 text-[10px] font-medium capitalize ${
                        toolMode === t
                          ? 'border-white/50 bg-white text-black'
                          : 'border-white/15 bg-white/5 text-zinc-200'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1 pt-1">
                  {[0.5, 1, 2].map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => onSpeedChange(sp)}
                      className={`rounded-lg border py-1 text-[10px] font-mono ${
                        speed === sp
                          ? 'border-violet-400/60 bg-violet-600/30 text-white'
                          : 'border-white/15 bg-white/5 text-zinc-200'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">Camera Views</p>
                <div className="grid grid-cols-3 gap-1">
                  {CAMERA_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyCameraPreset(preset.id)}
                      className={`rounded-lg border py-1 text-[10px] ${
                        activePreset === preset.id && cameraMode === 'orbit'
                          ? 'border-white/50 bg-white text-black font-semibold'
                          : 'border-white/15 bg-white/5 text-zinc-200'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
              <select
                value={qualityMode}
                onChange={(e) => setQualityMode(e.target.value as QualityMode)}
                aria-label="Rendering quality"
                className="w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-white"
              >
                <option value="auto">LOD: Auto</option>
                <option value="high">LOD: High</option>
                <option value="eco">LOD: Android Eco</option>
              </select>
            </ViewportFullscreenHud>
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
            <span className="w-2.5 h-0.5 inline-block bg-[#087BFF]" />
            {series.yLabel}
          </span>
          {hasY2 && series.y2Label && (
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-0.5 inline-block bg-[#60A5FA]" />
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
              <line
                x1={padL}
                x2={w - padR}
                y1={yPx}
                y2={yPx}
                stroke="var(--border-hairline)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 5}
                y={yPx + 3}
                textAnchor="end"
                fontSize="9"
                fill="var(--text-muted)"
                fontFamily="monospace"
              >
                {val.toFixed(1)}
              </text>
            </g>
          );
        })}
        <line x1={padL} x2={w - padR} y1={h - padB} y2={h - padB} stroke="var(--border-strong)" />
        <line x1={padL} x2={padL} y1={padT} y2={h - padB} stroke="var(--border-strong)" />
        {path2 && (
          <path
            d={path2}
            fill="none"
            stroke="#60A5FA"
            strokeWidth="1.8"
            strokeDasharray="4 3"
          />
        )}
        <path
          d={path1}
          fill="none"
          stroke="#087BFF"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x={(padL + w - padR) / 2}
          y={h - 4}
          textAnchor="middle"
          fontSize="9.5"
          fill="var(--text-muted)"
          fontFamily="monospace"
        >
          {series.xLabel} ({minX.toFixed(1)} → {maxX.toFixed(1)})
        </text>
      </svg>
    </div>
  );
}
