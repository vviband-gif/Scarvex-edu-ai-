import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Bot,
  Camera,
  CheckCircle2,
  Compass,
  Expand,
  Info,
  Layers,
  Loader2,
  Move,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  Sliders,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { AR_CATEGORIES, AR_MODEL_MAP, AR_MODELS } from '../../lib/arLabCatalog';
import {
  loadArUserState,
  recordArModelVisit,
  saveArUserState,
  toggleArBookmark,
  toggleArGuidedStep,
} from '../../lib/arLabStore';
import { streamAssistantChat } from '../../lib/aiClient';
import type {
  ArCapabilityReport,
  ArCategoryId,
  ArLaunchMode,
  ArModelSpec,
  ArUserState,
} from '../../types/arLab';
import { ArLabViewport, type ArLabViewportHandle } from './ArLabViewport';

async function detectArCapabilities(): Promise<ArCapabilityReport> {
  const isAndroidDevice = /Android/i.test(navigator.userAgent || '');
  const cameraSupported = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  let webglSupported = false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    webglSupported = Boolean(gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webglSupported = false;
  }

  let webxrSupported = false;
  if ('xr' in navigator && navigator.xr) {
    try {
      webxrSupported = await navigator.xr.isSessionSupported('immersive-ar');
    } catch {
      webxrSupported = false;
    }
  }

  const recommendedMode: ArLaunchMode = webxrSupported
    ? 'webxr_ar'
    : cameraSupported
      ? 'camera_preview'
      : 'threejs_fallback';

  const note = webxrSupported
    ? 'WebXR AR is supported on this device. You can place models directly onto real surfaces.'
    : cameraSupported
      ? 'Full WebXR surface tracking is unavailable in this browser. Camera AR Preview overlays the interactive 3D model over your rear camera, with full 3D fallback.'
      : 'No camera or WebXR support detected. Running in high-performance Interactive 3D fallback mode.';

  return {
    webxrSupported,
    cameraSupported,
    isAndroidDevice,
    webglSupported,
    recommendedMode,
    note,
  };
}

export function ArLabWorkspaceView() {
  const { activeUid, awardXp, offlineMode, studentClass } = useStudy();
  const viewportRef = useRef<ArLabViewportHandle | null>(null);

  const [capabilities, setCapabilities] = useState<ArCapabilityReport | null>(null);
  const [userState, setUserState] = useState<ArUserState>(() => loadArUserState(activeUid));
  const [selectedCategory, setSelectedCategory] = useState<ArCategoryId | 'all' | 'saved'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Launch screen vs Active AR/3D session
  const [previewModel, setPreviewModel] = useState<ArModelSpec | null>(null);
  const [permissionModalOpen, setPermissionModalOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState<ArLaunchMode>('threejs_fallback');

  const [activeModel, setActiveModel] = useState<ArModelSpec | null>(null);
  const [activeMode, setActiveMode] = useState<ArLaunchMode>('threejs_fallback');
  const [scaleFactor, setScaleFactor] = useState(1);
  const [exploded, setExploded] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'parts' | 'steps' | 'ai'>('parts');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Live AI Tutor explanation state
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    setUserState(loadArUserState(activeUid));
  }, [activeUid]);

  useEffect(() => {
    let mounted = true;
    void detectArCapabilities().then((report) => {
      if (mounted) setCapabilities(report);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return AR_MODELS.filter((m) => {
      if (selectedCategory === 'saved' && !userState.bookmarks.includes(m.id)) return false;
      if (selectedCategory !== 'all' && selectedCategory !== 'saved' && m.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.subtitle.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.formulaOrSpec.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, searchQuery, userState.bookmarks]);

  const recentModels = useMemo(() => {
    return userState.history
      .map((h) => AR_MODEL_MAP[h.modelId])
      .filter((m): m is ArModelSpec => Boolean(m))
      .slice(0, 4);
  }, [userState.history]);

  const launchModel = useCallback(
    (model: ArModelSpec, mode: ArLaunchMode) => {
      setPermissionModalOpen(false);
      setPreviewModel(null);
      setActiveModel(model);
      setActiveMode(mode);
      setScaleFactor(model.defaultScale);
      setExploded(false);
      setPlaying(true);
      setSelectedPartId(model.parts[0]?.id || null);
      setInspectorTab('parts');
      setAiAnswer(null);
      setAiError(null);
      setStatusMessage(
        mode === 'webxr_ar'
          ? 'Preparing WebXR AR surface scanner...'
          : mode === 'camera_preview'
            ? 'Opening Camera AR Preview overlay...'
            : 'Loaded in interactive 3D studio.',
      );
      setUserState(recordArModelVisit(activeUid, model.id, mode));
    },
    [activeUid],
  );

  const requestLaunchWithMode = (model: ArModelSpec, mode: ArLaunchMode) => {
    if (mode === 'webxr_ar' || mode === 'camera_preview') {
      setPreviewModel(model);
      setPendingMode(mode);
      setPermissionModalOpen(true);
      return;
    }
    launchModel(model, 'threejs_fallback');
  };

  const handleToggleBookmark = (modelId: string) => {
    setUserState(toggleArBookmark(activeUid, modelId));
  };

  const handleToggleLowEnd = () => {
    const next = { ...userState, lowEndMode: !userState.lowEndMode };
    saveArUserState(activeUid, next);
    setUserState(next);
  };

  const handleToggleStep = async (stepId: string) => {
    if (!activeModel) return;
    const { state, newlyCompleted } = toggleArGuidedStep(activeUid, activeModel.id, stepId);
    setUserState(state);
    if (newlyCompleted) {
      await awardXp(15, { reason: `AR Lab step: ${activeModel.title}` });
    }
  };

  const handleAskAi = async () => {
    if (!activeModel) return;
    setAiLoading(true);
    setAiError(null);
    const activePart = activeModel.parts.find((p) => p.id === selectedPartId);
    const prompt = activePart
      ? `${activeModel.aiPromptHint} Focus especially on the "${activePart.name}" (${activePart.role}). Keep it concise and clear for a student.`
      : activeModel.aiPromptHint;
    setAiAnswer('');
    try {
      const res = await streamAssistantChat(
        {
          mode: 'explainer',
          language: 'English',
          studentClass,
          message: prompt,
          history: [],
          offlineMode,
        },
        (accumulated) => setAiAnswer(accumulated),
      );
      setAiAnswer(res.reply);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to fetch AI explanation right now.',
      );
    } finally {
      setAiLoading(false);
    }
  };

  const completedStepIds = activeModel
    ? userState.history.find((h) => h.modelId === activeModel.id)?.completedStepIds || []
    : [];

  // ACTIVE AR / 3D WORKSPACE
  if (activeModel) {
    const isBookmarked = userState.bookmarks.includes(activeModel.id);
    const activePart = activeModel.parts.find((p) => p.id === selectedPartId) || activeModel.parts[0];

    return (
      <div className="space-y-4 pb-6">
        {/* Top Control Bar */}
        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActiveModel(null)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]"
              aria-label="Exit AR Lab session"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <span className="capitalize">{activeModel.category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{activeModel.formulaOrSpec}</span>
              </div>
              <h1 className="truncate text-lg font-semibold text-[var(--text)]">
                {activeModel.title}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleToggleBookmark(activeModel.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
            >
              {isBookmarked ? <BookmarkCheck className="h-4 w-4 text-[var(--accent)]" /> : <Bookmark className="h-4 w-4" />}
              {isBookmarked ? 'Saved' : 'Save'}
            </button>
            {capabilities?.cameraSupported && activeMode !== 'camera_preview' && (
              <button
                type="button"
                onClick={() => requestLaunchWithMode(activeModel, 'camera_preview')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
              >
                <Camera className="h-4 w-4" />
                Camera AR
              </button>
            )}
            {capabilities?.webxrSupported && activeMode !== 'webxr_ar' && (
              <button
                type="button"
                onClick={() => requestLaunchWithMode(activeModel, 'webxr_ar')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                <Compass className="h-4 w-4" />
                Launch WebXR
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveModel(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
            >
              <X className="h-4 w-4" />
              Exit
            </button>
          </div>
        </div>

        {statusMessage && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs text-[var(--text-muted)]">
            <span>{statusMessage}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-[var(--text)] hover:text-[var(--accent)]"
              aria-label="Dismiss message"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Main Split Layout: Viewport + Inspector */}
        <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
          <div className="space-y-3">
            <div className="h-[360px] sm:h-[460px] lg:h-[520px] w-full">
              <ArLabViewport
                ref={viewportRef}
                modelId={activeModel.id}
                mode={activeMode}
                scaleFactor={scaleFactor}
                exploded={exploded}
                playing={playing}
                lowEndMode={userState.lowEndMode}
                selectedPartId={selectedPartId}
                onSelectPart={(id) => {
                  setSelectedPartId(id);
                  setInspectorTab('parts');
                }}
                onExitAr={() => setActiveMode('threejs_fallback')}
                onStatusMessage={setStatusMessage}
              />
            </div>

            {/* Voice-Independent Interaction Bar */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                >
                  {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {playing ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={() => viewportRef.current?.nudgeRotateY(-0.4)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]"
                  title="Rotate left"
                  aria-label="Rotate left"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => viewportRef.current?.nudgeRotateY(0.4)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]"
                  title="Rotate right"
                  aria-label="Rotate right"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setScaleFactor((s) => Math.max(0.4, Number((s - 0.15).toFixed(2))))}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]"
                  title="Shrink model"
                  aria-label="Shrink model"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setScaleFactor((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]"
                  title="Enlarge model"
                  aria-label="Enlarge model"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => viewportRef.current?.nudgePosition(0, 0.15, 0)}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                  title="Move up"
                >
                  <Move className="h-3.5 w-3.5" />
                  Up
                </button>
                <button
                  type="button"
                  onClick={() => viewportRef.current?.nudgePosition(0, -0.15, 0)}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                  title="Move down"
                >
                  <Move className="h-3.5 w-3.5" />
                  Down
                </button>
                <button
                  type="button"
                  onClick={() => setExploded((e) => !e)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                    exploded
                      ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]'
                  }`}
                >
                  <Expand className="h-3.5 w-3.5" />
                  {exploded ? 'Assemble' : 'Explode'}
                </button>
              </div>

              <div className="flex items-center gap-2">
                {activeMode === 'webxr_ar' && (
                  <button
                    type="button"
                    onClick={() => viewportRef.current?.placeHere()}
                    className="h-9 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                  >
                    Place Model
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setScaleFactor(activeModel.defaultScale);
                    setExploded(false);
                    viewportRef.current?.resetTransform();
                  }}
                  className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>

          {/* Right Inspector: Components / Guided Steps / AI Tutor */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col gap-4">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface)] p-1 border border-[var(--border)]">
              <button
                type="button"
                onClick={() => setInspectorTab('parts')}
                className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                  inspectorTab === 'parts'
                    ? 'bg-[var(--card)] text-[var(--text)] shadow-sm border border-[var(--border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                Parts ({activeModel.parts.length})
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('steps')}
                className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                  inspectorTab === 'steps'
                    ? 'bg-[var(--card)] text-[var(--text)] shadow-sm border border-[var(--border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                Guide ({completedStepIds.length}/{activeModel.guidedSteps.length})
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('ai')}
                className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                  inspectorTab === 'ai'
                    ? 'bg-[var(--card)] text-[var(--text)] shadow-sm border border-[var(--border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                AI Tutor
              </button>
            </div>

            {inspectorTab === 'parts' && (
              <div className="space-y-3 text-xs">
                <p className="text-[var(--text-muted)] leading-relaxed">{activeModel.summary}</p>
                <div className="space-y-2">
                  {activeModel.parts.map((part) => {
                    const active = part.id === activePart?.id;
                    return (
                      <button
                        key={part.id}
                        type="button"
                        onClick={() => setSelectedPartId(part.id)}
                        className={`w-full text-left rounded-xl border p-3 transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-subtle)]'
                            : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: part.colorHex }}
                          />
                          {part.name}
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]">{part.role}</p>
                        {active && (
                          <p className="mt-1.5 text-[11px] text-[var(--text)] leading-relaxed border-t border-[var(--border)] pt-1.5">
                            {part.fact}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {inspectorTab === 'steps' && (
              <div className="space-y-2.5 text-xs">
                {activeModel.guidedSteps.map((step, idx) => {
                  const done = completedStepIds.includes(step.id);
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => void handleToggleStep(step.id)}
                      className={`w-full text-left rounded-xl border p-3 transition-colors ${
                        done
                          ? 'border-[var(--accent)] bg-[var(--accent-subtle)]'
                          : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            done ? 'text-[var(--accent)]' : 'text-[var(--text-dim)]'
                          }`}
                        />
                        <div className="space-y-1">
                          <p className="font-semibold text-[var(--text)]">
                            {idx + 1}. {step.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">{step.instruction}</p>
                          <p className="text-[11px] text-[var(--text)]">
                            Observe: {step.expectedObservation}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
                <p className="text-[11px] text-[var(--text-dim)] pt-1">
                  Completing each guided step earns +15 XP toward your study progress.
                </p>
              </div>
            )}

            {inspectorTab === 'ai' && (
              <div className="space-y-3 text-xs">
                <p className="text-[var(--text-muted)] leading-relaxed">
                  Ask the SCARVEX AI Tutor to explain{' '}
                  <strong className="text-[var(--text)]">
                    {activePart ? activePart.name : activeModel.title}
                  </strong>{' '}
                  using your curriculum level.
                </p>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void handleAskAi()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  {aiLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Bot className="h-4 w-4" />
                  )}
                  {aiLoading ? 'Generating explanation...' : 'Explain This Model'}
                </button>
                {aiError && (
                  <p className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-3 text-[11px] text-[var(--text)]">
                    {aiError}
                  </p>
                )}
                {aiAnswer && (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-[12px] leading-relaxed text-[var(--text)] whitespace-pre-wrap max-h-80 overflow-y-auto">
                    {aiAnswer}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // MODERN AR LAUNCH SCREEN
  return (
    <div className="space-y-6 pb-8">
      {/* Hero Launch Header */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-medium text-[var(--accent)]">
            Augmented Reality Laboratory
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text)]">
            Explore science in your real space
          </h1>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            {capabilities?.note ||
              'Checking WebXR, camera AR preview, and 3D hardware capabilities...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleLowEnd}
            aria-pressed={userState.lowEndMode}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
              userState.lowEndMode
                ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            {userState.lowEndMode ? 'Low-End Mode On' : 'Low-End Mode'}
          </button>
          <button
            type="button"
            onClick={() => setPreviewModel(AR_MODELS[0])}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Quick Launch
          </button>
        </div>
      </div>

      {/* Capability Strip (clean unboxed text metadata) */}
      {capabilities && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-[var(--text-muted)]">
          <span>WebXR AR: {capabilities.webxrSupported ? 'Supported' : 'Fallback ready'}</span>
          <span aria-hidden="true">·</span>
          <span>Camera Preview: {capabilities.cameraSupported ? 'Available' : 'Unavailable'}</span>
          <span aria-hidden="true">·</span>
          <span>3D WebGL: {capabilities.webglSupported ? 'Ready' : 'Software'}</span>
          <span aria-hidden="true">·</span>
          <span>{AR_MODELS.length} interactive models</span>
        </div>
      )}

      {/* Recent History Shelf */}
      {recentModels.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[var(--text)]">Continue Exploring</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentModels.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setPreviewModel(m)}
                className="text-left rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 hover:border-[var(--accent)] transition-colors"
              >
                <p className="text-[11px] text-[var(--text-muted)] capitalize">
                  {m.category} · {m.formulaOrSpec}
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--text)] truncate">{m.title}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search + Category Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[var(--surface)] p-1 border border-[var(--border)]">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedCategory === 'all'
                ? 'bg-[var(--card)] text-[var(--text)] border border-[var(--border)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            All ({AR_MODELS.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory('saved')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedCategory === 'saved'
                ? 'bg-[var(--card)] text-[var(--text)] border border-[var(--border)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            Saved ({userState.bookmarks.length})
          </button>
          {AR_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                selectedCategory === cat.id
                  ? 'bg-[var(--card)] text-[var(--text)] border border-[var(--border)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <label className="relative flex items-center w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-dim)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search models, formulas..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] pl-9 pr-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent)] focus:outline-none"
          />
        </label>
      </div>

      {/* Model Grid */}
      {filteredModels.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-10 text-center space-y-2">
          <Layers className="mx-auto h-6 w-6 text-[var(--text-dim)]" />
          <p className="text-sm font-medium text-[var(--text)]">No matching AR models</p>
          <p className="text-xs text-[var(--text-muted)]">
            Try clearing your search or choosing another subject category.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredModels.map((model) => {
            const bookmarked = userState.bookmarks.includes(model.id);
            const history = userState.history.find((h) => h.modelId === model.id);
            return (
              <div
                key={model.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 hover:border-[var(--accent-border)] transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs text-[var(--text-muted)] capitalize">
                      {model.category} · {model.difficulty}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleBookmark(model.id)}
                      aria-label={bookmarked ? `Remove ${model.title} bookmark` : `Bookmark ${model.title}`}
                      className="rounded-lg p-1 text-[var(--text-dim)] hover:text-[var(--accent)]"
                    >
                      {bookmarked ? (
                        <BookmarkCheck className="h-4 w-4 text-[var(--accent)]" />
                      ) : (
                        <Bookmark className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-[var(--text)]">{model.title}</h3>
                    <p className="mt-0.5 font-mono text-[11px] text-[var(--accent)]">
                      {model.formulaOrSpec}
                    </p>
                  </div>

                  <p className="text-xs text-[var(--text-muted)] leading-relaxed line-clamp-2">
                    {model.summary}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3.5">
                  <span className="text-[11px] text-[var(--text-dim)]">
                    {history
                      ? `${history.completedStepIds.length}/${model.guidedSteps.length} steps`
                      : `${model.parts.length} parts`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewModel(model)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                  >
                    Preview
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Model Preview Modal Before Entering AR */}
      {previewModel && !permissionModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewModel.title}`}
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[var(--text-muted)] capitalize">
                  {previewModel.category} · {previewModel.formulaOrSpec}
                </p>
                <h2 className="text-xl font-semibold text-[var(--text)]">{previewModel.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModel(null)}
                aria-label="Close preview"
                className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="h-64 sm:h-72">
              <ArLabViewport
                modelId={previewModel.id}
                mode="threejs_fallback"
                scaleFactor={previewModel.defaultScale}
                exploded={false}
                playing={true}
                lowEndMode={userState.lowEndMode}
                selectedPartId={null}
                onSelectPart={() => {}}
              />
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed">{previewModel.summary}</p>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => launchModel(previewModel, 'threejs_fallback')}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
              >
                Open 3D Studio
              </button>
              {capabilities?.cameraSupported && (
                <button
                  type="button"
                  onClick={() => requestLaunchWithMode(previewModel, 'camera_preview')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent)] bg-[var(--accent-subtle)] px-4 py-2 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Camera AR Preview
                </button>
              )}
              {capabilities?.webxrSupported && (
                <button
                  type="button"
                  onClick={() => requestLaunchWithMode(previewModel, 'webxr_ar')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                >
                  <Compass className="h-3.5 w-3.5" />
                  Enter WebXR AR
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Clear Camera Permission Explanation Modal */}
      {permissionModalOpen && previewModel && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Camera permission explanation"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
            <div className="flex items-center gap-2.5 text-[var(--text)]">
              <Info className="h-5 w-5 text-[var(--accent)] shrink-0" />
              <h2 className="text-base font-semibold">Camera Permission Needed</h2>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              SCARVEX AR Lab uses your device camera strictly locally on-screen to{' '}
              {pendingMode === 'webxr_ar'
                ? 'detect a flat surface and place the 3D model in your room.'
                : 'overlay the interactive 3D model in Camera AR Preview mode.'}
            </p>
            <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--text-muted)]">
              <li>No photos or video frames are recorded, uploaded, or stored.</li>
              <li>You can exit AR and return to 3D Studio at any time.</li>
            </ul>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPermissionModalOpen(false);
                  launchModel(previewModel, 'threejs_fallback');
                }}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--text)]"
              >
                Use 3D Mode Instead
              </button>
              <button
                type="button"
                onClick={() => launchModel(previewModel, pendingMode)}
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                Continue to Camera
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
