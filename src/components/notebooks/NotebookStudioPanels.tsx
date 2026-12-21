import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Clock,
  Download,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
} from 'lucide-react';
import {
  exportNotebookContentToDocx,
  exportNotebookContentToPdf,
  makeNotebookId,
} from '../../lib/notebookStore';
import type {
  NotebookFlashcardItem,
  NotebookQuizAttempt,
  NotebookSource,
  StudyGuidePayload,
  SummaryPayload,
} from '../../types/notebooks';

// ==================== STUDY GUIDES & SUMMARIES ====================
interface StudyGuidesPanelProps {
  notebookTitle: string;
  sources: NotebookSource[];
  studyGuide: StudyGuidePayload | null;
  summaries: SummaryPayload[];
  outputLanguage?: string;
  onSaveStudyGuide: (guide: StudyGuidePayload) => Promise<void>;
  onSaveSummary: (summary: SummaryPayload) => Promise<void>;
  onAwardXp: () => void;
}

const SUMMARY_STYLES = [
  { id: 'short', label: 'Short' },
  { id: 'detailed', label: 'Detailed' },
  { id: 'chapter', label: 'Chapter' },
  { id: 'topic', label: 'Topic-Wise' },
  { id: 'bullet', label: 'Bullet-Point' },
  { id: 'simple', label: 'Simple Language' },
];

export function NotebookStudyGuidesPanel({
  notebookTitle,
  sources,
  studyGuide,
  summaries,
  outputLanguage = 'English',
  onSaveStudyGuide,
  onSaveSummary,
  onAwardXp,
}: StudyGuidesPanelProps) {
  const [subTab, setSubTab] = useState<'guide' | 'summaries'>('guide');
  const [summaryStyle, setSummaryStyle] = useState('detailed');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedSources = useMemo(
    () => sources.filter((s) => s.selected && s.status === 'ready'),
    [sources],
  );

  const completedChapters = useMemo(
    () => (studyGuide?.chapters || []).filter((c) => Boolean(c.completed)).length,
    [studyGuide],
  );
  const totalChapters = studyGuide?.chapters?.length || 0;
  const chapterPct = totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;

  const handleGenerateGuide = async () => {
    if (selectedSources.length === 0 || loading) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/notebooks/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'study_guide',
          notebookTitle,
          language: outputLanguage,
          chunks: selectedSources.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.data) throw new Error(json?.error || 'Study guide generation failed.');
      await onSaveStudyGuide(json.data as StudyGuidePayload);
      onAwardXp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate study guide.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateSummary = async () => {
    if (selectedSources.length === 0 || loading) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/notebooks/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'summary',
          notebookTitle,
          language: outputLanguage,
          options: { style: summaryStyle },
          chunks: selectedSources.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.data) throw new Error(json?.error || 'Summary generation failed.');
      await onSaveSummary(json.data as SummaryPayload);
      onAwardXp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate summary.');
    } finally {
      setLoading(false);
    }
  };

  const toggleChapterDone = (idx: number) => {
    if (!studyGuide) return;
    const nextChapters = (studyGuide.chapters || []).map((c, i) =>
      i === idx ? { ...c, completed: !c.completed } : c,
    );
    void onSaveStudyGuide({ ...studyGuide, chapters: nextChapters });
  };

  const buildGuideMarkdown = (): string => {
    if (!studyGuide) return '';
    return [
      `# ${studyGuide.title || notebookTitle}`,
      studyGuide.overview || '',
      ...(studyGuide.chapters || []).map(
        (c) =>
          `## ${c.title}${c.completed ? ' [Completed]' : ''}\n${c.summary}\n${(c.keyConcepts || []).map((k) => `- ${k}`).join('\n')}${c.examTip ? `\nExam Tip: ${c.examTip}` : ''}`,
      ),
      studyGuide.definitions?.length
        ? `## Key Definitions\n${studyGuide.definitions.map((d) => `- **${d.term}**: ${d.definition}`).join('\n')}`
        : '',
      studyGuide.formulas?.length
        ? `## Important Formulas\n${studyGuide.formulas.map((f) => `- **${f.name}**: ${f.expression} — ${f.usage}`).join('\n')}`
        : '',
      studyGuide.examNotes?.length
        ? `## Exam Prep Notes\n${studyGuide.examNotes.map((n) => `- ${n}`).join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => setSubTab('guide')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium ${
              subTab === 'guide' ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-secondary)]'
            }`}
          >
            Study Guides
          </button>
          <button
            type="button"
            onClick={() => setSubTab('summaries')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium ${
              subTab === 'summaries' ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-secondary)]'
            }`}
          >
            Summaries ({summaries.length})
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {subTab === 'guide' ? (
            <>
              <button
                type="button"
                disabled={loading || selectedSources.length === 0}
                onClick={() => void handleGenerateGuide()}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {studyGuide ? 'Regenerate Guide' : 'Generate Study Guide'}
              </button>
              {studyGuide && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void exportNotebookContentToPdf(
                        studyGuide.title || `${notebookTitle} Study Guide`,
                        'SCARVEX AI NOTEBOOKS Study Guide',
                        buildGuideMarkdown(),
                      )
                    }
                    className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportNotebookContentToDocx(
                        studyGuide.title || `${notebookTitle} Study Guide`,
                        'SCARVEX AI NOTEBOOKS Study Guide',
                        buildGuideMarkdown(),
                      )
                    }
                    className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    DOCX
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    Print
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <select
                value={summaryStyle}
                onChange={(e) => setSummaryStyle(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              >
                {SUMMARY_STYLES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label} Summary
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={loading || selectedSources.length === 0}
                onClick={() => void handleGenerateSummary()}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                Generate Summary
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
          {error}
        </div>
      )}

      {subTab === 'guide' ? (
        !studyGuide ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] py-14 text-center space-y-2">
            <BookOpen className="w-8 h-8 text-[#D0D0D0] mx-auto" />
            <p className="text-sm font-medium text-[var(--text-primary)]">No Study Guide generated yet</p>
            <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
              Transform your active sources into chapter-wise breakdowns with completion tracking, key definitions, formulas, takeaways, and exam prep notes.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-5 space-y-3">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                    {studyGuide.title}
                  </h3>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed mt-1">
                    {studyGuide.overview}
                  </p>
                </div>
                {totalChapters > 0 && (
                  <div className="min-w-[170px] space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-[var(--text-muted)]">Chapter Mastery</span>
                      <span className="text-[#D0D0D0] tabular-nums">
                        {completedChapters}/{totalChapters} ({chapterPct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                      <div
                        className="h-full bg-[#FFFFFF] transition-all"
                        style={{ width: `${chapterPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {studyGuide.chapters && studyGuide.chapters.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {studyGuide.chapters.map((ch, idx) => (
                  <div
                    key={idx}
                    className={`rounded-2xl bg-[var(--bg-surface)] border p-4 space-y-2.5 transition-colors ${
                      ch.completed ? 'border-[#808080]' : 'border-[var(--border-hairline)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-mono text-[#D0D0D0]">Chapter {idx + 1}</p>
                      <button
                        type="button"
                        onClick={() => toggleChapterDone(idx)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 border transition-colors ${
                          ch.completed
                            ? 'bg-[#181818] border-[#292929] text-[#FFFFFF]'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                        {ch.completed ? 'Completed' : 'Mark Complete'}
                      </button>
                    </div>
                    <h4 className="font-semibold text-sm text-[var(--text-primary)]">{ch.title}</h4>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{ch.summary}</p>
                    {ch.keyConcepts?.length > 0 && (
                      <ul className="space-y-1 text-xs text-[var(--text-primary)]">
                        {ch.keyConcepts.map((kc, k) => (
                          <li key={k} className="flex items-start gap-1.5">
                            <span className="text-[#D0D0D0]">•</span>
                            <span>{kc}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {ch.examTip && (
                      <p className="text-[11px] text-[#FFFFFF] bg-[#181818] border border-[#292929] rounded-xl p-2">
                        Exam Tip: {ch.examTip}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {studyGuide.definitions && studyGuide.definitions.length > 0 && (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D0D0D0]">
                    Key Definitions
                  </h4>
                  <div className="space-y-2">
                    {studyGuide.definitions.map((d, i) => (
                      <div key={i} className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs">
                        <span className="font-semibold text-[var(--text-primary)]">{d.term}: </span>
                        <span className="text-[var(--text-secondary)]">{d.definition}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {studyGuide.formulas && studyGuide.formulas.length > 0 && (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D0D0D0]">
                    Important Formulas
                  </h4>
                  <div className="space-y-2">
                    {studyGuide.formulas.map((f, i) => (
                      <div key={i} className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs space-y-1">
                        <p className="font-semibold text-[var(--text-primary)]">{f.name}</p>
                        <p className="font-mono text-[#FFFFFF]">{f.expression}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{f.usage}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {(studyGuide.takeaways?.length > 0 || studyGuide.examNotes?.length > 0) && (
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D0D0D0] mb-2">
                    Main Takeaways
                  </h4>
                  <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                    {(studyGuide.takeaways || []).map((t, i) => (
                      <li key={i}>• {t}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D0D0D0] mb-2">
                    Exam Preparation Notes
                  </h4>
                  <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                    {(studyGuide.examNotes || []).map((t, i) => (
                      <li key={i}>• {t}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        )
      ) : summaries.length === 0 ? (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] py-14 text-center space-y-2">
          <FileText className="w-8 h-8 text-[#D0D0D0] mx-auto" />
          <p className="text-sm font-medium text-[var(--text-primary)]">No summaries yet</p>
          <p className="text-xs text-[var(--text-muted)]">
            Choose Short, Detailed, Chapter, Topic-Wise, Bullet-Point, or Simple Language above.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {summaries.map((sum, idx) => (
            <div
              key={idx}
              className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <p className="text-[10px] font-mono uppercase text-[#D0D0D0]">{sum.style} summary</p>
                  <h4 className="font-semibold text-sm text-[var(--text-primary)]">{sum.title}</h4>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void exportNotebookContentToPdf(
                        sum.title,
                        `SCARVEX AI NOTEBOOKS · ${sum.style} Summary`,
                        sum.markdown,
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3 text-[#D0D0D0]" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportNotebookContentToDocx(
                        sum.title,
                        `SCARVEX AI NOTEBOOKS · ${sum.style} Summary`,
                        sum.markdown,
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3 text-[#D0D0D0]" />
                    DOCX
                  </button>
                </div>
              </div>
              <div className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                {sum.markdown}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ==================== ADAPTIVE FLASHCARDS & FORGETTING CURVE PANEL ====================
interface FlashcardsPanelProps {
  notebookTitle: string;
  sources: NotebookSource[];
  cards: NotebookFlashcardItem[];
  flashcardLayout?: 'classic' | 'compact' | 'exam';
  outputLanguage?: string;
  onSaveCards: (next: NotebookFlashcardItem[]) => Promise<void>;
  onSyncToMainDecks: (title: string, cards: NotebookFlashcardItem[]) => Promise<void>;
  onAwardXp: () => void;
}

export function NotebookFlashcardsPanel({
  notebookTitle,
  sources,
  cards,
  flashcardLayout = 'classic',
  outputLanguage = 'English',
  onSaveCards,
  onSyncToMainDecks,
  onAwardXp,
}: FlashcardsPanelProps) {
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState('Mixed');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [filter, setFilter] = useState<'all' | 'due' | 'new' | 'revision' | 'learned'>('all');
  const [diffFilter, setDiffFilter] = useState<'All' | 'Easy' | 'Medium' | 'Hard'>('All');
  const [sessionReviewed, setSessionReviewed] = useState(0);
  const [syncedBanner, setSyncedBanner] = useState<string | null>(null);

  const selectedSources = useMemo(
    () => sources.filter((s) => s.selected && s.status === 'ready'),
    [sources],
  );

  const nowMs = Date.now();
  const dueCards = useMemo(() => cards.filter((c) => c.nextDueAt <= nowMs || c.status === 'revision'), [cards, nowMs]);

  const retentionPercent = useMemo(() => {
    if (cards.length === 0) return 0;
    const score = cards.reduce((acc, c) => {
      if (c.status === 'learned') {
        const overdueDays = Math.max(0, (nowMs - c.nextDueAt) / 86_400_000);
        const decay = Math.exp(-overdueDays / Math.max(2, c.intervalDays * 1.5));
        return acc + Math.round(decay * 100);
      }
      if (c.status === 'revision') return acc + 35;
      return acc + 15;
    }, 0);
    return Math.round(score / cards.length);
  }, [cards, nowMs]);

  const filtered = useMemo(() => {
    return cards
      .filter((c) => {
        if (filter === 'due') return c.nextDueAt <= nowMs || c.status === 'revision';
        if (filter !== 'all') return c.status === filter;
        return true;
      })
      .filter((c) => diffFilter === 'All' || c.difficulty === diffFilter);
  }, [cards, filter, diffFilter, nowMs]);

  const activeCard = filtered[Math.min(idx, Math.max(0, filtered.length - 1))] || null;
  const learnedCount = cards.filter((c) => c.status === 'learned').length;
  const revisionCount = cards.filter((c) => c.status === 'revision').length;
  const dailyMissionTarget = 15;

  const handleGenerate = async () => {
    if (selectedSources.length === 0 || loading) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/notebooks/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'flashcards',
          notebookTitle,
          language: outputLanguage,
          options: { count, difficulty },
          chunks: selectedSources.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !Array.isArray(json?.data?.cards)) {
        throw new Error(json?.error || 'Flashcard generation failed.');
      }
      const nextCards: NotebookFlashcardItem[] = json.data.cards.map(
        (c: Record<string, unknown>, i: number) => ({
          id: makeNotebookId(`fc${i}`),
          question: String(c?.question || ''),
          answer: String(c?.answer || ''),
          hint: String(c?.hint || ''),
          difficulty: (c?.difficulty === 'Easy' || c?.difficulty === 'Hard'
            ? c.difficulty
            : 'Medium') as NotebookFlashcardItem['difficulty'],
          category: String(c?.category || 'General'),
          sourceRef: typeof c?.sourceRef === 'string' ? c.sourceRef : '',
          status: 'new',
          intervalDays: 1,
          nextDueAt: Date.now(),
          reviewCount: 0,
          lapses: 0,
        }),
      );
      await onSaveCards([...nextCards, ...cards]);
      setIdx(0);
      setFlipped(false);
      onAwardXp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate flashcards.');
    } finally {
      setLoading(false);
    }
  };

  const markCard = (cardId: string, status: 'learned' | 'revision') => {
    const next = cards.map((c) => {
      if (c.id !== cardId) return c;
      const interval = status === 'learned' ? Math.min(45, Math.max(2, Math.round(c.intervalDays * 2.2))) : 1;
      return {
        ...c,
        status,
        intervalDays: interval,
        nextDueAt: Date.now() + interval * 86_400_000,
        reviewCount: (c.reviewCount || 0) + 1,
        lapses: status === 'revision' ? (c.lapses || 0) + 1 : c.lapses || 0,
      };
    });
    void onSaveCards(next);
    setSessionReviewed((r) => r + 1);
    setFlipped(false);
    setIdx((cur) => (cur + 1 < filtered.length ? cur + 1 : 0));
  };

  const exportCsv = () => {
    const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = [
      'Question,Answer,Hint,Difficulty,Category,Status,IntervalDays',
      ...cards.map((c) =>
        [c.question, c.answer, c.hint, c.difficulty, c.category, c.status, String(c.intervalDays)]
          .map(esc)
          .join(','),
      ),
    ].join('\n');
    const blob = new Blob([rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${notebookTitle.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}-flashcards.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Adaptive Flashcards &amp; Spaced Repetition ({cards.length})
            </h3>
            <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
              {learnedCount} learned · {dueCards.length} due now · {revisionCount} weak/revision
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            >
              {[6, 10, 15, 20].map((n) => (
                <option key={n} value={n}>
                  {n} Cards
                </option>
              ))}
            </select>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            >
              {['Easy', 'Medium', 'Hard', 'Mixed'].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={loading || selectedSources.length === 0}
              onClick={() => void handleGenerate()}
              className="min-h-[36px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Generate Cards
            </button>
            {cards.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    await onSyncToMainDecks(notebookTitle, cards);
                    setSyncedBanner('Synced deck to SCARVEX Flashcards!');
                    setTimeout(() => setSyncedBanner(null), 2500);
                  }}
                  className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <Layers className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  Save to Decks
                </button>
                <button
                  type="button"
                  onClick={exportCsv}
                  className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void exportNotebookContentToPdf(
                      `${notebookTitle} Flashcards`,
                      'SCARVEX AI NOTEBOOKS · Flashcard Study Sheet',
                      cards
                        .map(
                          (c, i) =>
                            `### Card ${i + 1} (${c.category} · ${c.difficulty})\n**Q:** ${c.question}\n**A:** ${c.answer}`,
                        )
                        .join('\n\n'),
                    )
                  }
                  className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  PDF
                </button>
              </>
            )}
          </div>
        </div>

        {/* Forgetting Curve Retention + Daily Study Mission */}
        {cards.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-hairline)]">
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-[var(--text-muted)]">Forgetting-Curve Retention</span>
                <span className="text-[#D0D0D0] tabular-nums">{retentionPercent}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                <div className="h-full bg-[#FFFFFF]" style={{ width: `${retentionPercent}%` }} />
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-[var(--text-muted)] inline-flex items-center gap-1">
                  <Target className="w-3 h-3 text-[#D0D0D0]" />
                  Daily Recall Mission
                </span>
                <span className="text-[#D0D0D0] tabular-nums">
                  {Math.min(sessionReviewed, dailyMissionTarget)} / {dailyMissionTarget} reviews
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                <div
                  className="h-full bg-[#FFFFFF]"
                  style={{ width: `${Math.min(100, (sessionReviewed / dailyMissionTarget) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {syncedBanner && (
        <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF]">
          {syncedBanner}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
          {error}
        </div>
      )}

      {cards.length === 0 ? (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] py-14 text-center space-y-2">
          <Layers className="w-8 h-8 text-[#D0D0D0] mx-auto" />
          <p className="text-sm font-medium text-[var(--text-primary)]">No notebook flashcards yet</p>
          <p className="text-xs text-[var(--text-muted)]">
            Generate adaptive spaced-repetition Q&amp;A cards directly from your selected sources.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['all', 'due', 'new', 'revision', 'learned'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setFilter(f);
                    setIdx(0);
                    setFlipped(false);
                  }}
                  className={`min-h-[32px] px-3 rounded-xl text-xs capitalize border ${
                    filter === f
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                  }`}
                >
                  {f === 'due' ? `Due Now (${dueCards.length})` : f}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              {(['All', 'Easy', 'Medium', 'Hard'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setDiffFilter(d);
                    setIdx(0);
                    setFlipped(false);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] border ${
                    diffFilter === d
                      ? 'bg-[#222222] border-[#808080] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          {activeCard ? (
            <div className="max-w-2xl mx-auto space-y-3">
              <div className="perspective-1200">
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className={`w-full relative preserve-3d transition-transform duration-500 text-left cursor-pointer ${
                    flashcardLayout === 'compact' ? 'min-h-[190px]' : 'min-h-[245px]'
                  }`}
                  style={{ transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }}
                >
                  <div className="absolute inset-0 backface-hidden rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-6 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                      <span>
                        {activeCard.category} · {activeCard.difficulty} · Next {activeCard.intervalDays}d
                      </span>
                      <span>
                        Card {Math.min(idx + 1, filtered.length)} / {filtered.length}
                      </span>
                    </div>
                    <p className="font-display text-lg sm:text-xl font-semibold text-[var(--text-primary)] text-center my-4">
                      {activeCard.question}
                    </p>
                    <p className="text-center text-[11px] text-[#D0D0D0]">
                      {flashcardLayout !== 'exam' && activeCard.hint ? `Hint: ${activeCard.hint} · ` : ''}
                      Tap card to reveal answer
                    </p>
                  </div>

                  <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-2xl bg-[#303030] border border-[#808080] p-6 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#FFFFFF]">
                      <span>ANSWER</span>
                      <span>{activeCard.sourceRef || notebookTitle}</span>
                    </div>
                    <p className="text-sm sm:text-base text-white text-center leading-relaxed my-4">
                      {activeCard.answer}
                    </p>
                    <p className="text-center text-[11px] text-[#FFFFFF]">
                      Rate recall below to schedule next forgetting-curve interval
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setFlipped(false);
                    setIdx((c) => (c > 0 ? c - 1 : filtered.length - 1));
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  Previous
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => markCard(activeCard.id, 'revision')}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#181818] border border-[#292929] text-[#FFFFFF] text-xs font-medium"
                  >
                    Needs Revision (1d)
                  </button>
                  <button
                    type="button"
                    onClick={() => markCard(activeCard.id, 'learned')}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Mastered ({Math.min(45, Math.max(2, Math.round(activeCard.intervalDays * 2.2)))}d)
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFlipped(false);
                    setIdx((c) => (c + 1 < filtered.length ? c + 1 : 0));
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  Next
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)] text-center py-6">
              No flashcards in this filter bucket.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ==================== QUIZZES, MOCK EXAMS, QUESTION BANK & EXAM READINESS ====================
interface QuizzesPanelProps {
  notebookTitle: string;
  sources: NotebookSource[];
  history: NotebookQuizAttempt[];
  flashcards?: NotebookFlashcardItem[];
  outputLanguage?: string;
  onSaveAttempt: (attempt: NotebookQuizAttempt) => Promise<void>;
  onAwardXp: () => void;
}

export function NotebookQuizzesPanel({
  notebookTitle,
  sources,
  history,
  flashcards = [],
  outputLanguage = 'English',
  onSaveAttempt,
  onAwardXp,
}: QuizzesPanelProps) {
  const [quizMode, setQuizMode] = useState<'quiz' | 'mock_exam' | 'question_bank' | 'previous_paper'>('quiz');
  const [count, setCount] = useState(8);
  const [difficulty, setDifficulty] = useState('Medium');
  const [timerMin, setTimerMin] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeQuiz, setActiveQuiz] = useState<NotebookQuizAttempt | null>(history[0] ?? null);
  const [answers, setAnswers] = useState<Record<string, string | number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const selectedSources = useMemo(
    () => sources.filter((s) => s.selected && s.status === 'ready'),
    [sources],
  );

  // Honest Exam Readiness Estimator derived from completed quiz scores + flashcard mastery
  const readiness = useMemo(() => {
    const scored = history.filter((h) => typeof h.scorePercent === 'number');
    const avgQuiz =
      scored.length > 0
        ? Math.round(scored.reduce((s, h) => s + (h.scorePercent || 0), 0) / scored.length)
        : null;
    const fcMastery =
      flashcards.length > 0
        ? Math.round((flashcards.filter((c) => c.status === 'learned').length / flashcards.length) * 100)
        : null;
    const overall =
      avgQuiz !== null && fcMastery !== null
        ? Math.round(avgQuiz * 0.65 + fcMastery * 0.35)
        : avgQuiz ?? fcMastery ?? 0;

    const weakCounts = new Map<string, number>();
    scored.forEach((h) => {
      (h.weakTopics || []).forEach((t) => weakCounts.set(t, (weakCounts.get(t) || 0) + 1));
    });
    const recurringWeak = Array.from(weakCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([topic]) => topic);

    return { avgQuiz, fcMastery, overall, scoredCount: scored.length, recurringWeak };
  }, [history, flashcards]);

  useEffect(() => {
    if (!activeQuiz || submitted || secondsLeft <= 0) return;
    const t = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(t);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [activeQuiz, submitted, secondsLeft]);

  const handleGenerate = async () => {
    if (selectedSources.length === 0 || loading) return;
    setLoading(true);
    setError(null);
    const effectiveTimer = quizMode === 'mock_exam' ? Math.max(10, timerMin || 15) : timerMin;
    try {
      const resp = await fetch('/api/notebooks/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'quiz',
          notebookTitle,
          language: outputLanguage,
          options: {
            count: quizMode === 'question_bank' ? Math.max(12, count) : count,
            difficulty: quizMode === 'mock_exam' ? 'Hard' : difficulty,
            mode: quizMode,
          },
          chunks: selectedSources.flatMap((s) => s.chunks || []),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !Array.isArray(json?.data?.questions)) {
        throw new Error(json?.error || 'Quiz generation failed.');
      }
      const modeTitleMap: Record<typeof quizMode, string> = {
        quiz: 'Practice Quiz',
        mock_exam: 'Timed Mock Exam',
        question_bank: 'Question Bank',
        previous_paper: 'Previous-Paper Style Test',
      };
      const attempt: NotebookQuizAttempt = {
        id: makeNotebookId('qz'),
        title: String(json.data.title || `${notebookTitle} · ${modeTitleMap[quizMode]}`),
        difficulty: quizMode === 'mock_exam' ? 'Hard' : difficulty,
        mode: quizMode,
        timedSec: effectiveTimer > 0 ? effectiveTimer * 60 : undefined,
        questions: json.data.questions,
      };
      setActiveQuiz(attempt);
      setAnswers({});
      setSubmitted(false);
      setSecondsLeft(effectiveTimer > 0 ? effectiveTimer * 60 : 0);
      await onSaveAttempt(attempt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate quiz.');
    } finally {
      setLoading(false);
    }
  };

  const evaluateQuestion = (q: NotebookQuizAttempt['questions'][number]): boolean => {
    const ans = answers[q.id];
    if (q.type === 'mcq' || q.type === 'true_false') {
      if (typeof ans === 'number' && typeof q.correctIndex === 'number') {
        return ans === q.correctIndex;
      }
      return String(ans || '').trim().toLowerCase() === String(q.expectedAnswer || '').trim().toLowerCase();
    }
    const given = String(ans || '').trim().toLowerCase();
    const expected = String(q.expectedAnswer || '').trim().toLowerCase();
    if (!given) return false;
    const expectedWords = expected.split(/\s+/).filter((w) => w.length > 3);
    if (expectedWords.length === 0) return given.includes(expected);
    const hits = expectedWords.filter((w) => given.includes(w)).length;
    return hits / expectedWords.length >= 0.45;
  };

  const handleSubmit = async () => {
    if (!activeQuiz) return;
    let correct = 0;
    const weakSet = new Set<string>();
    const mistakes: NonNullable<NotebookQuizAttempt['mistakes']> = [];
    activeQuiz.questions.forEach((q) => {
      if (evaluateQuestion(q)) {
        correct += 1;
      } else {
        if (q.topic) weakSet.add(q.topic);
        const rawAns = answers[q.id];
        const userAnswer =
          typeof rawAns === 'number' && q.options?.[rawAns] ? q.options[rawAns] : String(rawAns ?? '(Unanswered)');
        mistakes.push({
          prompt: q.prompt,
          topic: q.topic || 'General',
          userAnswer,
          expectedAnswer: q.expectedAnswer,
        });
      }
    });
    const scorePercent = Math.round((correct / Math.max(1, activeQuiz.questions.length)) * 100);
    const completed: NotebookQuizAttempt = {
      ...activeQuiz,
      scorePercent,
      weakTopics: Array.from(weakSet),
      mistakes,
      completedAtMs: Date.now(),
    };
    setActiveQuiz(completed);
    setSubmitted(true);
    await onSaveAttempt(completed);
    onAwardXp();
  };

  const buildQuizMarkdown = (qz: NotebookQuizAttempt) =>
    qz.questions
      .map(
        (q, i) =>
          `### Q${i + 1} (${q.type.toUpperCase()} · ${q.topic})\n${q.prompt}\n${(q.options || []).map((o, oi) => `- ${String.fromCharCode(65 + oi)}. ${o}`).join('\n')}\n**Answer:** ${q.expectedAnswer}\n**Explanation:** ${q.explanation}`,
      )
      .join('\n\n');

  return (
    <div className="space-y-4">
      {/* Exam Readiness Estimator Strip */}
      {(readiness.scoredCount > 0 || flashcards.length > 0) && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="space-y-1">
            <p className="text-[10px] font-mono uppercase text-[#D0D0D0]">Exam Readiness Estimator</p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {readiness.overall}%
            </p>
            <div className="h-1.5 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
              <div className="h-full bg-[#FFFFFF]" style={{ width: `${readiness.overall}%` }} />
            </div>
          </div>
          <div className="text-xs text-[var(--text-secondary)] space-y-1">
            <p className="font-semibold text-[var(--text-primary)]">Performance Breakdown</p>
            <p className="font-mono text-[11px]">
              Avg Quiz Score: {readiness.avgQuiz !== null ? `${readiness.avgQuiz}%` : 'No quizzes yet'} ({readiness.scoredCount} tests)
            </p>
            <p className="font-mono text-[11px]">
              Flashcard Mastery: {readiness.fcMastery !== null ? `${readiness.fcMastery}%` : 'No cards yet'}
            </p>
          </div>
          <div className="text-xs space-y-1">
            <p className="font-semibold text-[var(--text-primary)]">Priority Weak Topics</p>
            {readiness.recurringWeak.length > 0 ? (
              <p className="text-[#FFFFFF] text-[11px]">{readiness.recurringWeak.join(' · ')}</p>
            ) : (
              <p className="text-[11px] text-[var(--text-muted)]">Complete a test to diagnose weak topics.</p>
            )}
          </div>
        </div>
      )}

      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <GraduationCap className="w-4 h-4 text-[#D0D0D0]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Exam Prep, Mock Tests &amp; Question Bank
          </h3>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={quizMode}
            onChange={(e) => setQuizMode(e.target.value as typeof quizMode)}
            aria-label="Exam mode"
            className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
          >
            <option value="quiz">Standard Quiz</option>
            <option value="mock_exam">Timed Mock Exam</option>
            <option value="question_bank">Question Bank (12+)</option>
            <option value="previous_paper">Previous-Paper Analysis</option>
          </select>
          <select
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
          >
            {[5, 8, 12, 15].map((n) => (
              <option key={n} value={n}>
                {n} Qs
              </option>
            ))}
          </select>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
          >
            {['Easy', 'Medium', 'Hard'].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            value={timerMin}
            onChange={(e) => setTimerMin(Number(e.target.value))}
            className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
          >
            <option value={0}>Untimed</option>
            <option value={5}>5 min</option>
            <option value={10}>10 min</option>
            <option value={20}>20 min</option>
            <option value={30}>30 min</option>
          </select>
          <button
            type="button"
            disabled={loading || selectedSources.length === 0}
            onClick={() => void handleGenerate()}
            className="min-h-[36px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Generate
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
          {error}
        </div>
      )}

      {!activeQuiz ? (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] py-14 text-center space-y-2">
          <GraduationCap className="w-8 h-8 text-[#D0D0D0] mx-auto" />
          <p className="text-sm font-medium text-[var(--text-primary)]">No test or question bank yet</p>
          <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
            Generate Standard Quizzes, Timed Mock Exams, full Question Banks, or Previous-Paper drills with mistake analysis and exam readiness scoring.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h4 className="font-semibold text-sm text-[var(--text-primary)]">{activeQuiz.title}</h4>
              <p className="text-[11px] text-[var(--text-muted)] font-mono">
                {(activeQuiz.mode || 'quiz').replace('_', ' ')} · {activeQuiz.difficulty} · {activeQuiz.questions.length} questions
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {secondsLeft > 0 && !submitted && (
                <span className="px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] font-mono text-xs text-[#FFFFFF] inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
                </span>
              )}
              {submitted && (
                <button
                  type="button"
                  onClick={() => {
                    setAnswers({});
                    setSubmitted(false);
                    setSecondsLeft(activeQuiz.timedSec || 0);
                  }}
                  className="min-h-[34px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retake
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  void exportNotebookContentToPdf(
                    activeQuiz.title,
                    'SCARVEX AI NOTEBOOKS · Quiz & Answer Key',
                    buildQuizMarkdown(activeQuiz),
                  )
                }
                className="min-h-[34px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  exportNotebookContentToDocx(
                    activeQuiz.title,
                    'SCARVEX AI NOTEBOOKS · Quiz & Answer Key',
                    buildQuizMarkdown(activeQuiz),
                  )
                }
                className="min-h-[34px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                DOCX
              </button>
            </div>
          </div>

          {submitted && typeof activeQuiz.scorePercent === 'number' && (
            <div className="rounded-2xl bg-[#181818] border border-[#292929] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-display text-lg font-semibold text-white">
                  Score: {activeQuiz.scorePercent}%
                </p>
                <span className="text-xs text-[#FFFFFF] font-mono">
                  {activeQuiz.scorePercent >= 80
                    ? 'Exam Ready'
                    : activeQuiz.scorePercent >= 50
                      ? 'Building Mastery'
                      : 'Needs Focused Revision'}
                </span>
              </div>
              {activeQuiz.weakTopics && activeQuiz.weakTopics.length > 0 && (
                <p className="text-xs text-[#FFFFFF]">
                  Weak topics to revise: <strong>{activeQuiz.weakTopics.join(', ')}</strong>
                </p>
              )}
              {activeQuiz.mistakes && activeQuiz.mistakes.length > 0 && (
                <div className="pt-2 border-t border-[#292929] space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#FFFFFF] inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Mistake Analysis ({activeQuiz.mistakes.length} missed)
                  </p>
                  {activeQuiz.mistakes.slice(0, 4).map((m, mi) => (
                    <div key={mi} className="p-2 rounded-lg bg-black/30 text-[11px] space-y-0.5">
                      <p className="text-white font-medium">
                        [{m.topic}] {m.prompt}
                      </p>
                      <p className="text-[#FFFFFF]">Your answer: {m.userAnswer}</p>
                      <p className="text-[#FFFFFF]">Expected: {m.expectedAnswer}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            {activeQuiz.questions.map((q, idx) => {
              const isCorrect = submitted ? evaluateQuestion(q) : null;
              return (
                <div
                  key={q.id || idx}
                  className={`rounded-2xl bg-[var(--bg-surface)] border p-4 space-y-2.5 ${
                    submitted
                      ? isCorrect
                        ? 'border-[#808080]'
                        : 'border-[#808080]'
                      : 'border-[var(--border-hairline)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                    <span>
                      Q{idx + 1} · {q.type.replace('_', ' ').toUpperCase()}
                    </span>
                    <span className="text-[#D0D0D0]">{q.topic}</span>
                  </div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">{q.prompt}</p>

                  {q.type === 'mcq' || q.type === 'true_false' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(q.options && q.options.length > 0 ? q.options : ['True', 'False']).map((opt, oi) => {
                        const chosen = answers[q.id] === oi;
                        return (
                          <button
                            key={oi}
                            type="button"
                            disabled={submitted}
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                            className={`p-2.5 rounded-xl border text-left text-xs transition-colors ${
                              chosen
                                ? 'bg-[#222222] border-[#808080] text-[var(--text-primary)]'
                                : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                            }`}
                          >
                            <span className="font-mono text-[#D0D0D0] mr-1.5">
                              {String.fromCharCode(65 + oi)}.
                            </span>
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <textarea
                      disabled={submitted}
                      rows={q.type === 'long_answer' ? 3 : 2}
                      value={String(answers[q.id] ?? '')}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="Type your answer..."
                      className="w-full p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                    />
                  )}

                  {submitted && (
                    <div className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs space-y-1">
                      <p className={isCorrect ? 'text-[#D0D0D0] font-medium' : 'text-[#FFFFFF] font-medium'}>
                        Expected Answer: {q.expectedAnswer}
                      </p>
                      <p className="text-[var(--text-secondary)]">{q.explanation}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {!submitted && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleSubmit()}
                className="min-h-[42px] px-6 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold"
              >
                Submit &amp; Auto-Grade
              </button>
            </div>
          )}

          {history.length > 1 && (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-2">
              <p className="text-xs font-semibold text-[var(--text-muted)]">Test &amp; Exam History</p>
              <div className="flex flex-wrap gap-2">
                {history.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setActiveQuiz(h);
                      setAnswers({});
                      setSubmitted(typeof h.scorePercent === 'number');
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs ${
                      activeQuiz.id === h.id
                        ? 'bg-[#222222] border-[#808080] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {h.title} {typeof h.scorePercent === 'number' ? `(${h.scorePercent}%)` : ''}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
