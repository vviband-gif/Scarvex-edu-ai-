import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Command,
  Copy,
  FileText,
  Globe,
  GraduationCap,
  Headphones,
  Layers,
  LayoutDashboard,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Network,
  NotebookPen,
  Presentation,
  Search,
  Share2,
  ShieldOff,
  Sliders,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { auth } from '../../lib/firebase';
import {
  fetchNotebookContents,
  fetchSharedNotebookByToken,
  fetchUserNotebooks,
  makeNotebookId,
  makeShareToken,
  permanentlyDeleteNotebook,
  persistNotebook,
  persistNotebookArtifact,
  persistNotebookSource,
  removeNotebookArtifact,
  removeNotebookSource,
  upsertNotebookShare,
} from '../../lib/notebookStore';
import type {
  AdvancedToolOutputItem,
  AiNotebook,
  AudioOverviewItem,
  GroundedCitation,
  KnowledgeGraphPayload,
  MindMapPayload,
  NotebookArtifactRecord,
  NotebookArtifactType,
  NotebookChatMessage,
  NotebookFlashcardItem,
  NotebookNoteItem,
  NotebookPreferencesPayload,
  NotebookQuizAttempt,
  NotebookShareRecord,
  NotebookSource,
  NotebookSubView,
  NotebookTasksPayload,
  PresentationPayload,
  ReaderStatePayload,
  SourceIntelligenceReport,
  StudyGuidePayload,
  SummaryPayload,
  TrustLogEntry,
  VideoLessonPayload,
  WebResearchItem,
} from '../../types/notebooks';
import type { ViewportMode } from '../../types/study';
import { NotebookDashboardPanel } from './NotebookDashboardPanel';
import { NotebookSourcesPanel } from './NotebookSourcesPanel';
import { NotebookReaderPanel } from './NotebookReaderPanel';
import { NotebookChatPanel } from './NotebookChatPanel';
import {
  NotebookFlashcardsPanel,
  NotebookQuizzesPanel,
  NotebookStudyGuidesPanel,
} from './NotebookStudioPanels';
import { NotebookAudioOverviewPanel } from './NotebookAudioOverviewPanel';
import { NotebookMindMapPanel } from './NotebookMindMapPanel';
import { NotebookPresentationsPanel } from './NotebookPresentationsPanel';
import { NotebookNotesPanel, NotebookResearchPanel } from './NotebookNotesAndResearchPanel';
import { NotebookEcosystemHub } from './NotebookEcosystemHub';

const DEFAULT_READER_STATE: ReaderStatePayload = {
  highlights: [],
  bookmarks: [],
  lastReadPageBySource: {},
  pageSummaries: {},
};

const DEFAULT_TASKS_PAYLOAD: NotebookTasksPayload = {
  tasks: [],
  focusSessions: [],
  dailyChecklist: [],
};

const DEFAULT_PREFERENCES: NotebookPreferencesPayload = {
  textScale: 'md',
  dyslexiaFont: false,
  highContrast: false,
  outputLanguage: 'English',
  citationStyle: 'APA',
  summaryLength: 'balanced',
  customInstructions: '',
  customPersonaName: 'Custom Persona',
  customPersonaPrompt: '',
  sourceColors: {},
  flashcardLayout: 'classic',
  workspaceLayout: 'standard',
  privateProcessingNotice: true,
};

const SUB_NAV: Array<{
  id: NotebookSubView;
  label: string;
  short: string;
  icon: React.ComponentType<{ className?: string }>;
  requiresNotebook?: boolean;
}> = [
  { id: 'overview', label: 'Overview', short: 'Overview', icon: LayoutDashboard },
  { id: 'notebooks', label: 'My Notebooks', short: 'Notebooks', icon: BookMarked },
  { id: 'sources', label: 'Sources & Intel', short: 'Sources', icon: FileText, requiresNotebook: true },
  { id: 'reader', label: 'Split Reader', short: 'Reader', icon: Columns2, requiresNotebook: true },
  { id: 'chat', label: 'AI Chat', short: 'Chat', icon: MessageSquare, requiresNotebook: true },
  { id: 'study_guides', label: 'Study Guides', short: 'Guides', icon: BookOpen, requiresNotebook: true },
  { id: 'flashcards', label: 'Flashcards', short: 'Cards', icon: Layers, requiresNotebook: true },
  { id: 'quizzes', label: 'Exams & Quizzes', short: 'Exams', icon: GraduationCap, requiresNotebook: true },
  { id: 'audio_overview', label: 'Audio Studio', short: 'Audio', icon: Headphones, requiresNotebook: true },
  { id: 'mind_maps', label: 'Graphs & Maps', short: 'Graphs', icon: Network, requiresNotebook: true },
  { id: 'presentations', label: 'Slides & Visual', short: 'Visual', icon: Presentation, requiresNotebook: true },
  { id: 'notes', label: 'Notes & Writing', short: 'Writing', icon: NotebookPen, requiresNotebook: true },
  { id: 'research', label: 'Research & Agents', short: 'Agents', icon: Globe, requiresNotebook: true },
  { id: 'studio_ops', label: 'Hub & Tools', short: 'Hub', icon: Sliders, requiresNotebook: true },
];

function safeJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface NotebooksWorkspaceViewProps {
  viewport: ViewportMode;
  initialShareToken?: string;
  onClearShareToken?: () => void;
}

export function NotebooksWorkspaceView({
  viewport,
  initialShareToken,
  onClearShareToken,
}: NotebooksWorkspaceViewProps) {
  const { profile, offlineMode, awardXp, createDeck } = useStudy();
  const uid = auth.currentUser?.uid ?? null;
  const ownerId = uid || 'guest';

  const [subView, setSubView] = useState<NotebookSubView>('overview');
  const [notebooks, setNotebooks] = useState<AiNotebook[]>([]);
  const [activeNotebookId, setActiveNotebookId] = useState<string | null>(null);
  const [sources, setSources] = useState<NotebookSource[]>([]);

  // Horizontal cursor-glide & scroll indicator state for the 14-section sub-navigation bar
  const subNavRef = useRef<HTMLDivElement | null>(null);
  const subNavTargetScrollRef = useRef<number | null>(null);
  const subNavRafRef = useRef<number | null>(null);
  const subNavPointerDownRef = useRef(false);
  const [subNavScrollState, setSubNavScrollState] = useState({
    canLeft: false,
    canRight: false,
    progress: 0,
    thumbWidthPct: 100,
  });

  const syncSubNavScrollState = useCallback(() => {
    const el = subNavRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const current = el.scrollLeft;
    const progress = maxScroll > 0 ? Math.min(1, Math.max(0, current / maxScroll)) : 0;
    const thumbWidthPct =
      el.scrollWidth > 0 ? Math.min(100, Math.max(14, (el.clientWidth / el.scrollWidth) * 100)) : 100;
    setSubNavScrollState({
      canLeft: current > 4,
      canRight: current < maxScroll - 4,
      progress,
      thumbWidthPct,
    });
  }, []);

  useEffect(() => {
    syncSubNavScrollState();
    const handleResize = () => syncSubNavScrollState();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (subNavRafRef.current !== null) {
        window.cancelAnimationFrame(subNavRafRef.current);
      }
    };
  }, [syncSubNavScrollState, viewport, activeNotebookId]);

  const stopSubNavGlide = useCallback(() => {
    subNavTargetScrollRef.current = null;
    if (subNavRafRef.current !== null) {
      window.cancelAnimationFrame(subNavRafRef.current);
      subNavRafRef.current = null;
    }
  }, []);

  const stepSubNavGlide = useCallback(() => {
    const el = subNavRef.current;
    const target = subNavTargetScrollRef.current;
    if (!el || target === null || subNavPointerDownRef.current) {
      subNavRafRef.current = null;
      return;
    }
    const diff = target - el.scrollLeft;
    if (Math.abs(diff) < 0.75) {
      el.scrollLeft = target;
      syncSubNavScrollState();
      subNavRafRef.current = null;
      return;
    }
    el.scrollLeft += diff * 0.14;
    syncSubNavScrollState();
    subNavRafRef.current = window.requestAnimationFrame(stepSubNavGlide);
  }, [syncSubNavScrollState]);

  const handleSubNavMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (viewport === 'mobile' || subNavPointerDownRef.current) return;
      const el = subNavRef.current;
      if (!el) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 4) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      // Map horizontal cursor sweep across [8%..92%] of the bar smoothly to [0..maxScroll]
      const rawNorm = (e.clientX - rect.left) / rect.width;
      const mapped = Math.min(1, Math.max(0, (rawNorm - 0.08) / 0.84));
      subNavTargetScrollRef.current = mapped * maxScroll;
      if (subNavRafRef.current === null) {
        subNavRafRef.current = window.requestAnimationFrame(stepSubNavGlide);
      }
    },
    [stepSubNavGlide, viewport],
  );

  const nudgeSubNav = useCallback(
    (direction: -1 | 1) => {
      const el = subNavRef.current;
      if (!el) return;
      stopSubNavGlide();
      const step = Math.max(180, Math.round(el.clientWidth * 0.55));
      el.scrollBy({ left: direction * step, behavior: 'smooth' });
    },
    [stopSubNavGlide],
  );
  const [artifacts, setArtifacts] = useState<NotebookArtifactRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingContents, setLoadingContents] = useState(false);

  const [readerInitialSourceId, setReaderInitialSourceId] = useState<string | null>(null);
  const [highlightedCitation, setHighlightedCitation] = useState<{
    sourceId: string;
    page: number;
    excerpt: string;
  } | null>(null);

  // Command Palette & Semantic Search Modal (Ctrl/Cmd + K)
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [semanticResults, setSemanticResults] = useState<
    Array<{ sourceId: string; sourceName: string; page: number; text: string; score: number }>
  >([]);
  const [searchingSemantic, setSearchingSemantic] = useState(false);

  // Share & Collaboration Modal
  const [shareOpen, setShareOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [sharedPreview, setSharedPreview] = useState<NotebookShareRecord | null>(null);

  // Global Ctrl/Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Load Shared Notebook if opened via ?notebookShare=SCXNB-...
  useEffect(() => {
    if (!initialShareToken) return;
    void fetchSharedNotebookByToken(initialShareToken).then((rec) => {
      if (rec) setSharedPreview(rec);
    });
  }, [initialShareToken]);

  // Load user's notebooks
  useEffect(() => {
    let active = true;
    setLoadingList(true);
    void fetchUserNotebooks(uid, offlineMode).then((list) => {
      if (!active) return;
      setNotebooks(list);
      const firstLive = list.find((n) => !n.deletedAtMs && !n.archived);
      if (firstLive && !activeNotebookId) {
        setActiveNotebookId(firstLive.id);
      }
      setLoadingList(false);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, offlineMode]);

  // Load active notebook's isolated sources & artifacts
  useEffect(() => {
    if (!activeNotebookId) {
      setSources([]);
      setArtifacts([]);
      return;
    }
    let active = true;
    setLoadingContents(true);
    void fetchNotebookContents(uid, offlineMode, activeNotebookId).then(({ sources: s, artifacts: a }) => {
      if (!active) return;
      setSources(s);
      setArtifacts(a);
      setLoadingContents(false);
    });
    return () => {
      active = false;
    };
  }, [activeNotebookId, uid, offlineMode]);

  const activeNotebook = useMemo(
    () => notebooks.find((n) => n.id === activeNotebookId) || null,
    [notebooks, activeNotebookId],
  );

  // Derived structured artifacts for the active notebook
  const chatMessages = useMemo<NotebookChatMessage[]>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'chat');
    return rec ? safeJson<NotebookChatMessage[]>(rec.payloadJson, []) : [];
  }, [artifacts]);

  const notebookNotes = useMemo<NotebookNoteItem[]>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'note');
    return rec ? safeJson<NotebookNoteItem[]>(rec.payloadJson, []) : [];
  }, [artifacts]);

  const studyGuide = useMemo<StudyGuidePayload | null>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'study_guide');
    return rec ? safeJson<StudyGuidePayload | null>(rec.payloadJson, null) : null;
  }, [artifacts]);

  const summaries = useMemo<SummaryPayload[]>(() => {
    return artifacts
      .filter((a) => a.artifactType === 'summary')
      .map((a) =>
        safeJson<SummaryPayload>(a.payloadJson, {
          title: a.title,
          style: 'detailed',
          markdown: '',
          highlights: [],
        }),
      );
  }, [artifacts]);

  const flashcards = useMemo<NotebookFlashcardItem[]>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'flashcards');
    return rec ? safeJson<NotebookFlashcardItem[]>(rec.payloadJson, []) : [];
  }, [artifacts]);

  const quizHistory = useMemo<NotebookQuizAttempt[]>(() => {
    return artifacts
      .filter((a) => a.artifactType === 'quiz')
      .map((a) =>
        safeJson<NotebookQuizAttempt>(a.payloadJson, {
          id: a.id,
          title: a.title,
          difficulty: 'Medium',
          questions: [],
        }),
      );
  }, [artifacts]);

  const mindMap = useMemo<MindMapPayload | null>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'mind_map');
    return rec ? safeJson<MindMapPayload | null>(rec.payloadJson, null) : null;
  }, [artifacts]);

  const knowledgeGraph = useMemo<KnowledgeGraphPayload | null>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'knowledge_graph');
    return rec ? safeJson<KnowledgeGraphPayload | null>(rec.payloadJson, null) : null;
  }, [artifacts]);

  const presentation = useMemo<PresentationPayload | null>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'presentation');
    return rec ? safeJson<PresentationPayload | null>(rec.payloadJson, null) : null;
  }, [artifacts]);

  const audioHistory = useMemo<AudioOverviewItem[]>(() => {
    return artifacts
      .filter((a) => a.artifactType === 'audio_overview')
      .map((a) =>
        safeJson<AudioOverviewItem>(a.payloadJson, {
          id: a.id,
          title: a.title,
          summary: '',
          format: 'two_host',
          lengthMode: 'short',
          language: 'English',
          lines: [],
          ttsEngine: 'gemini-tts',
          createdAtMs: a.createdAtMs,
        }),
      )
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [artifacts]);

  const videoLesson = useMemo<VideoLessonPayload | null>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'video_lesson');
    return rec ? safeJson<VideoLessonPayload | null>(rec.payloadJson, null) : null;
  }, [artifacts]);

  const researchHistory = useMemo<WebResearchItem[]>(() => {
    return artifacts
      .filter((a) => a.artifactType === 'research')
      .map((a) =>
        safeJson<WebResearchItem>(a.payloadJson, {
          id: a.id,
          query: a.title,
          synthesis: '',
          webSources: [],
          createdAtMs: a.createdAtMs,
        }),
      )
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [artifacts]);

  const toolOutputs = useMemo<AdvancedToolOutputItem[]>(() => {
    return artifacts
      .filter((a) => a.artifactType === 'tool_output')
      .map((a) =>
        safeJson<AdvancedToolOutputItem>(a.payloadJson, {
          id: a.id,
          toolId: 'key_points',
          title: a.title,
          markdown: '',
          createdAtMs: a.createdAtMs,
        }),
      )
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [artifacts]);

  const intelligenceReports = useMemo<SourceIntelligenceReport[]>(() => {
    return artifacts
      .filter((a) => a.artifactType === 'intelligence')
      .map((a) => safeJson<SourceIntelligenceReport | null>(a.payloadJson, null))
      .filter((r): r is SourceIntelligenceReport => Boolean(r))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [artifacts]);

  const readerState = useMemo<ReaderStatePayload>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'reader_state');
    return rec
      ? { ...DEFAULT_READER_STATE, ...safeJson<Partial<ReaderStatePayload>>(rec.payloadJson, {}) }
      : DEFAULT_READER_STATE;
  }, [artifacts]);

  const tasksPayload = useMemo<NotebookTasksPayload>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'tasks');
    return rec
      ? { ...DEFAULT_TASKS_PAYLOAD, ...safeJson<Partial<NotebookTasksPayload>>(rec.payloadJson, {}) }
      : DEFAULT_TASKS_PAYLOAD;
  }, [artifacts]);

  const trustLogs = useMemo<TrustLogEntry[]>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'trust_log');
    return rec ? safeJson<TrustLogEntry[]>(rec.payloadJson, []) : [];
  }, [artifacts]);

  const preferences = useMemo<NotebookPreferencesPayload>(() => {
    const rec = artifacts.find((a) => a.artifactType === 'preferences');
    return rec
      ? { ...DEFAULT_PREFERENCES, ...safeJson<Partial<NotebookPreferencesPayload>>(rec.payloadJson, {}) }
      : DEFAULT_PREFERENCES;
  }, [artifacts]);

  // ---------- CRUD Helpers ----------
  const logActivity = useCallback(
    async (nbId: string, patch: Partial<AiNotebook>, action?: string) => {
      const target = notebooks.find((n) => n.id === nbId);
      if (!target) return;
      const nextLog = action
        ? [{ id: makeNotebookId('act'), action, timestamp: Date.now() }, ...(target.activityLog || [])].slice(0, 35)
        : target.activityLog || [];
      const updated: AiNotebook = {
        ...target,
        ...patch,
        activityLog: nextLog,
        updatedAtMs: Date.now(),
      };
      setNotebooks((prev) => prev.map((n) => (n.id === nbId ? updated : n)));
      await persistNotebook(uid, offlineMode, updated, false);
    },
    [notebooks, uid, offlineMode],
  );

  const handleCreateNotebook = async (
    title: string,
    description: string,
    icon: string,
    coverTheme: string,
    extra?: { category?: string; tags?: string[] },
  ) => {
    const now = Date.now();
    const fresh: AiNotebook = {
      id: makeNotebookId('nb'),
      ownerId,
      title,
      description,
      icon,
      coverTheme,
      category: extra?.category || 'General',
      tags: extra?.tags || [],
      linkedNotebookIds: [],
      customInstructions: '',
      favorite: false,
      archived: false,
      deletedAtMs: 0,
      lastOpenedAtMs: now,
      sourceCount: 0,
      noteCount: 0,
      shareId: '',
      shareRole: 'private',
      activityLog: [{ id: makeNotebookId('act'), action: 'Created notebook', timestamp: now }],
      createdAtMs: now,
      updatedAtMs: now,
    };
    setNotebooks((prev) => [fresh, ...prev]);
    setActiveNotebookId(fresh.id);
    setSubView('sources');
    await persistNotebook(uid, offlineMode, fresh, true);
  };

  const handleDuplicateNotebook = async (id: string) => {
    const orig = notebooks.find((n) => n.id === id);
    if (!orig) return;
    const now = Date.now();
    const copyNb: AiNotebook = {
      ...orig,
      id: makeNotebookId('nb'),
      title: `${orig.title} (Copy)`,
      shareId: '',
      shareRole: 'private',
      lastOpenedAtMs: now,
      createdAtMs: now,
      updatedAtMs: now,
      activityLog: [{ id: makeNotebookId('act'), action: `Duplicated from "${orig.title}"`, timestamp: now }],
    };
    setNotebooks((prev) => [copyNb, ...prev]);
    await persistNotebook(uid, offlineMode, copyNb, true);
    const { sources: origSrcs, artifacts: origArts } = await fetchNotebookContents(uid, offlineMode, id);
    for (const s of origSrcs) {
      await persistNotebookSource(
        uid,
        offlineMode,
        { ...s, id: makeNotebookId('src'), notebookId: copyNb.id, createdAtMs: now, updatedAtMs: now },
        true,
      );
    }
    for (const a of origArts) {
      await persistNotebookArtifact(
        uid,
        offlineMode,
        { ...a, id: makeNotebookId('art'), notebookId: copyNb.id, createdAtMs: now, updatedAtMs: now },
        true,
      );
    }
  };

  const handleRestoreBackupJson = async (jsonText: string) => {
    const parsed = safeJson<{
      format?: string;
      notebook?: Partial<AiNotebook>;
      sources?: NotebookSource[];
      artifacts?: NotebookArtifactRecord[];
    } | null>(jsonText, null);
    if (!parsed || !parsed.notebook?.title) {
      throw new Error('Unsupported or corrupted SCARVEX notebook backup JSON.');
    }
    const now = Date.now();
    const restoredNb: AiNotebook = {
      id: makeNotebookId('nb'),
      ownerId,
      title: `${String(parsed.notebook.title)} (Restored)`,
      description: String(parsed.notebook.description || ''),
      icon: String(parsed.notebook.icon || 'book'),
      coverTheme: String(parsed.notebook.coverTheme || 'obsidian_violet'),
      category: String(parsed.notebook.category || 'General'),
      tags: Array.isArray(parsed.notebook.tags) ? parsed.notebook.tags.map(String) : [],
      linkedNotebookIds: [],
      customInstructions: String(parsed.notebook.customInstructions || ''),
      favorite: false,
      archived: false,
      deletedAtMs: 0,
      lastOpenedAtMs: now,
      sourceCount: Array.isArray(parsed.sources) ? parsed.sources.length : 0,
      noteCount: Number(parsed.notebook.noteCount) || 0,
      shareId: '',
      shareRole: 'private',
      activityLog: [{ id: makeNotebookId('act'), action: 'Restored from JSON backup', timestamp: now }],
      createdAtMs: now,
      updatedAtMs: now,
    };
    setNotebooks((prev) => [restoredNb, ...prev]);
    await persistNotebook(uid, offlineMode, restoredNb, true);
    for (const s of Array.isArray(parsed.sources) ? parsed.sources.slice(0, 40) : []) {
      await persistNotebookSource(
        uid,
        offlineMode,
        { ...s, id: makeNotebookId('src'), ownerId, notebookId: restoredNb.id, createdAtMs: now, updatedAtMs: now },
        true,
      );
    }
    for (const a of Array.isArray(parsed.artifacts) ? parsed.artifacts.slice(0, 60) : []) {
      await persistNotebookArtifact(
        uid,
        offlineMode,
        { ...a, id: makeNotebookId('art'), ownerId, notebookId: restoredNb.id, createdAtMs: now, updatedAtMs: now },
        true,
      );
    }
    setActiveNotebookId(restoredNb.id);
    setSubView('sources');
  };

  const handleOpenNotebook = (id: string, targetView: NotebookSubView = 'sources') => {
    setActiveNotebookId(id);
    setSubView(targetView);
    void logActivity(id, { lastOpenedAtMs: Date.now() });
  };

  const saveSingletonArtifact = async (
    artifactType: NotebookArtifactType,
    title: string,
    payload: unknown,
    activity?: string,
  ) => {
    if (!activeNotebookId) return;
    const existing = artifacts.find((a) => a.artifactType === artifactType);
    const now = Date.now();
    const rec: NotebookArtifactRecord = {
      id: existing ? existing.id : makeNotebookId('art'),
      ownerId,
      notebookId: activeNotebookId,
      artifactType,
      title,
      payloadJson: JSON.stringify(payload),
      createdAtMs: existing ? existing.createdAtMs : now,
      updatedAtMs: now,
    };
    setArtifacts((prev) =>
      existing ? prev.map((a) => (a.id === rec.id ? rec : a)) : [rec, ...prev],
    );
    await persistNotebookArtifact(uid, offlineMode, rec, !existing);
    if (activity) void logActivity(activeNotebookId, {}, activity);
  };

  const appendArtifact = async (
    id: string,
    artifactType: NotebookArtifactType,
    title: string,
    payload: unknown,
    activity?: string,
  ) => {
    if (!activeNotebookId) return;
    const existing = artifacts.find((a) => a.id === id);
    const now = Date.now();
    const rec: NotebookArtifactRecord = {
      id,
      ownerId,
      notebookId: activeNotebookId,
      artifactType,
      title,
      payloadJson: JSON.stringify(payload),
      createdAtMs: existing ? existing.createdAtMs : now,
      updatedAtMs: now,
    };
    setArtifacts((prev) =>
      existing ? prev.map((a) => (a.id === id ? rec : a)) : [rec, ...prev],
    );
    await persistNotebookArtifact(uid, offlineMode, rec, !existing);
    if (activity) void logActivity(activeNotebookId, {}, activity);
  };

  const logTrustEvent = (kind: TrustLogEntry['kind'], summary: string, grounded: boolean) => {
    const entry: TrustLogEntry = {
      id: makeNotebookId('tr'),
      kind,
      summary: summary.slice(0, 220),
      model: 'gemini-4-hydrogen',
      grounded,
      timestamp: Date.now(),
    };
    void saveSingletonArtifact('trust_log', 'AI Trust Audit Log', [entry, ...trustLogs].slice(0, 50));
  };

  const handleUpsertSource = async (src: NotebookSource, isNew: boolean) => {
    setSources((prev) => (isNew ? [src, ...prev] : prev.map((x) => (x.id === src.id ? src : x))));
    await persistNotebookSource(uid, offlineMode, src, isNew);
    if (isNew && activeNotebookId) {
      await logActivity(
        activeNotebookId,
        { sourceCount: sources.length + 1 },
        `Added source "${src.title}"`,
      );
      logTrustEvent('source_process', `Processed source: ${src.title}`, true);
    }
  };

  const handleDeleteSource = async (sourceId: string) => {
    if (!activeNotebookId) return;
    const next = sources.filter((s) => s.id !== sourceId);
    setSources(next);
    await removeNotebookSource(uid, offlineMode, activeNotebookId, sourceId);
    await logActivity(activeNotebookId, { sourceCount: next.length }, 'Removed source');
  };

  const handleSaveNotesList = async (next: NotebookNoteItem[]) => {
    await saveSingletonArtifact('note', 'Notebook Notes', next);
    if (activeNotebookId) {
      await logActivity(activeNotebookId, { noteCount: next.length });
    }
  };

  const handleAppendQuickNote = async (title: string, content: string, sourceRef?: string) => {
    const fresh: NotebookNoteItem = {
      id: makeNotebookId('nt'),
      title,
      folder: sourceRef ? 'Citations' : 'AI Saved',
      pinned: false,
      content,
      sourceRef,
      versionHistory: [],
      updatedAtMs: Date.now(),
    };
    await handleSaveNotesList([fresh, ...notebookNotes]);
  };

  // Convert any AI chat answer or visual lab output directly into Notebook Flashcards or Quiz
  const handleConvertTextToFlashcards = async (text: string) => {
    if (!activeNotebook || !text.trim()) return;
    const resp = await fetch('/api/notebooks/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'flashcards',
        notebookTitle: activeNotebook.title,
        language: preferences.outputLanguage,
        options: { count: 6, difficulty: 'Mixed' },
        chunks: [
          {
            id: 'conv_fc',
            sourceId: 'chat_convert',
            sourceName: 'Converted AI Insight',
            page: 1,
            text: text.slice(0, 6000),
          },
        ],
      }),
    });
    const json = await resp.json().catch(() => ({}));
    if (resp.ok && Array.isArray(json?.data?.cards)) {
      const nextCards: NotebookFlashcardItem[] = json.data.cards.map(
        (c: Record<string, unknown>, i: number) => ({
          id: makeNotebookId(`fc${i}`),
          question: String(c?.question || ''),
          answer: String(c?.answer || ''),
          hint: String(c?.hint || ''),
          difficulty: (c?.difficulty === 'Easy' || c?.difficulty === 'Hard'
            ? c.difficulty
            : 'Medium') as NotebookFlashcardItem['difficulty'],
          category: String(c?.category || 'AI Converted'),
          sourceRef: 'Converted from AI Output',
          status: 'new',
          intervalDays: 1,
          nextDueAt: Date.now(),
          reviewCount: 0,
          lapses: 0,
        }),
      );
      await saveSingletonArtifact(
        'flashcards',
        'Notebook Flashcards',
        [...nextCards, ...flashcards],
        'Converted AI insight to flashcards',
      );
      logTrustEvent('generation', `Converted AI output into ${nextCards.length} flashcards`, true);
      setSubView('flashcards');
    }
  };

  const handleConvertTextToQuiz = async (text: string) => {
    if (!activeNotebook || !text.trim()) return;
    const resp = await fetch('/api/notebooks/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'quiz',
        notebookTitle: activeNotebook.title,
        language: preferences.outputLanguage,
        options: { count: 5, difficulty: 'Medium' },
        chunks: [
          {
            id: 'conv_qz',
            sourceId: 'chat_convert',
            sourceName: 'Converted AI Insight',
            page: 1,
            text: text.slice(0, 6000),
          },
        ],
      }),
    });
    const json = await resp.json().catch(() => ({}));
    if (resp.ok && Array.isArray(json?.data?.questions)) {
      const attempt: NotebookQuizAttempt = {
        id: makeNotebookId('qz'),
        title: String(json.data.title || `${activeNotebook.title} · Quick Check Quiz`),
        difficulty: 'Medium',
        mode: 'quiz',
        questions: json.data.questions,
      };
      await appendArtifact(attempt.id, 'quiz', attempt.title, attempt, 'Converted AI insight to quiz');
      logTrustEvent('generation', `Converted AI output into quiz (${attempt.questions.length} Qs)`, true);
      setSubView('quizzes');
    }
  };

  // Semantic Workspace Search
  const runWorkspaceSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearchingSemantic(true);
    try {
      const chunks = sources.flatMap((s) => s.chunks || []);
      const resp = await fetch('/api/notebooks/embed-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, chunks, topK: 8 }),
      });
      const json = await resp.json().catch(() => ({}));
      setSemanticResults(Array.isArray(json?.matches) ? json.matches : []);
    } catch {
      setSemanticResults([]);
    } finally {
      setSearchingSemantic(false);
    }
  };

  // Share & Collaboration Controls
  const handleUpdateShare = async (role: 'private' | 'viewer' | 'editor') => {
    if (!activeNotebook || !uid) return;
    setShareBusy(true);
    try {
      const shareId = activeNotebook.shareId || makeShareToken();
      const snapshot = JSON.stringify({
        title: activeNotebook.title,
        description: activeNotebook.description,
        sources: sources.map((s) => ({ title: s.title, sourceType: s.sourceType, summary: s.summary })),
        notes: notebookNotes.slice(0, 15),
        studyGuide,
      });

      if (role === 'private') {
        if (activeNotebook.shareId) {
          await upsertNotebookShare(
            uid,
            {
              shareId: activeNotebook.shareId,
              ownerId: uid,
              notebookId: activeNotebook.id,
              title: activeNotebook.title,
              ownerName: profile?.displayName || 'SCARVEX Learner',
              role: 'viewer',
              active: false,
              sharedSnapshotJson: snapshot,
            },
            false,
          );
        }
        await logActivity(activeNotebook.id, { shareRole: 'private' }, 'Revoked public share link');
      } else {
        await upsertNotebookShare(
          uid,
          {
            shareId,
            ownerId: uid,
            notebookId: activeNotebook.id,
            title: activeNotebook.title,
            ownerName: profile?.displayName || 'SCARVEX Learner',
            role,
            active: true,
            sharedSnapshotJson: snapshot,
          },
          !activeNotebook.shareId,
        );
        await logActivity(activeNotebook.id, { shareId, shareRole: role }, `Enabled ${role} share link`);
      }
    } finally {
      setShareBusy(false);
    }
  };

  const shareUrl = activeNotebook?.shareId
    ? `${window.location.origin}/?notebookShare=${activeNotebook.shareId}`
    : '';

  const totalSourcesCount = useMemo(
    () => notebooks.filter((n) => !n.deletedAtMs).reduce((s, n) => s + (n.sourceCount || 0), 0),
    [notebooks],
  );

  // Accessibility wrapper classes (Module 12)
  const accessibilityClasses = [
    preferences.textScale === 'sm'
      ? 'text-[13px]'
      : preferences.textScale === 'lg'
        ? 'text-[16px]'
        : preferences.textScale === 'xl'
          ? 'text-[18px]'
          : '',
    preferences.dyslexiaFont ? 'tracking-[0.04em] leading-loose font-sans' : '',
    preferences.highContrast ? 'contrast-125' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const combinedCustomInstructions = [
    preferences.customInstructions,
    preferences.customPersonaPrompt ? `Custom Persona (${preferences.customPersonaName}): ${preferences.customPersonaPrompt}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const quickNavMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SUB_NAV.filter((tab) => {
      if (tab.requiresNotebook && !activeNotebook) return false;
      if (!q) return true;
      return tab.label.toLowerCase().includes(q) || tab.id.includes(q);
    });
  }, [searchQuery, activeNotebook]);

  return (
    <div className={`space-y-4 ${accessibilityClasses}`}>
      {/* Shared Notebook Read/Preview Banner when arriving via ?notebookShare=... */}
      {sharedPreview && (
        <div className="rounded-2xl bg-[#181818] border border-[#808080] p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-mono uppercase text-[#FFFFFF]">
                Shared SCARVEX AI Notebook · {sharedPreview.role.toUpperCase()} ACCESS · by {sharedPreview.ownerName}
              </p>
              <h3 className="font-display text-base font-semibold text-white">{sharedPreview.title}</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setSharedPreview(null);
                onClearShareToken?.();
              }}
              className="p-1.5 rounded-lg text-[#FFFFFF] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {(() => {
            const snap = safeJson<{
              sources?: Array<{ title: string; summary: string }>;
              notes?: NotebookNoteItem[];
            }>(sharedPreview.sharedSnapshotJson, {});
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                <div className="p-3 rounded-xl bg-black/30 space-y-1">
                  <p className="font-semibold text-[#FFFFFF]">Shared Sources ({snap.sources?.length || 0})</p>
                  {(snap.sources || []).slice(0, 5).map((s, i) => (
                    <p key={i} className="text-[#D0D0D0] truncate">• {s.title}</p>
                  ))}
                </div>
                <div className="p-3 rounded-xl bg-black/30 space-y-1">
                  <p className="font-semibold text-[#FFFFFF]">Shared Notes ({snap.notes?.length || 0})</p>
                  {(snap.notes || []).slice(0, 5).map((n, i) => (
                    <p key={i} className="text-[#D0D0D0] truncate">• {n.title}</p>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Top SCARVEX AI NOTEBOOKS Workspace Bar */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-strong)] flex items-center justify-center shrink-0">
              <BookMarked className="w-4 h-4 text-[var(--text-primary)]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate">
                  SCARVEX AI NOTEBOOKS
                </h1>
                {activeNotebook && (
                  <span className="hidden sm:inline text-xs text-[var(--text-muted)] truncate">
                    / {activeNotebook.title}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                Turn your sources into knowledge.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {notebooks.filter((n) => !n.deletedAtMs && !n.archived).length > 0 && (
              <select
                value={activeNotebookId || ''}
                onChange={(e) => handleOpenNotebook(e.target.value, subView === 'overview' ? 'sources' : subView)}
                aria-label="Switch active notebook"
                className="min-h-[34px] max-w-[190px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] truncate"
              >
                {notebooks
                  .filter((n) => !n.deletedAtMs && !n.archived)
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                    </option>
                  ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
            >
              <Command className="w-3.5 h-3.5 text-[var(--text-primary)]" />
              <span className="hidden sm:inline">Command (Ctrl+K)</span>
            </button>

            {activeNotebook && (
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5 text-[var(--text-primary)]" />
                <span className="hidden sm:inline">
                  {activeNotebook.shareRole === 'private' ? 'Private' : 'Shared'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* 14-Section Primary Sub-Navigation with Smooth Cursor Horizontal Glide & Arrow Controls */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              aria-label="Scroll tabs left"
              disabled={!subNavScrollState.canLeft}
              onClick={() => nudgeSubNav(-1)}
              className="w-8 h-8 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)] flex items-center justify-center shrink-0 transition-opacity disabled:opacity-25 disabled:pointer-events-none"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div
              ref={subNavRef}
              data-hscroll="true"
              onScroll={syncSubNavScrollState}
              onMouseMove={handleSubNavMouseMove}
              onMouseLeave={stopSubNavGlide}
              onPointerDown={() => {
                subNavPointerDownRef.current = true;
                stopSubNavGlide();
              }}
              onPointerUp={() => {
                subNavPointerDownRef.current = false;
              }}
              onPointerCancel={() => {
                subNavPointerDownRef.current = false;
              }}
              className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
            >
              {SUB_NAV.map((tab) => {
                const disabled = Boolean(tab.requiresNotebook && !activeNotebook);
                const isActive = subView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    disabled={disabled}
                    onClick={(e) => {
                      setSubView(tab.id);
                      stopSubNavGlide();
                      e.currentTarget.scrollIntoView({
                        behavior: 'smooth',
                        inline: 'center',
                        block: 'nearest',
                      });
                    }}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors border touch-manipulation disabled:opacity-35 ${
                      isActive
                        ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)] font-semibold'
                        : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <tab.icon className="w-3.5 h-3.5 shrink-0" />
                    {viewport === 'mobile' ? tab.short : tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-label="Scroll tabs right"
              disabled={!subNavScrollState.canRight}
              onClick={() => nudgeSubNav(1)}
              className="w-8 h-8 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)] flex items-center justify-center shrink-0 transition-opacity disabled:opacity-25 disabled:pointer-events-none"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {subNavScrollState.thumbWidthPct < 99 && (
            <div
              aria-hidden="true"
              className="h-[2px] w-full rounded-full bg-[var(--border-hairline)] overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-[var(--text-primary)] transition-[transform,width] duration-75"
                style={{
                  width: `${subNavScrollState.thumbWidthPct}%`,
                  transform: `translateX(${
                    subNavScrollState.progress *
                    ((100 - subNavScrollState.thumbWidthPct) / subNavScrollState.thumbWidthPct) *
                    100
                  }%)`,
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Main Content Stage */}
      {loadingList ? (
        <div className="py-16 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
          <Loader2 className="w-4 h-4 animate-spin text-[#D0D0D0]" />
          Loading SCARVEX AI NOTEBOOKS...
        </div>
      ) : subView === 'overview' || subView === 'notebooks' ? (
        <NotebookDashboardPanel
          mode={subView}
          notebooks={notebooks}
          activeNotebookId={activeNotebookId}
          streakDays={profile?.streakDays ?? 0}
          xp={profile?.xp ?? 0}
          totalSources={totalSourcesCount}
          totalArtifacts={artifacts.length}
          onOpenNotebook={handleOpenNotebook}
          onCreateNotebook={handleCreateNotebook}
          onUpdateNotebook={logActivity}
          onDuplicateNotebook={handleDuplicateNotebook}
          onSoftDeleteNotebook={async (id) => {
            await logActivity(id, { deletedAtMs: Date.now() }, 'Moved notebook to trash');
            if (activeNotebookId === id) setActiveNotebookId(null);
          }}
          onRestoreNotebook={async (id) => {
            await logActivity(id, { deletedAtMs: 0 }, 'Restored notebook from trash');
          }}
          onPermanentDeleteNotebook={async (id) => {
            setNotebooks((prev) => prev.filter((n) => n.id !== id));
            await permanentlyDeleteNotebook(uid, offlineMode, id);
            if (activeNotebookId === id) setActiveNotebookId(null);
          }}
          onRestoreBackup={handleRestoreBackupJson}
          onOpenSearch={() => setSearchOpen(true)}
        />
      ) : !activeNotebook ? (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] py-16 text-center space-y-3">
          <BookMarked className="w-8 h-8 text-[#D0D0D0] mx-auto" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Select or create a notebook first
          </p>
          <button
            type="button"
            onClick={() => setSubView('notebooks')}
            className="min-h-[38px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold"
          >
            Go to My Notebooks
          </button>
        </div>
      ) : loadingContents ? (
        <div className="py-16 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
          <Loader2 className="w-4 h-4 animate-spin text-[#D0D0D0]" />
          Opening “{activeNotebook.title}”...
        </div>
      ) : (
        <>
          {subView === 'sources' && (
            <NotebookSourcesPanel
              notebookId={activeNotebook.id}
              ownerId={ownerId}
              sources={sources}
              intelligenceReports={intelligenceReports}
              highlightedCitation={highlightedCitation}
              onClearHighlight={() => setHighlightedCitation(null)}
              onUpsertSource={handleUpsertSource}
              onDeleteSource={handleDeleteSource}
              onSaveExcerptAsNote={handleAppendQuickNote}
              onSaveIntelligenceReport={async (rep) => {
                await appendArtifact(
                  rep.id,
                  'intelligence',
                  `Source Intel: ${rep.detectedSubject || rep.mode}`,
                  rep,
                  `Ran Source Intelligence (${rep.mode})`,
                );
                logTrustEvent('source_process', `Source intelligence report: ${rep.mode}`, true);
              }}
              onOpenInReader={(sourceId) => {
                setReaderInitialSourceId(sourceId);
                setSubView('reader');
              }}
            />
          )}

          {subView === 'reader' && (
            <NotebookReaderPanel
              sources={sources}
              initialSourceId={readerInitialSourceId}
              highlightedCitation={highlightedCitation}
              readerState={readerState}
              onSaveReaderState={(next) =>
                saveSingletonArtifact('reader_state', 'Document Reader State', next)
              }
              onExtractToNote={handleAppendQuickNote}
              onAwardXp={() =>
                void awardXp(10, { actionType: 'activity', reason: 'Annotated document in Split Reader' })
              }
            />
          )}

          {subView === 'chat' && (
            <NotebookChatPanel
              sources={sources}
              messages={chatMessages}
              customInstructions={combinedCustomInstructions}
              customPersonaName={preferences.customPersonaName}
              defaultLanguage={preferences.outputLanguage}
              onSaveMessages={(next) => saveSingletonArtifact('chat', 'Research Chat', next)}
              onOpenCitation={(cit: GroundedCitation) => {
                setHighlightedCitation({
                  sourceId: cit.sourceId,
                  page: cit.page,
                  excerpt: cit.excerpt,
                });
                setReaderInitialSourceId(cit.sourceId);
                setSubView('reader');
              }}
              onSaveAnswerAsNote={(title, content) => handleAppendQuickNote(title, content)}
              onConvertToFlashcards={handleConvertTextToFlashcards}
              onConvertToQuiz={handleConvertTextToQuiz}
              onLogTrustEvent={(kind, summary, grounded) => logTrustEvent(kind, summary, grounded)}
              onAwardXp={() => {
                void awardXp(15, {
                  actionType: 'ai_tutor_session',
                  reason: 'SCARVEX AI Notebooks grounded research chat',
                });
              }}
            />
          )}

          {subView === 'study_guides' && (
            <NotebookStudyGuidesPanel
              notebookTitle={activeNotebook.title}
              sources={sources}
              studyGuide={studyGuide}
              summaries={summaries}
              outputLanguage={preferences.outputLanguage}
              onSaveStudyGuide={(g) =>
                saveSingletonArtifact('study_guide', g.title || 'Study Guide', g, 'Updated Study Guide')
              }
              onSaveSummary={(s) =>
                appendArtifact(makeNotebookId('sum'), 'summary', s.title || 'Summary', s, `Generated ${s.style} summary`)
              }
              onAwardXp={() => void awardXp(20, { actionType: 'activity', reason: 'Generated Notebook Study Guide' })}
            />
          )}

          {subView === 'flashcards' && (
            <NotebookFlashcardsPanel
              notebookTitle={activeNotebook.title}
              sources={sources}
              cards={flashcards}
              flashcardLayout={preferences.flashcardLayout}
              outputLanguage={preferences.outputLanguage}
              onSaveCards={(next) => saveSingletonArtifact('flashcards', 'Notebook Flashcards', next)}
              onSyncToMainDecks={async (title, cardsToSync) => {
                await createDeck({
                  title: `${title} (Notebook)`,
                  subject: 'SCARVEX AI Notebooks',
                  description: 'Synced directly from SCARVEX AI NOTEBOOKS.',
                  initialCards: cardsToSync.map((c) => ({
                    front: c.question,
                    back: c.answer,
                    hint: c.hint,
                  })),
                });
              }}
              onAwardXp={() => void awardXp(20, { actionType: 'flashcard_review', reason: 'Generated Notebook Flashcards' })}
            />
          )}

          {subView === 'quizzes' && (
            <NotebookQuizzesPanel
              notebookTitle={activeNotebook.title}
              sources={sources}
              history={quizHistory}
              flashcards={flashcards}
              outputLanguage={preferences.outputLanguage}
              onSaveAttempt={(att) =>
                appendArtifact(att.id, 'quiz', att.title, att, `Completed quiz (${att.scorePercent ?? 0}%)`)
              }
              onAwardXp={() => void awardXp(25, { actionType: 'quiz_complete', reason: 'Completed Notebook Quiz' })}
            />
          )}

          {subView === 'audio_overview' && (
            <NotebookAudioOverviewPanel
              notebookTitle={activeNotebook.title}
              sources={sources}
              history={audioHistory}
              defaultLanguage={preferences.outputLanguage}
              onSaveAudioItem={(item) =>
                appendArtifact(item.id, 'audio_overview', item.title, item, `Generated ${item.format} Audio Overview`)
              }
              onUpdateAudioItem={(item) =>
                appendArtifact(item.id, 'audio_overview', item.title, item)
              }
              onDeleteAudioItem={async (id) => {
                setArtifacts((prev) => prev.filter((a) => a.id !== id));
                await removeNotebookArtifact(uid, offlineMode, activeNotebook.id, id);
              }}
              onAwardXp={() => void awardXp(20, { actionType: 'activity', reason: 'Generated Audio Overview' })}
            />
          )}

          {subView === 'mind_maps' && (
            <NotebookMindMapPanel
              notebookTitle={activeNotebook.title}
              sources={sources}
              mindMap={mindMap}
              knowledgeGraph={knowledgeGraph}
              outputLanguage={preferences.outputLanguage}
              onSaveMindMap={(mm) => saveSingletonArtifact('mind_map', mm.title, mm, 'Updated Mind Map')}
              onSaveKnowledgeGraph={(kg) =>
                saveSingletonArtifact('knowledge_graph', kg.title, kg, 'Built Knowledge Graph Pack')
              }
              onAwardXp={() => void awardXp(20, { actionType: 'activity', reason: 'Generated Knowledge Graph / Mind Map' })}
            />
          )}

          {subView === 'presentations' && (
            <NotebookPresentationsPanel
              notebookTitle={activeNotebook.title}
              sources={sources}
              deck={presentation}
              outputLanguage={preferences.outputLanguage}
              onSaveDeck={(dk) => saveSingletonArtifact('presentation', dk.title, dk, 'Updated Presentation Deck')}
              onSaveToNotes={(title, content) => handleAppendQuickNote(title, content)}
              onConvertToFlashcards={handleConvertTextToFlashcards}
              onConvertToQuiz={handleConvertTextToQuiz}
              onAwardXp={() => void awardXp(20, { actionType: 'activity', reason: 'Created Visual / Slide Material' })}
            />
          )}

          {subView === 'notes' && (
            <NotebookNotesPanel
              notebookTitle={activeNotebook.title}
              sources={sources}
              notes={notebookNotes}
              videoLesson={videoLesson}
              defaultLanguage={preferences.outputLanguage}
              defaultCitationStyle={preferences.citationStyle}
              onSaveNotes={handleSaveNotesList}
              onSaveVideoLesson={(vl) =>
                saveSingletonArtifact('video_lesson', vl.title, vl, 'Generated AI Video Lesson Storyboard')
              }
              onAwardXp={() => void awardXp(20, { actionType: 'activity', reason: 'Used AI Writing / Storyboard Studio' })}
            />
          )}

          {subView === 'research' && (
            <NotebookResearchPanel
              notebookTitle={activeNotebook.title}
              sources={sources}
              researchHistory={researchHistory}
              toolOutputs={toolOutputs}
              defaultLanguage={preferences.outputLanguage}
              defaultCitationStyle={preferences.citationStyle}
              onSaveResearch={(item) => {
                logTrustEvent('research', `Deep research: ${item.query}`, item.webSources.length > 0);
                return appendArtifact(item.id, 'research', item.query, item, `Research: ${item.query}`);
              }}
              onSaveToolOutput={(out) => {
                logTrustEvent('agent', `Executed agent/tool: ${out.title}`, true);
                return appendArtifact(out.id, 'tool_output', out.title, out, `Ran AI tool/agent: ${out.title}`);
              }}
              onImportWebSource={async (title, url) => {
                const now = Date.now();
                const draft: NotebookSource = {
                  id: makeNotebookId('src'),
                  ownerId,
                  notebookId: activeNotebook.id,
                  title,
                  sourceType: 'url',
                  status: 'extracting',
                  selected: true,
                  language: 'Detecting...',
                  wordCount: 0,
                  url,
                  summary: '',
                  keyTopics: [],
                  extractedText: '',
                  chunks: [],
                  createdAtMs: now,
                  updatedAtMs: now,
                };
                await handleUpsertSource(draft, true);
                const resp = await fetch('/api/notebooks/process-source', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    sourceId: draft.id,
                    title: draft.title,
                    sourceType: 'url',
                    url,
                  }),
                });
                const json = await resp.json().catch(() => ({}));
                if (resp.ok) {
                  await handleUpsertSource(
                    {
                      ...draft,
                      status: 'ready',
                      extractedText: String(json.extractedText || ''),
                      wordCount: Number(json.wordCount) || 0,
                      language: String(json.language || 'English'),
                      summary: String(json.summary || ''),
                      keyTopics: Array.isArray(json.keyTopics) ? json.keyTopics : [],
                      chunks: Array.isArray(json.chunks) ? json.chunks : [],
                      updatedAtMs: Date.now(),
                    },
                    false,
                  );
                } else {
                  await handleUpsertSource(
                    { ...draft, status: 'error', errorMessage: json?.error || 'Import failed', updatedAtMs: Date.now() },
                    false,
                  );
                }
              }}
              onSaveToNotes={(title, content) => handleAppendQuickNote(title, content)}
              onAwardXp={() => void awardXp(15, { actionType: 'activity', reason: 'Completed Deep Research / AI Agent' })}
            />
          )}

          {subView === 'studio_ops' && (
            <NotebookEcosystemHub
              notebook={activeNotebook}
              allNotebooks={notebooks}
              sources={sources}
              artifacts={artifacts}
              notes={notebookNotes}
              studyGuide={studyGuide}
              flashcards={flashcards}
              quizHistory={quizHistory}
              chatMessages={chatMessages}
              tasksPayload={tasksPayload}
              trustLogs={trustLogs}
              preferences={preferences}
              currentUserId={ownerId}
              currentUserName={profile?.displayName || 'SCARVEX Learner'}
              onSaveTasks={(next) => saveSingletonArtifact('tasks', 'Tasks & Focus', next)}
              onSavePreferences={(next) => saveSingletonArtifact('preferences', 'Notebook Preferences', next)}
              onUpdateNotebookMeta={(patch, act) => logActivity(activeNotebook.id, patch, act)}
              onQuickCaptureNote={(title, content) => handleAppendQuickNote(title, content)}
              onOpenShareModal={() => setShareOpen(true)}
              onClearTrustLogs={() => saveSingletonArtifact('trust_log', 'AI Trust Audit Log', [])}
              onClearChatHistory={() => saveSingletonArtifact('chat', 'Research Chat', [], 'Cleared AI chat history')}
              onAwardXp={() => void awardXp(15, { actionType: 'activity', reason: 'Completed Focus / Automation Hub action' })}
            />
          )}
        </>
      )}

      {/* Global Command Palette & Semantic Notebook Search Modal (Ctrl/Cmd + K) */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-start justify-center p-4 pt-14">
          <div className="w-full max-w-2xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-4 shadow-2xl max-h-[82vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Command Palette &amp; Semantic Workspace Search
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Jump to any module, switch notebooks, or run vector search across sources (Shortcut: Ctrl/Cmd + K)
                </p>
              </div>
              <button type="button" onClick={() => setSearchOpen(false)} className="p-1 text-[var(--text-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={runWorkspaceSearch} className="flex items-center gap-2">
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoFocus
                placeholder="Type a tool name, notebook title, or semantic concept..."
                className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={searchingSemantic}
                className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {searchingSemantic ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                Semantic Search
              </button>
            </form>

            {/* Quick Workspace Navigation */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-mono uppercase text-[var(--text-muted)]">Quick Jump Modules</p>
              <div className="flex flex-wrap gap-1.5">
                {quickNavMatches.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setSubView(tab.id);
                      setSearchOpen(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5"
                  >
                    <tab.icon className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Cross-Notebook Matches */}
            {searchQuery.trim() && (
              <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)]">
                <p className="text-[10px] font-mono uppercase text-[var(--text-muted)]">
                  Matching Notebooks &amp; Notes
                </p>
                {notebooks
                  .filter(
                    (n) =>
                      !n.deletedAtMs &&
                      `${n.title} ${n.description} ${n.category || ''} ${(n.tags || []).join(' ')}`
                        .toLowerCase()
                        .includes(searchQuery.toLowerCase()),
                  )
                  .slice(0, 4)
                  .map((nb) => (
                    <button
                      key={nb.id}
                      type="button"
                      onClick={() => {
                        handleOpenNotebook(nb.id, 'sources');
                        setSearchOpen(false);
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-transparent text-xs text-[var(--text-primary)] flex items-center justify-between"
                    >
                      <span>Notebook: {nb.title}</span>
                      <span className="text-[10px] font-mono text-[#D0D0D0]">{nb.category || 'General'}</span>
                    </button>
                  ))}
                {notebookNotes
                  .filter(
                    (n) =>
                      n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                      n.content.toLowerCase().includes(searchQuery.toLowerCase()),
                  )
                  .slice(0, 4)
                  .map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        setSubView('notes');
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-[var(--bg-elevated)] text-xs text-[var(--text-primary)]"
                    >
                      Note: {n.title}
                    </button>
                  ))}
              </div>
            )}

            {/* Semantic Vector Matches */}
            {semanticResults.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
                <p className="text-[10px] font-mono uppercase text-[#D0D0D0]">
                  Semantic Source Matches ({semanticResults.length})
                </p>
                {semanticResults.map((res, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setHighlightedCitation({
                        sourceId: res.sourceId,
                        page: res.page,
                        excerpt: res.text.slice(0, 220),
                      });
                      setReaderInitialSourceId(res.sourceId);
                      setSearchOpen(false);
                      setSubView('reader');
                    }}
                    className="w-full text-left p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#D0D0D0]">
                        {res.sourceName} · Page {res.page}
                      </span>
                      <span className="font-mono text-[var(--text-muted)]">
                        {Math.round(res.score * 100)}% match
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] line-clamp-2">{res.text}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Share & Collaboration Modal */}
      {shareOpen && activeNotebook && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Share &amp; Access Controls
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Notebooks are strictly private by default. Revoke access anytime.
                </p>
              </div>
              <button type="button" onClick={() => setShareOpen(false)} className="p-1 text-[var(--text-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {!uid ? (
              <p className="text-xs text-[#D0D0D0]">
                Sign in with your SCARVEX account to generate revocable cloud share links.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'private' as const, label: 'Private', icon: Lock },
                    { id: 'viewer' as const, label: 'Viewer Link', icon: Link2 },
                    { id: 'editor' as const, label: 'Editor Link', icon: Share2 },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={shareBusy}
                      onClick={() => void handleUpdateShare(opt.id)}
                      className={`p-3 rounded-xl border text-xs font-medium flex flex-col items-center gap-1.5 transition-colors ${
                        activeNotebook.shareRole === opt.id
                          ? 'bg-[#222222] border-[#808080] text-[var(--text-primary)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <opt.icon className="w-4 h-4 text-[#D0D0D0]" />
                      {opt.label}
                    </button>
                  ))}
                </div>

                {activeNotebook.shareRole !== 'private' && shareUrl && (
                  <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2">
                    <p className="text-[11px] font-mono text-[#D0D0D0] truncate">{shareUrl}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(shareUrl);
                            setShareCopied(true);
                            setTimeout(() => setShareCopied(false), 2000);
                          } catch {
                            // ignore
                          }
                        }}
                        className="flex-1 min-h-[34px] rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        {shareCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {shareCopied ? 'Link Copied' : 'Copy Share Link'}
                      </button>
                      <button
                        type="button"
                        disabled={shareBusy}
                        onClick={() => void handleUpdateShare('private')}
                        className="min-h-[34px] px-3 rounded-lg bg-[#181818] text-[#D0D0D0] text-xs font-medium inline-flex items-center gap-1"
                      >
                        <ShieldOff className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
