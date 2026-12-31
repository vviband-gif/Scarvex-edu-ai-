import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  ArrowUpRight,
  Bookmark,
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  Eye,
  Grid3X3,
  Layers,
  ListChecks,
  Loader2,
  Mic,
  MicOff,
  Search,
  Sparkles,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { extractMeshLabelAnchors, updateProjectedLabelEl } from '../../lib/lab3dLabels';
import {
  LAB_3D_MODELS,
  LAB_SUBJECTS,
  LAB_SUBJECT_MAP,
  computeExperimentMetrics,
} from '../../lib/lab3dCatalog';
import {
  MASTER_DISCIPLINES,
  MASTER_DISCIPLINE_MAP,
  createQueueJob,
  getAllCatalogModels,
  loadExpandedModels,
  loadIdList,
  loadQueueJobs,
  localIntentRoute,
  recordModelId,
  saveExpandedModels,
  saveQueueJobs,
  toggleSavedModelId,
} from '../../lib/master3dCatalog';
import { Lab3DViewport } from './Lab3DViewport';
import { Cc0AssetLibraryPanel } from './Cc0AssetLibraryPanel';
import { SmartModelInspector } from './SmartModelInspector';
import { Master3DQueueDashboard } from './Master3DQueueDashboard';
import { RealisticHeart3DView } from './RealisticHeart3DView';
import { ViewportFullscreenHud } from './ViewportFullscreenHud';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { buildBuiltinLicense } from '../../lib/cc0License';
import { resilientFetch } from '../../lib/resilientFetch';
import type { Lab3DModelAsset, LabSubjectId } from '../../types/lab3d';
import type {
  CurriculumTag,
  DifficultyLevel,
  Master3DDisciplineId,
  Master3DModel,
} from '../../types/masterModelLibrary';

interface Lab3DModelLibraryViewProps {
  onLaunchExperiment: (experimentId: string) => void;
  onOpenAiStudio?: () => void;
}

const MAX_GLB_BYTES = 15 * 1024 * 1024; // 15 MB client safety cap
const PAGE_SIZE = 24;

type MainTab = 'discover' | 'inspect' | 'queue' | 'cc0_builtin';
type ShelfId = 'all' | 'recent' | 'popular' | 'recommended' | 'trending' | 'saved' | 'generated';

const CURRICULUM_OPTIONS: CurriculumTag[] = [
  'NCERT',
  'CBSE',
  'ICSE',
  'State Boards',
  'Intermediate MPC',
  'Intermediate BiPC',
  'Engineering',
  'University',
];

const DIFFICULTY_OPTIONS: DifficultyLevel[] = ['Beginner', 'Intermediate', 'Advanced', 'Research'];

interface CustomModelStats {
  fileName: string;
  meshes: number;
  triangles: number;
  sizeLabel: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function CustomGltfInspector({
  buffer,
  fileName,
  onClose,
}: {
  buffer: ArrayBuffer;
  fileName: string;
  onClose: () => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [partLabels, setPartLabels] = useState<Array<{ id: string; label: string }>>([]);
  const [stats, setStats] = useState<CustomModelStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const loadedGroupRef = useRef<THREE.Object3D | null>(null);
  const labelAnchorsRef = useRef<Array<{ id: string; label: string; mesh: THREE.Object3D }>>([]);
  const labelElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const showLabelsRef = useRef(showLabels);
  showLabelsRef.current = showLabels;

  useEffect(() => {
    const group = loadedGroupRef.current;
    if (!group) return;
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material;
        const mats = Array.isArray(mat) ? mat : [mat];
        mats.forEach((m) => {
          if ('wireframe' in m) {
            (m as THREE.MeshStandardMaterial).wireframe = wireframe;
          }
        });
      }
    });
  }, [wireframe]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const safe = createSafeWebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    if (!safe.renderer) {
      setError(`3D WebGL viewport unavailable (${safe.reason}).`);
      return;
    }

    const renderer = safe.renderer;
    renderer.setSize(el.clientWidth || 640, el.clientHeight || 420);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0A0A0A');

    const env = createSafeRoomEnvironment(renderer, scene, new RoomEnvironment());

    const camera = new THREE.PerspectiveCamera(
      45,
      (el.clientWidth || 640) / Math.max(1, el.clientHeight || 420),
      0.05,
      200,
    );
    camera.position.set(3.2, 2.4, 4.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;

    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(5, 8, 6);
    scene.add(key);
    scene.add(new THREE.HemisphereLight(0xd0d0d0, 0x1c1c1c, 0.7));

    const grid = new THREE.GridHelper(12, 24, 0x808080, 0x303030);
    scene.add(grid);

    const loader = new GLTFLoader();
    let disposed = false;

    try {
      loader.parse(
        buffer,
        '',
        (gltf) => {
          if (disposed) return;
          const root = gltf.scene || gltf.scenes[0];
          if (!root) {
            setError('No 3D scene found inside this file.');
            return;
          }
          const box = new THREE.Box3().setFromObject(root);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z) || 1;
          const scale = 3.2 / maxDim;
          root.scale.setScalar(scale);
          root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
          scene.add(root);
          loadedGroupRef.current = root;
          const anchors = extractMeshLabelAnchors(root, 8);
          labelAnchorsRef.current = anchors;
          setPartLabels(anchors.map(({ id, label }) => ({ id, label })));

          let meshes = 0;
          let triangles = 0;
          root.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              meshes += 1;
              const geom = (obj as THREE.Mesh).geometry;
              if (geom.index) triangles += Math.round(geom.index.count / 3);
              else if (geom.attributes.position)
                triangles += Math.round(geom.attributes.position.count / 3);
            }
          });
          setStats({
            fileName,
            meshes,
            triangles,
            sizeLabel: `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}`,
          });
        },
        (parseErr) => {
          if (disposed) return;
          setError(
            parseErr instanceof Error
              ? `Could not parse 3D model: ${parseErr.message}`
              : 'Invalid or unsupported .glb/.gltf model file.',
          );
        },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse model.');
    }

    const detachCtxListeners = attachWebGLContextListeners(
      renderer.domElement,
      () => setError('WebGL context lost in browser GPU process.'),
      () => setError(null),
    );

    const ro = new ResizeObserver(() => {
      if (!el || disposed) return;
      const w = el.clientWidth || 640;
      const h = el.clientHeight || 420;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(el);

    let rafId = 0;
    const tick = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);
      controls.update();
      renderer.render(scene, camera);
      const cw = el.clientWidth || 640;
      const ch = el.clientHeight || 420;
      const anchors = labelAnchorsRef.current;
      for (let i = 0; i < anchors.length; i++) {
        updateProjectedLabelEl(
          labelElsRef.current[anchors[i].id],
          anchors[i].mesh,
          camera,
          cw,
          ch,
          showLabelsRef.current,
        );
      }
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      detachCtxListeners();
      controls.dispose();
      env.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry?.dispose();
          const m = (obj as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else m?.dispose();
        }
      });
      disposeSafeWebGLRenderer(renderer, el);
    };
  }, [buffer, fileName]);

  return (
    <div className="rounded-2xl bg-[var(--bg-surface)] border border-[#808080] overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-elevated)]">
        <div className="flex items-center gap-2 min-w-0">
          <Box className="w-4 h-4 text-[#A78BFA] shrink-0" />
          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
            Local GLTF/GLB Inspector — {fileName}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {stats && (
            <span className="text-[10px] font-mono text-[var(--text-muted)] hidden sm:inline">
              {stats.meshes} meshes · {stats.triangles.toLocaleString()} tris · {stats.sizeLabel}
            </span>
          )}
          <button
            type="button"
            onClick={() => setWireframe((w) => !w)}
            className={`px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 border ${
              wireframe
                ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
            }`}
          >
            <Grid3X3 className="w-3 h-3" />
            Wireframe
          </button>
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            aria-pressed={showLabels}
            className={`px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 border ${
              showLabels
                ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
            }`}
          >
            <Tag className="w-3 h-3" />
            Labels
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error ? (
        <div className="p-6 text-center text-xs text-[var(--text-secondary)]">{error}</div>
      ) : (
        <div
          className={`w-full overflow-hidden bg-[#0a0a0f] ${
            isFullscreen ? 'fixed inset-0 z-[70] w-screen h-dvh' : 'h-[380px] relative'
          }`}
        >
          <div ref={hostRef} className="w-full h-full" />
          <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
            {partLabels.map((lbl) => (
              <div
                key={lbl.id}
                ref={(node) => {
                  labelElsRef.current[lbl.id] = node;
                }}
                style={{ opacity: 0, left: 0, top: 0 }}
                className="pointer-events-none absolute inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0a0a0f]/90 border border-white/20 text-[10px] font-medium text-white whitespace-nowrap shadow-md transition-opacity duration-150"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-purple-400 shrink-0" />
                {lbl.label}
              </div>
            ))}
          </div>
          <ViewportFullscreenHud
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => setIsFullscreen((f) => !f)}
            fullscreenPositionClass="top-2.5 right-2.5"
            toolsPositionClass="bottom-3 right-3"
            title="GLTF Inspector Tools"
            showLabels={showLabels}
            onToggleLabels={() => setShowLabels((v) => !v)}
            wireframe={wireframe}
            onToggleWireframe={() => setWireframe((w) => !w)}
          />
        </div>
      )}
    </div>
  );
}

export function Lab3DModelLibraryView({
  onLaunchExperiment,
  onOpenAiStudio,
}: Lab3DModelLibraryViewProps) {
  const [activeTab, setActiveTab] = useState<MainTab>('discover');
  const [legacyMode, setLegacyMode] = useState<'cc0' | 'builtin'>('cc0');

  // Master 1,080+ Catalog state
  const [allModels, setAllModels] = useState<Master3DModel[]>(() => getAllCatalogModels());
  const [masterSearch, setMasterSearch] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<Master3DDisciplineId | 'all'>('all');
  const [curriculumFilter, setCurriculumFilter] = useState<CurriculumTag | 'all'>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyLevel | 'all'>('all');
  const [shelf, setShelf] = useState<ShelfId>('all');
  const [page, setPage] = useState(1);

  const [recentIds, setRecentIds] = useState<string[]>(() => loadIdList('recent'));
  const [savedIds, setSavedIds] = useState<string[]>(() => loadIdList('saved'));
  const [generatedIds, setGeneratedIds] = useState<string[]>(() => loadIdList('generated'));
  const [detailModel, setDetailModel] = useState<Master3DModel | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});

  // Voice search state
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Generation & handoff state
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [inspectorGlb, setInspectorGlb] = useState<{ b64: string; fileName: string; title: string } | null>(null);
  const [queueSignal, setQueueSignal] = useState(0);

  // Legacy built-in 3D Lab state (preserved intact)
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<LabSubjectId | 'all'>('all');
  const [selectedModel, setSelectedModel] = useState<Lab3DModelAsset>(LAB_3D_MODELS[0]);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [simTime, setSimTime] = useState(0);
  const [customFile, setCustomFile] = useState<{ name: string; buffer: ArrayBuffer } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const intentInfo = useMemo(() => {
    if (!masterSearch.trim()) return null;
    return localIntentRoute(masterSearch);
  }, [masterSearch]);

  const modelMap = useMemo(() => {
    const map = new Map<string, Master3DModel>();
    allModels.forEach((m) => map.set(m.id, m));
    return map;
  }, [allModels]);

  const filteredMaster = useMemo(() => {
    const q = (intentInfo?.cleanedQuery || masterSearch).trim().toLowerCase();
    const rawQ = masterSearch.trim().toLowerCase();
    const effectiveDisc =
      disciplineFilter !== 'all'
        ? disciplineFilter
        : rawQ.length >= 4 && intentInfo?.discipline && !['search'].includes(intentInfo.action)
          ? intentInfo.discipline
          : 'all';

    let pool: Master3DModel[] = allModels;
    if (shelf === 'recent') {
      pool = recentIds.map((id) => modelMap.get(id)).filter(Boolean) as Master3DModel[];
    } else if (shelf === 'saved') {
      pool = savedIds.map((id) => modelMap.get(id)).filter(Boolean) as Master3DModel[];
    } else if (shelf === 'generated') {
      pool = generatedIds.map((id) => modelMap.get(id)).filter(Boolean) as Master3DModel[];
    } else if (shelf === 'popular') {
      pool = [...allModels].sort((a, b) => b.popularity_score - a.popularity_score);
    } else if (shelf === 'trending') {
      pool = [...allModels].sort((a, b) => b.trending_score - a.trending_score);
    } else if (shelf === 'recommended') {
      const preferredDiscs = new Set(
        recentIds
          .slice(0, 5)
          .map((id) => modelMap.get(id)?.subject)
          .filter(Boolean) as Master3DDisciplineId[],
      );
      pool = [...allModels].sort((a, b) => {
        const aBoost = (preferredDiscs.has(a.subject) ? 40 : 0) + (a.assets.builtin_experiment_id ? 30 : 0);
        const bBoost = (preferredDiscs.has(b.subject) ? 40 : 0) + (b.assets.builtin_experiment_id ? 30 : 0);
        return bBoost + b.popularity_score - (aBoost + a.popularity_score);
      });
    }

    return pool.filter((m) => {
      if (effectiveDisc !== 'all' && m.subject !== effectiveDisc) return false;
      if (curriculumFilter !== 'all' && !m.curriculum_tags.includes(curriculumFilter)) return false;
      if (difficultyFilter !== 'all' && m.difficulty_level !== difficultyFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(rawQ) ||
        m.category.toLowerCase().includes(q) ||
        m.subcategory.toLowerCase().includes(q) ||
        m.search_keywords.some((kw) => kw.includes(q))
      );
    });
  }, [
    allModels,
    curriculumFilter,
    difficultyFilter,
    disciplineFilter,
    generatedIds,
    intentInfo,
    masterSearch,
    modelMap,
    recentIds,
    savedIds,
    shelf,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredMaster.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageModels = useMemo(
    () => filteredMaster.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredMaster, safePage],
  );

  const openDetail = (model: Master3DModel) => {
    setDetailModel(model);
    setActionFeedback(null);
    setQuizAnswers({});
    setRecentIds(recordModelId('recent', model.id));
  };

  const handleToggleSave = (modelId: string) => {
    setSavedIds(toggleSavedModelId(modelId));
  };

  const handleVoiceSearch = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      setActionFeedback({ kind: 'err', text: 'Voice search is not supported in this browser.' });
      return;
    }
    const rec = new Rec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setMasterSearch(transcript);
        setPage(1);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleGenerateInstantGlb = async (model: Master3DModel) => {
    if (!model.sculta_pipe_hint) return;
    setGeneratingId(model.id);
    setActionFeedback(null);
    try {
      const res = await resilientFetch('/api/model-library/generate-glb-sculta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: model.sculta_pipe_hint }),
        retries: 2,
        timeoutMs: 25_000,
        friendlyFallback: 'Could not reach the local CAD engine. Please tap Retry.',
      });
      const data = (await res.json()) as { ok?: boolean; glbBase64?: string; byteSize?: number; error?: string };
      if (!res.ok || !data.ok || !data.glbBase64) {
        throw new Error(data.error || 'Could not generate instant GLB mesh.');
      }
      setGeneratedIds(recordModelId('generated', model.id));
      setInspectorGlb({
        b64: data.glbBase64,
        fileName: `${model.slug}.glb`,
        title: model.name,
      });
      setDetailModel(null);
      setActiveTab('inspect');
    } catch (err) {
      setActionFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Instant GLB generation failed.',
      });
    } finally {
      setGeneratingId(null);
    }
  };

  const handleQueuePipeline = (model: Master3DModel) => {
    const existing = loadQueueJobs();
    const job = createQueueJob(model);
    saveQueueJobs([job, ...existing]);
    setQueueSignal((s) => s + 1);
    setActionFeedback({
      kind: 'ok',
      text: `Queued "${model.name}" into the 15-step Blender Production Pipeline.`,
    });
  };

  const handleExpandModels = (added: Master3DModel[]) => {
    if (!added.length) return;
    const updatedExpanded = [...added, ...loadExpandedModels()];
    saveExpandedModels(updatedExpanded);
    setAllModels(getAllCatalogModels());
  };

  const handleInspectGeneratedGlb = (glbBase64: string, fileName: string, title: string) => {
    setInspectorGlb({ b64: glbBase64, fileName, title });
    setActiveTab('inspect');
  };

  // Legacy built-in 3D Labs filtering
  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return LAB_3D_MODELS.filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [search, category]);

  const previewTelemetry = useMemo(
    () => computeExperimentMetrics(selectedModel.experimentId, selectedModel.defaultParams, simTime),
    [selectedModel, simTime],
  );

  const selectedLicense = useMemo(
    () => buildBuiltinLicense(selectedModel.experimentId),
    [selectedModel.experimentId],
  );

  const handleUploadModel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
      setUploadError('Only .glb or .gltf 3D models are supported.');
      return;
    }
    if (file.size > MAX_GLB_BYTES) {
      setUploadError('Model exceeds the 15 MB browser safety limit.');
      return;
    }
    const buf = await file.arrayBuffer();
    if (lower.endsWith('.glb')) {
      const header = new DataView(buf, 0, Math.min(4, buf.byteLength));
      if (buf.byteLength < 12 || header.getUint32(0, true) !== 0x46546c67) {
        setUploadError('Invalid GLB binary header. Please choose a valid glTF 2.0 .glb file.');
        return;
      }
    }
    setCustomFile({ name: file.name, buffer: buf });
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {/* Top 4-Tab Master Switcher — Minimal Dark + Subtle Purple Accent */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'discover'
                ? 'bg-[#7C3AED] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            Master Catalog ({allModels.length.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inspect')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'inspect'
                ? 'bg-[#7C3AED] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Smart Inspector
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'queue'
                ? 'bg-[#7C3AED] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            Blender Queue
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cc0_builtin')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'cc0_builtin'
                ? 'bg-[#7C3AED] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            CC0 &amp; Built-in Labs
          </button>
        </div>

        <span className="text-[11px] font-mono text-[var(--text-muted)] px-2 hidden md:inline">
          18 Disciplines · Gemini 4 Neon Orchestration · Keyless WASM GLB
        </span>
      </div>

      {/* TAB 1: MASTER 1,080+ CATALOG DISCOVERY */}
      {activeTab === 'discover' && (
        <div className="space-y-4">
          {/* Search + Voice + AI Intent Bar */}
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={masterSearch}
                  onChange={(e) => {
                    setMasterSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder='Search 1,080+ models or ask: "Show me a working 3D human heart"...'
                  className="w-full rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] pl-9 pr-10 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#7C3AED]"
                />
                {masterSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setMasterSearch('');
                      setPage(1);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleVoiceSearch}
                className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  listening
                    ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-[#A78BFA]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                title="Voice search"
              >
                {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {listening ? 'Listening…' : 'Voice'}
              </button>

              <select
                value={disciplineFilter}
                onChange={(e) => {
                  setDisciplineFilter(e.target.value as Master3DDisciplineId | 'all');
                  setPage(1);
                }}
                className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#7C3AED]"
              >
                <option value="all">All 18 Disciplines</option>
                {MASTER_DISCIPLINES.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>

              <select
                value={curriculumFilter}
                onChange={(e) => {
                  setCurriculumFilter(e.target.value as CurriculumTag | 'all');
                  setPage(1);
                }}
                className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#7C3AED]"
              >
                <option value="all">All Boards</option>
                {CURRICULUM_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={difficultyFilter}
                onChange={(e) => {
                  setDifficultyFilter(e.target.value as DifficultyLevel | 'all');
                  setPage(1);
                }}
                className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#7C3AED]"
              >
                <option value="all">All Levels</option>
                {DIFFICULTY_OPTIONS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
            </div>

            {intentInfo && (
              <div className="flex items-center gap-2 text-[11px] text-[#A78BFA]">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{intentInfo.intentNote}</span>
              </div>
            )}

            {/* Discovery Shelves */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-hairline)]">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'All Models'],
                    ['popular', 'Popular'],
                    ['recommended', 'Recommended'],
                    ['trending', 'Trending'],
                    ['recent', `Recently Viewed (${recentIds.length})`],
                    ['saved', `Saved (${savedIds.length})`],
                    ['generated', `Generated (${generatedIds.length})`],
                  ] as Array<[ShelfId, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setShelf(id);
                      setPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                      shelf === id
                        ? 'bg-[#7C3AED]/20 text-[#A78BFA] border border-[#7C3AED]/50'
                        : 'text-[var(--text-secondary)] border border-transparent hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                {filteredMaster.length.toLocaleString()} results · Page {safePage}/{totalPages}
              </span>
            </div>
          </div>

          {actionFeedback && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between gap-2 ${
                actionFeedback.kind === 'ok'
                  ? 'border-[#7C3AED]/50 bg-[#7C3AED]/10 text-[var(--text-primary)]'
                  : 'border-red-500/40 bg-red-500/10 text-red-200'
              }`}
            >
              <span>{actionFeedback.text}</span>
              <button
                type="button"
                onClick={() => setActionFeedback(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Paginated Model Grid */}
          {pageModels.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center space-y-2">
              <Box className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
              <p className="text-sm font-medium text-[var(--text-primary)]">No matching 3D models found</p>
              <p className="text-xs text-[var(--text-muted)]">
                Try another search term, clear your filters, or expand the catalog inside the Blender Queue tab.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {pageModels.map((model) => {
                const disc = MASTER_DISCIPLINE_MAP[model.subject];
                const isSaved = savedIds.includes(model.id);
                const hasLab = Boolean(model.assets.builtin_experiment_id);
                const hasWasm = Boolean(model.sculta_pipe_hint);
                return (
                  <div
                    key={model.id}
                    className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 flex flex-col justify-between gap-2.5 hover:border-[#7C3AED]/60 transition-colors"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[10px] font-mono uppercase tracking-wide truncate"
                          style={{ color: disc?.accentHex || '#A78BFA' }}
                        >
                          {disc?.shortName || model.subject}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleSave(model.id)}
                          aria-label={isSaved ? 'Remove bookmark' : 'Bookmark model'}
                          className={`p-1 rounded-md transition-colors ${
                            isSaved
                              ? 'text-[#A78BFA]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Bookmark className="w-3.5 h-3.5" fill={isSaved ? 'currentColor' : 'none'} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => openDetail(model)}
                        className="text-left block w-full group"
                      >
                        <h3 className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-[#A78BFA] transition-colors line-clamp-1">
                          {model.name}
                        </h3>
                        <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 mt-1">
                          {model.educational_purpose}
                        </p>
                      </button>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
                      <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                        <span>{model.difficulty_level}</span>
                        <span>{model.parts.length} parts</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDetail(model)}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] hover:border-[#7C3AED] transition-colors"
                        >
                          Inspect Details
                        </button>
                        {hasLab ? (
                          <button
                            type="button"
                            onClick={() => onLaunchExperiment(model.assets.builtin_experiment_id!)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#7C3AED] text-white text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-[#6D28D9]"
                            title="Open interactive 3D Lab"
                          >
                            Lab
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        ) : hasWasm ? (
                          <button
                            type="button"
                            disabled={generatingId === model.id}
                            onClick={() => void handleGenerateInstantGlb(model)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#7C3AED]/15 border border-[#7C3AED]/50 text-[#A78BFA] text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-[#7C3AED]/25 disabled:opacity-60"
                            title="Build instant GLB locally with Sculta WASM"
                          >
                            {generatingId === model.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Cpu className="w-3 h-3" />
                            )}
                            GLB
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1 disabled:opacity-40 hover:border-[#7C3AED]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <span className="text-xs font-mono text-[var(--text-muted)] px-2">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1 disabled:opacity-40 hover:border-[#7C3AED]"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Model Detail Drawer Modal */}
          {detailModel && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl">
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="text-[10px] font-mono uppercase tracking-wider"
                        style={{ color: MASTER_DISCIPLINE_MAP[detailModel.subject]?.accentHex || '#A78BFA' }}
                      >
                        {MASTER_DISCIPLINE_MAP[detailModel.subject]?.name}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">
                        · {detailModel.category} · {detailModel.difficulty_level}
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold text-[var(--text-primary)]">{detailModel.name}</h2>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {detailModel.curriculum_tags.map((tag) => (
                        <span
                          key={tag}
                          className="text-[10px] px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailModel(null)}
                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {detailModel.slug.includes('heart') && (
                  <RealisticHeart3DView
                    heightClass="h-[340px]"
                    title={detailModel.name}
                  />
                )}

                {/* Primary Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  {detailModel.assets.builtin_experiment_id && (
                    <button
                      type="button"
                      onClick={() => {
                        const id = detailModel.assets.builtin_experiment_id!;
                        setDetailModel(null);
                        onLaunchExperiment(id);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#6D28D9]"
                    >
                      Open Interactive 3D Lab
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {detailModel.sculta_pipe_hint && (
                    <button
                      type="button"
                      disabled={generatingId === detailModel.id}
                      onClick={() => void handleGenerateInstantGlb(detailModel)}
                      className="px-3.5 py-2 rounded-xl bg-[#7C3AED]/15 border border-[#7C3AED]/50 text-[#A78BFA] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#7C3AED]/25 disabled:opacity-60"
                    >
                      {generatingId === detailModel.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Cpu className="w-3.5 h-3.5" />
                      )}
                      Generate Instant GLB (Keyless WASM)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleQueuePipeline(detailModel)}
                    className="px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-[#7C3AED]"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />
                    Queue Blender Pipeline (Gemini 4 Neon)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleSave(detailModel.id)}
                    className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 ${
                      savedIds.includes(detailModel.id)
                        ? 'border-[#7C3AED]/60 bg-[#7C3AED]/15 text-[#A78BFA]'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Bookmark
                      className="w-3.5 h-3.5"
                      fill={savedIds.includes(detailModel.id) ? 'currentColor' : 'none'}
                    />
                    {savedIds.includes(detailModel.id) ? 'Saved' : 'Save'}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3 space-y-1">
                    <div className="font-semibold text-[var(--text-primary)]">Educational Purpose</div>
                    <p className="text-[var(--text-secondary)] leading-relaxed">{detailModel.educational_purpose}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3 space-y-1">
                    <div className="font-semibold text-[var(--text-primary)]">Working Principle</div>
                    <p className="text-[var(--text-secondary)] leading-relaxed">{detailModel.working_principle}</p>
                  </div>
                </div>

                {/* Part-by-Part Breakdown */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Part-by-Part Breakdown ({detailModel.parts.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {detailModel.parts.map((part) => (
                      <div
                        key={part.mesh_name}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-[11px] space-y-0.5"
                      >
                        <div className="font-semibold text-[var(--text-primary)]">{part.label}</div>
                        <div className="text-[var(--text-secondary)]">{part.description}</div>
                        <div className="text-[10px] text-[#A78BFA]">Function: {part.function}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Learning Objectives */}
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">Learning Objectives</div>
                  <ul className="space-y-1 text-[11px] text-[var(--text-secondary)]">
                    {detailModel.learning_objectives.map((obj, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#A78BFA] shrink-0 mt-0.5" />
                        <span>{obj}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Interactive Mini-Quiz */}
                {detailModel.quiz_questions.length > 0 && (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">Quick Concept Check</div>
                    {detailModel.quiz_questions.map((q, qIdx) => {
                      const picked = quizAnswers[`q_${qIdx}`];
                      return (
                        <div key={qIdx} className="space-y-1.5">
                          <p className="text-xs text-[var(--text-primary)]">{q.question}</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {q.options.map((opt, oIdx) => {
                              const isPicked = picked === oIdx;
                              const isCorrect = oIdx === q.correct_index;
                              const cls =
                                picked === undefined
                                  ? 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[#7C3AED]'
                                  : isCorrect
                                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                                    : isPicked
                                      ? 'border-red-500/60 bg-red-500/15 text-red-200'
                                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]';
                              return (
                                <button
                                  key={oIdx}
                                  type="button"
                                  onClick={() => setQuizAnswers((prev) => ({ ...prev, [`q_${qIdx}`]: oIdx }))}
                                  className={`text-left px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors ${cls}`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                          {picked !== undefined && (
                            <p className="text-[11px] text-[#A78BFA]">{q.explanation}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Related Models */}
                {detailModel.related_model_ids.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">Related Topics</div>
                    <div className="flex flex-wrap gap-1.5">
                      {detailModel.related_model_ids.map((rid) => {
                        const rel = modelMap.get(rid);
                        if (!rel) return null;
                        return (
                          <button
                            key={rid}
                            type="button"
                            onClick={() => openDetail(rel)}
                            className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[11px] text-[var(--text-secondary)] hover:border-[#7C3AED] hover:text-[var(--text-primary)]"
                          >
                            {rel.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Transparent Scientific Approximation Disclosure */}
                <div className="rounded-xl border border-[#7C3AED]/30 bg-[#7C3AED]/5 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                  <span className="font-semibold text-[#A78BFA]">
                    {detailModel.simulation_config.is_real_physics ? 'Real Physics Simulation' : 'Educational Approximation'}:{' '}
                  </span>
                  {detailModel.approximation_disclosure}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SMART MULTI-FORMAT 3D INSPECTOR */}
      {activeTab === 'inspect' && (
        <SmartModelInspector
          initialGlbBase64={inspectorGlb?.b64 ?? null}
          initialFileName={inspectorGlb?.fileName ?? 'scarvex_model.glb'}
          initialTitle={inspectorGlb?.title}
        />
      )}

      {/* TAB 3: SEQUENTIAL 15-STEP BLENDER PRODUCTION QUEUE */}
      {activeTab === 'queue' && (
        <Master3DQueueDashboard
          allModels={allModels}
          onExpandModels={handleExpandModels}
          onInspectGeneratedGlb={handleInspectGeneratedGlb}
          externalQueueSignal={queueSignal}
        />
      )}

      {/* TAB 4: PRESERVED CC0 ASSET LIBRARY + BUILT-IN 3D LABS */}
      {activeTab === 'cc0_builtin' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#27272A] bg-[#111113] p-1.5 inline-flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setLegacyMode('cc0')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                legacyMode === 'cc0'
                  ? 'bg-[#FFFFFF] text-[#000000]'
                  : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
              }`}
            >
              CC0 Asset Library (Poly Haven · ambientCG · Kenney)
            </button>
            <button
              type="button"
              onClick={() => setLegacyMode('builtin')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                legacyMode === 'builtin'
                  ? 'bg-[#FFFFFF] text-[#000000]'
                  : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
              }`}
            >
              Built-in 3D Labs ({LAB_3D_MODELS.length} · Non-CC0)
            </button>
          </div>

          {legacyMode === 'cc0' ? (
            <Cc0AssetLibraryPanel onOpenAiStudio={onOpenAiStudio} />
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Layers className="w-4 h-4 text-[#FFFFFF]" />
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      Interactive 3D Scientific Model Library
                    </h2>
                    <span className="px-2 py-0.5 rounded border border-[#52525B] bg-[#18181B] text-[10px] font-mono uppercase text-[#FFFFFF]">
                      SCARVEX Built-in · Not CC0
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    Inspect {LAB_3D_MODELS.length} built-in multi-part scientific 3D models or inspect your own local{' '}
                    <code className="text-[#FFFFFF]">.glb</code> / <code className="text-[#FFFFFF]">.gltf</code> file safely in-browser.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".glb,.gltf"
                    onChange={(e) => void handleUploadModel(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Inspect Local .GLB / .GLTF
                  </button>
                </div>
              </div>

              {uploadError && (
                <div className="rounded-xl bg-[#222222] border border-[#808080] px-4 py-2.5 text-xs text-[#FFFFFF]">
                  {uploadError}
                </div>
              )}

              {customFile && (
                <CustomGltfInspector
                  buffer={customFile.buffer}
                  fileName={customFile.name}
                  onClose={() => setCustomFile(null)}
                />
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 space-y-3">
                  <div className="rounded-2xl overflow-hidden border border-[var(--border-hairline)] bg-[#111111]">
                    {selectedModel.sceneFamily === 'biology_anatomy_heart' ? (
                      <RealisticHeart3DView
                        initialBpm={Number(selectedModel.defaultParams.heartRateBpm ?? 72)}
                        heightClass="h-[460px]"
                        title={selectedModel.name}
                      />
                    ) : (
                      <Lab3DViewport
                        sceneFamily={selectedModel.sceneFamily}
                        experimentTitle={selectedModel.name}
                        params={selectedModel.defaultParams}
                        playing={playing}
                        speed={speed}
                        metrics={previewTelemetry.metrics}
                        onTogglePlay={() => setPlaying((p) => !p)}
                        onReset={() => setSimTime(0)}
                        onStep={() => setSimTime((t) => t + 0.25)}
                        onSpeedChange={setSpeed}
                        onSimTimeTick={setSimTime}
                      />
                    )}
                  </div>

                  <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-[#D0D0D0]">
                          {LAB_SUBJECT_MAP[selectedModel.category]?.name}
                        </span>
                        <span className="text-[10px] font-mono text-[var(--text-muted)]">
                          · {selectedModel.partsCount} 3D parts · {selectedModel.difficulty} · {selectedLicense.licenseName}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {selectedModel.name}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)]">{selectedModel.summary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onLaunchExperiment(selectedModel.experimentId)}
                      className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7] shrink-0"
                    >
                      Open Full Lab
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search 3D models (heart, DNA, rover...)"
                        className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] pl-8 pr-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                      />
                    </div>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as LabSubjectId | 'all')}
                      className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                    >
                      <option value="all">All Labs</option>
                      {LAB_SUBJECTS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.shortName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                    {filteredModels.map((model) => {
                      const active = model.id === selectedModel.id;
                      const subj = LAB_SUBJECT_MAP[model.category];
                      return (
                        <button
                          key={model.id}
                          type="button"
                          onClick={() => setSelectedModel(model)}
                          className={`w-full text-left rounded-xl border p-3 transition-colors ${
                            active
                              ? 'border-[#FFFFFF] bg-[#222222]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[#52525B]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--text-primary)]">
                              {model.name}
                            </span>
                            <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                              {model.partsCount} parts
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)] mt-1 line-clamp-2">
                            {model.summary}
                          </p>
                          <div className="flex items-center justify-between mt-2">
                            <span className="text-[10px] font-mono text-[#D0D0D0]">
                              {subj?.shortName || model.category}
                            </span>
                            <span className="text-[10px] text-[var(--text-muted)]">{model.difficulty}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
