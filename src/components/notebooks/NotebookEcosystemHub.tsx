import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookmarkPlus,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Download,
  Eye,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Settings2,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Wand2,
} from 'lucide-react';
import {
  deleteShareComment,
  downloadNotebookBackupJson,
  exportNotebookContentToDocx,
  exportNotebookContentToPdf,
  fetchShareComments,
  makeNotebookId,
  postShareComment,
} from '../../lib/notebookStore';
import type {
  AiNotebook,
  CollaborationCommentItem,
  NotebookArtifactRecord,
  NotebookChatMessage,
  NotebookFlashcardItem,
  NotebookNoteItem,
  NotebookPreferencesPayload,
  NotebookQuizAttempt,
  NotebookSource,
  NotebookTaskItem,
  NotebookTasksPayload,
  StudyGuidePayload,
  TrustLogEntry,
} from '../../types/notebooks';

const PREF_LANGUAGES = [
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Japanese',
  'Tamil',
  'Telugu',
  'Bengali',
  'Arabic',
  'Korean',
  'Mandarin',
];

interface NotebookEcosystemHubProps {
  notebook: AiNotebook;
  allNotebooks: AiNotebook[];
  sources: NotebookSource[];
  artifacts: NotebookArtifactRecord[];
  notes: NotebookNoteItem[];
  studyGuide: StudyGuidePayload | null;
  flashcards: NotebookFlashcardItem[];
  quizHistory: NotebookQuizAttempt[];
  chatMessages: NotebookChatMessage[];
  tasksPayload: NotebookTasksPayload;
  trustLogs: TrustLogEntry[];
  preferences: NotebookPreferencesPayload;
  currentUserId: string;
  currentUserName: string;
  onSaveTasks: (next: NotebookTasksPayload) => Promise<void>;
  onSavePreferences: (next: NotebookPreferencesPayload) => Promise<void>;
  onUpdateNotebookMeta: (patch: Partial<AiNotebook>, activity?: string) => Promise<void>;
  onQuickCaptureNote: (title: string, content: string) => Promise<void>;
  onOpenShareModal: () => void;
  onClearTrustLogs: () => Promise<void>;
  onClearChatHistory: () => Promise<void>;
  onAwardXp: () => void;
}

type HubTab = 'analytics' | 'productivity' | 'automation' | 'collaboration' | 'trust' | 'customize';

export function NotebookEcosystemHub({
  notebook,
  allNotebooks,
  sources,
  artifacts,
  notes,
  studyGuide,
  flashcards,
  quizHistory,
  chatMessages,
  tasksPayload,
  trustLogs,
  preferences,
  currentUserId,
  currentUserName,
  onSaveTasks,
  onSavePreferences,
  onUpdateNotebookMeta,
  onQuickCaptureNote,
  onOpenShareModal,
  onClearTrustLogs,
  onClearChatHistory,
  onAwardXp,
}: NotebookEcosystemHubProps) {
  const [tab, setTab] = useState<HubTab>('analytics');
  const [notice, setNotice] = useState<string | null>(null);

  // Module 16: Tasks, Focus Timer, Daily Checklist, Quick Capture
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState(() => new Date(Date.now() + 86_400_000 * 2).toISOString().slice(0, 10));
  const [taskPriority, setTaskPriority] = useState<NotebookTaskItem['priority']>('Medium');
  const [taskCategory, setTaskCategory] = useState<NotebookTaskItem['category']>('revision');
  const [checkText, setCheckText] = useState('');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickBody, setQuickBody] = useState('');

  const [focusPresetMin, setFocusPresetMin] = useState(25);
  const [focusSecLeft, setFocusSecLeft] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);

  // Module 11: AI Automation state
  const [autoBusy, setAutoBusy] = useState<string | null>(null);
  const [autoError, setAutoError] = useState<string | null>(null);
  const [autoResult, setAutoResult] = useState<{
    workflow: string;
    title: string;
    category?: string;
    tags?: string[];
    markdown: string;
    suggestedTasks?: Array<{ title: string; priority: 'Low' | 'Medium' | 'High'; category: NotebookTaskItem['category'] }>;
  } | null>(null);

  // Module 10: Live Collaboration Comments
  const [comments, setComments] = useState<CollaborationCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [commentSection, setCommentSection] = useState('General');
  const [postingComment, setPostingComment] = useState(false);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2800);
  };

  // Focus Timer interval
  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      setFocusSecLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setFocusRunning(false);
          const rec = {
            id: makeNotebookId('foc'),
            minutes: focusPresetMin,
            label: `${notebook.title} Focus Block`,
            completedAtMs: Date.now(),
          };
          void onSaveTasks({
            ...tasksPayload,
            focusSessions: [rec, ...(tasksPayload.focusSessions || [])].slice(0, 50),
          });
          onAwardXp();
          flash(`Logged ${focusPresetMin}-minute focus session!`);
          return focusPresetMin * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRunning, focusPresetMin]);

  // Fetch collaboration comments when collaboration tab is active
  useEffect(() => {
    if (tab !== 'collaboration' || !notebook.shareId || notebook.shareRole === 'private') return;
    let active = true;
    setLoadingComments(true);
    void fetchShareComments(notebook.shareId).then((list) => {
      if (active) {
        setComments(list);
        setLoadingComments(false);
      }
    });
    return () => {
      active = false;
    };
  }, [tab, notebook.shareId, notebook.shareRole]);

  // ---------- Computed Analytics (Module 13) ----------
  const analytics = useMemo(() => {
    const readySources = sources.filter((s) => s.status === 'ready');
    const totalWords = readySources.reduce((sum, s) => sum + (s.wordCount || 0), 0);
    const byType = new Map<string, number>();
    sources.forEach((s) => byType.set(s.sourceType, (byType.get(s.sourceType) || 0) + 1));

    const scoredQuizzes = quizHistory.filter((q) => typeof q.scorePercent === 'number');
    const avgQuiz =
      scoredQuizzes.length > 0
        ? Math.round(scoredQuizzes.reduce((sum, q) => sum + (q.scorePercent || 0), 0) / scoredQuizzes.length)
        : 0;

    const learnedCards = flashcards.filter((c) => c.status === 'learned').length;
    const fcRetention = flashcards.length > 0 ? Math.round((learnedCards / flashcards.length) * 100) : 0;

    const chapters = studyGuide?.chapters || [];
    const doneChapters = chapters.filter((c) => c.completed).length;
    const chapterMastery = chapters.length > 0 ? Math.round((doneChapters / chapters.length) * 100) : 0;

    const totalFocusMin = (tasksPayload.focusSessions || []).reduce((s, f) => s + (f.minutes || 0), 0);
    const completedTasks = (tasksPayload.tasks || []).filter((t) => t.completed).length;

    const assistantMsgs = chatMessages.filter((m) => m.role === 'assistant');
    const groundedMsgs = assistantMsgs.filter((m) => m.groundedInSources).length;
    const thumbsUp = assistantMsgs.filter((m) => m.feedback === 'up').length;
    const reported = assistantMsgs.filter((m) => m.feedback === 'reported').length;

    return {
      readySourcesCount: readySources.length,
      totalWords,
      byType: Array.from(byType.entries()).sort((a, b) => b[1] - a[1]),
      scoredQuizzes,
      avgQuiz,
      learnedCards,
      fcRetention,
      doneChapters,
      totalChapters: chapters.length,
      chapterMastery,
      totalFocusMin,
      completedTasks,
      totalTasks: (tasksPayload.tasks || []).length,
      assistantCount: assistantMsgs.length,
      groundedMsgs,
      thumbsUp,
      reported,
    };
  }, [sources, quizHistory, flashcards, studyGuide, tasksPayload, chatMessages]);

  const buildMasterReportMd = () =>
    [
      `# ${notebook.title} — Learning Analytics & Progress Report`,
      `- Active Sources: ${analytics.readySourcesCount} (${analytics.totalWords.toLocaleString()} indexed words)`,
      `- Total Notes: ${notes.length} · Artifacts: ${artifacts.length}`,
      `- Focus Study Time: ${analytics.totalFocusMin} minutes (${(tasksPayload.focusSessions || []).length} sessions)`,
      `- Quiz Performance: ${analytics.avgQuiz}% average across ${analytics.scoredQuizzes.length} graded quizzes`,
      `- Flashcard Mastery: ${analytics.learnedCards}/${flashcards.length} (${analytics.fcRetention}%)`,
      `- Study Guide Chapters Completed: ${analytics.doneChapters}/${analytics.totalChapters} (${analytics.chapterMastery}%)`,
      `- Tasks Completed: ${analytics.completedTasks}/${analytics.totalTasks}`,
      '',
      '## Source Breakdown',
      ...sources.map((s) => `- **${s.title}** (${s.sourceType.toUpperCase()} · ${s.wordCount} words): ${s.summary || 'Indexed'}`),
    ].join('\n');

  // ---------- Handlers ----------
  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const item: NotebookTaskItem = {
      id: makeNotebookId('tsk'),
      title: taskTitle.trim(),
      dueDate: taskDue,
      priority: taskPriority,
      category: taskCategory,
      completed: false,
      createdAtMs: Date.now(),
    };
    setTaskTitle('');
    await onSaveTasks({ ...tasksPayload, tasks: [item, ...(tasksPayload.tasks || [])] });
  };

  const handleToggleTask = async (id: string) => {
    const next = (tasksPayload.tasks || []).map((t) =>
      t.id === id ? { ...t, completed: !t.completed } : t,
    );
    await onSaveTasks({ ...tasksPayload, tasks: next });
  };

  const handleDeleteTask = async (id: string) => {
    await onSaveTasks({
      ...tasksPayload,
      tasks: (tasksPayload.tasks || []).filter((t) => t.id !== id),
    });
  };

  const handleAddChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkText.trim()) return;
    const next = [
      ...(tasksPayload.dailyChecklist || []),
      { id: makeNotebookId('chk'), text: checkText.trim(), done: false },
    ];
    setCheckText('');
    await onSaveTasks({ ...tasksPayload, dailyChecklist: next });
  };

  const handleRunAutomation = async (
    workflow: 'auto_organize' | 'revision_plan' | 'progress_report' | 'auto_note_digest',
  ) => {
    if (autoBusy) return;
    setAutoBusy(workflow);
    setAutoError(null);
    try {
      const selectedSources = sources.filter((s) => s.selected && s.status === 'ready');
      const resp = await fetch('/api/notebooks/automate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workflow,
          notebookTitle: notebook.title,
          language: preferences.outputLanguage || 'English',
          chunks: selectedSources.flatMap((s) => s.chunks || []),
          stats: {
            sources: sources.length,
            notes: notes.length,
            avgQuiz: analytics.avgQuiz,
            flashcardMastery: analytics.fcRetention,
            focusMinutes: analytics.totalFocusMin,
          },
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.result) {
        throw new Error(json?.error || 'Automation pipeline failed.');
      }
      const r = json.result as Record<string, unknown>;
      setAutoResult({
        workflow,
        title: String(r.title || workflow.replace(/_/g, ' ')),
        category: typeof r.category === 'string' ? r.category : undefined,
        tags: Array.isArray(r.tags) ? r.tags.map(String) : undefined,
        markdown: String(r.markdown || ''),
        suggestedTasks: Array.isArray(r.suggestedTasks)
          ? (r.suggestedTasks as Array<{
              title: string;
              priority: 'Low' | 'Medium' | 'High';
              category: NotebookTaskItem['category'];
            }>)
          : undefined,
      });
      onAwardXp();
    } catch (err) {
      setAutoError(err instanceof Error ? err.message : 'Automation failed.');
    } finally {
      setAutoBusy(null);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = commentBody.trim();
    if (!clean || !notebook.shareId || notebook.shareRole === 'private' || postingComment) return;
    setPostingComment(true);
    try {
      const mentions = Array.from(new Set((clean.match(/@[a-zA-Z0-9_.-]+/g) || []).map((m) => m.slice(1))));
      const item: CollaborationCommentItem = {
        id: makeNotebookId('cmt'),
        authorId: currentUserId,
        authorName: currentUserName || 'SCARVEX Learner',
        body: clean,
        mentions,
        sectionRef: commentSection,
        createdAtMs: Date.now(),
      };
      const ok = await postShareComment(notebook.shareId, item);
      if (ok) {
        setComments((prev) => [item, ...prev]);
        setCommentBody('');
      }
    } finally {
      setPostingComment(false);
    }
  };

  const selectedReadyCount = sources.filter((s) => s.selected && s.status === 'ready').length;

  return (
    <div className="space-y-4">
      {/* Hub Sub-Tabs */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {[
            { id: 'analytics' as const, label: 'Analytics & Mastery', icon: BarChart3 },
            { id: 'productivity' as const, label: 'Tasks, Calendar & Focus', icon: Calendar },
            { id: 'automation' as const, label: 'AI Automation', icon: Wand2 },
            { id: 'collaboration' as const, label: 'Spaces & Comments', icon: Users },
            { id: 'trust' as const, label: 'AI Trust & Export', icon: ShieldCheck },
            { id: 'customize' as const, label: 'Accessibility & Prefs', icon: Settings2 },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[34px] px-3 rounded-xl text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 border transition-colors ${
                tab === t.id
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                  : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF]">
          {notice}
        </div>
      )}

      {/* TAB 1: ANALYTICS & MASTERY (MODULE 13) */}
      {tab === 'analytics' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Focus Study Time', value: `${analytics.totalFocusMin}m`, sub: `${(tasksPayload.focusSessions || []).length} Pomodoro blocks` },
              { label: 'Quiz Average', value: `${analytics.avgQuiz}%`, sub: `${analytics.scoredQuizzes.length} graded exams` },
              { label: 'Flashcard Retention', value: `${analytics.fcRetention}%`, sub: `${analytics.learnedCards}/${flashcards.length} learned` },
              { label: 'Chapter Mastery', value: `${analytics.chapterMastery}%`, sub: `${analytics.doneChapters}/${analytics.totalChapters} chapters` },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-1"
              >
                <p className="text-[11px] text-[var(--text-muted)]">{kpi.label}</p>
                <p className="font-display text-2xl font-bold font-mono tabular-nums text-[var(--text-primary)]">
                  {kpi.value}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">{kpi.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D0D0D0]">
                  Source Library Analytics ({sources.length} Sources · {analytics.totalWords.toLocaleString()} words)
                </h4>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  {allNotebooks.filter((n) => !n.deletedAtMs).length} total notebooks
                </span>
              </div>
              {analytics.byType.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">Upload sources to inspect format analytics.</p>
              ) : (
                <div className="space-y-2">
                  {analytics.byType.map(([type, count]) => {
                    const pct = Math.round((count / Math.max(1, sources.length)) * 100);
                    return (
                      <div key={type} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between font-mono">
                          <span className="uppercase text-[var(--text-primary)]">{type}</span>
                          <span className="text-[var(--text-muted)]">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                          <div className="h-full bg-[#FFFFFF]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D0D0D0]">
                  Quiz Performance Trend &amp; Insights Report
                </h4>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void exportNotebookContentToPdf(
                        `${notebook.title} Learning Report`,
                        'SCARVEX Analytics Report',
                        buildMasterReportMd(),
                      )
                    }
                    className="min-h-[30px] px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3 text-[#D0D0D0]" />
                    PDF Report
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportNotebookContentToDocx(
                        `${notebook.title} Learning Report`,
                        'SCARVEX Analytics Report',
                        buildMasterReportMd(),
                      )
                    }
                    className="min-h-[30px] px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3 text-[#D0D0D0]" />
                    DOCX
                  </button>
                </div>
              </div>
              {analytics.scoredQuizzes.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Complete quizzes or mock exams to track your score progression over time.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {analytics.scoredQuizzes.slice(0, 8).map((q) => (
                    <div key={q.id} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-primary)] truncate">{q.title}</span>
                        <span className="font-mono text-[#FFFFFF] tabular-nums">{q.scorePercent}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                        <div
                          className={`h-full ${(q.scorePercent || 0) >= 80 ? 'bg-[#FFFFFF]' : 'bg-[#FFFFFF]'}`}
                          style={{ width: `${q.scorePercent || 0}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TASKS, REVISION CALENDAR, POMODORO FOCUS & QUICK CAPTURE (MODULE 16) */}
      {tab === 'productivity' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Task Manager & Revision Calendar */}
          <div className="lg:col-span-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                Notebook Tasks &amp; Revision Deadlines ({(tasksPayload.tasks || []).length})
              </h4>
              <span className="text-[11px] font-mono text-[#D0D0D0]">
                {analytics.completedTasks} / {analytics.totalTasks} done
              </span>
            </div>

            <form onSubmit={handleAddTask} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                required
                placeholder="Add assignment, reading, or revision deadline..."
                className="sm:col-span-5 min-h-[36px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="date"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
                className="sm:col-span-3 min-h-[36px] px-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as NotebookTaskItem['priority'])}
                className="sm:col-span-2 min-h-[36px] px-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
              <button
                type="submit"
                className="sm:col-span-2 min-h-[36px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
              <div className="sm:col-span-12 flex items-center gap-1.5 flex-wrap">
                {(['revision', 'assignment', 'reading', 'exam'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setTaskCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] capitalize border ${
                      taskCategory === cat
                        ? 'bg-[#222222] border-[#808080] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </form>

            <div className="space-y-2 max-h-[360px] overflow-y-auto">
              {(tasksPayload.tasks || []).length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] text-center py-6">
                  No tasks yet. Add deadlines above or generate an AI 7-Day Revision Plan in Automation.
                </p>
              ) : (
                (tasksPayload.tasks || []).map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => void handleToggleTask(t.id)}
                      className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                    >
                      <span
                        className={`w-4 h-4 mt-0.5 rounded border flex items-center justify-center shrink-0 ${
                          t.completed
                            ? 'bg-[#FFFFFF] border-[#808080] text-[#000000]'
                            : 'border-[var(--border-strong)]'
                        }`}
                      >
                        {t.completed && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-medium ${
                            t.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {t.title}
                        </p>
                        <p className="text-[10px] font-mono text-[var(--text-muted)] mt-0.5">
                          Due {t.dueDate} · {t.category} · {t.priority} priority
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTask(t.id)}
                      aria-label="Delete task"
                      className="p-1 text-[var(--text-muted)] hover:text-[#FFFFFF]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Pomodoro Focus Timer + Daily Checklist + Quick Capture */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  Pomodoro Focus Timer
                </p>
                <div className="flex items-center gap-1">
                  {[25, 50].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setFocusRunning(false);
                        setFocusPresetMin(m);
                        setFocusSecLeft(m * 60);
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono ${
                        focusPresetMin === m ? 'bg-[#FFFFFF] text-[#000000]' : 'bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>
              <p className="font-display text-4xl font-bold font-mono tabular-nums text-center text-[var(--text-primary)] py-2">
                {String(Math.floor(focusSecLeft / 60)).padStart(2, '0')}:
                {String(focusSecLeft % 60).padStart(2, '0')}
              </p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setFocusRunning((r) => !r)}
                  className="min-h-[36px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {focusRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {focusRunning ? 'Pause' : 'Start Focus'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFocusRunning(false);
                    setFocusSecLeft(focusPresetMin * 60);
                  }}
                  className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              </div>
            </div>

            {/* Daily Checklist */}
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-2.5">
              <p className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <CheckSquare className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Daily Study Checklist
              </p>
              <form onSubmit={handleAddChecklist} className="flex items-center gap-1.5">
                <input
                  value={checkText}
                  onChange={(e) => setCheckText(e.target.value)}
                  placeholder="Add checklist step..."
                  className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                />
                <button type="submit" className="min-h-[32px] px-2.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs">
                  Add
                </button>
              </form>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {(tasksPayload.dailyChecklist || []).map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={c.done}
                        onChange={() =>
                          void onSaveTasks({
                            ...tasksPayload,
                            dailyChecklist: (tasksPayload.dailyChecklist || []).map((x) =>
                              x.id === c.id ? { ...x, done: !x.done } : x,
                            ),
                          })
                        }
                        className="accent-[#FFFFFF]"
                      />
                      <span className={c.done ? 'line-through text-[var(--text-muted)] truncate' : 'text-[var(--text-primary)] truncate'}>
                        {c.text}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        void onSaveTasks({
                          ...tasksPayload,
                          dailyChecklist: (tasksPayload.dailyChecklist || []).filter((x) => x.id !== c.id),
                        })
                      }
                      className="text-[var(--text-muted)] hover:text-[#FFFFFF] text-xs"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Capture Note */}
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-2">
              <p className="text-xs font-semibold text-[var(--text-primary)]">Quick Capture to Notes</p>
              <input
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="Note title..."
                className="w-full min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
              <textarea
                value={quickBody}
                onChange={(e) => setQuickBody(e.target.value)}
                rows={2}
                placeholder="Capture a quick insight or reminder..."
                className="w-full p-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
              <button
                type="button"
                disabled={!quickBody.trim()}
                onClick={async () => {
                  await onQuickCaptureNote(quickTitle.trim() || 'Quick Capture', quickBody.trim());
                  setQuickTitle('');
                  setQuickBody('');
                  flash('Saved to Notebook Notes.');
                }}
                className="w-full min-h-[34px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold disabled:opacity-40"
              >
                Save Quick Note
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ADVANCED AI AUTOMATION (MODULE 11) */}
      {tab === 'automation' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
            <div>
              <p className="text-[11px] font-mono uppercase text-[#D0D0D0]">One-Click AI Workflow Pipelines</p>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Automate notebook organization, spaced-revision task scheduling, study digests, and progress audits using your {selectedReadyCount} active source{selectedReadyCount === 1 ? '' : 's'}.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { id: 'auto_organize' as const, label: 'Auto-Organize & Tag', desc: 'Classify notebook, suggest category & smart tags' },
                { id: 'revision_plan' as const, label: 'Auto 7-Day Revision Plan', desc: 'Forgetting-curve schedule + auto-import tasks' },
                { id: 'auto_note_digest' as const, label: 'Auto-Digest Note', desc: 'Compile all active sources into 1 executive note' },
                { id: 'progress_report' as const, label: 'AI Progress Audit', desc: 'Personalized study report from real metrics' },
              ].map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  disabled={autoBusy !== null}
                  onClick={() => void handleRunAutomation(wf.id)}
                  className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-left space-y-1.5 transition-colors disabled:opacity-40"
                >
                  <div className="flex items-center justify-between">
                    <Sparkles className="w-4 h-4 text-[#D0D0D0]" />
                    {autoBusy === wf.id && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />}
                  </div>
                  <p className="text-xs font-semibold text-[var(--text-primary)]">{wf.label}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">{wf.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {autoError && (
            <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
              {autoError}
            </div>
          )}

          {autoResult && (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[#292929] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {autoResult.title}
                </h4>
                <div className="flex items-center gap-2 flex-wrap">
                  {(autoResult.category || autoResult.tags?.length) && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onUpdateNotebookMeta(
                          {
                            category: autoResult.category || notebook.category,
                            tags: autoResult.tags?.length ? autoResult.tags : notebook.tags,
                          },
                          'Applied AI auto-organization tags',
                        );
                        flash('Applied suggested category & tags to notebook!');
                      }}
                      className="min-h-[32px] px-3 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold"
                    >
                      Apply Category &amp; Tags
                    </button>
                  )}
                  {autoResult.suggestedTasks && autoResult.suggestedTasks.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const mapped: NotebookTaskItem[] = autoResult.suggestedTasks!.map((t, i) => ({
                          id: makeNotebookId(`at${i}`),
                          title: t.title,
                          dueDate: new Date(Date.now() + (i + 1) * 86_400_000).toISOString().slice(0, 10),
                          priority: t.priority || 'Medium',
                          category: t.category || 'revision',
                          completed: false,
                          createdAtMs: Date.now(),
                        }));
                        await onSaveTasks({
                          ...tasksPayload,
                          tasks: [...mapped, ...(tasksPayload.tasks || [])],
                        });
                        flash(`Imported ${mapped.length} tasks into your revision planner!`);
                      }}
                      className="min-h-[32px] px-3 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold"
                    >
                      Import {autoResult.suggestedTasks.length} Tasks
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await onQuickCaptureNote(autoResult.title, autoResult.markdown);
                      flash('Saved automation result to Notes.');
                    }}
                    className="min-h-[32px] px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[#FFFFFF] inline-flex items-center gap-1"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Save Note
                  </button>
                </div>
              </div>
              <div className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                {autoResult.markdown}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: COLLABORATION SPACES & LIVE COMMENTS (MODULE 10) */}
      {tab === 'collaboration' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-[11px] font-mono uppercase text-[#D0D0D0]">
                  Shared Study Space &amp; Team Discussion
                </p>
                <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                  Access Mode: {notebook.shareRole.toUpperCase()}
                </h4>
              </div>
              <button
                type="button"
                onClick={onOpenShareModal}
                className="min-h-[34px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                Manage Share &amp; Permissions
              </button>
            </div>

            {notebook.shareRole === 'private' || !notebook.shareId ? (
              <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] space-y-2">
                <p className="font-medium text-[var(--text-primary)]">This notebook is currently private.</p>
                <p>
                  Enable a Viewer or Editor link in Share Controls to activate cloud-synced team comments, `@mentions`, and classroom note sharing.
                </p>
              </div>
            ) : (
              <>
                <form onSubmit={handlePostComment} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <select
                      value={commentSection}
                      onChange={(e) => setCommentSection(e.target.value)}
                      className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                    >
                      {['General', 'Sources', 'Study Guide', 'Flashcards', 'Quiz', 'Notes'].map((s) => (
                        <option key={s} value={s}>
                          Section: {s}
                        </option>
                      ))}
                    </select>
                    <input
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.target.value)}
                      placeholder="Write a comment or use @name to mention a classmate..."
                      className="flex-1 min-h-[34px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                    />
                    <button
                      type="submit"
                      disabled={postingComment || !commentBody.trim()}
                      className="min-h-[34px] px-3 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Post
                    </button>
                  </div>
                </form>

                {loadingComments ? (
                  <p className="text-xs text-[var(--text-muted)]">Loading team comments...</p>
                ) : comments.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No comments yet on this shared notebook.</p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {comments.map((c) => (
                      <div
                        key={c.id}
                        className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-[#FFFFFF]">
                            {c.authorName}{' '}
                            {c.sectionRef && (
                              <span className="font-mono text-[10px] text-[var(--text-muted)]">
                                · {c.sectionRef}
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] text-[var(--text-muted)]">
                              {new Date(c.createdAtMs).toLocaleString()}
                            </span>
                            {c.authorId === currentUserId && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteShareComment(notebook.shareId!, c.id);
                                  setComments((prev) => prev.filter((x) => x.id !== c.id));
                                }}
                                className="text-[var(--text-muted)] hover:text-[#FFFFFF]"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-[var(--text-primary)]">{c.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Activity Log */}
          <div className="lg:col-span-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D0D0D0] inline-flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              Notebook Activity Log ({(notebook.activityLog || []).length})
            </h4>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {(notebook.activityLog || []).map((act) => (
                <div
                  key={act.id}
                  className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs"
                >
                  <span className="text-[var(--text-primary)]">{act.action}</span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                    {new Date(act.timestamp).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: AI TRUST, AUDIT LOGS & EXPORT CENTER (MODULES 14 & 18) */}
      {tab === 'trust' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-1">
              <p className="text-[11px] text-[var(--text-muted)]">Source-Grounded Chat Rate</p>
              <p className="font-display text-2xl font-bold font-mono text-[#D0D0D0]">
                {analytics.assistantCount > 0
                  ? `${Math.round((analytics.groundedMsgs / analytics.assistantCount) * 100)}%`
                  : '—'}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {analytics.groundedMsgs}/{analytics.assistantCount} answers backed by verified citations
              </p>
            </div>
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-1">
              <p className="text-[11px] text-[var(--text-muted)]">Quality Feedback</p>
              <p className="font-display text-2xl font-bold font-mono text-[var(--text-primary)]">
                {analytics.thumbsUp} helpful · {analytics.reported} flagged
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">Tracked directly from AI Chat feedback</p>
            </div>
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-2">
              <p className="text-[11px] text-[var(--text-muted)]">Data Export &amp; Sovereignty</p>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => downloadNotebookBackupJson(notebook, sources, artifacts)}
                  className="min-h-[32px] px-3 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Backup JSON
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onClearChatHistory();
                    flash('Cleared notebook chat history.');
                  }}
                  className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[#D0D0D0]"
                >
                  Clear Chat
                </button>
              </div>
            </div>
          </div>

          {/* Source Freshness & Processing Transparency */}
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D0D0D0]">
              Source Freshness &amp; Indexing Verification
            </h4>
            {sources.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No sources uploaded yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {sources.map((s) => (
                  <div
                    key={s.id}
                    className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--text-primary)] truncate">{s.title}</p>
                      <p className="text-[10px] font-mono text-[var(--text-muted)]">
                        {s.sourceType.toUpperCase()} · {s.wordCount.toLocaleString()} words · Indexed {new Date(s.updatedAtMs).toLocaleDateString()}
                      </p>
                    </div>
                    <span className={`text-[10px] font-mono ${s.status === 'ready' ? 'text-[#D0D0D0]' : 'text-[#D0D0D0]'}`}>
                      {s.status.toUpperCase()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* AI Generation Audit Logs */}
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D0D0D0]">
                AI Processing &amp; Generation Audit Log ({trustLogs.length})
              </h4>
              {trustLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => void onClearTrustLogs()}
                  className="text-xs text-[var(--text-muted)] hover:text-[#FFFFFF]"
                >
                  Clear Log
                </button>
              )}
            </div>
            {trustLogs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                AI chat, source intelligence, and generation events will be audited here automatically.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {trustLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-mono uppercase text-[#D0D0D0] mr-2">
                        [{entry.kind}]
                      </span>
                      <span className="text-[var(--text-primary)]">{entry.summary}</span>
                    </div>
                    <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                      {entry.grounded ? 'Grounded' : 'General'} · {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: ACCESSIBILITY & NOTEBOOK CUSTOMIZATION (MODULES 12 & 19) */}
      {tab === 'customize' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-4">
            <h4 className="text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
              <Eye className="w-4 h-4 text-[#D0D0D0]" />
              Accessibility &amp; Reading Modes
            </h4>

            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1.5">Adjustable Text Size</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => void onSavePreferences({ ...preferences, textScale: sz })}
                    className={`min-h-[34px] rounded-xl text-xs uppercase border ${
                      preferences.textScale === sz
                        ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                        : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs cursor-pointer">
              <div>
                <p className="font-medium text-[var(--text-primary)]">Dyslexia-Friendly Reading Mode</p>
                <p className="text-[11px] text-[var(--text-muted)]">Increases letter spacing, word spacing &amp; line height</p>
              </div>
              <input
                type="checkbox"
                checked={preferences.dyslexiaFont}
                onChange={(e) => void onSavePreferences({ ...preferences, dyslexiaFont: e.target.checked })}
                className="accent-[#FFFFFF]"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs cursor-pointer">
              <div>
                <p className="font-medium text-[var(--text-primary)]">High-Contrast Workspace Mode</p>
                <p className="text-[11px] text-[var(--text-muted)]">Sharper borders and boosted typography contrast</p>
              </div>
              <input
                type="checkbox"
                checked={preferences.highContrast}
                onChange={(e) => void onSavePreferences({ ...preferences, highContrast: e.target.checked })}
                className="accent-[#FFFFFF]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Default Output Language</label>
                <select
                  value={preferences.outputLanguage}
                  onChange={(e) => void onSavePreferences({ ...preferences, outputLanguage: e.target.value })}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  {PREF_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Citation Style</label>
                <select
                  value={preferences.citationStyle}
                  onChange={(e) =>
                    void onSavePreferences({
                      ...preferences,
                      citationStyle: e.target.value as NotebookPreferencesPayload['citationStyle'],
                    })
                  }
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  {(['APA', 'MLA', 'IEEE', 'Chicago'] as const).map((cs) => (
                    <option key={cs} value={cs}>
                      {cs}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-4">
            <h4 className="text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-[#D0D0D0]" />
              Custom AI Instructions, Persona &amp; Layout
            </h4>

            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Custom Notebook AI Instructions (Applied to AI Chat)
              </label>
              <textarea
                value={preferences.customInstructions}
                onChange={(e) => void onSavePreferences({ ...preferences, customInstructions: e.target.value })}
                rows={3}
                placeholder="e.g. Always include clinical examples, derive equations step-by-step, and quiz me at the end..."
                className="w-full p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Custom Persona Name</label>
                <input
                  value={preferences.customPersonaName}
                  onChange={(e) => void onSavePreferences({ ...preferences, customPersonaName: e.target.value })}
                  placeholder="e.g. MIT Physics Mentor"
                  className="w-full min-h-[36px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Flashcard Layout</label>
                <select
                  value={preferences.flashcardLayout}
                  onChange={(e) =>
                    void onSavePreferences({
                      ...preferences,
                      flashcardLayout: e.target.value as NotebookPreferencesPayload['flashcardLayout'],
                    })
                  }
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  <option value="classic">Classic Study Card</option>
                  <option value="compact">Compact Rapid Card</option>
                  <option value="exam">Exam Mode (No Hints)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Custom Persona System Style
              </label>
              <textarea
                value={preferences.customPersonaPrompt}
                onChange={(e) => void onSavePreferences({ ...preferences, customPersonaPrompt: e.target.value })}
                rows={2}
                placeholder="Describe tone, rigor, and teaching structure for your Custom Persona..."
                className="w-full p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
