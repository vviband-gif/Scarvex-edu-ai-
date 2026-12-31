import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Globe,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Ruler,
  Search,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  SCULTA_EXPORT_FORMATS,
  SCULTA_MCP_CONFIG_SNIPPET,
  SCULTA_TEMPLATES,
  base64ToArrayBuffer,
  downloadScultaExport,
  evalScultaScript,
  generateScultaFromPrompt,
  type ScultaEvalResponse,
  type ScultaFormat,
  type ScultaMode,
  type ScultaUnit,
  type ScultaView,
} from '../../lib/scultaClient';
import type { Cc0AssetRecord, PolyHavenAssetType } from '../../types/cc0Assets';
import { ViewportFullscreenHud } from './ViewportFullscreenHud';

type PreviewTab = '3d' | 'render' | 'blueprint';
type SideTab = 'script' | 'inspect' | 'polyhaven' | 'export';

const VIEW_OPTIONS: ScultaView[] = ['quad', 'iso', 'front', 'back', 'right', 'left', 'top'];
const MODE_OPTIONS: ScultaMode[] = ['shaded', 'wire', 'section', 'scale'];
const UNIT_OPTIONS: ScultaUnit[] = ['mm', 'cm', 'm', 'in'];
const POLYHAVEN_TEX_CATEGORIES = ['all', 'wood', 'metal', 'rock', 'brick', 'fabric', 'plaster', 'ground', 'concrete'] as const;

interface ActivePolyHavenModel {
  id: string;
  name: string;
  gltfUrl: string;
  pageUrl: string;
}

function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => m?.dispose());
    }
  });
}

function createBrushedMetalMaps(): { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (bCtx && rCtx) {
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#d8d8d8';
    rCtx.fillRect(0, 0, size, size);

    // Fine directional lathe/milling brush streaks
    for (let y = 0; y < size; y++) {
      const shade = 112 + Math.floor(rand() * 34);
      bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
      bCtx.fillRect(0, y, size, 1);

      const rShade = 195 + Math.floor(rand() * 52);
      rCtx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
      rCtx.fillRect(0, y, size, 1);
    }
    // Subtle micro-grain speckles for anodized realism
    for (let i = 0; i < 2400; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const s = 100 + Math.floor(rand() * 55);
      bCtx.fillStyle = `rgb(${s},${s},${s})`;
      bCtx.fillRect(x, y, 2, 1);
    }
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);

  return { bumpMap, roughnessMap };
}

type StudioPreset = 'studio' | 'day' | 'dark';

const STUDIO_PRESETS: Record<
  StudioPreset,
  {
    bg: string;
    bottom: [number, number, number];
    horizon: [number, number, number];
    top: [number, number, number];
    hemiTop: number;
    hemiBottom: number;
    hemiInt: number;
    keyColor: number;
    keyInt: number;
    fillInt: number;
    rimInt: number;
    exposure: number;
    gridCenter: number;
    gridLine: number;
    shadowOpacity: number;
  }
> = {
  studio: {
    bg: '#101722',
    bottom: [0.06, 0.08, 0.12],
    horizon: [0.22, 0.27, 0.36],
    top: [0.06, 0.09, 0.14],
    hemiTop: 0xeaf2ff,
    hemiBottom: 0x263042,
    hemiInt: 1.05,
    keyColor: 0xfff5e4,
    keyInt: 2.9,
    fillInt: 0.9,
    rimInt: 1.65,
    exposure: 1.12,
    gridCenter: 0x5c9aff,
    gridLine: 0x2a3950,
    shadowOpacity: 0.45,
  },
  day: {
    bg: '#dce4ee',
    bottom: [0.70, 0.75, 0.82],
    horizon: [0.92, 0.94, 0.97],
    top: [0.58, 0.72, 0.90],
    hemiTop: 0xffffff,
    hemiBottom: 0x8b95a6,
    hemiInt: 1.35,
    keyColor: 0xfff7e6,
    keyInt: 3.1,
    fillInt: 0.75,
    rimInt: 1.1,
    exposure: 1.04,
    gridCenter: 0x6b7f9e,
    gridLine: 0xc2ccd9,
    shadowOpacity: 0.26,
  },
  dark: {
    bg: '#090c12',
    bottom: [0.03, 0.04, 0.06],
    horizon: [0.10, 0.13, 0.19],
    top: [0.02, 0.03, 0.05],
    hemiTop: 0xbcd4ff,
    hemiBottom: 0x111520,
    hemiInt: 0.65,
    keyColor: 0xffe8cc,
    keyInt: 3.2,
    fillInt: 0.55,
    rimInt: 2.1,
    exposure: 1.18,
    gridCenter: 0x3b82f6,
    gridLine: 0x1c2536,
    shadowOpacity: 0.55,
  },
};

export function ScultaGlbViewport({
  glbBase64,
  externalGltfUrl,
  heightClass = 'h-[460px]',
  busy: externalBusy = false,
}: {
  glbBase64?: string;
  externalGltfUrl?: string | null;
  heightClass?: string;
  busy?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const loadedGroupRef = useRef<THREE.Object3D | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const shadowFloorRef = useRef<THREE.Mesh | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const backdropMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const metalMapsRef = useRef<{ bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null>(null);

  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [preset, setPreset] = useState<StudioPreset>('studio');
  const [partLabels, setPartLabels] = useState<Array<{ id: string; label: string }>>([]);
  const labelAnchorsRef = useRef<Array<{ id: string; mesh: THREE.Object3D }>>([]);
  const labelElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const showLabelsRef = useRef(true);
  showLabelsRef.current = showLabels;
  const wireframeRef = useRef(wireframe);
  wireframeRef.current = wireframe;
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingExternal, setLoadingExternal] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const frameObject = useCallback((obj: THREE.Object3D) => {
    const cam = cameraRef.current;
    const controls = controlsRef.current;
    if (!cam || !controls) return;
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const dist = maxDim * 1.75;
    cam.near = Math.max(0.001, dist / 200);
    cam.far = Math.max(50, dist * 40);
    cam.position.set(center.x + dist * 0.72, center.y + dist * 0.56, center.z + dist * 0.78);
    cam.updateProjectionMatrix();
    controls.target.copy(center);
    controls.minDistance = maxDim * 0.35;
    controls.maxDistance = maxDim * 12;
    controls.update();

    if (gridRef.current) {
      const gridScale = Math.max(1, maxDim * 2.6);
      gridRef.current.scale.setScalar(gridScale / 10);
      gridRef.current.position.set(center.x, box.min.y - maxDim * 0.004, center.z);
    }
    if (shadowFloorRef.current) {
      const floorScale = Math.max(1, maxDim * 6);
      shadowFloorRef.current.scale.setScalar(floorScale);
      shadowFloorRef.current.position.set(center.x, box.min.y - maxDim * 0.002, center.z);
    }
    if (keyLightRef.current) {
      const key = keyLightRef.current;
      key.position.set(center.x + maxDim * 1.35, center.y + maxDim * 2.15, center.z + maxDim * 1.25);
      key.target.position.copy(center);
      key.target.updateMatrixWorld();
      const s = maxDim * 1.45;
      key.shadow.camera.left = -s;
      key.shadow.camera.right = s;
      key.shadow.camera.top = s;
      key.shadow.camera.bottom = -s;
      key.shadow.camera.near = Math.max(0.1, maxDim * 0.2);
      key.shadow.camera.far = maxDim * 9;
      key.shadow.camera.updateProjectionMatrix();
    }
  }, []);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = STUDIO_PRESETS.studio.exposure;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    rendererRef.current = renderer;

    const width = Math.max(240, host.clientWidth);
    const height = Math.max(240, host.clientHeight);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(STUDIO_PRESETS.studio.bg);
    sceneRef.current = scene;

    // Procedural brushed-metal & anodized micro-grain maps for realistic machined speculars
    const metalMaps = createBrushedMetalMaps();
    metalMapsRef.current = metalMaps;

    // Cyclorama studio backdrop gradient
    const backdropGeo = new THREE.SphereGeometry(2200, 24, 16);
    const backdropMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uBottom: { value: new THREE.Color(...STUDIO_PRESETS.studio.bottom) },
        uHorizon: { value: new THREE.Color(...STUDIO_PRESETS.studio.horizon) },
        uTop: { value: new THREE.Color(...STUDIO_PRESETS.studio.top) },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uBottom;
        uniform vec3 uHorizon;
        uniform vec3 uTop;
        varying vec3 vPos;
        void main() {
          float h = clamp(vPos.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = h < 0.5
            ? mix(uBottom, uHorizon, smoothstep(0.15, 0.5, h))
            : mix(uHorizon, uTop, smoothstep(0.5, 0.92, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    backdropMatRef.current = backdropMat;
    const backdrop = new THREE.Mesh(backdropGeo, backdropMat);
    scene.add(backdrop);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.01, 5000);
    camera.position.set(80, 60, 90);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.4;
    controlsRef.current = controls;

    // Softbox 3-point product-render lighting rig
    const hemi = new THREE.HemisphereLight(
      STUDIO_PRESETS.studio.hemiTop,
      STUDIO_PRESETS.studio.hemiBottom,
      STUDIO_PRESETS.studio.hemiInt,
    );
    hemiLightRef.current = hemi;
    scene.add(hemi);

    const key = new THREE.DirectionalLight(STUDIO_PRESETS.studio.keyColor, STUDIO_PRESETS.studio.keyInt);
    key.position.set(80, 120, 70);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 3.5;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.025;
    scene.add(key);
    scene.add(key.target);
    keyLightRef.current = key;

    const fill = new THREE.DirectionalLight(0xaad0ff, STUDIO_PRESETS.studio.fillInt);
    fill.position.set(-80, 30, 70);
    fillLightRef.current = fill;
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0x88c0ff, STUDIO_PRESETS.studio.rimInt);
    rim.position.set(-70, 70, -95);
    rimLightRef.current = rim;
    scene.add(rim);

    // Soft contact shadow catcher plane
    const shadowFloorGeo = new THREE.PlaneGeometry(1, 1);
    shadowFloorGeo.rotateX(-Math.PI / 2);
    const shadowFloorMat = new THREE.ShadowMaterial({ opacity: STUDIO_PRESETS.studio.shadowOpacity });
    const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
    shadowFloor.receiveShadow = true;
    shadowFloorRef.current = shadowFloor;
    scene.add(shadowFloor);

    const grid = new THREE.GridHelper(10, 20, STUDIO_PRESETS.studio.gridCenter, STUDIO_PRESETS.studio.gridLine);
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.42;
    });
    gridRef.current = grid;
    scene.add(grid);

    const ro = new ResizeObserver(() => {
      if (!host) return;
      const w = Math.max(200, host.clientWidth);
      const h = Math.max(220, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    ro.observe(host);

    let rafId = 0;
    const projV = new THREE.Vector3();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);

      const cw = host.clientWidth || 640;
      const ch = host.clientHeight || 420;
      const anchors = labelAnchorsRef.current;
      for (let i = 0; i < anchors.length; i++) {
        const a = anchors[i];
        const el = labelElsRef.current[a.id];
        if (!el) continue;
        if (!showLabelsRef.current) {
          el.style.opacity = '0';
          continue;
        }
        a.mesh.getWorldPosition(projV);
        projV.project(camera);
        if (projV.z < -1 || projV.z > 1) {
          el.style.opacity = '0';
          continue;
        }
        el.style.left = `${(projV.x * 0.5 + 0.5) * cw}px`;
        el.style.top = `${(-projV.y * 0.5 + 0.5) * ch}px`;
        el.style.opacity = '1';
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      if (loadedGroupRef.current) {
        scene.remove(loadedGroupRef.current);
        disposeObject3D(loadedGroupRef.current);
        loadedGroupRef.current = null;
      }
      metalMaps.bumpMap.dispose();
      metalMaps.roughnessMap.dispose();
      metalMapsRef.current = null;
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      backdropGeo.dispose();
      backdropMat.dispose();
      shadowFloorGeo.dispose();
      shadowFloorMat.dispose();
      grid.geometry.dispose();
      gridMats.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Sync Auto-Rotate toggle
  useEffect(() => {
    if (controlsRef.current) controlsRef.current.autoRotate = autoRotate;
  }, [autoRotate]);

  // Sync Studio / Day / Dark lighting presets
  useEffect(() => {
    const p = STUDIO_PRESETS[preset];
    if (sceneRef.current) sceneRef.current.background = new THREE.Color(p.bg);
    if (rendererRef.current) rendererRef.current.toneMappingExposure = p.exposure;
    if (backdropMatRef.current) {
      backdropMatRef.current.uniforms.uBottom.value.setRGB(...p.bottom);
      backdropMatRef.current.uniforms.uHorizon.value.setRGB(...p.horizon);
      backdropMatRef.current.uniforms.uTop.value.setRGB(...p.top);
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.color.setHex(p.hemiTop);
      hemiLightRef.current.groundColor.setHex(p.hemiBottom);
      hemiLightRef.current.intensity = p.hemiInt;
    }
    if (keyLightRef.current) {
      keyLightRef.current.color.setHex(p.keyColor);
      keyLightRef.current.intensity = p.keyInt;
    }
    if (fillLightRef.current) fillLightRef.current.intensity = p.fillInt;
    if (rimLightRef.current) rimLightRef.current.intensity = p.rimInt;
    if (shadowFloorRef.current) {
      (shadowFloorRef.current.material as THREE.ShadowMaterial).opacity = p.shadowOpacity;
    }
    if (gridRef.current) {
      const gm = gridRef.current.material;
      if (Array.isArray(gm)) {
        if (gm[0] && 'color' in gm[0]) (gm[0] as THREE.LineBasicMaterial).color.setHex(p.gridCenter);
        if (gm[1] && 'color' in gm[1]) (gm[1] as THREE.LineBasicMaterial).color.setHex(p.gridLine);
      }
    }
  }, [preset]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (loadedGroupRef.current) {
      scene.remove(loadedGroupRef.current);
      disposeObject3D(loadedGroupRef.current);
      loadedGroupRef.current = null;
    }

    if (!externalGltfUrl && !glbBase64) {
      setLoadError(null);
      setLoadingExternal(false);
      return;
    }

    let cancelled = false;
    const loader = new GLTFLoader();
    const onGltfLoaded = (gltf: { scene: THREE.Group }) => {
      if (cancelled || !sceneRef.current) {
        disposeObject3D(gltf.scene);
        return;
      }
      const maps = metalMapsRef.current;
      gltf.scene.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (!child.geometry.attributes.normal) {
            child.geometry.computeVertexNormals();
          }
          // Generate basic box-projected UVs only if geometry has none so micro-metal maps apply cleanly
          if (!child.geometry.attributes.uv && child.geometry.attributes.position) {
            const pos = child.geometry.attributes.position;
            const uvs = new Float32Array(pos.count * 2);
            for (let i = 0; i < pos.count; i++) {
              const x = pos.getX(i);
              const y = pos.getY(i);
              const z = pos.getZ(i);
              uvs[i * 2] = (x + z) * 0.04;
              uvs[i * 2 + 1] = (y + z) * 0.04;
            }
            child.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
          }
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if (m instanceof THREE.MeshStandardMaterial) {
              m.envMapIntensity = 1.65;
              m.wireframe = wireframeRef.current;
              // Apply procedural machined micro-grain maps only when model lacks its own textures (e.g. Sculta CAD)
              if (maps && !m.map && !m.normalMap && !m.bumpMap) {
                m.bumpMap = maps.bumpMap;
                m.bumpScale = m.metalness > 0.5 ? 0.025 : 0.015;
                if (!m.roughnessMap) {
                  m.roughnessMap = maps.roughnessMap;
                }
              }
              m.needsUpdate = true;
            } else if (m && 'wireframe' in m) {
              (m as THREE.MeshStandardMaterial).wireframe = wireframeRef.current;
            }
          });
        }
      });
      sceneRef.current.add(gltf.scene);
      loadedGroupRef.current = gltf.scene;
      frameObject(gltf.scene);
      const foundAnchors: Array<{ id: string; mesh: THREE.Object3D }> = [];
      const foundLabels: Array<{ id: string; label: string }> = [];
      let pIdx = 0;
      gltf.scene.traverse((child) => {
        if (child instanceof THREE.Mesh && foundAnchors.length < 8) {
          const rawName = (child.name || child.parent?.name || `Part ${pIdx + 1}`).trim();
          const pretty = rawName
            .replace(/[_-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase());
          const id = `sculta_lbl_${pIdx}`;
          foundAnchors.push({ id, mesh: child });
          foundLabels.push({ id, label: pretty });
          pIdx += 1;
        }
      });
      labelAnchorsRef.current = foundAnchors;
      setPartLabels(foundLabels);
      setLoadError(null);
      setLoadingExternal(false);
    };

    if (externalGltfUrl) {
      setLoadError(null);
      setLoadingExternal(true);
      loader.load(
        externalGltfUrl,
        onGltfLoaded,
        undefined,
        (err) => {
          if (!cancelled) {
            setLoadingExternal(false);
            setLoadError(err instanceof Error ? err.message : 'Unable to stream Poly Haven 3D model.');
          }
        },
      );
    } else if (glbBase64) {
      setLoadingExternal(false);
      try {
        const buf = base64ToArrayBuffer(glbBase64);
        loader.parse(buf, '', onGltfLoaded, (err) => {
          if (!cancelled) {
            setLoadError(err instanceof Error ? err.message : 'Unable to parse GLB preview.');
          }
        });
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Invalid GLB payload.');
      }
    } else {
      labelAnchorsRef.current = [];
      setPartLabels([]);
    }

    return () => {
      cancelled = true;
    };
  }, [glbBase64, externalGltfUrl, frameObject]);

  useEffect(() => {
    const obj = loadedGroupRef.current;
    if (!obj) return;
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          if (m && 'wireframe' in m) {
            (m as THREE.MeshStandardMaterial).wireframe = wireframe;
            m.needsUpdate = true;
          }
        });
      }
    });
  }, [wireframe]);

  return (
    <div
      className={`w-full overflow-hidden bg-[#101722] ${
        isFullscreen
          ? 'fixed inset-0 z-[70] w-screen h-dvh rounded-none border-0'
          : `relative ${heightClass} rounded-[10px] border border-[var(--border)]`
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />
      {/* Floating 3D-Projected CAD Part Labels */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {partLabels.map((lbl) => (
          <div
            key={lbl.id}
            ref={(el) => {
              labelElsRef.current[lbl.id] = el;
            }}
            style={{ opacity: 0, transform: 'translate(-50%, -120%)' }}
            className="absolute inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md border border-white/15 text-[10px] font-medium text-[#eef1f5] whitespace-nowrap transition-opacity duration-150"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shadow-[0_0_6px_#38bdf8] shrink-0" />
            {lbl.label}
          </div>
        ))}
      </div>
      <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1 flex-wrap justify-end">
        <div className="inline-flex rounded-[6px] overflow-hidden border border-[#30363d] bg-[#161b22]">
          {(['studio', 'day', 'dark'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPreset(p)}
              className={`px-2 py-1 text-[10.5px] font-medium capitalize transition-colors ${
                preset === p
                  ? 'bg-[#2563eb] text-white'
                  : 'text-[#c9d1d9] hover:text-white'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowLabels((v) => !v)}
          className={`px-2 py-1 rounded-[6px] text-[10.5px] font-medium border transition-colors ${
            showLabels
              ? 'bg-[#2563eb] text-white border-[#3b82f6]'
              : 'bg-[#161b22] text-[#e6edf3] border-[#30363d] hover:border-[#58a6ff]'
          }`}
        >
          Labels
        </button>
        <button
          type="button"
          onClick={() => setAutoRotate((r) => !r)}
          className={`px-2 py-1 rounded-[6px] text-[10.5px] font-medium border transition-colors ${
            autoRotate
              ? 'bg-[#2563eb] text-white border-[#3b82f6]'
              : 'bg-[#161b22] text-[#e6edf3] border-[#30363d] hover:border-[#58a6ff]'
          }`}
        >
          Spin
        </button>
        <button
          type="button"
          onClick={() => setWireframe((w) => !w)}
          className={`px-2 py-1 rounded-[6px] text-[10.5px] font-medium border transition-colors ${
            wireframe
              ? 'bg-[#2563eb] text-white border-[#3b82f6]'
              : 'bg-[#161b22] text-[#e6edf3] border-[#30363d] hover:border-[#58a6ff]'
          }`}
        >
          Wire
        </button>
        <button
          type="button"
          onClick={() => {
            if (loadedGroupRef.current) frameObject(loadedGroupRef.current);
          }}
          className="px-2 py-1 rounded-[6px] text-[10.5px] font-medium bg-[#161b22] text-[#e6edf3] border border-[#30363d] hover:border-[#58a6ff] inline-flex items-center gap-1 transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
        <button
          type="button"
          onClick={() => setIsFullscreen((f) => !f)}
          title={isFullscreen ? 'Exit fullscreen' : 'Open fullscreen'}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Open fullscreen'}
          className={`p-1 rounded-[6px] border transition-colors ${
            isFullscreen
              ? 'bg-white text-black border-white'
              : 'bg-[#161b22] text-[#e6edf3] border-[#30363d] hover:border-[#58a6ff]'
          }`}
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>
      {(loadingExternal || externalBusy) && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0f1621]/72 text-xs text-[#e6edf3] gap-2 pointer-events-none">
          <Loader2 className="w-4 h-4 animate-spin text-[#58a6ff]" />
          {loadingExternal ? 'Loading Poly Haven CC0 model…' : 'Building realistic 3D mesh…'}
        </div>
      )}
      {loadError && (
        <div className="absolute bottom-3 left-3 right-3 px-3 py-2 rounded-[7px] bg-[#2d1619] border border-[#7f2d36] text-[11px] text-[#ffb3ba]">
          {loadError}
        </div>
      )}
      {!externalGltfUrl && !glbBase64 && !loadError && !loadingExternal && !externalBusy && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-[#8b949e] px-6 text-center pointer-events-none">
          Select a demo model, generate a CAD part, or import a Poly Haven model.
        </div>
      )}

      <ViewportFullscreenHud
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen((f) => !f)}
        showFullscreenButton={false}
        toolsPositionClass="bottom-3 right-3"
        title="CAD Adjustments & Tools"
        showLabels={showLabels}
        onToggleLabels={() => setShowLabels((v) => !v)}
        autoRotate={autoRotate}
        onToggleAutoRotate={() => setAutoRotate((r) => !r)}
        wireframe={wireframe}
        onToggleWireframe={() => setWireframe((w) => !w)}
        onResetView={() => {
          if (loadedGroupRef.current) frameObject(loadedGroupRef.current);
        }}
      >
        <div className="space-y-1">
          <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">Studio Lighting</p>
          <div className="grid grid-cols-3 gap-1">
            {(['studio', 'day', 'dark'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPreset(p)}
                className={`rounded-lg border py-1.5 text-[10px] font-medium capitalize ${
                  preset === p ? 'border-white/50 bg-white text-black' : 'border-white/15 bg-white/5 text-zinc-200'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </ViewportFullscreenHud>
    </div>
  );
}

export function ScultaCadView({
  heading = 'Sculta Parametric CAD Engine',
  initialCode,
  initialUnit,
  initialFilename,
}: {
  heading?: string;
  initialCode?: string;
  initialUnit?: ScultaUnit;
  initialFilename?: string;
}) {
  const [code, setCode] = useState<string>(initialCode || SCULTA_TEMPLATES[0].code);
  const [unit, setUnit] = useState<ScultaUnit>(initialUnit || SCULTA_TEMPLATES[0].unit);
  const [view, setView] = useState<ScultaView>('quad');
  const [mode, setMode] = useState<ScultaMode>('shaded');
  const [prompt, setPrompt] = useState<string>('');
  const [modifyExisting, setModifyExisting] = useState<boolean>(false);
  const [filename, setFilename] = useState<string>(initialFilename || `scarvex_${SCULTA_TEMPLATES[0].id}`);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('3d');
  const [sideTab, setSideTab] = useState<SideTab>('script');

  const [result, setResult] = useState<ScultaEvalResponse | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [aiBusy, setAiBusy] = useState<boolean>(false);
  const [exportingFormat, setExportingFormat] = useState<ScultaFormat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedMcp, setCopiedMcp] = useState<boolean>(false);

  // Direct Poly Haven CC0 API import state
  const [phType, setPhType] = useState<PolyHavenAssetType>('models');
  const [phCategory, setPhCategory] = useState<string>('all');
  const [phQuery, setPhQuery] = useState<string>('');
  const [phItems, setPhItems] = useState<Cc0AssetRecord[]>([]);
  const [phTotal, setPhTotal] = useState<number>(0);
  const [phLoading, setPhLoading] = useState<boolean>(false);
  const [phError, setPhError] = useState<string | null>(null);
  const [activePolyHavenModel, setActivePolyHavenModel] = useState<ActivePolyHavenModel | null>(null);

  const loadPolyHaven = useCallback(
    async (opts?: { type?: PolyHavenAssetType; category?: string; q?: string }) => {
      const nextType = opts?.type ?? phType;
      const nextCat = opts?.category ?? phCategory;
      const nextQ = (opts?.q ?? phQuery).trim();
      setPhLoading(true);
      setPhError(null);
      try {
        const params = new URLSearchParams({ type: nextType, limit: '16' });
        if (nextType === 'textures' && nextCat && nextCat !== 'all') {
          params.set('category', nextCat);
        }
        if (nextQ) params.set('q', nextQ);
        const { resilientFetch } = await import('../../lib/resilientFetch');
        const resp = await resilientFetch(`/api/lab/cc0/polyhaven/assets?${params.toString()}`, {
          retries: 2,
          timeoutMs: 18_000,
          friendlyFallback: 'Poly Haven catalog connection interrupted. Please tap Retry.',
        });
        const data = (await resp.json()) as {
          items?: Cc0AssetRecord[];
          total?: number;
          error?: string;
        };
        if (!resp.ok) {
          throw new Error(data.error || `Poly Haven API returned HTTP ${resp.status}`);
        }
        setPhItems(Array.isArray(data.items) ? data.items : []);
        setPhTotal(typeof data.total === 'number' ? data.total : 0);
      } catch (err) {
        setPhError(err instanceof Error ? err.message : 'Unable to fetch Poly Haven CC0 assets.');
      } finally {
        setPhLoading(false);
      }
    },
    [phType, phCategory, phQuery],
  );

  useEffect(() => {
    if (sideTab !== 'polyhaven') return;
    void loadPolyHaven();
  }, [sideTab, phType, phCategory, loadPolyHaven]);

  const runEval = useCallback(
    async (opts?: {
      nextCode?: string;
      nextUnit?: ScultaUnit;
      nextView?: ScultaView;
      nextMode?: ScultaMode;
      strict?: boolean;
    }) => {
      const scriptToRun = opts?.nextCode ?? code;
      const runUnit = opts?.nextUnit ?? unit;
      const runView = opts?.nextView ?? view;
      const runMode = opts?.nextMode ?? mode;
      const strict = opts?.strict ?? true;

      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const res = await evalScultaScript({
          code: scriptToRun,
          unit: runUnit,
          strict,
          view: runView,
          mode: runMode,
          includeGlb: true,
          includePng: true,
          includeSvg: true,
        });
        setResult(res);
        setActivePolyHavenModel(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Evaluation failed.');
      } finally {
        setBusy(false);
      }
    },
    [code, unit, view, mode],
  );

  // Evaluate initial starter (or handoff) CAD part once on mount so the viewport opens live
  const didBootRef = useRef(false);
  useEffect(() => {
    if (didBootRef.current) return;
    didBootRef.current = true;
    void runEval({
      nextCode: initialCode || SCULTA_TEMPLATES[0].code,
      nextUnit: initialUnit || SCULTA_TEMPLATES[0].unit,
      nextView: 'quad',
      nextMode: 'shaded',
      strict: false,
    });
  }, [runEval, initialCode, initialUnit]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = prompt.trim();
    if (cleaned.length < 4) {
      setError('Enter a short description of the CAD part (e.g., "hollow sensor case with lid screw holes").');
      return;
    }
    setAiBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await generateScultaFromPrompt({
        prompt: cleaned,
        currentCode: modifyExisting ? code : undefined,
        unit,
        view,
        mode,
        strict: false,
      });
      setCode(res.code);
      setResult(res);
      setActivePolyHavenModel(null);
      setNotice(
        res.repaired
          ? 'Generated and auto-repaired with sculta-3d validation.'
          : 'Generated valid CAD model via Gemini + sculta-3d.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI CAD generation failed.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleTemplateSelect = (tplId: string) => {
    const tpl = SCULTA_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setCode(tpl.code);
    setUnit(tpl.unit);
    setFilename(`scarvex_${tpl.id}`);
    void runEval({ nextCode: tpl.code, nextUnit: tpl.unit, strict: true });
  };

  const handleExport = async (fmt: ScultaFormat) => {
    setExportingFormat(fmt);
    setError(null);
    try {
      await downloadScultaExport({
        code,
        unit,
        strict: false,
        format: fmt,
        view,
        mode,
        filename: filename.trim() || 'scarvex_sculta_part',
      });
      setNotice(`Exported ${fmt.toUpperCase()} file.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleCopyMcp = async () => {
    try {
      await navigator.clipboard.writeText(SCULTA_MCP_CONFIG_SNIPPET);
      setCopiedMcp(true);
      window.setTimeout(() => setCopiedMcp(false), 1800);
    } catch {
      setError('Clipboard unavailable.');
    }
  };

  const partEntries = useMemo(() => {
    if (!result?.observation?.parts) return [];
    return Object.entries(result.observation.parts);
  }, [result]);

  const allWatertight = partEntries.length > 0 && partEntries.every(([, p]) => p.watertight);
  const totalTris = partEntries.reduce((sum, [, p]) => sum + p.tris, 0);

  return (
    <div className="space-y-4">
      {/* Header + AI Prompt Bar */}
      <div className="rounded-[10px] bg-[var(--card)] border border-[var(--border)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[8px] bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center">
              <Ruler className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--text)] leading-tight">
                {heading}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Pure-Rust WASM (<code className="font-mono">sculta-3d v0.6.0</code>) + Poly Haven CC0 API · GLB, STEP, 3MF, STL, OBJ &amp; SVG blueprints
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {partEntries.length > 0 && (
              <span
                className={`px-2.5 py-1 rounded-[6px] text-[11px] font-medium border inline-flex items-center gap-1 ${
                  allWatertight
                    ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-500 border-amber-500/30'
                }`}
              >
                {allWatertight ? (
                  <ShieldCheck className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                {allWatertight ? 'Watertight' : 'Check Manifold'}
              </span>
            )}
            {result && (
              <span className="px-2.5 py-1 rounded-[6px] text-[11px] font-mono bg-[var(--bg)] text-[var(--text-muted)] border border-[var(--border)]">
                {totalTris.toLocaleString()} tris · {result.observation.elapsed_ms.toFixed(0)} ms
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleGenerate} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe a CAD part (e.g., hollow phone stand with 70° backrest and cable slot)…"
            className="flex-1 px-3 py-2 rounded-[8px] bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
          <button
            type="button"
            onClick={() => setModifyExisting((v) => !v)}
            className={`px-3 py-2 rounded-[8px] text-xs font-medium border whitespace-nowrap transition-colors ${
              modifyExisting
                ? 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40'
                : 'bg-[var(--bg)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text)]'
            }`}
          >
            {modifyExisting ? 'Refining Current' : 'Modify Current'}
          </button>
          <button
            type="submit"
            disabled={aiBusy || busy}
            className="px-4 py-2 rounded-[8px] text-xs font-semibold bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            {aiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Generate CAD
          </button>
        </form>

        {/* Template Quick Bar */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] text-[var(--text-muted)] mr-1">Templates:</span>
          {SCULTA_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => handleTemplateSelect(tpl.id)}
              disabled={busy || aiBusy}
              className="px-2.5 py-1 rounded-[6px] text-[11px] font-medium bg-[var(--bg)] text-[var(--text)] border border-[var(--border)] hover:border-[var(--accent)] transition-colors disabled:opacity-50"
            >
              {tpl.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="px-3 py-2 rounded-[8px] bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{error}</span>
          </div>
        )}
        {notice && !error && (
          <div className="px-3 py-2 rounded-[8px] bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-500 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Preview Stage */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-[8px] bg-[var(--card)] border border-[var(--border)]">
              {(
                [
                  { id: '3d' as const, label: '3D Solid', icon: Box },
                  { id: 'render' as const, label: 'Studio Render', icon: ImageIcon },
                  { id: 'blueprint' as const, label: 'SVG Blueprint', icon: Ruler },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = previewTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPreviewTab(t.id)}
                    className={`px-3 py-1.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {previewTab === 'render' && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <select
                  value={view}
                  onChange={(e) => {
                    const nextView = e.target.value as ScultaView;
                    setView(nextView);
                    void runEval({ nextView, strict: false });
                  }}
                  className="px-2 py-1.5 rounded-[6px] bg-[var(--card)] border border-[var(--border)] text-[11px] text-[var(--text)]"
                >
                  {VIEW_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      View: {v}
                    </option>
                  ))}
                </select>
                <select
                  value={mode}
                  onChange={(e) => {
                    const nextMode = e.target.value as ScultaMode;
                    setMode(nextMode);
                    void runEval({ nextMode, strict: false });
                  }}
                  className="px-2 py-1.5 rounded-[6px] bg-[var(--card)] border border-[var(--border)] text-[11px] text-[var(--text)]"
                >
                  {MODE_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      Mode: {m}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {activePolyHavenModel && previewTab === '3d' && (
            <div className="px-3 py-2 rounded-[8px] bg-[var(--card)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 min-w-0">
                <Globe className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="font-semibold text-[var(--text)] truncate">
                  {activePolyHavenModel.name}
                </span>
                <span className="text-[var(--text-muted)] shrink-0">
                  Powered by Poly Haven · CC0 1.0
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={activePolyHavenModel.pageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--text-muted)] hover:text-[var(--text)] inline-flex items-center gap-1"
                >
                  Source <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setActivePolyHavenModel(null)}
                  className="px-2 py-1 rounded-[6px] bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] inline-flex items-center gap-1"
                >
                  <ArrowLeft className="w-3 h-3" />
                  Back to Sculta CAD
                </button>
              </div>
            </div>
          )}

          {previewTab === '3d' && (
            <ScultaGlbViewport
              glbBase64={result?.glbBase64}
              externalGltfUrl={activePolyHavenModel?.gltfUrl ?? null}
            />
          )}

          {previewTab === 'render' && (
            <div className="w-full h-[460px] rounded-[10px] overflow-hidden border border-[var(--border)] bg-[#0d1117] flex items-center justify-center p-2">
              {result?.pngBase64 ? (
                <img
                  src={`data:image/png;base64,${result.pngBase64}`}
                  alt="Sculta studio render"
                  className="max-w-full max-h-full object-contain rounded-[6px]"
                />
              ) : (
                <span className="text-xs text-[#8b949e]">No studio render yet.</span>
              )}
            </div>
          )}

          {previewTab === 'blueprint' && (
            <div className="w-full h-[460px] rounded-[10px] overflow-hidden border border-[var(--border)] bg-white flex items-center justify-center p-2">
              {result?.svgBase64 ? (
                <img
                  src={`data:image/svg+xml;base64,${result.svgBase64}`}
                  alt="Sculta dimensioned engineering blueprint"
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <span className="text-xs text-slate-500">No SVG blueprint yet.</span>
              )}
            </div>
          )}
        </div>

        {/* Right: Script / Inspect / Export & MCP */}
        <div className="lg:col-span-5 rounded-[10px] bg-[var(--card)] border border-[var(--border)] flex flex-col overflow-hidden">
          <div className="flex items-center border-b border-[var(--border)] px-2 pt-1.5 gap-1 overflow-x-auto">
            {(
              [
                { id: 'script' as const, label: 'Script', icon: Code2 },
                { id: 'inspect' as const, label: 'Inspect & Lint', icon: Wrench },
                { id: 'polyhaven' as const, label: 'Poly Haven', icon: Globe },
                { id: 'export' as const, label: 'Export & MCP', icon: Download },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = sideTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSideTab(t.id)}
                  className={`px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 border-b-2 -mb-px transition-colors ${
                    active
                      ? 'text-[var(--text)] border-[var(--accent)]'
                      : 'text-[var(--text-muted)] border-transparent hover:text-[var(--text)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="p-4 flex-1 overflow-y-auto max-h-[460px] space-y-3">
            {sideTab === 'script' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <FileCode2 className="w-3.5 h-3.5" />
                    Sculta-Pipe Source
                  </div>
                  <select
                    value={unit}
                    onChange={(e) => {
                      const nextUnit = e.target.value as ScultaUnit;
                      setUnit(nextUnit);
                    }}
                    className="px-2 py-1 rounded-[6px] bg-[var(--bg)] border border-[var(--border)] text-[11px] text-[var(--text)]"
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        Unit: {u}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  rows={12}
                  spellCheck={false}
                  className="w-full p-3 rounded-[8px] bg-[#0d1117] border border-[var(--border)] text-[#e6edf3] font-mono text-[11.5px] leading-relaxed focus:outline-none focus:border-[var(--accent)] resize-y"
                />

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || aiBusy}
                    onClick={() => void runEval({ strict: true })}
                    className="flex-1 px-3 py-2 rounded-[8px] text-xs font-semibold bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    Run Strict
                  </button>
                  <button
                    type="button"
                    disabled={busy || aiBusy}
                    onClick={() => void runEval({ strict: false })}
                    className="px-3 py-2 rounded-[8px] text-xs font-medium bg-[var(--bg)] text-[var(--text)] border border-[var(--border)] hover:border-[var(--accent)] disabled:opacity-50"
                  >
                    Allow Approx
                  </button>
                </div>

                {result?.observation?.warnings?.length ? (
                  <div className="p-2.5 rounded-[7px] bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-500 space-y-1">
                    {result.observation.warnings.map((w, idx) => (
                      <div key={idx}>• {w}</div>
                    ))}
                  </div>
                ) : null}
              </>
            )}

            {sideTab === 'inspect' && (
              <div className="space-y-3">
                {partEntries.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No evaluated parts yet.</p>
                ) : (
                  partEntries.map(([name, inv]) => (
                    <div
                      key={name}
                      className="p-3 rounded-[8px] bg-[var(--bg)] border border-[var(--border)] space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold font-mono text-[var(--text)]">{name}</span>
                        <span
                          className={`text-[10.5px] font-medium px-2 py-0.5 rounded-[5px] ${
                            inv.watertight
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-amber-500/15 text-amber-500'
                          }`}
                        >
                          {inv.watertight ? 'Watertight' : 'Open / Non-manifold'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                        <div className="text-[var(--text-muted)]">
                          Size ({unit}):{' '}
                          <span className="font-mono text-[var(--text)]">
                            {inv.size.map((n) => n.toFixed(1)).join('×')}
                          </span>
                        </div>
                        <div className="text-[var(--text-muted)]">
                          Volume:{' '}
                          <span className="font-mono text-[var(--text)]">{inv.volume.toFixed(1)}</span>
                        </div>
                        <div className="text-[var(--text-muted)]">
                          Surface Area:{' '}
                          <span className="font-mono text-[var(--text)]">
                            {inv.surface_area.toFixed(1)}
                          </span>
                        </div>
                        <div className="text-[var(--text-muted)]">
                          Verts / Tris:{' '}
                          <span className="font-mono text-[var(--text)]">
                            {inv.verts} / {inv.tris}
                          </span>
                        </div>
                        <div className="text-[var(--text-muted)]">
                          Non-manifold:{' '}
                          <span className="font-mono text-[var(--text)]">
                            {inv.non_manifold_edges}
                          </span>
                        </div>
                        <div className="text-[var(--text-muted)]">
                          Boundary:{' '}
                          <span className="font-mono text-[var(--text)]">{inv.boundary_edges}</span>
                        </div>
                        <div className="text-[var(--text-muted)]">
                          Euler / Genus:{' '}
                          <span className="font-mono text-[var(--text)]">
                            {inv.euler} / {inv.genus}
                          </span>
                        </div>
                        <div className="text-[var(--text-muted)]">
                          Components:{' '}
                          <span className="font-mono text-[var(--text)]">{inv.components}</span>
                        </div>
                      </div>
                    </div>
                  ))
                )}

                {result?.lint && (
                  <div className="p-3 rounded-[8px] bg-[var(--bg)] border border-[var(--border)] space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--text)]">Craftsmanship Lint</span>
                      <span className={result.lint.clean ? 'text-emerald-500 text-[11px]' : 'text-amber-500 text-[11px]'}>
                        {result.lint.clean ? 'Clean' : `${result.lint.findings.length} finding(s)`}
                      </span>
                    </div>
                    {result.lint.findings.length === 0 ? (
                      <p className="text-[11px] text-[var(--text-muted)]">
                        No geometric craftsmanship warnings detected.
                      </p>
                    ) : (
                      <ul className="space-y-1 text-[11px] text-[var(--text-muted)]">
                        {result.lint.findings.map((f, i) => (
                          <li key={i}>
                            <span className="font-mono text-[var(--text)]">{f.part}</span>: {f.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            {sideTab === 'polyhaven' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-[var(--text)]">
                    Poly Haven CC0 Import
                  </span>
                  <a
                    href="https://polyhaven.com/support-us"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                  >
                    Support Poly Haven <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="grid grid-cols-3 gap-1 p-1 rounded-[8px] bg-[var(--bg)] border border-[var(--border)]">
                  {(
                    [
                      { id: 'models' as const, label: 'Models' },
                      { id: 'textures' as const, label: 'Textures' },
                      { id: 'hdris' as const, label: 'HDRIs' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPhType(opt.id)}
                      className={`py-1.5 rounded-[6px] text-[11px] font-medium transition-colors ${
                        phType === opt.id
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {phType === 'textures' && (
                  <div className="flex items-center gap-1 flex-wrap">
                    {POLYHAVEN_TEX_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setPhCategory(cat)}
                        className={`px-2 py-0.5 rounded-[5px] text-[10.5px] border capitalize transition-colors ${
                          phCategory === cat
                            ? 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40'
                            : 'bg-[var(--bg)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text)]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadPolyHaven({ q: phQuery });
                  }}
                  className="flex gap-1.5"
                >
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={phQuery}
                      onChange={(e) => setPhQuery(e.target.value)}
                      placeholder={`Search CC0 ${phType}…`}
                      className="w-full pl-8 pr-2.5 py-1.5 rounded-[7px] bg-[var(--bg)] border border-[var(--border)] text-[11.5px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={phLoading}
                    className="px-3 py-1.5 rounded-[7px] text-[11px] font-medium bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-50"
                  >
                    Search
                  </button>
                </form>

                {phError && (
                  <div className="p-2.5 rounded-[7px] bg-red-500/10 border border-red-500/30 text-[11px] text-red-400">
                    {phError}
                  </div>
                )}

                {phLoading ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading Poly Haven {phType}…
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-[10.5px] text-[var(--text-muted)]">
                      Showing {phItems.length} of {phTotal.toLocaleString()} CC0 1.0 assets
                    </div>
                    {phItems.length === 0 ? (
                      <div className="py-8 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border)] rounded-[8px]">
                        No matching Poly Haven assets found.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {phItems.map((item) => (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-[8px] bg-[var(--bg)] border border-[var(--border)] flex gap-2.5 items-start"
                          >
                            {item.thumbnailUrl ? (
                              <img
                                src={item.thumbnailUrl}
                                alt={item.name}
                                className="w-12 h-12 rounded-[6px] object-cover border border-[var(--border)] shrink-0 bg-[#0d1117]"
                                loading="lazy"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-[6px] border border-[var(--border)] bg-[#0d1117] flex items-center justify-center shrink-0">
                                <Box className="w-4 h-4 text-[var(--text-muted)]" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[var(--text)] truncate">
                                    {item.name}
                                  </div>
                                  <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                                    {item.maxResolution ? `${item.maxResolution} · ` : ''}
                                    {item.polycount ? `${item.polycount.toLocaleString()} tris · ` : ''}
                                    CC0 1.0
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {phType === 'models' && item.previewModelUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActivePolyHavenModel({
                                        id: item.externalId,
                                        name: item.name,
                                        gltfUrl: item.previewModelUrl!,
                                        pageUrl:
                                          item.license?.sourceUrl ||
                                          `https://polyhaven.com/a/${encodeURIComponent(item.externalId)}`,
                                      });
                                      setPreviewTab('3d');
                                      setNotice(`Loaded Poly Haven CC0 model "${item.name}".`);
                                    }}
                                    className="px-2 py-1 rounded-[5px] text-[10.5px] font-medium bg-[var(--accent)] text-white hover:opacity-90"
                                  >
                                    Load in 3D
                                  </button>
                                )}
                                {item.resolutions
                                  ?.filter((r) => Boolean(r.downloadUrl))
                                  .slice(0, 3)
                                  .map((resOpt) => (
                                    <a
                                      key={resOpt.label}
                                      href={resOpt.downloadUrl}
                                      download
                                      className="px-2 py-1 rounded-[5px] text-[10.5px] bg-[var(--card)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] inline-flex items-center gap-1"
                                    >
                                      <Download className="w-2.5 h-2.5" />
                                      {resOpt.label}
                                    </a>
                                  ))}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {sideTab === 'export' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-[var(--text-muted)]">
                    Export File Name
                  </label>
                  <input
                    type="text"
                    value={filename}
                    onChange={(e) => setFilename(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-[7px] bg-[var(--bg)] border border-[var(--border)] text-xs font-mono text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  {SCULTA_EXPORT_FORMATS.map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      disabled={Boolean(exportingFormat)}
                      onClick={() => void handleExport(fmt.id)}
                      className="px-3 py-2 rounded-[8px] bg-[var(--bg)] border border-[var(--border)] hover:border-[var(--accent)] flex items-center justify-between text-left transition-colors disabled:opacity-50"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[var(--text)]">
                          Export .{fmt.ext}
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)]">{fmt.note}</div>
                      </div>
                      {exportingFormat === fmt.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                      ) : (
                        <Download className="w-4 h-4 text-[var(--text-muted)]" />
                      )}
                    </button>
                  ))}
                </div>

                {/* Local IDE MCP Config Reference */}
                <div className="pt-2 border-t border-[var(--border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--text)]">
                      Local MCP Server Config
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyMcp}
                      className="px-2 py-1 rounded-[5px] text-[10.5px] bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] inline-flex items-center gap-1 hover:border-[var(--accent)]"
                    >
                      {copiedMcp ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedMcp ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)] leading-snug">
                    For external MCP-compatible IDEs (Claude Code, Cursor, Codex), replace <code className="font-mono">/path/to/project</code> with your local folder:
                  </p>
                  <pre className="p-2.5 rounded-[7px] bg-[#0d1117] border border-[var(--border)] text-[10px] font-mono text-[#c9d1d9] overflow-x-auto">
                    {SCULTA_MCP_CONFIG_SNIPPET}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
