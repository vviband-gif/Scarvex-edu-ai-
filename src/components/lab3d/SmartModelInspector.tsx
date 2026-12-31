import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Box,
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { base64ToArrayBuffer } from '../../lib/scultaClient';
import { resilientFetch } from '../../lib/resilientFetch';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import type { ExtractedMeshInfo, ModelAnalysisResult, SimulationArchetype } from '../../types/masterModelLibrary';
import { ViewportFullscreenHud } from './ViewportFullscreenHud';

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
type LightPreset = 'studio' | 'day' | 'dark';
type CutAxis = 'off' | 'x' | 'y' | 'z';

const LIGHT_PRESETS: Record<
  LightPreset,
  { bg: string; hemiTop: number; hemiBot: number; hemiInt: number; keyInt: number; rimInt: number; gridA: number; gridB: number; exp: number }
> = {
  studio: { bg: '#111622', hemiTop: 0xeef4ff, hemiBot: 0x252d3d, hemiInt: 1.0, keyInt: 2.7, rimInt: 1.45, gridA: 0x6d5acd, gridB: 0x283244, exp: 1.1 },
  day: { bg: '#dce5f0', hemiTop: 0xffffff, hemiBot: 0x8d99aa, hemiInt: 1.35, keyInt: 3.0, rimInt: 1.0, gridA: 0x64748b, gridB: 0xc4cdd8, exp: 1.02 },
  dark: { bg: '#090b10', hemiTop: 0xc4b5fd, hemiBot: 0x0f141e, hemiInt: 0.65, keyInt: 3.1, rimInt: 1.9, gridA: 0x7c3aed, gridB: 0x1a2030, exp: 1.15 },
};

interface MeshEntry {
  mesh: THREE.Mesh;
  meshName: string;
  basePos: THREE.Vector3;
  explodeDir: THREE.Vector3;
  baseEmissive: THREE.Color | null;
  baseEmissiveInt: number;
  index: number;
}

export interface SmartModelInspectorProps {
  initialGlbBase64?: string | null;
  initialFileName?: string;
  initialTitle?: string;
}

export function SmartModelInspector({
  initialGlbBase64 = null,
  initialFileName = 'scarvex_model.glb',
  initialTitle,
}: SmartModelInspectorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string>(initialFileName);
  const [rawBuffer, setRawBuffer] = useState<ArrayBuffer | null>(null);
  const [sourceExt, setSourceExt] = useState<'glb' | 'gltf' | 'obj' | 'stl' | 'fbx'>('glb');
  const [loadingModel, setLoadingModel] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [meshList, setMeshList] = useState<ExtractedMeshInfo[]>([]);
  const [analysis, setAnalysis] = useState<ModelAnalysisResult | null>(null);
  const [selectedMeshName, setSelectedMeshName] = useState<string | null>(null);
  const [hiddenMeshes, setHiddenMeshes] = useState<Record<string, boolean>>({});
  const [isolatedMesh, setIsolatedMesh] = useState<string | null>(null);

  const [explode, setExplode] = useState(0);
  const [cutAxis, setCutAxis] = useState<CutAxis>('off');
  const [cutOffset, setCutOffset] = useState(0.5);
  const [wireframe, setWireframe] = useState(false);
  const [autoSpin, setAutoSpin] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [simPlaying, setSimPlaying] = useState(true);
  const [simSpeed, setSimSpeed] = useState(1);
  const [preset, setPreset] = useState<LightPreset>('studio');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rootGroupRef = useRef<THREE.Group | null>(null);
  const entriesRef = useRef<MeshEntry[]>([]);
  const hemiRef = useRef<THREE.HemisphereLight | null>(null);
  const keyRef = useRef<THREE.DirectionalLight | null>(null);
  const rimRef = useRef<THREE.DirectionalLight | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 100));
  const boundsRef = useRef<{ min: THREE.Vector3; max: THREE.Vector3 }>({
    min: new THREE.Vector3(-1.5, 0, -1.5),
    max: new THREE.Vector3(1.5, 3, 1.5),
  });

  const liveRef = useRef({
    explode,
    simPlaying,
    simSpeed,
    archetype: 'mechanical_rotation' as SimulationArchetype,
    autoSpin,
    showLabels,
  });
  liveRef.current = {
    explode,
    simPlaying,
    simSpeed,
    archetype: analysis?.simulationArchetype || 'mechanical_rotation',
    autoSpin,
    showLabels,
  };

  // Load initial GLB passed in from catalog/queue
  useEffect(() => {
    if (!initialGlbBase64) return;
    try {
      const buf = base64ToArrayBuffer(initialGlbBase64);
      setFileName(initialFileName || 'scarvex_generated.glb');
      setSourceExt('glb');
      setRawBuffer(buf);
      setHiddenMeshes({});
      setIsolatedMesh(null);
      setSelectedMeshName(null);
      setExplode(0);
    } catch {
      setError('Invalid generated GLB payload.');
    }
  }, [initialGlbBase64, initialFileName]);

  const disposeGroup = (group: THREE.Object3D) => {
    group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry?.dispose();
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => m?.dispose());
      }
    });
  };

  const resetCamera = useCallback(() => {
    const cam = cameraRef.current;
    const controls = controlsRef.current;
    const grp = rootGroupRef.current;
    if (!cam || !controls || !grp) return;
    const box = new THREE.Box3().setFromObject(grp);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);
    cam.position.set(center.x + maxDim * 1.15, center.y + maxDim * 0.85, center.z + maxDim * 1.25);
    controls.target.copy(center);
    controls.update();
  }, []);

  const runAnalysis = useCallback(async (fName: string, meshes: ExtractedMeshInfo[]) => {
    setAnalyzing(true);
    try {
      const resp = await resilientFetch('/api/model-library/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: fName, meshes }),
        retries: 2,
        timeoutMs: 25_000,
      });
      if (resp.ok) {
        const data = (await resp.json()) as { ok?: boolean; analysis?: ModelAnalysisResult };
        if (data.ok && data.analysis) {
          setAnalysis(data.analysis);
          setPreset(data.analysis.environmentPreset || 'studio');
        }
      }
    } catch {
      // keep silent; UI still displays real mesh geometry inspection
    } finally {
      setAnalyzing(false);
    }
  }, []);

  // Init WebGL viewport once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const safe = createSafeWebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    if (!safe.renderer) {
      setError(`WebGL unavailable (${safe.reason}).`);
      return;
    }
    const renderer = safe.renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = LIGHT_PRESETS.studio.exp;
    renderer.shadowMap.enabled = true;
    renderer.localClippingEnabled = false;
    renderer.setSize(host.clientWidth || 640, host.clientHeight || 420);
    host.innerHTML = '';
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(LIGHT_PRESETS.studio.bg);
    sceneRef.current = scene;
    const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const cam = new THREE.PerspectiveCamera(42, (host.clientWidth || 640) / Math.max(1, host.clientHeight || 420), 0.05, 400);
    cam.position.set(4.2, 3.0, 4.6);
    cameraRef.current = cam;

    const controls = new OrbitControls(cam, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.2;
    controlsRef.current = controls;

    const hemi = new THREE.HemisphereLight(LIGHT_PRESETS.studio.hemiTop, LIGHT_PRESETS.studio.hemiBot, LIGHT_PRESETS.studio.hemiInt);
    scene.add(hemi);
    hemiRef.current = hemi;

    const key = new THREE.DirectionalLight(0xfff5e4, LIGHT_PRESETS.studio.keyInt);
    key.position.set(6, 9, 6);
    key.castShadow = true;
    scene.add(key);
    keyRef.current = key;

    const rim = new THREE.DirectionalLight(0xa78bfa, LIGHT_PRESETS.studio.rimInt);
    rim.position.set(-6, 5, -6);
    scene.add(rim);
    rimRef.current = rim;

    const grid = new THREE.GridHelper(12, 24, LIGHT_PRESETS.studio.gridA, LIGHT_PRESETS.studio.gridB);
    scene.add(grid);
    gridRef.current = grid;

    // Click-to-select raycaster
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist > 6 || !entriesRef.current.length) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, cam);
      const visibleMeshes = entriesRef.current.map((en) => en.mesh).filter((m) => m.visible);
      const hits = raycaster.intersectObjects(visibleMeshes, false);
      if (hits.length > 0) {
        const hitMesh = hits[0].object as THREE.Mesh;
        const entry = entriesRef.current.find((en) => en.mesh === hitMesh);
        if (entry) setSelectedMeshName(entry.meshName);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const detachCtx = attachWebGLContextListeners(
      renderer.domElement,
      () => setError('WebGL context lost.'),
      () => setError(null),
    );

    const ro = new ResizeObserver(() => {
      const w = Math.max(200, host.clientWidth);
      const h = Math.max(240, host.clientHeight);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(host);

    let rafId = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const t = clock.getElapsedTime();
      const { explode: ex, simPlaying: play, simSpeed: spd, archetype, autoSpin: spin } = liveRef.current;
      controls.autoRotate = spin && !play;

      // Apply exploded view + gentle domain-specific simulation offsets
      const grp = rootGroupRef.current;
      if (grp) {
        const entries = entriesRef.current;
        for (let i = 0; i < entries.length; i++) {
          const en = entries[i];
          const expOffset = en.explodeDir.clone().multiplyScalar(ex * 2.1);
          en.mesh.position.copy(en.basePos).add(expOffset);

          if (play && archetype !== 'static_inspect') {
            const phase = t * spd * 1.4;
            if (archetype === 'biological_pulse') {
              const beat = 1 + 0.045 * Math.pow(Math.max(0, Math.sin(phase * 1.8)), 4);
              grp.scale.setScalar(beat);
            } else if (archetype === 'engine_reciprocating') {
              if (i % 2 === 0) en.mesh.position.y += Math.sin(phase * 2.4 + i) * 0.14;
              else en.mesh.rotation.y = phase * 1.2;
            } else if (archetype === 'robotics_articulation') {
              en.mesh.rotation.z = Math.sin(phase + i * 0.8) * 0.12;
            } else if (archetype === 'harmonic_wave') {
              en.mesh.position.y += Math.sin(phase * 1.6 + i * 0.7) * 0.16;
            } else if (archetype === 'orbital_mechanics') {
              grp.rotation.y = phase * 0.35;
              en.mesh.rotation.y = phase * 0.9;
            } else if (archetype === 'fluid_convection') {
              en.mesh.position.y += Math.sin(phase * 1.1 + i * 1.2) * 0.09;
            } else if (archetype === 'mechanical_rotation') {
              grp.rotation.y = phase * 0.45;
            }
          }
        }
      }
      controls.update();
      renderer.render(scene, cam);

      // Direct-DOM 3D-to-2D part label projection (zero React re-render overhead)
      const cw = host.clientWidth || 640;
      const ch = host.clientHeight || 420;
      const projV = new THREE.Vector3();
      const ents = entriesRef.current;
      for (let i = 0; i < Math.min(ents.length, 10); i++) {
        const en = ents[i];
        const el = labelRefs.current[en.meshName];
        if (!el) continue;
        if (!liveRef.current.showLabels || !en.mesh.visible) {
          el.style.opacity = '0';
          continue;
        }
        en.mesh.getWorldPosition(projV);
        projV.project(cam);
        if (projV.z < -1 || projV.z > 1) {
          el.style.opacity = '0';
          continue;
        }
        el.style.left = `${(projV.x * 0.5 + 0.5) * cw}px`;
        el.style.top = `${(-projV.y * 0.5 + 0.5) * ch}px`;
        el.style.opacity = '1';
      }
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      detachCtx();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      if (rootGroupRef.current) {
        scene.remove(rootGroupRef.current);
        disposeGroup(rootGroupRef.current);
        rootGroupRef.current = null;
      }
      controls.dispose();
      env.dispose();
      disposeSafeWebGLRenderer(renderer, host);
    };
  }, []);

  // Sync light preset
  useEffect(() => {
    const p = LIGHT_PRESETS[preset];
    if (sceneRef.current) sceneRef.current.background = new THREE.Color(p.bg);
    if (rendererRef.current) rendererRef.current.toneMappingExposure = p.exp;
    if (hemiRef.current) {
      hemiRef.current.color.setHex(p.hemiTop);
      hemiRef.current.groundColor.setHex(p.hemiBot);
      hemiRef.current.intensity = p.hemiInt;
    }
    if (keyRef.current) keyRef.current.intensity = p.keyInt;
    if (rimRef.current) rimRef.current.intensity = p.rimInt;
    if (gridRef.current) {
      const gm = gridRef.current.material;
      if (Array.isArray(gm)) {
        if (gm[0] && 'color' in gm[0]) (gm[0] as THREE.LineBasicMaterial).color.setHex(p.gridA);
        if (gm[1] && 'color' in gm[1]) (gm[1] as THREE.LineBasicMaterial).color.setHex(p.gridB);
      }
    }
  }, [preset]);

  // Sync cutaway clipping plane
  useEffect(() => {
    const r = rendererRef.current;
    if (!r) return;
    if (cutAxis === 'off') {
      r.localClippingEnabled = false;
      entriesRef.current.forEach((en) => {
        const mats = Array.isArray(en.mesh.material) ? en.mesh.material : [en.mesh.material];
        mats.forEach((m) => {
          m.clippingPlanes = [];
          m.needsUpdate = true;
        });
      });
      return;
    }
    const { min, max } = boundsRef.current;
    const plane = clipPlaneRef.current;
    if (cutAxis === 'x') plane.set(new THREE.Vector3(-1, 0, 0), THREE.MathUtils.lerp(min.x, max.x, cutOffset));
    if (cutAxis === 'y') plane.set(new THREE.Vector3(0, -1, 0), THREE.MathUtils.lerp(min.y, max.y, cutOffset));
    if (cutAxis === 'z') plane.set(new THREE.Vector3(0, 0, -1), THREE.MathUtils.lerp(min.z, max.z, cutOffset));
    r.localClippingEnabled = true;
    entriesRef.current.forEach((en) => {
      const mats = Array.isArray(en.mesh.material) ? en.mesh.material : [en.mesh.material];
      mats.forEach((m) => {
        m.clippingPlanes = [plane];
        m.side = THREE.DoubleSide;
        m.needsUpdate = true;
      });
    });
  }, [cutAxis, cutOffset, meshList]);

  // Sync wireframe, visibility, isolate, and selection highlight
  useEffect(() => {
    for (const en of entriesRef.current) {
      const hidden = isolatedMesh ? en.meshName !== isolatedMesh : Boolean(hiddenMeshes[en.meshName]);
      en.mesh.visible = !hidden;
      const isSelected = en.meshName === selectedMeshName;
      const mats = Array.isArray(en.mesh.material) ? en.mesh.material : [en.mesh.material];
      mats.forEach((m) => {
        if ('wireframe' in m) (m as THREE.MeshStandardMaterial).wireframe = wireframe;
        if (m instanceof THREE.MeshStandardMaterial && 'emissive' in m) {
          if (isSelected) {
            m.emissive.setHex(0x8b5cf6);
            m.emissiveIntensity = 0.45;
          } else if (en.baseEmissive) {
            m.emissive.copy(en.baseEmissive);
            m.emissiveIntensity = en.baseEmissiveInt;
          }
        }
      });
    }
  }, [wireframe, hiddenMeshes, isolatedMesh, selectedMeshName, meshList]);

  // Parse uploaded/passed buffer (GLB, GLTF, OBJ, STL, FBX)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !rawBuffer) return;

    setLoadingModel(true);
    setError(null);
    if (rootGroupRef.current) {
      scene.remove(rootGroupRef.current);
      disposeGroup(rootGroupRef.current);
      rootGroupRef.current = null;
    }
    entriesRef.current = [];

    const finalizeObject = (obj: THREE.Object3D) => {
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const scale = 3.2 / maxDim;

      const wrapper = new THREE.Group();
      obj.scale.setScalar(scale);
      obj.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      wrapper.add(obj);
      scene.add(wrapper);
      rootGroupRef.current = wrapper;

      const normBox = new THREE.Box3().setFromObject(wrapper);
      boundsRef.current = { min: normBox.min.clone(), max: normBox.max.clone() };
      const assemblyCenter = normBox.getCenter(new THREE.Vector3());

      const extracted: ExtractedMeshInfo[] = [];
      const entries: MeshEntry[] = [];
      const usedNames = new Set<string>();
      let idx = 0;

      wrapper.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (!child.geometry.attributes.normal) child.geometry.computeVertexNormals();
          const rawName = child.name?.trim() || `component_${idx + 1}`;
          let name = rawName;
          let dup = 2;
          while (usedNames.has(name)) {
            name = `${rawName}_${dup++}`;
          }
          usedNames.add(name);

          const mBox = new THREE.Box3().setFromObject(child);
          const mCenter = mBox.getCenter(new THREE.Vector3());
          const mSize = mBox.getSize(new THREE.Vector3());
          let dir = mCenter.clone().sub(assemblyCenter);
          if (dir.lengthSq() < 0.0001) dir = new THREE.Vector3(Math.cos(idx), 0.35, Math.sin(idx));
          dir.normalize();

          const mat0 = Array.isArray(child.material) ? child.material[0] : child.material;
          const std = mat0 instanceof THREE.MeshStandardMaterial ? mat0 : null;
          if (std) std.envMapIntensity = 1.45;

          const geom = child.geometry;
          const verts = geom.attributes.position?.count || 0;
          const tris = geom.index ? Math.round(geom.index.count / 3) : Math.round(verts / 3);

          extracted.push({
            meshName: name,
            vertices: verts,
            triangles: tris,
            materialName: mat0?.name || (std ? 'PBR Standard' : 'Material'),
            dimensions: [mSize.x, mSize.y, mSize.z],
            position: [child.position.x, child.position.y, child.position.z],
            colorHex: std ? `#${std.color.getHexString()}` : undefined,
          });

          entries.push({
            mesh: child,
            meshName: name,
            basePos: child.position.clone(),
            explodeDir: dir,
            baseEmissive: std ? std.emissive.clone() : null,
            baseEmissiveInt: std ? std.emissiveIntensity : 0,
            index: idx,
          });
          idx += 1;
        }
      });

      entriesRef.current = entries;
      setMeshList(extracted);
      setLoadingModel(false);
      resetCamera();
      void runAnalysis(initialTitle || fileName, extracted);
    };

    try {
      if (sourceExt === 'glb' || sourceExt === 'gltf') {
        new GLTFLoader().parse(
          rawBuffer,
          '',
          (gltf) => finalizeObject(gltf.scene || gltf.scenes[0]),
          (err) => {
            setError(err instanceof Error ? err.message : 'Unable to parse GLB/GLTF file.');
            setLoadingModel(false);
          },
        );
      } else if (sourceExt === 'obj') {
        const text = new TextDecoder().decode(rawBuffer);
        const obj = new OBJLoader().parse(text);
        obj.traverse((c) => {
          if (c instanceof THREE.Mesh && !c.material) {
            c.material = new THREE.MeshStandardMaterial({ color: 0xaab4c4, roughness: 0.32, metalness: 0.7 });
          }
        });
        finalizeObject(obj);
      } else if (sourceExt === 'stl') {
        const geom = new STLLoader().parse(rawBuffer);
        const mesh = new THREE.Mesh(
          geom,
          new THREE.MeshStandardMaterial({ color: 0xb0bccd, roughness: 0.28, metalness: 0.78 }),
        );
        mesh.name = fileName.replace(/\.stl$/i, '') || 'stl_mesh';
        finalizeObject(mesh);
      } else if (sourceExt === 'fbx') {
        const obj = new FBXLoader().parse(rawBuffer, '');
        finalizeObject(obj);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unsupported or corrupted 3D model.');
      setLoadingModel(false);
    }
  }, [rawBuffer, sourceExt, fileName, initialTitle, resetCamera, runAnalysis]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const f = e.target.files?.[0];
    if (!f) return;
    const ext = f.name.split('.').pop()?.toLowerCase();
    if (!ext || !['glb', 'gltf', 'obj', 'stl', 'fbx'].includes(ext)) {
      setError('Supported formats: .glb, .gltf, .obj, .stl, .fbx');
      return;
    }
    if (f.size > MAX_UPLOAD_BYTES) {
      setError('File exceeds 20 MB browser safety limit.');
      return;
    }
    const buf = await f.arrayBuffer();
    setFileName(f.name);
    setSourceExt(ext as 'glb' | 'gltf' | 'obj' | 'stl' | 'fbx');
    setHiddenMeshes({});
    setIsolatedMesh(null);
    setSelectedMeshName(null);
    setExplode(0);
    setCutAxis('off');
    setRawBuffer(buf);
    e.target.value = '';
  };

  const selectedPartInfo = useMemo(() => {
    if (!selectedMeshName) return null;
    const found = analysis?.parts.find((p) => p.meshName === selectedMeshName);
    const raw = meshList.find((m) => m.meshName === selectedMeshName);
    return {
      label: found?.label || selectedMeshName,
      description: found?.description || (raw ? `${raw.triangles.toLocaleString()} triangles` : ''),
      fn: found?.function || 'Sub-component inside the inspected 3D assembly.',
      connections: found?.connections || [],
      materialNote: found?.materialNote || raw?.materialName || 'PBR shader',
      mesh: raw,
    };
  }, [selectedMeshName, analysis, meshList]);

  const totalTris = useMemo(() => meshList.reduce((s, m) => s + m.triangles, 0), [meshList]);

  return (
    <div className="space-y-4">
      {/* Top Upload & Model Identity Header */}
      <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Sparkles className="w-4 h-4 text-[#a78bfa]" />
            <h3 className="text-sm font-semibold text-[var(--text)]">
              Smart 3D Model Inspector &amp; Simulator
            </h3>
            <span className="px-2 py-0.5 rounded-[5px] text-[10px] font-mono bg-[#7c3aed]/15 text-[#c4b5fd] border border-[#7c3aed]/35">
              GLB · GLTF · OBJ · STL · FBX
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Upload any 3D model to automatically identify parts, inspect cutaways/exploded views, and run domain-matched simulations — no API key required.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".glb,.gltf,.obj,.stl,.fbx"
            onChange={(e) => void handleFileUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-[8px] bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload 3D Model
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-[8px] bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Main Split Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 space-y-3">
          <div
            className={`overflow-hidden bg-[#111622] ${
              isFullscreen
                ? 'fixed inset-0 z-[70] w-screen h-dvh rounded-none border-0'
                : 'relative rounded-[12px] border border-[var(--border)] h-[420px]'
            }`}
          >
            <div ref={hostRef} className="w-full h-full" />

            {/* Floating 3D-Projected Part Labels */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
              {meshList.slice(0, 10).map((m) => {
                const matched = analysis?.parts?.find((p) => p.meshName === m.meshName);
                const prettyName =
                  matched?.label ||
                  m.meshName
                    .replace(/[_-]+/g, ' ')
                    .replace(/\b\w/g, (c) => c.toUpperCase());
                const isSelected = selectedMeshName === m.meshName;
                return (
                  <div
                    key={m.meshName}
                    ref={(el) => {
                      labelRefs.current[m.meshName] = el;
                    }}
                    style={{ opacity: 0, transform: 'translate(-50%, -120%)' }}
                    className={`absolute inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md backdrop-blur-md border text-[10px] font-medium whitespace-nowrap transition-opacity duration-150 ${
                      isSelected
                        ? 'bg-[#7c3aed]/85 border-[#c4b5fd] text-white shadow-[0_0_12px_rgba(124,58,237,0.6)]'
                        : 'bg-black/75 border-white/15 text-[#eef1f5]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isSelected ? 'bg-white' : 'bg-[#a78bfa] shadow-[0_0_6px_#a78bfa]'
                      }`}
                    />
                    {prettyName}
                  </div>
                );
              })}
            </div>

            {/* Top-Right Studio Controls */}
            <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1 flex-wrap justify-end">
              <div className="inline-flex rounded-[6px] overflow-hidden border border-[#30363d] bg-[#161b22]">
                {(['studio', 'day', 'dark'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPreset(p)}
                    className={`px-2 py-1 text-[10.5px] font-medium capitalize ${
                      preset === p ? 'bg-[#7c3aed] text-white' : 'text-[#c9d1d9] hover:text-white'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowLabels((v) => !v)}
                className={`px-2 py-1 rounded-[6px] text-[10.5px] font-medium border ${
                  showLabels ? 'bg-[#7c3aed] text-white border-[#8b5cf6]' : 'bg-[#161b22] text-[#e6edf3] border-[#30363d]'
                }`}
              >
                Labels
              </button>
              <button
                type="button"
                onClick={() => setAutoSpin((s) => !s)}
                className={`px-2 py-1 rounded-[6px] text-[10.5px] font-medium border ${
                  autoSpin ? 'bg-[#7c3aed] text-white border-[#8b5cf6]' : 'bg-[#161b22] text-[#e6edf3] border-[#30363d]'
                }`}
              >
                Spin
              </button>
              <button
                type="button"
                onClick={() => setWireframe((w) => !w)}
                className={`px-2 py-1 rounded-[6px] text-[10.5px] font-medium border ${
                  wireframe ? 'bg-[#7c3aed] text-white border-[#8b5cf6]' : 'bg-[#161b22] text-[#e6edf3] border-[#30363d]'
                }`}
              >
                Wire
              </button>
              <button
                type="button"
                onClick={resetCamera}
                className="px-2 py-1 rounded-[6px] text-[10.5px] font-medium bg-[#161b22] text-[#e6edf3] border border-[#30363d] inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => setIsFullscreen((f) => !f)}
                title={isFullscreen ? 'Exit fullscreen' : 'Open fullscreen'}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Open fullscreen'}
                className={`p-1 rounded-[6px] border ${
                  isFullscreen ? 'bg-white text-black border-white' : 'bg-[#161b22] text-[#e6edf3] border-[#30363d]'
                }`}
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>

            {!rawBuffer && !loadingModel && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center px-6 pointer-events-none">
                <Box className="w-8 h-8 text-[#a78bfa]/70" />
                <p className="text-xs font-medium text-[#e6edf3]">
                  Drop or upload a .GLB, .GLTF, .OBJ, .STL, or .FBX file
                </p>
                <p className="text-[11px] text-[#9ca3af] max-w-sm">
                  Or click &ldquo;Generate GLB&rdquo; on any engineering model in the 1,080+ library to inspect it live here.
                </p>
              </div>
            )}

            {(loadingModel || analyzing) && (
              <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-[7px] bg-[#161b22] border border-[#30363d] text-[11px] text-[#e6edf3] inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#a78bfa]" />
                {loadingModel ? 'Parsing 3D geometry…' : 'Identifying parts & simulation…'}
              </div>
            )}

            <ViewportFullscreenHud
              isFullscreen={isFullscreen}
              onToggleFullscreen={() => setIsFullscreen((f) => !f)}
              showFullscreenButton={false}
              toolsPositionClass="bottom-3 right-3"
              title="Inspector Adjustments & Tools"
              showLabels={showLabels}
              onToggleLabels={() => setShowLabels((v) => !v)}
              autoRotate={autoSpin}
              onToggleAutoRotate={() => setAutoSpin((s) => !s)}
              wireframe={wireframe}
              onToggleWireframe={() => setWireframe((w) => !w)}
              onResetView={resetCamera}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-zinc-300">
                  <span>Explode Assembly</span>
                  <span className="font-mono text-white">{Math.round(explode * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={explode}
                  onChange={(e) => setExplode(Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-zinc-300">
                  <span>Cutaway Slice ({cutAxis.toUpperCase()})</span>
                  <span className="font-mono text-white">{Math.round(cutOffset * 100)}%</span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(['off', 'x', 'y', 'z'] as const).map((ax) => (
                    <button
                      key={ax}
                      type="button"
                      onClick={() => setCutAxis(ax)}
                      className={`rounded-md border py-1 text-[10px] uppercase font-medium ${
                        cutAxis === ax ? 'border-white/50 bg-white text-black' : 'border-white/15 bg-white/5 text-zinc-200'
                      }`}
                    >
                      {ax}
                    </button>
                  ))}
                </div>
                {cutAxis !== 'off' && (
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={cutOffset}
                    onChange={(e) => setCutOffset(Number(e.target.value))}
                    className="w-full accent-violet-500"
                  />
                )}
              </div>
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
              <button
                type="button"
                onClick={() => setSimPlaying((s) => !s)}
                className="w-full rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-[11px] font-medium text-white hover:bg-white/10"
              >
                {simPlaying ? 'Pause Motion' : 'Play Motion'}
              </button>
            </ViewportFullscreenHud>
          </div>

          {/* Interactive Inspection Sliders (Explode, Cutaway, Simulation) */}
          <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--text)] inline-flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-[#a78bfa]" /> Exploded View
                </span>
                <span className="font-mono text-[var(--text-muted)]">{Math.round(explode * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={explode}
                onChange={(e) => setExplode(Number(e.target.value))}
                className="w-full accent-[#7c3aed]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--text)] inline-flex items-center gap-1">
                  <Scissors className="w-3.5 h-3.5 text-[#a78bfa]" /> Cutaway Slice
                </span>
                <div className="inline-flex gap-0.5">
                  {(['off', 'x', 'y', 'z'] as const).map((ax) => (
                    <button
                      key={ax}
                      type="button"
                      onClick={() => setCutAxis(ax)}
                      className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-mono ${
                        cutAxis === ax ? 'bg-[#7c3aed] text-white' : 'bg-[var(--surface)] text-[var(--text-muted)]'
                      }`}
                    >
                      {ax}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.95}
                step={0.02}
                disabled={cutAxis === 'off'}
                value={cutOffset}
                onChange={(e) => setCutOffset(Number(e.target.value))}
                className="w-full accent-[#7c3aed] disabled:opacity-40"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--text)]">Simulation</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSimPlaying((p) => !p)}
                    className="px-2 py-0.5 rounded bg-[#7c3aed]/15 border border-[#7c3aed]/35 text-[#c4b5fd] text-[10px] inline-flex items-center gap-1"
                  >
                    {simPlaying ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                    {simPlaying ? 'Pause' : 'Play'}
                  </button>
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">{simSpeed.toFixed(1)}×</span>
                </div>
              </div>
              <input
                type="range"
                min={0.2}
                max={2.5}
                step={0.1}
                value={simSpeed}
                onChange={(e) => setSimSpeed(Number(e.target.value))}
                className="w-full accent-[#7c3aed]"
              />
            </div>
          </div>

          {/* Selected Part Detail Banner */}
          {selectedPartInfo && (
            <div className="rounded-[12px] bg-[var(--card)] border border-[#7c3aed]/40 p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Crosshair className="w-3.5 h-3.5 text-[#a78bfa]" />
                  <span className="text-xs font-semibold text-[var(--text)]">{selectedPartInfo.label}</span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">
                    {selectedPartInfo.materialNote}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setIsolatedMesh((cur) => (cur === selectedMeshName ? null : selectedMeshName))
                    }
                    className="px-2 py-0.5 rounded text-[10px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]"
                  >
                    {isolatedMesh === selectedMeshName ? 'Show All' : 'Isolate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMeshName(null)}
                    className="px-2 py-0.5 rounded text-[10px] text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">{selectedPartInfo.description}</p>
              <p className="text-[11px] text-[var(--text)]">
                <strong>Function:</strong> {selectedPartInfo.fn}
              </p>
              {selectedPartInfo.connections.length > 0 && (
                <p className="text-[10.5px] text-[var(--text-muted)]">
                  <strong>Connected to:</strong> {selectedPartInfo.connections.join(', ')}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right: AI Identity + Part Hierarchy */}
        <div className="lg:col-span-4 space-y-3">
          {analysis && (
            <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#a78bfa]">
                  {analysis.category}
                </span>
                <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 inline-flex items-center gap-1">
                  <ShieldCheck className="w-2.5 h-2.5" />
                  {analysis.isRealPhysics ? 'Physics Kinematics' : 'Educational Approximation'}
                </span>
              </div>
              <h4 className="text-sm font-semibold text-[var(--text)]">{analysis.identifiedName}</h4>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">{analysis.purpose}</p>
              <p className="text-[10.5px] text-[var(--text-muted)] border-t border-[var(--border)] pt-2">
                {analysis.physicsDisclosure}
              </p>
              <div className="text-[10px] font-mono text-[var(--text-dim)]">
                {meshList.length} parts · {totalTris.toLocaleString()} tris · {analysis.modelUsed}
              </div>
            </div>
          )}

          <div className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-[var(--text)]">
                Detected Components ({meshList.length})
              </h4>
              {isolatedMesh && (
                <button
                  type="button"
                  onClick={() => setIsolatedMesh(null)}
                  className="text-[10px] text-[#a78bfa] hover:underline"
                >
                  Exit Isolate
                </button>
              )}
            </div>
            <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
              {meshList.length === 0 ? (
                <p className="text-[11px] text-[var(--text-muted)] py-4 text-center">
                  No components loaded yet.
                </p>
              ) : (
                meshList.map((m) => {
                  const active = selectedMeshName === m.meshName;
                  const hidden = Boolean(hiddenMeshes[m.meshName]);
                  const partMeta = analysis?.parts.find((p) => p.meshName === m.meshName);
                  return (
                    <div
                      key={m.meshName}
                      className={`rounded-[8px] border px-2.5 py-2 flex items-center justify-between gap-2 transition-colors ${
                        active
                          ? 'border-[#7c3aed] bg-[#7c3aed]/12'
                          : 'border-[var(--border)] bg-[var(--surface)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedMeshName(m.meshName)}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="text-[11.5px] font-medium text-[var(--text)] truncate">
                          {partMeta?.label || m.meshName}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)]">
                          {m.triangles.toLocaleString()} tris
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setHiddenMeshes((prev) => ({ ...prev, [m.meshName]: !prev[m.meshName] }))
                        }
                        title={hidden ? 'Show part' : 'Hide part'}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text)]"
                      >
                        {hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
