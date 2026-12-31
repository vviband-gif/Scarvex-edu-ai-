import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Tag } from 'lucide-react';
import { buildArModel, type BuiltArModel, disposeThreeObject } from '../../lib/arLabBuilders';
import { AR_MODEL_MAP } from '../../lib/arLabCatalog';
import { updateProjectedLabelEl } from '../../lib/lab3dLabels';
import type { ArLaunchMode } from '../../types/arLab';

export interface ArLabViewportHandle {
  resetTransform: () => void;
  nudgeRotateY: (deltaRad: number) => void;
  nudgePosition: (dx: number, dy: number, dz: number) => void;
  placeHere: () => void;
}

interface ArLabViewportProps {
  modelId: string;
  mode: ArLaunchMode;
  scaleFactor: number;
  exploded: boolean;
  playing: boolean;
  lowEndMode: boolean;
  selectedPartId: string | null;
  showLabels?: boolean;
  onToggleLabels?: () => void;
  fullScreen?: boolean;
  hideBuiltInChrome?: boolean;
  onSelectPart: (partId: string) => void;
  onExitAr?: () => void;
  onStatusMessage?: (msg: string) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const ArLabViewport = React.forwardRef<ArLabViewportHandle, ArLabViewportProps>(
  (
    {
      modelId,
      mode,
      scaleFactor,
      exploded,
      playing,
      lowEndMode,
      selectedPartId,
      showLabels = true,
      onToggleLabels,
      fullScreen = false,
      hideBuiltInChrome = false,
      onSelectPart,
      onExitAr,
      onStatusMessage,
    },
    ref,
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const cameraStreamRef = useRef<MediaStream | null>(null);
    const labelElsRef = useRef<Record<string, HTMLButtonElement | null>>({});

    const modelWrapRef = useRef<THREE.Group | null>(null);
    const builtRef = useRef<BuiltArModel | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const reticleRef = useRef<THREE.Mesh | null>(null);
    const xrPlacedRef = useRef<boolean>(false);

    const playingRef = useRef(playing);
    const explodedRef = useRef(exploded);
    const scaleRef = useRef(scaleFactor);
    const selectedPartRef = useRef(selectedPartId);
    const showLabelsRef = useRef(showLabels);
    const onSelectPartRef = useRef(onSelectPart);
    playingRef.current = playing;
    explodedRef.current = exploded;
    scaleRef.current = scaleFactor;
    selectedPartRef.current = selectedPartId;
    showLabelsRef.current = showLabels;
    onSelectPartRef.current = onSelectPart;

    const [cameraActive, setCameraActive] = useState(false);
    const [xrActive, setXrActive] = useState(false);
    const [localShowLabels, setLocalShowLabels] = useState(showLabels);
    useEffect(() => {
      setLocalShowLabels(showLabels);
    }, [showLabels]);
    const effectiveShowLabels = onToggleLabels ? showLabels : localShowLabels;
    showLabelsRef.current = effectiveShowLabels;
    const modelParts = AR_MODEL_MAP[modelId]?.parts || [];

    useImperativeHandle(ref, () => ({
      resetTransform: () => {
        if (modelWrapRef.current) {
          modelWrapRef.current.position.set(0, 0, 0);
          modelWrapRef.current.rotation.set(0, 0, 0);
          modelWrapRef.current.scale.setScalar(scaleRef.current);
        }
        if (controlsRef.current && cameraRef.current) {
          cameraRef.current.position.set(0, 1.4, 3.8);
          controlsRef.current.target.set(0, 0, 0);
          controlsRef.current.update();
        }
      },
      nudgeRotateY: (deltaRad: number) => {
        if (modelWrapRef.current) {
          modelWrapRef.current.rotation.y += deltaRad;
        }
      },
      nudgePosition: (dx: number, dy: number, dz: number) => {
        if (modelWrapRef.current) {
          modelWrapRef.current.position.x += dx;
          modelWrapRef.current.position.y += dy;
          modelWrapRef.current.position.z += dz;
        }
      },
      placeHere: () => {
        if (modelWrapRef.current && reticleRef.current && reticleRef.current.visible) {
          modelWrapRef.current.position.setFromMatrixPosition(reticleRef.current.matrix);
          modelWrapRef.current.visible = true;
          xrPlacedRef.current = true;
          onStatusMessage?.('Model placed in environment. Use controls to rotate or resize.');
        }
      },
    }));

    // Handle optional rear camera feed for honest Camera AR Preview mode
    useEffect(() => {
      if (mode !== 'camera_preview') {
        if (cameraStreamRef.current) {
          cameraStreamRef.current.getTracks().forEach((t) => t.stop());
          cameraStreamRef.current = null;
        }
        setCameraActive(false);
        return;
      }

      let cancelled = false;
      (async () => {
        if (!navigator.mediaDevices?.getUserMedia) {
          onStatusMessage?.('Camera API unavailable — running in interactive 3D studio mode.');
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          cameraStreamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play().catch(() => {});
          }
          setCameraActive(true);
          onStatusMessage?.('Camera AR Preview active. Drag to position, pinch or slide to resize.');
        } catch {
          setCameraActive(false);
          onStatusMessage?.('Camera permission denied. Showing interactive 3D model instead.');
        }
      })();

      return () => {
        cancelled = true;
        if (cameraStreamRef.current) {
          cameraStreamRef.current.getTracks().forEach((t) => t.stop());
          cameraStreamRef.current = null;
        }
      };
    }, [mode, onStatusMessage]);

    // Main Three.js + optional WebXR AR renderer lifecycle
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();
      const useTransparent = mode === 'camera_preview' || mode === 'webxr_ar';

      const scene = new THREE.Scene();
      if (!useTransparent) {
        scene.background = null; // Inherit CSS theme surface behind canvas
      }

      const width = Math.max(container.clientWidth, 300);
      const height = Math.max(container.clientHeight, 260);
      const camera = new THREE.PerspectiveCamera(44, width / height, 0.05, 100);
      camera.position.set(0, 1.4, 3.8);
      cameraRef.current = camera;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && !lowEndMode,
        alpha: true,
        powerPreference: lowEndMode ? 'low-power' : 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(
        isSoftwareGl || lowEndMode ? 1 : Math.min(window.devicePixelRatio || 1, 2),
      );
      renderer.setSize(width, height);
      renderer.xr.enabled = mode === 'webxr_ar';

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // Studio PBR reflections
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      // Balanced three-point lighting rig
      scene.add(new THREE.HemisphereLight(0xffffff, 0x3b3355, 0.95));
      const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
      keyLight.position.set(4, 6, 5);
      scene.add(keyLight);
      const rimLight = new THREE.DirectionalLight(0x8b5cf6, 0.6);
      rimLight.position.set(-4, 2, -3);
      scene.add(rimLight);

      // Subtle floor grid only in 3D Studio fallback
      let grid: THREE.GridHelper | null = null;
      if (mode === 'threejs_fallback') {
        grid = new THREE.GridHelper(6, 12, 0x6d28d9, 0x2e2e3d);
        grid.position.y = -1.25;
        scene.add(grid);
      }

      // Hit-test reticle for WebXR AR placement
      const reticle = new THREE.Mesh(
        new THREE.RingGeometry(0.14, 0.19, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x8b5cf6, side: THREE.DoubleSide }),
      );
      reticle.matrixAutoUpdate = false;
      reticle.visible = false;
      reticleRef.current = reticle;
      scene.add(reticle);

      // Model wrapper group for user transforms (move, rotate, scale)
      const modelWrap = new THREE.Group();
      modelWrapRef.current = modelWrap;
      const built = buildArModel(modelId, lowEndMode || isSoftwareGl);
      builtRef.current = built;
      modelWrap.add(built.root);
      modelWrap.scale.setScalar(scaleRef.current);
      scene.add(modelWrap);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl && !lowEndMode;
      controls.dampingFactor = 0.08;
      controls.minDistance = 1.2;
      controls.maxDistance = 9;
      controls.target.set(0, 0, 0);
      controlsRef.current = controls;

      // Raycasting for voice-independent tap/click part inspection
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downPos = { x: 0, y: 0 };

      const handlePointerDown = (e: PointerEvent) => {
        downPos = { x: e.clientX, y: e.clientY };
      };
      const handlePointerUp = (e: PointerEvent) => {
        const dx = e.clientX - downPos.x;
        const dy = e.clientY - downPos.y;
        if (dx * dx + dy * dy > 36) return; // Ignore orbit drags
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObject(built.root, true);
        if (hits.length > 0) {
          const hitPartId = hits[0].object.userData.partId as string | undefined;
          if (hitPartId) onSelectPartRef.current(hitPartId);
        }
      };

      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      renderer.domElement.addEventListener('pointerup', handlePointerUp);

      // Optional WebXR immersive-ar session launch
      let xrSession: XRSession | null = null;
      let hitTestSource: XRHitTestSource | null = null;
      let localRefSpace: XRReferenceSpace | null = null;

      if (mode === 'webxr_ar' && 'xr' in navigator && navigator.xr) {
        (async () => {
          try {
            const supported = await navigator.xr!.isSessionSupported('immersive-ar');
            if (!supported) {
              onStatusMessage?.('WebXR AR unavailable on this device — using 3D mode.');
              return;
            }
            const session = await navigator.xr!.requestSession('immersive-ar', {
              requiredFeatures: ['hit-test'],
              optionalFeatures: ['dom-overlay'],
              domOverlay: container.parentElement ? { root: container.parentElement } : undefined,
            } as XRSessionInit);
            xrSession = session;
            renderer.xr.setReferenceSpaceType('local');
            await renderer.xr.setSession(session);
            localRefSpace = await session.requestReferenceSpace('local');
            const viewerSpace = await session.requestReferenceSpace('viewer');
            hitTestSource = (await session.requestHitTestSource?.({ space: viewerSpace })) || null;
            modelWrap.visible = false;
            xrPlacedRef.current = false;
            setXrActive(true);
            onStatusMessage?.('Move device slowly to detect a flat surface, then tap Place Model.');

            session.addEventListener('select', () => {
              if (reticle.visible) {
                modelWrap.position.setFromMatrixPosition(reticle.matrix);
                modelWrap.scale.setScalar(scaleRef.current * 0.28);
                modelWrap.visible = true;
                xrPlacedRef.current = true;
              }
            });
            session.addEventListener('end', () => {
              setXrActive(false);
              onExitAr?.();
            });
          } catch {
            onStatusMessage?.('Could not start WebXR AR session. Switched to interactive 3D preview.');
          }
        })();
      }

      // Animation loop (paced properly on software WebGL)
      const clock = new THREE.Clock();
      let disposed = false;
      let elapsed = 0;

      const renderFrame = (_time?: number, frame?: XRFrame) => {
        if (disposed) return;
        const dt = Math.min(clock.getDelta(), 0.05);
        if (playingRef.current) {
          elapsed += dt;
          built.animate(elapsed, dt);
        }

        // Smooth scale & exploded-parts interpolation
        const targetScale = xrActive ? scaleRef.current * 0.28 : scaleRef.current;
        if (!xrPlacedRef.current || mode !== 'webxr_ar') {
          modelWrap.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.14);
        } else {
          modelWrap.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.14);
        }

        const explodeAmount = explodedRef.current ? 1 : 0;
        for (const p of built.partMeshes) {
          const dir = (p.object.userData.explodeDir as THREE.Vector3) || new THREE.Vector3();
          const goal = p.basePos.clone().addScaledVector(dir, explodeAmount);
          p.object.position.lerp(goal, 0.12);

          // Highlight selected component subtly via emissive tint
          p.object.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (mesh.isMesh && mesh.material && 'emissiveIntensity' in mesh.material) {
              const std = mesh.material as THREE.MeshStandardMaterial;
              if (p.partId === selectedPartRef.current) {
                std.emissiveIntensity = Math.max(std.emissiveIntensity, 0.42);
              }
            }
          });
        }

        // WebXR Hit-Test Reticle
        if (frame && hitTestSource && localRefSpace) {
          const hits = frame.getHitTestResults(hitTestSource);
          if (hits.length > 0 && !xrPlacedRef.current) {
            const pose = hits[0].getPose(localRefSpace);
            if (pose) {
              reticle.visible = true;
              reticle.matrix.fromArray(pose.transform.matrix);
            }
          } else {
            reticle.visible = false;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        // Project clickable 3D part labels at 60fps via direct DOM refs
        const cw = container.clientWidth || width;
        const ch = container.clientHeight || height;
        const seenPartIds = new Set<string>();
        for (let i = 0; i < built.partMeshes.length; i++) {
          const pm = built.partMeshes[i];
          if (seenPartIds.has(pm.partId)) continue;
          seenPartIds.add(pm.partId);
          updateProjectedLabelEl(
            labelElsRef.current[pm.partId],
            pm.object,
            camera,
            cw,
            ch,
            showLabelsRef.current,
            0.48,
          );
        }
      };

      renderer.setAnimationLoop(renderFrame);

      const resizeObs = new ResizeObserver(() => {
        if (!container || disposed) return;
        const w = Math.max(container.clientWidth, 240);
        const h = Math.max(container.clientHeight, 220);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      });
      resizeObs.observe(container);

      return () => {
        disposed = true;
        resizeObs.disconnect();
        renderer.setAnimationLoop(null);
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        renderer.domElement.removeEventListener('pointerup', handlePointerUp);
        if (xrSession) {
          xrSession.end().catch(() => {});
        }
        controls.dispose();
        disposeThreeObject(built.root);
        if (grid) {
          grid.geometry.dispose();
          if (Array.isArray(grid.material)) grid.material.forEach((m) => m.dispose());
          else grid.material.dispose();
        }
        envTex.dispose();
        renderer.dispose();
      };
    }, [modelId, mode, lowEndMode, onExitAr, onStatusMessage, xrActive]);

    return (
      <div
        className={`relative h-full w-full overflow-hidden ${
          fullScreen
            ? 'rounded-none border-0 bg-[#050509]'
            : 'rounded-2xl border border-[var(--border)] bg-[var(--surface)]'
        }`}
      >
        {mode === 'camera_preview' && (
          <video
            ref={videoRef}
            playsInline
            muted
            className={`absolute inset-0 h-full w-full object-cover transition-opacity ${
              cameraActive ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}
        <div ref={mountRef} className="relative z-10 h-full w-full touch-none" />

        {/* Interactive 3D-Projected Anatomical / Scientific Part Labels */}
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          {modelParts.map((part) => {
            const isSel = selectedPartId === part.id;
            return (
              <button
                key={part.id}
                type="button"
                ref={(node) => {
                  labelElsRef.current[part.id] = node;
                }}
                onClick={() => onSelectPartRef.current(part.id)}
                style={{ opacity: 0, left: 0, top: 0 }}
                className={`absolute inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap shadow-lg transition-colors duration-150 ${
                  isSel
                    ? 'border-[#C4B5FD] bg-[#6D28D9] text-white'
                    : 'border-white/20 bg-[#0a0a0f]/90 text-white hover:border-[#A78BFA]'
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: part.colorHex || '#38bdf8' }}
                />
                {part.name}
              </button>
            );
          })}
        </div>

        {!hideBuiltInChrome && (
          <div className="pointer-events-none absolute top-3 left-3 right-3 z-30 flex items-center justify-between gap-2 text-[11px] font-medium text-white">
            <span className="rounded-md border border-white/15 bg-[#0a0a0f]/85 px-2.5 py-1">
              {mode === 'webxr_ar' && xrActive
                ? 'WebXR AR Live'
                : mode === 'camera_preview' && cameraActive
                  ? 'Camera AR Preview'
                  : 'Interactive 3D'}
            </span>
            <button
              type="button"
              onClick={() => {
                if (onToggleLabels) onToggleLabels();
                else setLocalShowLabels((v) => !v);
              }}
              aria-pressed={effectiveShowLabels}
              className={`pointer-events-auto inline-flex items-center gap-1 rounded-md border px-2.5 py-1 transition-colors ${
                effectiveShowLabels
                  ? 'border-[#A78BFA] bg-[#6D28D9] text-white'
                  : 'border-white/15 bg-[#0a0a0f]/85 text-white/80 hover:text-white'
              }`}
            >
              <Tag className="h-3 w-3" />
              Labels
            </button>
          </div>
        )}
      </div>
    );
  },
);

ArLabViewport.displayName = 'ArLabViewport';
