import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  Flame,
  Info,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Move,
  PanelRight,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  Sliders,
  Sparkles,
  Tag,
  Trophy,
  X,
  Zap,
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
import {
  setViewportFullscreenActive,
  ViewportFullscreenHud,
} from '../lab3d/ViewportFullscreenHud';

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
  const [inspectorTab, setInspectorTab] = useState<'parts' | 'quest' | 'steps' | 'ai'>('parts');
  const [drawerOpen, setDrawerOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false,
  );
  const [showLabels, setShowLabels] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const arRootRef = useRef<HTMLDivElement | null>(null);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
      window.setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keep AppShell chrome hidden whenever the immersive AR session is open (even outside native fullscreen)
  useEffect(() => {
    setViewportFullscreenActive('ar-lab-session', Boolean(activeModel));
    return () => {
      setViewportFullscreenActive('ar-lab-session', false);
    };
  }, [activeModel]);

  const toggleArNativeFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (arRootRef.current?.requestFullscreen) {
        await arRootRef.current.requestFullscreen();
      } else {
        setIsNativeFullscreen((v) => !v);
      }
    } catch {
      setIsNativeFullscreen((v) => !v);
    }
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
  }, []);

  // Gamification state (persisted per user/model in localStorage)
  const [arXp, setArXp] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(`scarvex_ar_xp_${activeUid || 'guest'}`) || 0) || 0;
    } catch {
      return 0;
    }
  });
  const [discoveredParts, setDiscoveredParts] = useState<Record<string, boolean>>({});
  const [explodedUnlocked, setExplodedUnlocked] = useState(false);
  const [questActive, setQuestActive] = useState(false);
  const [questTargetPartId, setQuestTargetPartId] = useState<string | null>(null);
  const [questStreak, setQuestStreak] = useState(0);
  const [questSolvedIds, setQuestSolvedIds] = useState<string[]>([]);
  const [questFeedback, setQuestFeedback] = useState<{ kind: 'hit' | 'miss' | 'bonus'; text: string } | null>(null);

  // Live AI Tutor explanation state
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    try {
      setArXp(Number(localStorage.getItem(`scarvex_ar_xp_${activeUid || 'guest'}`) || 0) || 0);
    } catch {
      setArXp(0);
    }
  }, [activeUid]);

  const earnArXp = useCallback(
    (points: number, reason: string) => {
      setArXp((prev) => {
        const next = prev + points;
        try {
          localStorage.setItem(`scarvex_ar_xp_${activeUid || 'guest'}`, String(next));
        } catch {
          // ignore storage quota
        }
        return next;
      });
      void awardXp(points, { reason });
    },
    [activeUid, awardXp],
  );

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
      setShowLabels(true);
      setSelectedPartId(model.parts[0]?.id || null);
      setDiscoveredParts(model.parts[0] ? { [model.parts[0].id]: true } : {});
      setExplodedUnlocked(false);
      setQuestActive(false);
      setQuestTargetPartId(null);
      setQuestStreak(0);
      setQuestSolvedIds([]);
      setQuestFeedback(null);
      setInspectorTab('parts');
      setDrawerOpen(typeof window !== 'undefined' ? window.innerWidth >= 1024 : false);
      setAiAnswer(null);
      setAiError(null);
      setStatusMessage(
        mode === 'webxr_ar'
          ? 'Preparing WebXR AR surface scanner...'
          : mode === 'camera_preview'
            ? 'Opening Camera AR Preview overlay...'
            : null,
      );
      setUserState(recordArModelVisit(activeUid, model.id, mode));
    },
    [activeUid],
  );

  useEffect(() => {
    const onBackRequest = (e: Event) => {
      if (e.defaultPrevented) return;
      if (permissionModalOpen) {
        e.preventDefault();
        setPermissionModalOpen(false);
      } else if (activeModel) {
        e.preventDefault();
        setActiveModel(null);
      }
    };
    window.addEventListener('scarvex:back-request', onBackRequest);
    return () => window.removeEventListener('scarvex:back-request', onBackRequest);
  }, [permissionModalOpen, activeModel]);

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

  // Handle part tap/click from 3D mesh OR floating 3D label (powers discovery XP + Spot-the-Part Quest)
  const handleSelectModelPart = (partId: string) => {
    if (!activeModel) return;
    setSelectedPartId(partId);

    // Discovery XP for inspecting each part once
    if (!discoveredParts[partId]) {
      setDiscoveredParts((prev) => ({ ...prev, [partId]: true }));
      const partObj = activeModel.parts.find((p) => p.id === partId);
      earnArXp(10, `Inspected ${partObj?.name || partId}`);
      if (!questActive) {
        setQuestFeedback({ kind: 'hit', text: `+10 XP · Discovered ${partObj?.name || 'part'}` });
        window.setTimeout(() => setQuestFeedback((f) => (f?.text.includes('Discovered') ? null : f)), 2200);
      }
    }

    // Active Spot-the-Part Challenge evaluation
    if (questActive && questTargetPartId) {
      const targetPart = activeModel.parts.find((p) => p.id === questTargetPartId);
      if (partId === questTargetPartId) {
        const nextStreak = questStreak + 1;
        setQuestStreak(nextStreak);
        const nextSolved = Array.from(new Set([...questSolvedIds, partId]));
        setQuestSolvedIds(nextSolved);
        const pts = 15 + Math.min(20, nextStreak * 5);
        earnArXp(pts, `AR Quest hit: ${targetPart?.name || partId}`);
        const remaining = activeModel.parts.filter((p) => !nextSolved.includes(p.id));
        if (remaining.length === 0) {
          setQuestActive(false);
          setQuestTargetPartId(null);
          earnArXp(35, `AR Mastery Bonus: ${activeModel.title}`);
          setQuestFeedback({ kind: 'bonus', text: `Quest Complete! +${pts + 35} XP Mastery Bonus` });
        } else {
          const next = remaining[Math.floor(Math.random() * remaining.length)];
          setQuestTargetPartId(next.id);
          setQuestFeedback({ kind: 'hit', text: `Correct! +${pts} XP (${nextStreak}x streak)` });
          window.setTimeout(() => setQuestFeedback(null), 2000);
        }
      } else {
        setQuestStreak(0);
        const clicked = activeModel.parts.find((p) => p.id === partId);
        setQuestFeedback({
          kind: 'miss',
          text: `That's ${clicked?.name || 'another part'} — find ${targetPart?.name || 'the target'}!`,
        });
        window.setTimeout(() => setQuestFeedback(null), 2400);
      }
    }
  };

  const startSpotChallenge = () => {
    if (!activeModel || activeModel.parts.length === 0) return;
    setQuestSolvedIds([]);
    setQuestStreak(0);
    const pick = activeModel.parts[Math.floor(Math.random() * activeModel.parts.length)];
    setQuestTargetPartId(pick.id);
    setQuestActive(true);
    setQuestFeedback(null);
    // Hide labels briefly only if user wants extra challenge — keep them clickable by default for smooth play!
  };

  const handleToggleExplode = () => {
    setExploded((prev) => {
      const next = !prev;
      if (next && !explodedUnlocked && activeModel) {
        setExplodedUnlocked(true);
        earnArXp(15, `Exploded view: ${activeModel.title}`);
        setQuestFeedback({ kind: 'hit', text: '+15 XP · Exploded 3D View unlocked' });
        window.setTimeout(() => setQuestFeedback(null), 2200);
      }
      return next;
    });
  };

  // ACTIVE FULL-SCREEN IMMERSIVE AR / 3D WORKSPACE
  if (activeModel) {
    const isBookmarked = userState.bookmarks.includes(activeModel.id);
    const activePart = activeModel.parts.find((p) => p.id === selectedPartId) || activeModel.parts[0];
    const discoveredCount = activeModel.parts.filter((p) => discoveredParts[p.id]).length;
    const questTargetPart = activeModel.parts.find((p) => p.id === questTargetPartId) || null;
    const totalQuestItems = activeModel.parts.length + 1 + activeModel.guidedSteps.length;
    const doneQuestItems = discoveredCount + (explodedUnlocked ? 1 : 0) + completedStepIds.length;
    const questPct = totalQuestItems > 0 ? Math.round((doneQuestItems / totalQuestItems) * 100) : 0;

    const activeOverlay = (
      <div
        ref={arRootRef}
        className="fixed inset-0 z-[90] w-screen h-dvh bg-[#050509] text-white flex flex-col overflow-hidden"
      >
        {/* Edge-to-Edge Full-Screen 3D / AR Stage */}
        <div className="absolute inset-0">
          <ArLabViewport
            ref={viewportRef}
            modelId={activeModel.id}
            mode={activeMode}
            scaleFactor={scaleFactor}
            exploded={exploded}
            playing={playing}
            lowEndMode={userState.lowEndMode}
            selectedPartId={selectedPartId}
            showLabels={showLabels}
            onToggleLabels={() => setShowLabels((v) => !v)}
            fullScreen
            hideBuiltInChrome
            onSelectPart={handleSelectModelPart}
            onExitAr={() => setActiveMode('threejs_fallback')}
            onStatusMessage={setStatusMessage}
          />
        </div>

        {/* Floating Minimal Top HUD */}
        <header className="relative z-30 pointer-events-none flex items-center justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-4">
          <div className="pointer-events-auto flex items-center gap-2 min-w-0 max-w-full rounded-xl border border-white/15 bg-[#0a0a0f]/85 px-2.5 py-2 shadow-xl">
            <button
              type="button"
              onClick={() => setActiveModel(null)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
              aria-label="Exit full-screen AR Lab"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0 pr-1">
              <p className="truncate text-xs sm:text-sm font-semibold leading-tight text-white">
                {activeModel.title}
              </p>
              <p className="truncate text-[10px] text-white/65 capitalize">
                {activeMode === 'webxr_ar' ? 'WebXR AR' : activeMode === 'camera_preview' ? 'Camera AR' : '3D Studio'} · {activeModel.formulaOrSpec}
              </p>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setInspectorTab('quest');
                setDrawerOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-[#0a0a0f]/85 px-2.5 text-xs font-semibold text-amber-300 shadow-lg hover:bg-amber-500/20"
              title="Open AR Quests & XP"
            >
              <Zap className="h-3.5 w-3.5" />
              <span className="tabular-nums">{arXp} XP</span>
              {questStreak > 1 && (
                <span className="hidden sm:inline-flex items-center gap-0.5 text-rose-300">
                  <Flame className="h-3 w-3" />
                  {questStreak}x
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              aria-pressed={showLabels}
              className={`inline-flex h-9 items-center gap-1 rounded-xl border px-2.5 text-xs font-medium shadow-lg transition-colors ${
                showLabels
                  ? 'border-[#A78BFA] bg-[#6D28D9] text-white'
                  : 'border-white/15 bg-[#0a0a0f]/85 text-white/80 hover:text-white'
              }`}
              title="Toggle 3D part labels"
            >
              <Tag className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Labels</span>
            </button>

            {capabilities?.cameraSupported && activeMode !== 'camera_preview' && (
              <button
                type="button"
                onClick={() => requestLaunchWithMode(activeModel, 'camera_preview')}
                className="hidden md:inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/15 bg-[#0a0a0f]/85 px-2.5 text-xs font-medium text-white hover:bg-white/15"
              >
                <Camera className="h-3.5 w-3.5" />
                Camera AR
              </button>
            )}

            {capabilities?.webxrSupported && activeMode !== 'webxr_ar' && (
              <button
                type="button"
                onClick={() => requestLaunchWithMode(activeModel, 'webxr_ar')}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#7C3AED] px-2.5 text-xs font-semibold text-white hover:bg-[#6D28D9]"
              >
                <Compass className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">WebXR</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void toggleArNativeFullscreen()}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border text-xs font-medium shadow-lg ${
                isNativeFullscreen
                  ? 'border-white bg-white text-black'
                  : 'border-white/15 bg-[#0a0a0f]/85 text-white hover:bg-white/15'
              }`}
              title={isNativeFullscreen ? 'Exit system fullscreen' : 'True fullscreen'}
              aria-label={isNativeFullscreen ? 'Exit system fullscreen' : 'True fullscreen'}
            >
              {isNativeFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              className={`inline-flex h-9 w-9 sm:w-auto sm:px-2.5 items-center justify-center gap-1.5 rounded-xl border text-xs font-medium shadow-lg ${
                drawerOpen
                  ? 'border-white bg-white text-black'
                  : 'border-white/15 bg-[#0a0a0f]/85 text-white hover:bg-white/15'
              }`}
              aria-label="Toggle Inspector panel"
            >
              <PanelRight className="h-4 w-4" />
              <span className="hidden sm:inline">Panel</span>
            </button>
          </div>
        </header>

        {/* Active Spot-the-Part Quest Banner or Feedback Toast */}
        {(questActive && questTargetPart) || questFeedback || statusMessage ? (
          <div className="relative z-30 pointer-events-none flex flex-col items-center gap-2 px-3 mt-2.5">
            {questActive && questTargetPart && (
              <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-amber-400/50 bg-[#0a0a0f]/92 px-3.5 py-2 shadow-2xl">
                <Trophy className="h-4 w-4 text-amber-300 shrink-0" />
                <div className="text-xs">
                  <span className="text-white/70">Find & tap: </span>
                  <strong className="font-semibold text-amber-200">{questTargetPart.name}</strong>
                  <span className="ml-2 text-[11px] text-white/60 tabular-nums">
                    {questSolvedIds.length}/{activeModel.parts.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setQuestActive(false);
                    setQuestTargetPartId(null);
                  }}
                  className="rounded p-0.5 text-white/60 hover:text-white"
                  aria-label="Stop quest"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {questFeedback && (
              <div
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-xl ${
                  questFeedback.kind === 'bonus'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                    : questFeedback.kind === 'hit'
                      ? 'border-emerald-400/60 bg-emerald-950/90 text-emerald-200'
                      : 'border-rose-400/60 bg-rose-950/90 text-rose-200'
                }`}
              >
                {questFeedback.text}
              </div>
            )}

            {statusMessage && !questFeedback && (
              <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-white/15 bg-[#0a0a0f]/85 px-3 py-1.5 text-[11px] text-white/85">
                <span>{statusMessage}</span>
                <button type="button" onClick={() => setStatusMessage(null)} aria-label="Dismiss">
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        ) : null}

        {/* Collapsible Floating Inspector Drawer (Right side on Desktop, Bottom Sheet on Mobile) */}
        {drawerOpen && (
          <aside className="fixed z-30 right-3 bottom-[76px] left-3 max-h-[48vh] lg:left-auto lg:top-[68px] lg:bottom-[76px] lg:w-[330px] lg:max-h-none rounded-2xl border border-white/15 bg-[#0c0d14]/95 p-3.5 shadow-2xl flex flex-col gap-3 overflow-hidden">
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-white/5 p-1 shrink-0">
              {([
                { id: 'parts', label: 'Parts' },
                { id: 'quest', label: 'Quest' },
                { id: 'steps', label: 'Guide' },
                { id: 'ai', label: 'AI' },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInspectorTab(t.id)}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                    inspectorTab === t.id
                      ? 'bg-white text-black'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-2.5 text-xs">
              {inspectorTab === 'parts' && (
                <>
                  <p className="text-[11px] text-white/70 leading-relaxed">{activeModel.summary}</p>
                  {activeModel.parts.map((part) => {
                    const active = part.id === activePart?.id;
                    const seen = Boolean(discoveredParts[part.id]);
                    return (
                      <button
                        key={part.id}
                        type="button"
                        onClick={() => handleSelectModelPart(part.id)}
                        className={`w-full text-left rounded-xl border p-2.5 transition-colors ${
                          active
                            ? 'border-[#A78BFA] bg-[#6D28D9]/25'
                            : 'border-white/10 bg-white/5 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 font-semibold text-white">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: part.colorHex }}
                            />
                            {part.name}
                          </span>
                          {seen && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                        </div>
                        <p className="mt-1 text-[11px] text-white/65">{part.role}</p>
                        {active && (
                          <p className="mt-1.5 text-[11px] text-white/90 leading-relaxed border-t border-white/10 pt-1.5">
                            {part.fact}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </>
              )}

              {inspectorTab === 'quest' && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                        <Trophy className="h-4 w-4" />
                        Explorer Progress
                      </span>
                      <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">{questPct}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-black/50 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-400 transition-all duration-300"
                        style={{ width: `${questPct}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-white/75">
                      {discoveredCount}/{activeModel.parts.length} parts discovered · Total AR XP: {arXp}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={startSpotChallenge}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#6D28D9]"
                  >
                    <Zap className="h-4 w-4" />
                    {questActive ? 'Restart Spot-the-Part Quest' : 'Start Spot-the-Part Challenge'}
                  </button>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-[11px]">
                      <span className={discoveredCount >= activeModel.parts.length ? 'text-emerald-300' : 'text-white/80'}>
                        Inspect all {activeModel.parts.length} labeled parts
                      </span>
                      <span className="font-mono text-white/60 tabular-nums">
                        {discoveredCount}/{activeModel.parts.length}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-[11px]">
                      <span className={explodedUnlocked ? 'text-emerald-300' : 'text-white/80'}>
                        Try Explode 3D view (+15 XP)
                      </span>
                      {explodedUnlocked ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <span className="text-white/40">Open</span>}
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-[11px]">
                      <span className={completedStepIds.length >= activeModel.guidedSteps.length ? 'text-emerald-300' : 'text-white/80'}>
                        Finish guided lab steps
                      </span>
                      <span className="font-mono text-white/60 tabular-nums">
                        {completedStepIds.length}/{activeModel.guidedSteps.length}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {inspectorTab === 'steps' && (
                <>
                  {activeModel.guidedSteps.map((step, idx) => {
                    const done = completedStepIds.includes(step.id);
                    return (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => void handleToggleStep(step.id)}
                        className={`w-full text-left rounded-xl border p-2.5 transition-colors ${
                          done
                            ? 'border-emerald-400/50 bg-emerald-500/15'
                            : 'border-white/10 bg-white/5 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <CheckCircle2
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              done ? 'text-emerald-400' : 'text-white/30'
                            }`}
                          />
                          <div className="space-y-0.5">
                            <p className="font-semibold text-white">
                              {idx + 1}. {step.title}
                            </p>
                            <p className="text-[11px] text-white/65">{step.instruction}</p>
                            <p className="text-[11px] text-white/90">Observe: {step.expectedObservation}</p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </>
              )}

              {inspectorTab === 'ai' && (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-white/70 leading-relaxed">
                    Ask AI Tutor to explain <strong className="text-white">{activePart ? activePart.name : activeModel.title}</strong>.
                  </p>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void handleAskAi()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-3 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9] disabled:opacity-60"
                  >
                    {aiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bot className="h-4 w-4" />}
                    {aiLoading ? 'Generating...' : 'Explain This Part'}
                  </button>
                  {aiError && (
                    <p className="rounded-xl border border-rose-400/40 bg-rose-950/50 p-2.5 text-[11px] text-rose-100">
                      {aiError}
                    </p>
                  )}
                  {aiAnswer && (
                    <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-[11.5px] leading-relaxed text-white/90 whitespace-pre-wrap">
                      {aiAnswer}
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Compact Floating Bottom Control Dock */}
        <footer className="mt-auto relative z-30 pointer-events-none flex justify-start sm:justify-center px-3 pr-24 sm:pr-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-4">
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar max-w-full rounded-2xl border border-white/15 bg-[#0a0a0f]/88 p-1.5 shadow-2xl">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="inline-flex h-9 items-center gap-1 rounded-xl bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20 shrink-0"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{playing ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => viewportRef.current?.nudgeRotateY(-0.4)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 shrink-0"
              aria-label="Rotate left"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => viewportRef.current?.nudgeRotateY(0.4)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 shrink-0"
              aria-label="Rotate right"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setScaleFactor((s) => Math.max(0.4, Number((s - 0.15).toFixed(2))))}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 shrink-0"
              aria-label="Shrink model"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setScaleFactor((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 shrink-0"
              aria-label="Enlarge model"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleExplode}
              className={`inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-medium shrink-0 transition-colors ${
                exploded ? 'bg-[#7C3AED] text-white' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <Expand className="h-3.5 w-3.5" />
              <span>{exploded ? 'Assemble' : 'Explode'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleBookmark(activeModel.id)}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Save model'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 shrink-0"
            >
              {isBookmarked ? <BookmarkCheck className="h-3.5 w-3.5 text-[#A78BFA]" /> : <Bookmark className="h-3.5 w-3.5" />}
            </button>
            {activeMode === 'webxr_ar' && (
              <button
                type="button"
                onClick={() => viewportRef.current?.placeHere()}
                className="h-9 rounded-xl bg-[#7C3AED] px-3 text-xs font-semibold text-white hover:bg-[#6D28D9] shrink-0"
              >
                Place
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setScaleFactor(activeModel.defaultScale);
                setExploded(false);
                viewportRef.current?.resetTransform();
              }}
              className="h-9 rounded-xl bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20 shrink-0"
            >
              Reset
            </button>
          </div>
        </footer>

        {/* Persistent Bottom-Right Adjustments & Tools Button */}
        <ViewportFullscreenHud
          isFullscreen={isNativeFullscreen}
          onToggleFullscreen={() => void toggleArNativeFullscreen()}
          showFullscreenButton={false}
          toolsPositionClass="bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+9px)] sm:bottom-[25px] right-3"
          title="AR Adjustments & Tools"
          showLabels={showLabels}
          onToggleLabels={() => setShowLabels((v) => !v)}
          autoRotate={playing}
          onToggleAutoRotate={() => setPlaying((p) => !p)}
          onResetView={() => {
            setScaleFactor(activeModel.defaultScale);
            setExploded(false);
            viewportRef.current?.resetTransform();
          }}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-300">
              <span>Model Scale</span>
              <span className="font-mono text-white">{scaleFactor.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.05}
              value={scaleFactor}
              onChange={(e) => setScaleFactor(Number(e.target.value))}
              className="w-full accent-violet-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleToggleExplode}
              className={`rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors ${
                exploded
                  ? 'border-violet-400/60 bg-violet-600/30 text-white'
                  : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
              }`}
            >
              {exploded ? 'Assemble' : 'Explode 3D'}
            </button>
            <button
              type="button"
              onClick={() => handleToggleBookmark(activeModel.id)}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
            >
              {isBookmarked ? 'Saved' : 'Save Model'}
            </button>
          </div>

          <div className="space-y-1">
            <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">Open Inspector</p>
            <div className="grid grid-cols-4 gap-1">
              {(['parts', 'quest', 'steps', 'ai'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setInspectorTab(tab);
                    setDrawerOpen(true);
                  }}
                  className={`rounded-lg border py-1.5 text-[10px] font-semibold capitalize ${
                    drawerOpen && inspectorTab === tab
                      ? 'border-white/50 bg-white text-black'
                      : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  {tab === 'steps' ? 'Guide' : tab}
                </button>
              ))}
            </div>
          </div>

          {capabilities?.cameraSupported && activeMode !== 'camera_preview' && (
            <button
              type="button"
              onClick={() => requestLaunchWithMode(activeModel, 'camera_preview')}
              className="w-full rounded-lg border border-violet-400/50 bg-violet-500/20 px-2.5 py-2 text-[11px] font-medium text-white hover:bg-violet-500/30"
            >
              Switch to Camera AR
            </button>
          )}
          {capabilities?.webxrSupported && activeMode !== 'webxr_ar' && (
            <button
              type="button"
              onClick={() => requestLaunchWithMode(activeModel, 'webxr_ar')}
              className="w-full rounded-lg bg-[#7C3AED] px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-[#6D28D9]"
            >
              Enter WebXR AR
            </button>
          )}
        </ViewportFullscreenHud>
      </div>
    );

    return typeof document !== 'undefined'
      ? createPortal(activeOverlay, document.body)
      : activeOverlay;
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
      {previewModel && !permissionModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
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
        </div>,
        document.body,
      )}

      {/* Clear Camera Permission Explanation Modal */}
      {permissionModalOpen && previewModel && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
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
        </div>,
        document.body,
      )}
    </div>
  );
}
