import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  ArrowUpRight,
  Box,
  Grid3X3,
  Layers,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  LAB_3D_MODELS,
  LAB_SUBJECTS,
  LAB_SUBJECT_MAP,
  computeExperimentMetrics,
} from '../../lib/lab3dCatalog';
import { Lab3DViewport } from './Lab3DViewport';
import { Cc0AssetLibraryPanel } from './Cc0AssetLibraryPanel';
import {
  attachWebGLContextListeners,
  createSafeRoomEnvironment,
  createSafeWebGLRenderer,
  disposeSafeWebGLRenderer,
} from '../../lib/safeWebGL';
import { buildBuiltinLicense } from '../../lib/cc0License';
import type { Lab3DModelAsset, LabSubjectId } from '../../types/lab3d';

interface Lab3DModelLibraryViewProps {
  onLaunchExperiment: (experimentId: string) => void;
  onOpenAiStudio?: () => void;
}

const MAX_GLB_BYTES = 15 * 1024 * 1024; // 15 MB client safety cap

interface CustomModelStats {
  fileName: string;
  meshes: number;
  triangles: number;
  sizeLabel: string;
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
  const [stats, setStats] = useState<CustomModelStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadedGroupRef = useRef<THREE.Object3D | null>(null);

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
          // Center & normalize scale to fit neatly on the lab table
          const box = new THREE.Box3().setFromObject(root);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z) || 1;
          const scale = 3.2 / maxDim;
          root.scale.setScalar(scale);
          root.position.set(
            -center.x * scale,
            -box.min.y * scale,
            -center.z * scale,
          );
          scene.add(root);
          loadedGroupRef.current = root;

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
          <Box className="w-4 h-4 text-[#FFFFFF] shrink-0" />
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
                ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
            }`}
          >
            <Grid3X3 className="w-3 h-3" />
            Wireframe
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
        <div className="p-6 text-center text-xs text-[#D0D0D0]">{error}</div>
      ) : (
        <div ref={hostRef} className="w-full h-[380px] relative" />
      )}
    </div>
  );
}

export function Lab3DModelLibraryView({
  onLaunchExperiment,
  onOpenAiStudio,
}: Lab3DModelLibraryViewProps) {
  const [libraryMode, setLibraryMode] = useState<'cc0' | 'builtin'>('cc0');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<LabSubjectId | 'all'>('all');
  const [selectedModel, setSelectedModel] = useState<Lab3DModelAsset>(LAB_3D_MODELS[0]);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [simTime, setSimTime] = useState(0);

  const [customFile, setCustomFile] = useState<{ name: string; buffer: ArrayBuffer } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      {/* Library Mode Switcher — Strictly Monochrome */}
      <div className="rounded-2xl border border-[#27272A] bg-[#111113] p-1.5 inline-flex items-center gap-1 flex-wrap">
        <button
          type="button"
          onClick={() => setLibraryMode('cc0')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
            libraryMode === 'cc0'
              ? 'bg-[#FFFFFF] text-[#000000]'
              : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
          }`}
        >
          CC0 Asset Library (Poly Haven · ambientCG · Kenney)
        </button>
        <button
          type="button"
          onClick={() => setLibraryMode('builtin')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
            libraryMode === 'builtin'
              ? 'bg-[#FFFFFF] text-[#000000]'
              : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
          }`}
        >
          Built-in 3D Labs ({LAB_3D_MODELS.length} · Non-CC0)
        </button>
      </div>

      {libraryMode === 'cc0' ? (
        <Cc0AssetLibraryPanel onOpenAiStudio={onOpenAiStudio} />
      ) : (
        <div className="space-y-4">
          {/* Header & Local GLB Upload */}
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

          {/* Split Inspector + Catalog Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Live 3D Model Stage */}
            <div className="lg:col-span-7 space-y-3">
              <div className="rounded-2xl overflow-hidden border border-[var(--border-hairline)] bg-[#111111]">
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

            {/* Searchable Model Browser */}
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
  );
}
