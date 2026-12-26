import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  CloudUpload,
  Cpu,
  Download,
  ExternalLink,
  FolderKanban,
  Image as ImageIcon,
  Layers,
  Loader2,
  PlugZap,
  RefreshCw,
  Save,
  Scale,
  ServerOff,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  DEFAULT_TRELLIS_SETTINGS,
  TRELLIS_CHECKPOINTS,
  TRELLIS_LICENSE_AUDIT,
  TRELLIS_LICENSE_NOTICE,
  TRELLIS_NO_GPU_DETAIL,
  TRELLIS_NO_GPU_MESSAGE,
  TRELLIS_REPOSITORY_URL,
  TRELLIS_SPEED_PRESETS,
  getCheckpointInfo,
  type TrellisSpeedPresetId,
} from '../../lib/trellisCatalog';
import {
  buildDefaultUnavailableHealth,
  connectTrellisBackend,
  deleteTrellisProject,
  fetchAuthenticated3dOutput,
  fetchTrellisHealth,
  listTrellisJobs,
  listTrellisProjects,
  pollTrellisJob,
  saveTrellisJobRecord,
  saveTrellisProjectDraft,
  submitTrellisJob,
  triggerTrellisDownload,
  uploadTrellisModelToStorage,
} from '../../lib/trellisStore';
import { validateFileUpload } from '../../lib/inputValidation';
import { Cc0ModelViewer } from '../lab3d/Cc0ModelViewer';
import type { Cc0AssetRecord, RenderQualityMode } from '../../types/cc0Assets';
import type {
  Scarvex3DContextModule,
  TrellisCheckpointId,
  TrellisGenerationMode,
  TrellisGenerationSettings,
  TrellisHealthResponse,
  TrellisJobRecord,
  TrellisOutputFormat,
  TrellisProjectRecord,
} from '../../types/trellis3d';

export interface Trellis3DWorkspaceProps {
  contextModule: Scarvex3DContextModule;
  heading?: string;
  compact?: boolean;
}

type WorkspaceTab = 'text' | 'image' | 'viewer' | 'projects' | 'licensing';

const MODULE_LABELS: Record<Scarvex3DContextModule, string> = {
  edu_ai: 'SCARVEX EDU AI',
  scarvex_labs: 'SCARVEX LABS',
  scarvex_build: 'SCARVEX Build',
};


function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
}

export function Trellis3DWorkspace({
  contextModule,
  heading,
  compact = false,
}: Trellis3DWorkspaceProps) {
  const { activeUid, profile } = useStudy();
  const [tab, setTab] = useState<WorkspaceTab>('text');
  const [health, setHealth] = useState<TrellisHealthResponse>(() => buildDefaultUnavailableHealth());
  const [checkingHealth, setCheckingHealth] = useState(true);

  const [projectTitle, setProjectTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [speedPreset, setSpeedPreset] = useState<TrellisSpeedPresetId>('lightning');
  const [settings, setSettings] = useState<TrellisGenerationSettings>(() => ({
    ...DEFAULT_TRELLIS_SETTINGS,
    checkpoint: 'TRELLIS-text-base',
  }));
  const pollInFlightRef = useRef(false);

  // Image-to-3D input state
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');
  const [imageBase64, setImageBase64] = useState<string>('');
  const [imageMimeType, setImageMimeType] = useState<string>('image/png');
  const [imageFileName, setImageFileName] = useState<string>('');
  const [imageError, setImageError] = useState<string>('');
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Generation & polling state (only active when a REAL GPU worker accepts a job)
  const [submitting, setSubmitting] = useState(false);
  const [activeJob, setActiveJob] = useState<{
    jobId: string;
    status: TrellisJobRecord['status'];
    statusMessage: string;
    progressPercent?: number;
    outputUrl?: string;
    outputFormat?: TrellisOutputFormat;
    errorMessage?: string;
  } | null>(null);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error' | 'ok'; text: string } | null>(null);

  // Real viewer buffer (populated ONLY by a real worker output or user-picked local 3D file)
  const [viewerBuffer, setViewerBuffer] = useState<ArrayBuffer | null>(null);
  const [viewerObjText, setViewerObjText] = useState<string | null>(null);
  const [viewerFileName, setViewerFileName] = useState<string>('');
  const [viewerQuality, setViewerQuality] = useState<RenderQualityMode>('high');
  const [archivingStorage, setArchivingStorage] = useState(false);
  const localModelInputRef = useRef<HTMLInputElement | null>(null);

  // Projects & History (Firebase-backed)
  const [projects, setProjects] = useState<TrellisProjectRecord[]>([]);
  const [jobs, setJobs] = useState<TrellisJobRecord[]>([]);
  const [storageMode, setStorageMode] = useState<'firestore' | 'local'>('local');
  const [loadingProjects, setLoadingProjects] = useState(false);

  // Connect GPU Backend modal (admin only on server)
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [connectUrl, setConnectUrl] = useState('');
  const [connectCheckpoint, setConnectCheckpoint] = useState<TrellisCheckpointId>('TRELLIS-image-large');
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState('');

  const refreshHealth = useCallback(async () => {
    setCheckingHealth(true);
    const next = await fetchTrellisHealth();
    setHealth(next);
    setCheckingHealth(false);
  }, []);

  const refreshProjectsAndJobs = useCallback(async () => {
    setLoadingProjects(true);
    const [projRes, jobList] = await Promise.all([
      listTrellisProjects(contextModule),
      listTrellisJobs(),
    ]);
    setProjects(projRes.projects);
    setStorageMode(projRes.storageMode);
    setJobs(jobList);
    setLoadingProjects(false);
  }, [contextModule]);

  useEffect(() => {
    void refreshHealth();
    void refreshProjectsAndJobs();
  }, [refreshHealth, refreshProjectsAndJobs, activeUid]);

  // Real polling ONLY while a real remote GPU job is queued/processing
  useEffect(() => {
    if (!activeJob || (activeJob.status !== 'queued' && activeJob.status !== 'processing')) {
      return;
    }
    const timer = window.setInterval(async () => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      try {
        const polled = await pollTrellisJob(activeJob.jobId);
        if (!polled.ok || !polled.job) return;
        setActiveJob(polled.job);
        if (polled.job.status === 'succeeded' && polled.job.outputUrl) {
          const buf = await fetchAuthenticated3dOutput(polled.job.outputUrl);
          if (buf && buf.byteLength > 0) {
            if (polled.job.outputFormat === 'obj') {
              setViewerObjText(new TextDecoder().decode(buf));
              setViewerBuffer(null);
            } else {
              setViewerBuffer(buf);
              setViewerObjText(null);
            }
            setViewerFileName(`trellis-${polled.job.jobId}.${polled.job.outputFormat || 'glb'}`);
            setTab('viewer');
            setNotice({ tone: 'ok', text: '3D mesh received from Microsoft TRELLIS GPU worker.' });
          }
        }
      } finally {
        pollInFlightRef.current = false;
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeJob]);

  const activeCheckpointInfo = useMemo(
    () => getCheckpointInfo(settings.checkpoint),
    [settings.checkpoint],
  );

  const applySpeedPreset = (presetId: TrellisSpeedPresetId) => {
    const preset = TRELLIS_SPEED_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSpeedPreset(preset.id);
    setSettings((s) => ({
      ...s,
      sparseSteps: preset.sparseSteps,
      sparseGuidance: preset.sparseGuidance,
      slatSteps: preset.slatSteps,
      slatGuidance: preset.slatGuidance,
      simplifyRatio: preset.simplifyRatio,
      textureResolution: preset.textureResolution,
      checkpoint:
        tab === 'image' ? preset.recommendedImageCheckpoint : preset.recommendedTextCheckpoint,
    }));
  };

  const handleModeSwitch = (nextTab: WorkspaceTab) => {
    setTab(nextTab);
    const preset = TRELLIS_SPEED_PRESETS.find((p) => p.id === speedPreset);
    if (nextTab === 'text' && settings.checkpoint === 'TRELLIS-image-large') {
      setSettings((s) => ({
        ...s,
        checkpoint: preset?.recommendedTextCheckpoint || 'TRELLIS-text-base',
      }));
    } else if (nextTab === 'image' && settings.checkpoint.startsWith('TRELLIS-text-')) {
      setSettings((s) => ({
        ...s,
        checkpoint: preset?.recommendedImageCheckpoint || 'TRELLIS-image-large',
      }));
    }
  };

  const handleImagePick = async (file: File | null) => {
    if (!file) return;
    setImageError('');
    const check = validateFileUpload(file, {
      allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
      allowedExtensions: ['.png', '.jpg', '.jpeg', '.webp'],
      maxBytes: 10 * 1024 * 1024,
      label: 'Reference image',
    });
    if (!check.ok) {
      setImageError(check.error || 'Unsupported reference image file.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setImagePreviewUrl(dataUrl);
      setImageBase64(base64);
      setImageMimeType(file.type || 'image/png');
      setImageFileName(file.name);
      if (!projectTitle) {
        setProjectTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 60));
      }
    } catch {
      setImageError('Unable to read the selected image file.');
    }
  };

  const handleLocalModelPick = async (file: File | null) => {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['glb', 'gltf', 'obj'].includes(ext)) {
      setNotice({ tone: 'error', text: 'Select a valid .glb, .gltf, or .obj file to inspect.' });
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setNotice({ tone: 'error', text: 'Local 3D file exceeds the 50 MB viewer limit.' });
      return;
    }
    try {
      if (ext === 'obj') {
        const text = await file.text();
        setViewerObjText(text);
        setViewerBuffer(null);
      } else {
        const buf = await file.arrayBuffer();
        setViewerBuffer(buf);
        setViewerObjText(null);
      }
      setViewerFileName(file.name);
      setNotice({ tone: 'ok', text: `Loaded local 3D mesh: ${file.name}` });
    } catch {
      setNotice({ tone: 'error', text: 'Failed to read local 3D file.' });
    }
  };

  const handleSaveDraftProject = async (mode: TrellisGenerationMode) => {
    setNotice(null);
    const title =
      projectTitle.trim() ||
      (mode === 'text_to_3d' ? prompt.trim().slice(0, 60) : imageFileName || 'Image-to-3D Draft') ||
      'TRELLIS 3D Project';
    const res = await saveTrellisProjectDraft({
      title,
      description: `Configured for ${settings.checkpoint} (${settings.outputFormat.toUpperCase()}) in ${MODULE_LABELS[contextModule]}.`,
      mode,
      contextModule,
      checkpoint: settings.checkpoint,
      outputFormat: settings.outputFormat,
      prompt: mode === 'text_to_3d' ? prompt : prompt || `Reconstruct from ${imageFileName || 'reference image'}`,
      status: 'draft_awaiting_backend',
      tags: [contextModule, mode, settings.outputFormat],
    });
    setNotice({
      tone: 'ok',
      text:
        res.storageMode === 'firestore'
          ? 'Project draft saved to your Firebase account.'
          : 'Project draft saved locally (sign in to sync to Firebase).',
    });
    await refreshProjectsAndJobs();
  };

  const handleGenerate = async (mode: TrellisGenerationMode) => {
    setNotice(null);
    if (!health.generationEnabled) {
      setNotice({
        tone: 'info',
        text: `${TRELLIS_NO_GPU_MESSAGE}. Generation remains disabled until a compatible GPU backend connects.`,
      });
      return;
    }

    if (mode === 'text_to_3d' && prompt.trim().length < 3) {
      setNotice({ tone: 'error', text: 'Enter at least 3 characters describing the 3D object.' });
      return;
    }
    if (mode === 'image_to_3d' && !imageBase64) {
      setNotice({ tone: 'error', text: 'Upload a PNG, JPEG, or WebP reference image first.' });
      return;
    }

    setSubmitting(true);
    const res = await submitTrellisJob({
      mode,
      prompt: prompt.trim(),
      negativePrompt: negativePrompt.trim() || undefined,
      imageBase64: mode === 'image_to_3d' ? imageBase64 : undefined,
      imageMimeType: mode === 'image_to_3d' ? imageMimeType : undefined,
      settings,
      contextModule,
      projectTitle: projectTitle.trim() || undefined,
    });
    setSubmitting(false);

    if (!res.ok) {
      setNotice({ tone: res.backendUnavailable ? 'info' : 'error', text: res.error });
      if (res.backendUnavailable) {
        await refreshHealth();
      }
      return;
    }

    const now = Date.now();
    setActiveJob({
      jobId: res.jobId,
      status: (res.status as TrellisJobRecord['status']) || 'queued',
      statusMessage: res.statusMessage,
    });
    setNotice({ tone: 'ok', text: `Job ${res.jobId} submitted to Microsoft TRELLIS GPU worker.` });

    await saveTrellisJobRecord({
      id: res.jobId,
      ownerId: activeUid || 'local_guest',
      provider: 'microsoft-trellis',
      mode,
      contextModule,
      status: 'queued',
      checkpoint: settings.checkpoint,
      outputFormat: settings.outputFormat,
      promptSummary: (prompt || imageFileName || '3D job').slice(0, 240),
      projectTitle: projectTitle.trim() || 'TRELLIS Generation',
      projectId: 'workspace',
      statusMessage: res.statusMessage,
      createdAtMs: now,
      updatedAtMs: now,
    });
    void refreshProjectsAndJobs();
  };

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnectError('');
    setConnecting(true);
    const res = await connectTrellisBackend({
      backendUrl: connectUrl.trim(),
      defaultCheckpoint: connectCheckpoint,
    });
    setConnecting(false);
    if (!res.ok) {
      setConnectError(res.error || 'Failed to connect GPU backend.');
      if (res.data?.health) setHealth(res.data.health);
      return;
    }
    if (res.data?.health) setHealth(res.data.health);
    setShowConnectModal(false);
    setNotice({
      tone: res.data?.generationEnabled ? 'ok' : 'info',
      text: res.data?.statusMessage || TRELLIS_NO_GPU_MESSAGE,
    });
  };

  const viewerAssetRecord: Cc0AssetRecord = useMemo(
    () => ({
      id: `trellis_${viewerFileName || 'preview'}`,
      externalId: viewerFileName || 'preview',
      name: viewerFileName || 'TRELLIS 3D Mesh Output',
      description: 'Interactive 360° mesh preview loaded from a verified 3D file or connected TRELLIS GPU worker.',
      source: 'local_import',
      category: 'AI-Generated Models',
      tags: ['trellis', contextModule],
      format: viewerFileName.toLowerCase().endsWith('.obj') ? 'obj' : 'glb',
      assetKind: 'model',
      downloadPermitted: false,
      license: {
        licenseId: 'AI-GENERATED',
        licenseName: 'Microsoft TRELLIS (MIT core)',
        licenseVersion: '1.0',
        creator: 'Microsoft TRELLIS / Local Upload',
        sourceUrl: TRELLIS_REPOSITORY_URL,
        attributionRequired: false,
        attributionText: 'Generated via Microsoft TRELLIS (MIT core; audit third-party worker deps before commercial release).',
        commercialUse: false,
        modificationsAllowed: true,
        verified: false,
        verifiedAtMs: Date.now(),
        notes: 'Verify third-party GPU worker dependencies (nvdiffrast, kaolin, DINOv2/v3) before commercial distribution.',
      },
    }),
    [viewerFileName, contextModule],
  );

  const hasLoadedMesh = Boolean(viewerBuffer || viewerObjText);
  const canGenerate = Boolean(health.generationEnabled && !submitting);

  return (
    <div className="w-full space-y-4">
      {/* Status Header Banner */}
      <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#0D0D10]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
              {health.generationEnabled ? (
                <Cpu className="h-5 w-5" />
              ) : (
                <ServerOff className="h-5 w-5 text-zinc-500" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold tracking-tight text-zinc-950 dark:text-white">
                  {heading || `Microsoft TRELLIS 3D Engine — ${MODULE_LABELS[contextModule]}`}
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                  {health.generationEnabled ? (
                    <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <AlertTriangle className="h-3 w-3 text-amber-500" />
                  )}
                  {health.generationEnabled ? 'GPU Ready' : 'No GPU Connected'}
                </span>
              </div>
              <p className="mt-1 text-sm font-medium text-zinc-900 dark:text-zinc-100" data-testid="trellis-status-text">
                {health.generationEnabled ? health.statusMessage : TRELLIS_NO_GPU_MESSAGE}
              </p>
              <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                {health.generationEnabled && health.gpu?.deviceName
                  ? `${health.gpu.deviceName} · ${health.gpu.vramTotalGb ?? '?'} GB VRAM · CUDA ${health.gpu.cudaVersion || 'n/a'} · Checkpoint: ${health.loadedCheckpoint || settings.checkpoint}`
                  : TRELLIS_NO_GPU_DETAIL}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                <span className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                  Backend Env: {health.envConfig?.backendUrlConfigured ? 'Configured' : 'Not set'}
                </span>
                <span className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                  Worker Token: {health.envConfig?.workerSecretConfigured ? 'Configured' : 'Not set'}
                </span>
                {health.loadedCheckpoint && (
                  <span className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                    Loaded Model: {health.loadedCheckpoint}
                  </span>
                )}
                <span className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                  GPU Available: {health.gpu?.available ? 'Yes' : 'No'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshHealth()}
              disabled={checkingHealth}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {checkingHealth ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Check Backend
            </button>
            <button
              type="button"
              onClick={() => {
                setConnectError('');
                setShowConnectModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-900 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:border-white dark:bg-white dark:text-black dark:hover:bg-zinc-200"
            >
              <PlugZap className="h-3.5 w-3.5" />
              Connect GPU Backend
            </button>
          </div>
        </div>
      </div>

      {/* Inline Status Notice */}
      {notice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs ${
            notice.tone === 'error'
              ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200'
              : notice.tone === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                : 'border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-zinc-200 pb-2 dark:border-zinc-800">
        {(
          [
            { id: 'text', label: 'Text-to-3D', icon: Layers },
            { id: 'image', label: 'Image-to-3D', icon: ImageIcon },
            { id: 'viewer', label: '3D Viewer & Export', icon: Box },
            { id: 'projects', label: `Projects (${projects.length})`, icon: FolderKanban },
            { id: 'licensing', label: 'Licensing & Specs', icon: Scale },
          ] as Array<{ id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleModeSwitch(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-black'
                  : 'border-transparent text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TEXT-TO-3D & IMAGE-TO-3D WORKSPACES */}
      {(tab === 'text' || tab === 'image') && (
        <div className={`grid gap-4 ${compact ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-3'}`}>
          <div className={`${compact ? '' : 'lg:col-span-2'} space-y-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#0D0D10]`}>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Project Title
              </label>
              <input
                type="text"
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value.slice(0, 120))}
                placeholder="e.g., Planetary Gearbox Housing"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>

            {tab === 'text' ? (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    3D Object Prompt
                  </label>
                  <textarea
                    rows={4}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value.slice(0, 800))}
                    placeholder="Describe geometry, materials, proportions, and orientation..."
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                  <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-500">
                    <span>Best quality tip: Microsoft recommends text → reference image → TRELLIS-image-large.</span>
                    <span>{prompt.length}/800</span>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Negative Prompt (Optional)
                  </label>
                  <input
                    type="text"
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value.slice(0, 400))}
                    placeholder="low poly, floating parts, clipped geometry"
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  onClick={() => imageInputRef.current?.click()}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-6 text-center hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:border-zinc-500"
                >
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => void handleImagePick(e.target.files?.[0] || null)}
                  />
                  {imagePreviewUrl ? (
                    <div className="space-y-2">
                      <img
                        src={imagePreviewUrl}
                        alt="Reference preview for Image-to-3D"
                        className="mx-auto max-h-48 rounded-lg border border-zinc-200 object-contain dark:border-zinc-800"
                      />
                      <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200">{imageFileName}</p>
                      <p className="text-[11px] text-zinc-500">Click to replace reference image</p>
                    </div>
                  ) : (
                    <>
                      <Upload className="mb-2 h-6 w-6 text-zinc-500" />
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        Upload Reference Image (PNG, JPEG, WebP · max 10 MB)
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        Single centered object on a clean background yields the best TRELLIS reconstruction.
                      </p>
                    </>
                  )}
                </div>
                {imageError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{imageError}</p>
                )}
                <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={settings.preprocessRemoveBg}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, preprocessRemoveBg: e.target.checked }))
                    }
                    className="rounded border-zinc-300"
                  />
                  Enable automatic background removal & centering on GPU worker before reconstruction
                </label>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                disabled={!canGenerate}
                onClick={() => void handleGenerate(tab === 'text' ? 'text_to_3d' : 'image_to_3d')}
                data-testid="trellis-generate-btn"
                title={health.generationEnabled ? 'Submit to connected GPU worker' : TRELLIS_NO_GPU_MESSAGE}
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-900 bg-zinc-900 px-4 py-2 text-xs font-semibold text-white transition-opacity hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-45 dark:border-white dark:bg-white dark:text-black dark:hover:bg-zinc-200"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Cpu className="h-3.5 w-3.5" />
                )}
                {health.generationEnabled
                  ? tab === 'text'
                    ? 'Generate 3D Model'
                    : 'Reconstruct 3D Mesh'
                  : 'Generation Disabled (No GPU Backend)'}
              </button>

              <button
                type="button"
                onClick={() =>
                  void handleSaveDraftProject(tab === 'text' ? 'text_to_3d' : 'image_to_3d')
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Save className="h-3.5 w-3.5" />
                Save Project Draft
              </button>
            </div>

            {activeJob && (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex items-center justify-between font-medium text-zinc-900 dark:text-zinc-100">
                  <span>Job {activeJob.jobId}</span>
                  <span className="uppercase">{activeJob.status}</span>
                </div>
                <p className="mt-1 text-zinc-600 dark:text-zinc-400">{activeJob.statusMessage}</p>
                {typeof activeJob.progressPercent === 'number' && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                    <div
                      className="h-full bg-zinc-900 transition-all dark:bg-white"
                      style={{ width: `${activeJob.progressPercent}%` }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Generation Parameters Panel */}
          <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#0D0D10]">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              TRELLIS Pipeline Settings
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                Speed Preset
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {TRELLIS_SPEED_PRESETS.map((preset) => {
                  const active = speedPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applySpeedPreset(preset.id)}
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-black'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[10px] text-zinc-500">
                {TRELLIS_SPEED_PRESETS.find((p) => p.id === speedPreset)?.description}
              </p>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                Official Checkpoint
              </label>
              <select
                value={settings.checkpoint}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, checkpoint: e.target.value as TrellisCheckpointId }))
                }
                className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                {TRELLIS_CHECKPOINTS.map((ckpt) => (
                  <option key={ckpt.id} value={ckpt.id}>
                    {ckpt.label} ({ckpt.minVramGb} GB+)
                  </option>
                ))}
              </select>
              {activeCheckpointInfo && (
                <p className="mt-1 text-[11px] text-zinc-500">{activeCheckpointInfo.notes}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Export Format
                </label>
                <select
                  value={settings.outputFormat}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, outputFormat: e.target.value as TrellisOutputFormat }))
                  }
                  className="w-full rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="glb">GLB (PBR)</option>
                  <option value="obj">OBJ Mesh</option>
                  <option value="ply">PLY Gaussians</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Texture Size
                </label>
                <select
                  value={settings.textureResolution}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      textureResolution: Number(e.target.value) as 512 | 1024 | 2048,
                    }))
                  }
                  className="w-full rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value={512}>512 px</option>
                  <option value={1024}>1024 px</option>
                  <option value={2048}>2048 px</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Sparse Steps ({settings.sparseSteps})
                </label>
                <input
                  type="range"
                  min={4}
                  max={50}
                  value={settings.sparseSteps}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, sparseSteps: Number(e.target.value) }))
                  }
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  SLAT Steps ({settings.slatSteps})
                </label>
                <input
                  type="range"
                  min={4}
                  max={50}
                  value={settings.slatSteps}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, slatSteps: Number(e.target.value) }))
                  }
                  className="w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Mesh Simplify ({settings.simplifyRatio})
                </label>
                <input
                  type="range"
                  min={0.5}
                  max={0.99}
                  step={0.01}
                  value={settings.simplifyRatio}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, simplifyRatio: Number(e.target.value) }))
                  }
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Seed
                </label>
                <input
                  type="number"
                  min={0}
                  max={2147483647}
                  value={settings.seed}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, seed: Number(e.target.value) || 0 }))
                  }
                  className="w-full rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
              Provider: <strong className="text-zinc-900 dark:text-zinc-200">{health.provider}</strong> (modular adapter ready for future engines).
            </div>
          </div>
        </div>
      )}

      {/* 3D VIEWER & EXPORT */}
      {tab === 'viewer' && (
        <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#0D0D10]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Interactive 3D Workspace & Export
              </h3>
              <p className="text-xs text-zinc-500">
                Inspect real outputs from a connected TRELLIS GPU worker or open a local .glb / .gltf / .obj file.
              </p>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={localModelInputRef}
                  type="file"
                  accept=".glb,.gltf,.obj"
                  className="hidden"
                  onChange={(e) => void handleLocalModelPick(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  onClick={() => localModelInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Load Local Mesh
                </button>
                {hasLoadedMesh && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const isObj = Boolean(viewerObjText);
                        const payload = viewerObjText ?? viewerBuffer;
                        if (!payload) return;
                        triggerTrellisDownload(
                          payload,
                          viewerFileName || (isObj ? 'trellis-model.obj' : 'trellis-model.glb'),
                          isObj ? 'obj' : 'glb',
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-900 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:border-white dark:bg-white dark:text-black dark:hover:bg-zinc-200"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download {viewerObjText ? 'OBJ' : 'GLB'}
                    </button>
                    <button
                      type="button"
                      disabled={archivingStorage}
                      onClick={async () => {
                        const payload = viewerObjText ?? viewerBuffer;
                        if (!payload) return;
                        setArchivingStorage(true);
                        const fmt: TrellisOutputFormat = viewerObjText ? 'obj' : 'glb';
                        const res = await uploadTrellisModelToStorage({
                          projectId: activeJob?.jobId || `model_${Date.now().toString(36)}`,
                          format: fmt,
                          data: payload,
                        });
                        setArchivingStorage(false);
                        setNotice(
                          res.ok
                            ? { tone: 'ok', text: `Saved to Firebase Storage: ${res.storagePath}` }
                            : { tone: 'error', text: res.error },
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      {archivingStorage ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CloudUpload className="h-3.5 w-3.5" />
                      )}
                      Save to Storage
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {hasLoadedMesh ? (
              <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
                <Cc0ModelViewer
                  asset={viewerAssetRecord}
                  localBuffer={viewerBuffer}
                  localObjText={viewerObjText}
                  localFileName={viewerFileName}
                  quality={viewerQuality}
                  onQualityChange={setViewerQuality}
                />
              </div>
          ) : (
            <div className="flex min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-8 text-center dark:border-zinc-800 dark:bg-zinc-950">
              <Box className="mb-3 h-8 w-8 text-zinc-400" />
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                No Generated 3D Model Loaded
              </p>
              <p className="mt-1 max-w-md text-xs text-zinc-500">
                {TRELLIS_NO_GPU_MESSAGE}. Real 3D meshes appear here once produced by a connected NVIDIA GPU worker or loaded from disk.
              </p>
            </div>
          )}
        </div>
      )}

      {/* PROJECTS & HISTORY */}
      {tab === 'projects' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#0D0D10]">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Saved Projects ({projects.length})
                </h3>
                <p className="text-[11px] text-zinc-500">
                  Storage: {storageMode === 'firestore' ? 'Firebase Firestore (owner-private)' : 'Local browser draft (sign in to sync)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refreshProjectsAndJobs()}
                className="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
                aria-label="Refresh projects"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingProjects ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {projects.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                No saved TRELLIS project drafts yet in {MODULE_LABELS[contextModule]}.
              </p>
            ) : (
              <div className="space-y-2">
                {projects.map((proj) => (
                  <div
                    key={proj.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {proj.title}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-500">
                        {proj.prompt || proj.description}
                      </p>
                      <p className="mt-1 text-[10px] text-zinc-500">
                        {proj.checkpoint} · {proj.outputFormat.toUpperCase()} · {proj.status.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteTrellisProject(proj.id);
                        void refreshProjectsAndJobs();
                      }}
                      className="shrink-0 rounded p-1 text-zinc-500 hover:bg-zinc-200 hover:text-red-600 dark:hover:bg-zinc-800"
                      aria-label={`Delete ${proj.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#0D0D10]">
            <h3 className="mb-1 text-sm font-semibold text-zinc-950 dark:text-white">
              Generation History ({jobs.length})
            </h3>
            <p className="mb-3 text-[11px] text-zinc-500">
              Only real GPU-submitted jobs appear here. Path: <code>users/{activeUid || '<uid>'}/trellis_jobs</code>
            </p>
            {jobs.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                No generation jobs submitted yet. Connect a GPU worker to begin real inference.
              </p>
            ) : (
              <div className="space-y-2">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <div className="flex items-center justify-between font-medium text-zinc-900 dark:text-zinc-100">
                      <span className="truncate">{job.projectTitle || job.id}</span>
                      <span className="text-[10px] uppercase text-zinc-500">{job.status}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      {job.checkpoint} · {job.outputFormat.toUpperCase()} · {job.promptSummary}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* LICENSING & SPECS */}
      {tab === 'licensing' && (
        <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#0D0D10]">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Individual License & Hardware Audit
            </h3>
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{TRELLIS_LICENSE_NOTICE}</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-[11px] uppercase text-zinc-500 dark:border-zinc-800">
                  <th className="py-2 pr-3 font-medium">Component</th>
                  <th className="py-2 pr-3 font-medium">License</th>
                  <th className="py-2 pr-3 font-medium">Commercial Status</th>
                  <th className="py-2 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {TRELLIS_LICENSE_AUDIT.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 pr-3 align-top font-medium text-zinc-900 dark:text-zinc-100">
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:underline"
                      >
                        {item.component}
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </a>
                      <div className="text-[11px] font-normal text-zinc-500">{item.maintainer}</div>
                    </td>
                    <td className="py-2.5 pr-3 align-top text-zinc-700 dark:text-zinc-300">
                      {item.license}
                    </td>
                    <td className="py-2.5 pr-3 align-top">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                          item.commercialRisk === 'low'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : item.commercialRisk === 'review_required'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                        }`}
                      >
                        {item.commercialRisk.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 align-top text-zinc-600 dark:text-zinc-400">
                      {item.summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
            <strong className="text-zinc-900 dark:text-zinc-100">Worker Requirements:</strong> Linux host · NVIDIA GPU ≥ 16 GB VRAM (24 GB+ for TRELLIS-text-xlarge) · CUDA 11.8/12.2 · Deployment package located in <code>/gpu-worker/</code>.
          </div>
        </div>
      )}

      {/* Connect GPU Backend Modal */}
      {showConnectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-800 dark:bg-[#0D0D10]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Connect Microsoft TRELLIS GPU Worker
              </h3>
              <button
                type="button"
                onClick={() => setShowConnectModal(false)}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-4 text-xs text-zinc-600 dark:text-zinc-400">
              Admin-only endpoint configuration. Enter the public HTTPS URL of your deployed FastAPI GPU worker from <code>/gpu-worker/</code>. Worker bearer tokens are read strictly from server env <code>TRELLIS_WORKER</code> / <code>TRELLIS_WORKER_API_KEY</code>.
            </p>
            <form onSubmit={handleConnectSubmit} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  GPU Worker HTTPS URL
                </label>
                <input
                  type="url"
                  value={connectUrl}
                  onChange={(e) => setConnectUrl(e.target.value)}
                  placeholder="https://trellis-worker.your-domain.com"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Worker Checkpoint
                </label>
                <select
                  value={connectCheckpoint}
                  onChange={(e) => setConnectCheckpoint(e.target.value as TrellisCheckpointId)}
                  className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {TRELLIS_CHECKPOINTS.map((ckpt) => (
                    <option key={ckpt.id} value={ckpt.id}>
                      {ckpt.label}
                    </option>
                  ))}
                </select>
              </div>
              {connectError && (
                <p className="text-xs text-red-600 dark:text-red-400">{connectError}</p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowConnectModal(false)}
                  className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={connecting}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-900 bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:border-white dark:bg-white dark:text-black dark:hover:bg-zinc-200"
                >
                  {connecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Probe & Connect
                </button>
              </div>
              {!activeUid && (
                <p className="text-[11px] text-zinc-500">
                  Sign in as an authorized administrator before calling /api/v1/3d/connect.
                </p>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
