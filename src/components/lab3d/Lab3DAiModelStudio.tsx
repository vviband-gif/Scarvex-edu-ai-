import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import {
  Box,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Tag,
  Upload,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  generateProcedural3DBlueprint,
  type Procedural3DBlueprint,
  type Procedural3DPart,
} from '../../lib/nextGenClient';
import { recordVerifiedProgressEvent } from '../../lib/progressTracker';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { WebGLFallbackView } from '../WebGLFallbackView';
import { ScultaCadView } from './ScultaCadView';
import { updateProjectedLabelEl } from '../../lib/lab3dLabels';
import { ViewportFullscreenHud } from './ViewportFullscreenHud';


function createPartGeometry(shape: Procedural3DPart['shape']): THREE.BufferGeometry {
  switch (shape) {
    case 'sphere':
      return new THREE.SphereGeometry(0.6, 32, 24);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1.0, 24);
    case 'cone':
      return new THREE.ConeGeometry(0.55, 1.1, 24);
    case 'torus':
      return new THREE.TorusGeometry(0.65, 0.16, 16, 40);
    case 'capsule':
      return new THREE.CapsuleGeometry(0.35, 0.7, 12, 20);
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(0.65, 0);
    case 'ring':
      return new THREE.TorusGeometry(0.8, 0.08, 12, 48);
    case 'box':
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

function parseSafePartColor(raw: string): number {
  const clean = (raw || '#94A3B8').trim();
  const match = clean.match(/^#([0-9a-fA-F]{6})$/);
  if (!match) return 0x94a3b8;
  return parseInt(match[1], 16);
}

export function Lab3DAiModelStudio() {
  const { activeUid, pdfs, saveEcosystemRecord, awardXp } = useStudy();

  const [studioEngine, setStudioEngine] = useState<'procedural' | 'sculta'>('sculta');
  const [genMode, setGenMode] = useState<'text' | 'topic' | 'pdf' | 'image'>('text');
  const [prompt, setPrompt] = useState('');
  const [selectedPdfId, setSelectedPdfId] = useState('');
  const [imageBase64, setImageBase64] = useState('');
  const [imageMime, setImageMime] = useState('image/png');
  const [imageName, setImageName] = useState('');

  const [blueprint, setBlueprint] = useState<Procedural3DBlueprint | null>(null);
  const [isAiGenerated, setIsAiGenerated] = useState(false);
  const [modelMeta, setModelMeta] = useState<string>('No Model Loaded');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Interactive 3D controls
  const [playing, setPlaying] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [simValues, setSimValues] = useState<Record<string, number>>({});
  const [selectedPart, setSelectedPart] = useState<Procedural3DPart | null>(null);
  const [arSupported, setArSupported] = useState<boolean | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Real progress tracking
  const [elapsedSec, setElapsedSec] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<Record<number, boolean>>({});
  const [vivaAnswers, setVivaAnswers] = useState<Record<number, number>>({});
  const [vivaSubmitted, setVivaSubmitted] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const labelElsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const stateRef = useRef({ playing, wireframe, showLabels, explodeFactor, simValues, selectedPartId: '' });
  stateRef.current = {
    playing,
    wireframe,
    showLabels,
    explodeFactor,
    simValues,
    selectedPartId: selectedPart?.id || '',
  };

  // Detect WebXR AR support honestly
  useEffect(() => {
    let active = true;
    const xr = (navigator as unknown as { xr?: { isSessionSupported?: (m: string) => Promise<boolean> } }).xr;
    if (!xr?.isSessionSupported) {
      setArSupported(false);
      return;
    }
    xr.isSessionSupported('immersive-ar')
      .then((ok) => {
        if (active) setArSupported(Boolean(ok));
      })
      .catch(() => {
        if (active) setArSupported(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Track real elapsed seconds in active studio session
  useEffect(() => {
    if (!blueprint) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [blueprint]);

  // Build & run Three.js scene whenever blueprint changes
  const [webglRetryNonce, setWebglRetryNonce] = useState(0);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !blueprint) return;

    const safe = createSafeWebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    if (!safe.renderer) {
      setWebglError(safe.reason);
      return;
    }
    setWebglError(null);

    const renderer = safe.renderer;
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a0a);

    const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setWebglError('WebGL context lost in browser GPU process.'),
      () => setWebglError(null),
    );

    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 420),
      0.1,
      100,
    );
    camera.position.set(4.2, 2.8, 5.2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 1.6;
    controls.maxDistance = 18;
    controlsRef.current = controls;

    // Three-point studio lighting with cool fill & warm key
    scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x1e293b, 0.95));
    const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.75);
    keyLight.position.set(5.5, 7.5, 5.2);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xaad0ff, 0.95);
    fillLight.position.set(-6, 3.5, 4);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.45);
    rimLight.position.set(-5, 4, -5.5);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(10, 20, 0x475569, 0x1e293b);
    grid.position.y = -2.0;
    scene.add(grid);

    const rootGroup = new THREE.Group();
    rootGroup.name = blueprint.title || 'SCARVEX_3D_Model';
    scene.add(rootGroup);
    modelGroupRef.current = rootGroup;

    const meshMeta: Array<{
      mesh: THREE.Mesh;
      part: Procedural3DPart;
      basePos: THREE.Vector3;
      baseRot: THREE.Euler;
      baseScale: THREE.Vector3;
      material: THREE.MeshStandardMaterial;
    }> = [];

    for (const part of blueprint.parts) {
      const geo = createPartGeometry(part.shape);
      const colorHex = parseSafePartColor(part.shade);
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        metalness: typeof part.metalness === 'number' ? Math.max(0, Math.min(0.95, part.metalness)) : 0.35,
        roughness: typeof part.roughness === 'number' ? Math.max(0.08, Math.min(0.95, part.roughness)) : 0.38,
        envMapIntensity: 1.45,
        transparent: typeof part.opacity === 'number' && part.opacity < 0.99,
        opacity: typeof part.opacity === 'number' ? Math.max(0.15, Math.min(1, part.opacity)) : 1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = part.name;
      const bp = Array.isArray(part.position) && part.position.length === 3 ? part.position : [0, 0, 0];
      const br = Array.isArray(part.rotation) && part.rotation.length === 3 ? part.rotation : [0, 0, 0];
      const bs = Array.isArray(part.scale) && part.scale.length === 3 ? part.scale : [1, 1, 1];
      mesh.position.set(Number(bp[0]) || 0, Number(bp[1]) || 0, Number(bp[2]) || 0);
      mesh.rotation.set(Number(br[0]) || 0, Number(br[1]) || 0, Number(br[2]) || 0);
      mesh.scale.set(
        Math.max(0.08, Math.min(5, Number(bs[0]) || 1)),
        Math.max(0.08, Math.min(5, Number(bs[1]) || 1)),
        Math.max(0.08, Math.min(5, Number(bs[2]) || 1)),
      );
      mesh.userData = { partId: part.id };
      rootGroup.add(mesh);
      meshMeta.push({
        mesh,
        part,
        basePos: mesh.position.clone(),
        baseRot: mesh.rotation.clone(),
        baseScale: mesh.scale.clone(),
        material: mat,
      });
    }

    // Raycaster for click-to-inspect components
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };
    const onPointerUp = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(
        meshMeta.map((m) => m.mesh),
        false,
      );
      if (hits.length > 0) {
        const hitId = hits[0].object.userData?.partId;
        const found = blueprint.parts.find((p) => p.id === hitId) || null;
        setSelectedPart(found);
      } else {
        setSelectedPart(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const st = stateRef.current;

      const paramValues = Object.values(st.simValues);
      const avgParam = paramValues.length > 0 ? paramValues.reduce((a, b) => a + b, 0) / paramValues.length / 50 : 0.6;

      if (st.playing) {
        rootGroup.rotation.y += 0.004 * Math.max(0.2, avgParam);
      }

      for (const item of meshMeta) {
        item.material.wireframe = st.wireframe;
        const isSel = st.selectedPartId === item.part.id;
        item.material.emissive.setHex(isSel ? 0x52525b : 0x000000);
        item.material.emissiveIntensity = isSel ? 0.85 : 0;

        const dir = item.basePos.lengthSq() > 0.001 ? item.basePos.clone().normalize() : new THREE.Vector3(0, 1, 0);
        const explodeOffset = dir.multiplyScalar(st.explodeFactor * 1.4);
        item.mesh.position.copy(item.basePos).add(explodeOffset);

        if (st.playing) {
          if (item.part.animate === 'spin_y') {
            item.mesh.rotation.y = item.baseRot.y + t * (1.2 * Math.max(0.3, avgParam));
          } else if (item.part.animate === 'spin_x') {
            item.mesh.rotation.x = item.baseRot.x + t * (1.2 * Math.max(0.3, avgParam));
          } else if (item.part.animate === 'bob_y') {
            item.mesh.position.y += Math.sin(t * 2.4 + item.basePos.x) * 0.09 * Math.max(0.25, avgParam);
          } else if (item.part.animate === 'pulse') {
            const p = 1 + Math.sin(t * 2.5) * 0.05 * Math.max(0.25, avgParam);
            item.mesh.scale.copy(item.baseScale).multiplyScalar(p);
          } else if (item.part.animate === 'orbit_y') {
            const r = Math.hypot(item.basePos.x, item.basePos.z) || 1.1;
            const ang = Math.atan2(item.basePos.z, item.basePos.x) + t * 0.8 * Math.max(0.25, avgParam);
            item.mesh.position.x = Math.cos(ang) * r + explodeOffset.x;
            item.mesh.position.z = Math.sin(ang) * r + explodeOffset.z;
          }
        }
      }

      controls.update();
      renderer.render(scene, camera);
      const cw = container.clientWidth || 640;
      const ch = container.clientHeight || 420;
      for (let i = 0; i < meshMeta.length && i < 10; i++) {
        const item = meshMeta[i];
        updateProjectedLabelEl(
          labelElsRef.current[item.part.id],
          item.mesh,
          camera,
          cw,
          ch,
          st.showLabels,
        );
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      detachCtxListeners();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      meshMeta.forEach((m) => {
        m.mesh.geometry.dispose();
        m.material.dispose();
      });
      env.dispose();
      disposeSafeWebGLRenderer(renderer, container);
    };
  }, [blueprint, webglRetryNonce]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Image must be under 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImageBase64(String(reader.result || ''));
      setImageMime(file.type || 'image/png');
      setImageName(file.name);
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    let sourceText = '';
    if (genMode === 'pdf') {
      const pdf = pdfs.find((p) => p.id === selectedPdfId);
      if (!pdf) {
        setError('Select an uploaded PDF from your library first.');
        return;
      }
      sourceText = pdf.extractedPages.join('\n\n') || pdf.studyPack?.fullSummary || pdf.title;
    }
    if (genMode === 'image' && !imageBase64) {
      setError('Upload a scientific diagram or object image first.');
      return;
    }
    if ((genMode === 'text' || genMode === 'topic') && !prompt.trim()) {
      setError('Enter a concept, model name, or scientific object to build in 3D.');
      return;
    }

    setGenerating(true);
    try {
      const res = await generateProcedural3DBlueprint({
        mode: genMode,
        prompt: prompt.trim() || (genMode === 'pdf' ? 'Build a 3D model representing the primary structure in this PDF.' : 'Reconstruct the object in this image as an inspectable 3D model.'),
        sourceText: sourceText || undefined,
        imageBase64: genMode === 'image' ? imageBase64 : undefined,
        imageMimeType: genMode === 'image' ? imageMime : undefined,
      });
      setBlueprint(res.blueprint);
      setIsAiGenerated(true);
      setModelMeta(`AI-Generated (${res.meta.model})`);
      setSelectedPart(null);
      setExplodeFactor(0);
      setElapsedSec(0);
      setCompletedSteps({});
      setVivaAnswers({});
      setVivaSubmitted(false);
      const nextSim: Record<string, number> = {};
      (res.blueprint.simulationParams || []).forEach((p) => {
        nextSim[p.id] = p.defaultValue;
      });
      setSimValues(nextSim);
      setNotice(`Generated "${res.blueprint.title}" with ${res.blueprint.parts.length} interactive 3D parts.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate 3D model.');
    } finally {
      setGenerating(false);
    }
  };

  const triggerDownloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExport3D = (format: 'glb' | 'gltf' | 'obj') => {
    const group = modelGroupRef.current;
    if (!group || !blueprint) return;
    const safeName = (blueprint.title || 'scarvex_model').toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 48);

    if (format === 'obj') {
      const exporter = new OBJExporter();
      const objStr = exporter.parse(group);
      triggerDownloadBlob(new Blob([objStr], { type: 'text/plain' }), `${safeName}.obj`);
      setNotice(`Exported ${safeName}.obj`);
      return;
    }

    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          triggerDownloadBlob(new Blob([result], { type: 'model/gltf-binary' }), `${safeName}.glb`);
          setNotice(`Exported binary ${safeName}.glb`);
        } else {
          const json = JSON.stringify(result, null, 2);
          triggerDownloadBlob(new Blob([json], { type: 'model/gltf+json' }), `${safeName}.gltf`);
          setNotice(`Exported ${safeName}.gltf`);
        }
      },
      (err) => {
        setError(`3D export failed: ${err instanceof Error ? err.message : 'unknown error'}`);
      },
      { binary: format === 'glb' },
    );
  };

  const handleSaveProject = async () => {
    if (!blueprint) return;
    await saveEcosystemRecord({
      category: 'project',
      title: `3D Model: ${blueprint.title}`,
      summary: `${blueprint.subject} · ${blueprint.parts.length} interactive components · ${isAiGenerated ? 'AI-Generated' : 'Reference'}`,
      status: '3d_model',
      score: blueprint.parts.length,
    });
    setNotice('Saved 3D model project to your workspace.');
  };

  const vivaMetrics = useMemo(() => {
    const qs = blueprint?.vivaQuestions || [];
    let correct = 0;
    let answered = 0;
    qs.forEach((q, idx) => {
      if (vivaAnswers[idx] !== undefined) {
        answered += 1;
        if (vivaAnswers[idx] === q.correctIndex) correct += 1;
      }
    });
    const accuracy = qs.length > 0 ? Math.round((correct / qs.length) * 100) : 0;
    return { total: qs.length, answered, correct, incorrect: answered - correct, accuracy };
  }, [blueprint, vivaAnswers]);

  const handleSubmitViva = async () => {
    if (!blueprint) return;
    setVivaSubmitted(true);
    const doneStepsCount = Object.values(completedSteps).filter(Boolean).length;
    if (activeUid) {
      recordVerifiedProgressEvent(activeUid, {
        category: 'lab3d',
        title: blueprint.title,
        subject: blueprint.subject,
        durationSeconds: elapsedSec,
        correctCount: vivaMetrics.correct,
        incorrectCount: vivaMetrics.incorrect,
        accuracy: vivaMetrics.accuracy,
        completedSteps: doneStepsCount,
        totalSteps: (blueprint.steps || []).length,
        completed: true,
      });
    }
    await awardXp(Math.max(15, Math.round(vivaMetrics.accuracy * 0.4)), {
      lessonCompleted: true,
      reason: `3D Lab: ${blueprint.title}`,
    });
    setNotice(`Experiment recorded: ${vivaMetrics.correct}/${vivaMetrics.total} correct (${vivaMetrics.accuracy}% accuracy) in ${elapsedSec}s.`);
  };

  const resetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(4.2, 2.8, 5.2);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#292929] bg-[#111111] p-2">
        <button
          type="button"
          onClick={() => setStudioEngine('sculta')}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
            studioEngine === 'sculta'
              ? 'bg-[#FFFFFF] text-[#000000]'
              : 'text-[#A1A1AA] hover:bg-[#181818] hover:text-[#FFFFFF]'
          }`}
        >
          Sculta CAD + Poly Haven (Active)
        </button>
        <button
          type="button"
          onClick={() => setStudioEngine('procedural')}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
            studioEngine === 'procedural'
              ? 'bg-[#FFFFFF] text-[#000000]'
              : 'text-[#A1A1AA] hover:bg-[#181818] hover:text-[#FFFFFF]'
          }`}
        >
          Procedural Studio (Interactive)
        </button>
      </div>
      {studioEngine === 'sculta' ? (
        <ScultaCadView heading="Sculta CAD & Poly Haven Studio — Edu AI" />
      ) : (
      <>
      {/* Generation Controls Card */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#FFFFFF] flex items-center gap-2">
              <Box className="w-4 h-4" />
              AI 3D Model Studio (Text · Topic · PDF · Image)
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Build inspectable scientific 3D models, run live simulations, and export real GLB, GLTF, or OBJ files.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] text-[11px] font-mono text-[#E4E4E7]">
            {modelMeta}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'text', label: 'Text-to-3D', icon: Sparkles },
              { id: 'topic', label: 'Topic-to-3D', icon: Layers },
              { id: 'pdf', label: 'PDF-to-3D', icon: FileText },
              { id: 'image', label: 'Image-to-3D', icon: ImageIcon },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setGenMode(m.id);
                  setError(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                  genMode === m.id
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                    : 'bg-[#181818] text-[#A1A1AA] border-[#292929] hover:text-[#FFFFFF]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleGenerate} className="space-y-3">
          {genMode === 'pdf' && (
            <select
              value={selectedPdfId}
              onChange={(e) => setSelectedPdfId(e.target.value)}
              className="w-full rounded-xl bg-[#000000] border border-[#292929] px-3 py-2.5 text-xs text-[#FFFFFF]"
            >
              <option value="">Select a PDF from your Library...</option>
              {pdfs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.pageCount} pages)
                </option>
              ))}
            </select>
          )}

          {genMode === 'image' && (
            <label className="flex items-center justify-between gap-3 rounded-xl bg-[#000000] border border-dashed border-[#52525B] px-4 py-3 cursor-pointer hover:border-[#FFFFFF]">
              <div className="flex items-center gap-2 text-xs text-[#E4E4E7]">
                <Upload className="w-4 h-4" />
                <span>{imageName || 'Upload diagram, lab apparatus, or object image (PNG/JPEG/WebP)'}</span>
              </div>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleImageUpload} />
              <span className="text-[11px] font-mono text-[#A1A1AA]">Browse</span>
            </label>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                genMode === 'topic'
                  ? 'e.g. Human Heart Chambers, Planetary Gear Train, DNA Double Helix, DC Electric Motor'
                  : 'Describe the 3D scientific, anatomical, mathematical, or robotics model to generate...'
              }
              className="flex-1 rounded-xl bg-[#000000] border border-[#292929] px-3.5 py-2.5 text-xs sm:text-sm text-[#FFFFFF] placeholder:text-[#71717A] focus:outline-none focus:border-[#FFFFFF]"
            />
            <button
              type="submit"
              disabled={generating}
              className="px-4 py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#E4E4E7] disabled:opacity-50 shrink-0"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {generating ? 'Generating 3D Model...' : 'Generate 3D Model'}
            </button>
          </div>
        </form>

        {error && (
          <div className="rounded-xl bg-[#181818] border border-[#52525B] px-3.5 py-2 text-xs text-[#FFFFFF]">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl bg-[#181818] border border-[#292929] px-3.5 py-2 text-xs text-[#E4E4E7]">
            {notice}
          </div>
        )}
      </div>

      {/* Main 3D Viewport + Inspector Split */}
      {!blueprint ? (
        <div className="rounded-2xl border border-dashed border-[#292929] bg-[#111111] p-10 text-center space-y-2">
          <Box className="w-8 h-8 mx-auto text-[#71717A]" />
          <p className="text-sm font-semibold text-[#FFFFFF]">No 3D Model Loaded</p>
          <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
            Default starter models have been removed. Enter a prompt, topic, PDF, or image above to generate a custom 3D model, or switch to Microsoft TRELLIS.
          </p>
        </div>
      ) : (
      <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-2xl bg-[#111111] border border-[#292929] overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-[#292929] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#FFFFFF]">{blueprint.title}</h3>
              <p className="text-[11px] text-[#A1A1AA]">
                {blueprint.subject} {blueprint.scaleLabel ? `· ${blueprint.scaleLabel}` : ''} · Click any 3D part to inspect
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="px-2.5 py-1.5 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] inline-flex items-center gap-1 hover:border-[#FFFFFF]"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={() => setWireframe((w) => !w)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs ${
                  wireframe ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]' : 'bg-[#181818] text-[#E4E4E7] border-[#292929]'
                }`}
              >
                Wireframe
              </button>
              <button
                type="button"
                onClick={() => setShowLabels((v) => !v)}
                aria-pressed={showLabels}
                className={`px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 ${
                  showLabels ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]' : 'bg-[#181818] text-[#E4E4E7] border-[#292929]'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                Labels
              </button>
              <button
                type="button"
                onClick={resetCamera}
                className="px-2.5 py-1.5 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#E4E4E7] inline-flex items-center gap-1 hover:border-[#FFFFFF]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div
            className={`bg-[#000000] overflow-hidden ${
              isFullscreen ? 'fixed inset-0 z-[70] w-screen h-dvh' : 'relative h-[400px] sm:h-[460px]'
            }`}
          >
            <div ref={mountRef} className="w-full h-full" />
            <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
              {blueprint.parts.slice(0, 10).map((part) => {
                const isSel = selectedPart?.id === part.id;
                return (
                  <button
                    key={part.id}
                    type="button"
                    ref={(node) => {
                      labelElsRef.current[part.id] = node;
                    }}
                    onClick={() => setSelectedPart(part)}
                    style={{ opacity: 0, left: 0, top: 0 }}
                    className={`absolute inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-medium whitespace-nowrap shadow-md transition-opacity duration-150 ${
                      isSel
                        ? 'bg-[#7C3AED] border-[#C4B5FD] text-white'
                        : 'bg-[#0a0a0f]/90 border-white/20 text-white hover:border-[#A78BFA]'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: part.shade || '#38bdf8' }} />
                    {part.name}
                  </button>
                );
              })}
            </div>
            {webglError && (
              <div className="absolute inset-0 z-10 p-3">
                <WebGLFallbackView
                  title={blueprint.title}
                  reason={webglError}
                  schematic="mesh"
                  metrics={[
                    { label: 'Subject', value: blueprint.subject },
                    { label: 'Parts', value: String(blueprint.parts.length) },
                  ]}
                  onRetry={() => setWebglRetryNonce((n) => n + 1)}
                />
              </div>
            )}

            <ViewportFullscreenHud
              isFullscreen={isFullscreen}
              onToggleFullscreen={() => setIsFullscreen((f) => !f)}
              fullscreenPositionClass="top-2.5 right-2.5"
              toolsPositionClass="bottom-3 right-3"
              title="3D Studio Tools"
              showLabels={showLabels}
              onToggleLabels={() => setShowLabels((v) => !v)}
              autoRotate={playing}
              onToggleAutoRotate={() => setPlaying((p) => !p)}
              wireframe={wireframe}
              onToggleWireframe={() => setWireframe((w) => !w)}
              onResetView={resetCamera}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-zinc-300">
                  <span>Explode Parts</span>
                  <span className="font-mono text-white">{Math.round(explodeFactor * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={explodeFactor}
                  onChange={(e) => setExplodeFactor(Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </div>
            </ViewportFullscreenHud>
          </div>

          {/* Export & AR Bar */}
          <div className="px-4 py-3 border-t border-[#292929] bg-[#111111] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-mono text-[#71717A] mr-1">EXPORT:</span>
              {(['glb', 'gltf', 'obj'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleExport3D(fmt)}
                  className="px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] text-[11px] font-mono uppercase text-[#FFFFFF] inline-flex items-center gap-1 hover:border-[#FFFFFF]"
                >
                  <Download className="w-3 h-3" />
                  .{fmt}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void handleSaveProject()}
                className="px-2.5 py-1 rounded-lg bg-[#FFFFFF] text-[#000000] text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-[#E4E4E7]"
              >
                <Save className="w-3 h-3" />
                Save to Workspace
              </button>
            </div>

            <span className="text-[11px] font-mono text-[#A1A1AA]">
              AR Mode:{' '}
              {arSupported === null
                ? 'Checking device...'
                : arSupported
                  ? 'WebXR AR Ready (Export .GLB for AR)'
                  : 'Not supported on this browser/device'}
            </span>
          </div>
        </div>

        {/* Right Inspector Panel */}
        <div className="lg:col-span-4 space-y-4">
          {/* Selected Component Inspector */}
          <div className="rounded-2xl bg-[#111111] border border-[#292929] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">Component Inspector</h4>
              <span className="text-[11px] font-mono text-[#71717A] flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {Math.floor(elapsedSec / 60)}m {elapsedSec % 60}s
              </span>
            </div>

            {selectedPart ? (
              <div className="rounded-xl bg-[#181818] border border-[#52525B] p-3 space-y-1">
                <p className="text-sm font-bold text-[#FFFFFF]">{selectedPart.name}</p>
                <p className="text-xs text-[#E4E4E7] leading-relaxed">{selectedPart.description}</p>
                <p className="text-[10px] font-mono text-[#A1A1AA] uppercase">
                  Geometry: {selectedPart.shape} · Motion: {selectedPart.animate || 'static'}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[#A1A1AA]">
                Click any part inside the 3D viewport or pick from the component list below to inspect it.
              </p>
            )}

            <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
              {blueprint.parts.map((part) => (
                <button
                  key={part.id}
                  type="button"
                  onClick={() => setSelectedPart(part)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                    selectedPart?.id === part.id
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-semibold'
                      : 'bg-[#181818] text-[#E4E4E7] border-[#292929] hover:border-[#71717A]'
                  }`}
                >
                  {part.name}
                </button>
              ))}
            </div>
          </div>

          {/* Real-Time Simulation Controls */}
          <div className="rounded-2xl bg-[#111111] border border-[#292929] p-4 space-y-3">
            <h4 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA] flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5" />
              Simulation Controls
            </h4>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[#E4E4E7]">Exploded Assembly View</span>
                <span className="font-mono text-[#A1A1AA]">{Math.round(explodeFactor * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={explodeFactor}
                onChange={(e) => setExplodeFactor(Number(e.target.value))}
                className="w-full"
              />
            </div>

            {(blueprint.simulationParams || []).map((param) => (
              <div key={param.id}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#E4E4E7]">{param.label}</span>
                  <span className="font-mono text-[#A1A1AA]">
                    {simValues[param.id] ?? param.defaultValue} {param.unit}
                  </span>
                </div>
                <input
                  type="range"
                  min={param.min}
                  max={param.max}
                  value={simValues[param.id] ?? param.defaultValue}
                  onChange={(e) =>
                    setSimValues((prev) => ({ ...prev, [param.id]: Number(e.target.value) }))
                  }
                  className="w-full"
                />
              </div>
            ))}

            {blueprint.formula && (
              <div className="rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs font-mono text-[#FFFFFF]">
                {blueprint.formula}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Real Experiment Steps & Verified Viva Assessment */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[#111111] border border-[#292929] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-[#FFFFFF]">Guided Lab Steps</h4>
            <span className="text-xs font-mono text-[#A1A1AA]">
              {Object.values(completedSteps).filter(Boolean).length} / {(blueprint.steps || []).length} done
            </span>
          </div>
          <p className="text-xs text-[#A1A1AA]">{blueprint.summary}</p>
          <div className="space-y-2">
            {(blueprint.steps || []).map((step, i) => (
              <label
                key={i}
                className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#181818] border border-[#292929] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(completedSteps[i])}
                  onChange={() => setCompletedSteps((prev) => ({ ...prev, [i]: !prev[i] }))}
                  className="mt-0.5"
                />
                <span className="text-xs text-[#E4E4E7]">{step}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-[#111111] border border-[#292929] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-[#FFFFFF]">Verified Experiment Viva</h4>
            {vivaSubmitted && (
              <span className="text-xs font-mono text-[#FFFFFF]">
                {vivaMetrics.correct}/{vivaMetrics.total} Correct · {vivaMetrics.accuracy}%
              </span>
            )}
          </div>
          <div className="space-y-3">
            {(blueprint.vivaQuestions || []).map((q, qIdx) => (
              <div key={qIdx} className="rounded-xl bg-[#181818] border border-[#292929] p-3 space-y-2">
                <p className="text-xs font-semibold text-[#FFFFFF]">
                  {qIdx + 1}. {q.question}
                </p>
                <div className="space-y-1">
                  {q.options.map((opt, oIdx) => {
                    const chosen = vivaAnswers[qIdx] === oIdx;
                    return (
                      <button
                        key={oIdx}
                        type="button"
                        onClick={() => setVivaAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs border ${
                          chosen
                            ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-semibold'
                            : 'bg-[#111111] text-[#E4E4E7] border-[#292929] hover:border-[#71717A]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {vivaSubmitted && (
                  <p className="text-[11px] text-[#A1A1AA] border-t border-[#292929] pt-1.5">
                    {vivaAnswers[qIdx] === q.correctIndex ? 'Correct — ' : 'Review — '}
                    {q.explanation}
                  </p>
                )}
              </div>
            ))}
          </div>
          {(blueprint.vivaQuestions || []).length > 0 && (
            <button
              type="button"
              onClick={() => void handleSubmitViva()}
              disabled={vivaMetrics.answered === 0}
              className="w-full py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[#E4E4E7] disabled:opacity-40"
            >
              <CheckCircle2 className="w-4 h-4" />
              Record Verified Experiment Assessment
            </button>
          )}
        </div>
      </div>
      </>
      )}
      </>
      )}
    </div>
  );
}
