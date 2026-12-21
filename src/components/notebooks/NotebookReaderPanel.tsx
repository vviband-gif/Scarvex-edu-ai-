import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Columns2,
  Download,
  FileText,
  Highlighter,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { exportNotebookContentToPdf, makeNotebookId } from '../../lib/notebookStore';
import type {
  NotebookSource,
  ReaderHighlightItem,
  ReaderStatePayload,
} from '../../types/notebooks';

interface NotebookReaderPanelProps {
  sources: NotebookSource[];
  initialSourceId?: string | null;
  highlightedCitation?: { sourceId: string; page: number; excerpt: string } | null;
  readerState: ReaderStatePayload;
  onSaveReaderState: (next: ReaderStatePayload) => Promise<void>;
  onExtractToNote: (title: string, content: string, sourceRef: string) => Promise<void>;
  onAwardXp: () => void;
}

const HIGHLIGHT_STYLES: Record<ReaderHighlightItem['color'], string> = {
  amber: 'bg-[#181818] border-[#292929] text-[#FFFFFF]',
  violet: 'bg-[#181818] border-[#292929] text-[#FFFFFF]',
  emerald: 'bg-[#181818] border-[#292929] text-[#FFFFFF]',
  sky: 'bg-[#181818] border-[#292929] text-[#FFFFFF]',
};

export function NotebookReaderPanel({
  sources,
  initialSourceId,
  highlightedCitation,
  readerState,
  onSaveReaderState,
  onExtractToNote,
  onAwardXp,
}: NotebookReaderPanelProps) {
  const readySources = useMemo(() => sources.filter((s) => s.status === 'ready'), [sources]);
  const [activeSourceId, setActiveSourceId] = useState<string>(
    highlightedCitation?.sourceId || initialSourceId || readySources[0]?.id || '',
  );
  const [compareMode, setCompareMode] = useState(false);
  const [compareSourceId, setCompareSourceId] = useState<string>(readySources[1]?.id || readySources[0]?.id || '');
  const [activePage, setActivePage] = useState<number>(highlightedCitation?.page || 1);
  const [comparePage, setComparePage] = useState<number>(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPassage, setSelectedPassage] = useState(highlightedCitation?.excerpt || '');
  const [annotationComment, setAnnotationComment] = useState('');
  const [annotationColor, setAnnotationColor] = useState<ReaderHighlightItem['color']>('amber');

  // Side-by-side AI Chat beside Document
  const [chatQuestion, setChatQuestion] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatLog, setChatLog] = useState<Array<{ q: string; a: string; page: number }>>([]);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeSource = useMemo(
    () => readySources.find((s) => s.id === activeSourceId) || readySources[0] || null,
    [readySources, activeSourceId],
  );
  const compareSource = useMemo(
    () => readySources.find((s) => s.id === compareSourceId) || readySources[0] || null,
    [readySources, compareSourceId],
  );

  // Group chunks by page
  const pages = useMemo(() => {
    if (!activeSource) return [];
    const map = new Map<number, string[]>();
    for (const ch of activeSource.chunks || []) {
      const p = Math.max(1, Number(ch.page) || 1);
      const list = map.get(p) ?? [];
      list.push(ch.text);
      map.set(p, list);
    }
    if (map.size === 0 && activeSource.extractedText) {
      map.set(1, [activeSource.extractedText]);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([page, texts]) => ({ page, text: texts.join('\n\n') }));
  }, [activeSource]);

  const comparePages = useMemo(() => {
    if (!compareSource) return [];
    const map = new Map<number, string[]>();
    for (const ch of compareSource.chunks || []) {
      const p = Math.max(1, Number(ch.page) || 1);
      const list = map.get(p) ?? [];
      list.push(ch.text);
      map.set(p, list);
    }
    if (map.size === 0 && compareSource.extractedText) map.set(1, [compareSource.extractedText]);
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([page, texts]) => ({ page, text: texts.join('\n\n') }));
  }, [compareSource]);

  const currentPageObj = pages.find((p) => p.page === activePage) || pages[0] || null;
  const currentCompareObj = comparePages.find((p) => p.page === comparePage) || comparePages[0] || null;

  const matchingPages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return pages;
    return pages.filter((p) => p.text.toLowerCase().includes(q));
  }, [pages, searchTerm]);

  const sourceHighlights = useMemo(
    () => (readerState.highlights || []).filter((h) => h.sourceId === activeSource?.id),
    [readerState.highlights, activeSource?.id],
  );
  const sourceBookmarks = useMemo(
    () => (readerState.bookmarks || []).filter((b) => b.sourceId === activeSource?.id),
    [readerState.bookmarks, activeSource?.id],
  );

  const pageSummaryKey = activeSource ? `${activeSource.id}_p${currentPageObj?.page || 1}` : '';
  const currentPageSummary = readerState.pageSummaries?.[pageSummaryKey] || '';

  const readingProgressPct = useMemo(() => {
    if (!pages.length || !currentPageObj) return 0;
    const idx = pages.findIndex((p) => p.page === currentPageObj.page);
    return Math.round(((idx + 1) / pages.length) * 100);
  }, [pages, currentPageObj]);

  const selectPage = (pageNum: number) => {
    setActivePage(pageNum);
    if (activeSource) {
      void onSaveReaderState({
        ...readerState,
        lastReadPageBySource: {
          ...(readerState.lastReadPageBySource || {}),
          [activeSource.id]: pageNum,
        },
      });
    }
  };

  const handleCaptureSelection = () => {
    const sel = window.getSelection()?.toString().trim() || '';
    if (sel.length > 6) {
      setSelectedPassage(sel.slice(0, 1200));
    }
  };

  const addHighlight = async () => {
    if (!activeSource || !currentPageObj) return;
    const quote = (selectedPassage || currentPageObj.text.slice(0, 180)).trim();
    if (!quote) return;
    const item: ReaderHighlightItem = {
      id: makeNotebookId('hl'),
      sourceId: activeSource.id,
      page: currentPageObj.page,
      quote: quote.slice(0, 500),
      comment: annotationComment.trim().slice(0, 400),
      color: annotationColor,
      createdAtMs: Date.now(),
    };
    await onSaveReaderState({
      ...readerState,
      highlights: [item, ...(readerState.highlights || [])].slice(0, 120),
    });
    setAnnotationComment('');
  };

  const toggleBookmark = async () => {
    if (!activeSource || !currentPageObj) return;
    const exists = sourceBookmarks.find((b) => b.page === currentPageObj.page);
    const next = exists
      ? (readerState.bookmarks || []).filter((b) => b.id !== exists.id)
      : [
          {
            id: makeNotebookId('bm'),
            sourceId: activeSource.id,
            page: currentPageObj.page,
            label: `${activeSource.title} · Page ${currentPageObj.page}`,
            createdAtMs: Date.now(),
          },
          ...(readerState.bookmarks || []),
        ].slice(0, 80);
    await onSaveReaderState({ ...readerState, bookmarks: next });
  };

  const askSideAi = async (overrideQ?: string) => {
    const q = (overrideQ ?? chatQuestion).trim();
    if (!q || !activeSource || !currentPageObj || chatBusy) return;
    setError(null);
    if (!overrideQ) setChatQuestion('');
    setChatBusy(true);
    try {
      const resp = await fetch('/api/notebooks/chat-advanced', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          selectedExcerpt: selectedPassage || currentPageObj.text.slice(0, 1500),
          persona: 'teacher',
          allowGeneralKnowledge: false,
          chunks: (activeSource.chunks || []).filter((c) => c.page === currentPageObj.page).length > 0
            ? (activeSource.chunks || []).filter((c) => c.page === currentPageObj.page)
            : activeSource.chunks || [],
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error || 'Could not answer page question.');
      setChatLog((prev) => [{ q, a: String(json.answer || ''), page: currentPageObj.page }, ...prev]);
      onAwardXp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Side AI chat failed.');
    } finally {
      setChatBusy(false);
    }
  };

  const summarizePage = async () => {
    if (!activeSource || !currentPageObj || summaryBusy) return;
    setSummaryBusy(true);
    setError(null);
    try {
      const resp = await fetch('/api/notebooks/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'summary',
          notebookTitle: `${activeSource.title} Page ${currentPageObj.page}`,
          options: { style: 'short' },
          chunks: [
            {
              id: `${activeSource.id}_p${currentPageObj.page}`,
              sourceId: activeSource.id,
              sourceName: activeSource.title,
              page: currentPageObj.page,
              text: currentPageObj.text.slice(0, 3000),
            },
          ],
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error || 'Page summary failed.');
      const md = String(json.data?.markdown || '');
      await onSaveReaderState({
        ...readerState,
        pageSummaries: { ...(readerState.pageSummaries || {}), [pageSummaryKey]: md },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Page summary failed.');
    } finally {
      setSummaryBusy(false);
    }
  };

  const downloadAnnotatedPdf = async () => {
    if (!activeSource) return;
    const body = [
      `# Annotated Document: ${activeSource.title}`,
      `Total Pages: ${pages.length} | Highlights: ${sourceHighlights.length} | Bookmarks: ${sourceBookmarks.length}`,
      '',
      '## Highlights & Comments',
      ...sourceHighlights.map(
        (h) => `- [Page ${h.page}] "${h.quote}"${h.comment ? `\n  Comment: ${h.comment}` : ''}`,
      ),
      '',
      '## Document Pages',
      ...pages.map((p) => `### Page ${p.page}\n${p.text}`),
    ].join('\n');
    await exportNotebookContentToPdf(`${activeSource.title} (Annotated)`, 'SCARVEX AI Notebooks Reader Export', body);
  };

  if (readySources.length === 0) {
    return (
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] py-16 text-center space-y-2">
        <BookOpen className="w-8 h-8 text-[#D0D0D0] mx-auto" />
        <p className="text-sm font-semibold text-[var(--text-primary)]">No processed documents to read yet</p>
        <p className="text-xs text-[var(--text-muted)]">
          Upload a PDF, DOCX, PPTX, image, or text source in the Sources tab to launch the Split-Screen Reader.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Reader Control Bar */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={activeSource?.id || ''}
            onChange={(e) => {
              setActiveSourceId(e.target.value);
              const savedPage = readerState.lastReadPageBySource?.[e.target.value] || 1;
              setActivePage(savedPage);
            }}
            aria-label="Select document to read"
            className="min-h-[34px] max-w-[240px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
          >
            {readySources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Full-text search..."
              className="min-h-[34px] pl-8 pr-2.5 w-40 sm:w-52 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            />
          </div>

          <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            Progress: {readingProgressPct}% · p.{currentPageObj?.page || 1}/{pages.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => void toggleBookmark()}
            className={`min-h-[34px] px-2.5 rounded-xl border text-xs inline-flex items-center gap-1.5 ${
              sourceBookmarks.some((b) => b.page === currentPageObj?.page)
                ? 'bg-[#222222] border-[#808080] text-[#FFFFFF]'
                : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            Bookmark
          </button>
          <button
            type="button"
            disabled={summaryBusy}
            onClick={() => void summarizePage()}
            className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5"
          >
            {summaryBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" /> : <Sparkles className="w-3.5 h-3.5 text-[#D0D0D0]" />}
            Page Summary
          </button>
          {readySources.length >= 2 && (
            <button
              type="button"
              onClick={() => setCompareMode((v) => !v)}
              className={`min-h-[34px] px-2.5 rounded-xl border text-xs inline-flex items-center gap-1.5 ${
                compareMode
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              Compare Docs
            </button>
          )}
          <button
            type="button"
            onClick={() => void downloadAnnotatedPdf()}
            className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs text-[var(--text-secondary)] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Annotated PDF
          </button>
        </div>
      </div>

      {/* Reading Progress Bar */}
      <div className="h-1 rounded-full bg-[var(--bg-surface)] overflow-hidden">
        <div
          className="h-full bg-[#FFFFFF] transition-all duration-200"
          style={{ width: `${readingProgressPct}%` }}
        />
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
          {error}
        </div>
      )}

      {/* Split-Screen Grid: Thumbnails | Document Canvas (+ optional 2nd doc) | Side AI Chat & Annotations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Page Thumbnails Sidebar */}
        <div className="lg:col-span-2 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-2.5 max-h-[640px] overflow-y-auto space-y-1.5">
          <p className="text-[11px] font-semibold text-[var(--text-muted)] px-1">
            Pages ({matchingPages.length})
          </p>
          {matchingPages.map((p) => {
            const isBookmarked = sourceBookmarks.some((b) => b.page === p.page);
            const hlCount = sourceHighlights.filter((h) => h.page === p.page).length;
            return (
              <button
                key={p.page}
                type="button"
                onClick={() => selectPage(p.page)}
                className={`w-full text-left p-2 rounded-xl border text-[11px] transition-colors space-y-0.5 ${
                  currentPageObj?.page === p.page
                    ? 'bg-[#222222] border-[#808080] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[#52525B]'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span>Page {p.page}</span>
                  <span>
                    {isBookmarked ? '★' : ''} {hlCount > 0 ? `(${hlCount})` : ''}
                  </span>
                </div>
                <p className="line-clamp-2 text-[10px] text-[var(--text-muted)]">{p.text.slice(0, 75)}</p>
              </button>
            );
          })}
        </div>

        {/* Main Document Reader Stage */}
        <div
          className={`${compareMode ? 'lg:col-span-6' : 'lg:col-span-6'} rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex flex-col max-h-[640px]`}
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-hairline)]">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                {activeSource?.title} — Page {currentPageObj?.page || 1}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Highlight any text with your cursor to ask AI, annotate, or extract into Notes.
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={!currentPageObj || currentPageObj.page <= 1}
                onClick={() => selectPage(Math.max(1, (currentPageObj?.page || 1) - 1))}
                className="px-2 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs disabled:opacity-35"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={!currentPageObj || currentPageObj.page >= pages.length}
                onClick={() => selectPage(Math.min(pages.length, (currentPageObj?.page || 1) + 1))}
                className="px-2 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs disabled:opacity-35"
              >
                Next
              </button>
            </div>
          </div>

          {currentPageSummary && (
            <div className="my-2.5 p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[var(--text-primary)] space-y-1">
              <p className="font-semibold text-[#FFFFFF] text-[11px]">Page {currentPageObj?.page} AI Summary</p>
              <p className="whitespace-pre-wrap leading-relaxed">{currentPageSummary}</p>
            </div>
          )}

          <div
            className={`flex-1 overflow-y-auto pt-3 ${compareMode ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : ''}`}
          >
            <div
              onMouseUp={handleCaptureSelection}
              className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap select-text"
            >
              {currentPageObj?.text || 'No text on this page.'}
            </div>

            {compareMode && compareSource && (
              <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] space-y-2">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-hairline)]">
                  <select
                    value={compareSource.id}
                    onChange={(e) => {
                      setCompareSourceId(e.target.value);
                      setComparePage(1);
                    }}
                    className="text-xs bg-transparent text-[#FFFFFF] font-semibold max-w-[160px]"
                  >
                    {readySources.map((s) => (
                      <option key={s.id} value={s.id} className="bg-[var(--bg-surface)]">
                        {s.title}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setComparePage((p) => Math.max(1, p - 1))}
                      className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)]"
                    >
                      ‹
                    </button>
                    <span className="font-mono">p.{currentCompareObj?.page || 1}</span>
                    <button
                      type="button"
                      onClick={() => setComparePage((p) => Math.min(comparePages.length || 1, p + 1))}
                      className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)]"
                    >
                      ›
                    </button>
                  </div>
                </div>
                <div className="text-xs text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                  {currentCompareObj?.text || 'No text available.'}
                </div>
              </div>
            )}
          </div>

          {/* Selection Action Bar */}
          <div className="pt-3 mt-2 border-t border-[var(--border-hairline)] space-y-2">
            <input
              value={selectedPassage}
              onChange={(e) => setSelectedPassage(e.target.value)}
              placeholder="Selected passage (highlight text above or paste excerpt)..."
              className="w-full min-h-[34px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            />
            <div className="flex items-center gap-1.5 flex-wrap">
              <input
                value={annotationComment}
                onChange={(e) => setAnnotationComment(e.target.value)}
                placeholder="Optional annotation comment..."
                className="flex-1 min-w-[140px] min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
              {(['amber', 'violet', 'emerald', 'sky'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAnnotationColor(c)}
                  aria-label={`Highlight ${c}`}
                  className={`w-5 h-5 rounded-full border ${
                    c === 'amber'
                      ? 'bg-[#FFFFFF]'
                      : c === 'violet'
                        ? 'bg-[#FFFFFF]'
                        : c === 'emerald'
                          ? 'bg-[#FFFFFF]'
                          : 'bg-[#FFFFFF]'
                  } ${annotationColor === c ? 'ring-2 ring-white' : 'opacity-60'}`}
                />
              ))}
              <button
                type="button"
                onClick={() => void addHighlight()}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-medium inline-flex items-center gap-1"
              >
                <Highlighter className="w-3.5 h-3.5" />
                Annotate
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!activeSource || !currentPageObj) return;
                  void onExtractToNote(
                    `Extract: ${activeSource.title} (p.${currentPageObj.page})`,
                    selectedPassage || currentPageObj.text.slice(0, 600),
                    activeSource.title,
                  );
                }}
                className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1"
              >
                <FileText className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Extract to Note
              </button>
              <button
                type="button"
                onClick={() =>
                  void askSideAi(
                    selectedPassage
                      ? `Explain this passage clearly and simply: "${selectedPassage.slice(0, 300)}"`
                      : `Explain the key concepts on Page ${currentPageObj?.page || 1}.`,
                  )
                }
                className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[#292929] text-xs text-[#FFFFFF] inline-flex items-center gap-1"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Ask AI
              </button>
            </div>
          </div>
        </div>

        {/* Side-by-Side AI Chat + Annotations Panel */}
        <div className="lg:col-span-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5 flex flex-col max-h-[640px] space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border-hairline)]">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Side AI Reader Chat &amp; Annotations
            </span>
            <span className="text-[11px] font-mono text-[var(--text-muted)]">
              {sourceHighlights.length} notes
            </span>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2.5">
            {chatLog.map((item, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1.5 text-xs"
              >
                <p className="font-semibold text-[#FFFFFF]">
                  Q (p.{item.page}): {item.q}
                </p>
                <p className="text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">{item.a}</p>
              </div>
            ))}

            {sourceHighlights.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-semibold text-[var(--text-muted)]">Highlights &amp; Comments</p>
                {sourceHighlights.map((h) => (
                  <div
                    key={h.id}
                    className={`p-2.5 rounded-xl border text-xs space-y-1 ${HIGHLIGHT_STYLES[h.color]}`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <button type="button" onClick={() => selectPage(h.page)} className="hover:underline">
                        Jump to Page {h.page}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onSaveReaderState({
                            ...readerState,
                            highlights: (readerState.highlights || []).filter((x) => x.id !== h.id),
                          })
                        }
                        className="opacity-70 hover:opacity-100"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <p className="italic">“{h.quote}”</p>
                    {h.comment && <p className="text-[11px] opacity-90">Comment: {h.comment}</p>}
                  </div>
                ))}
              </div>
            )}

            {chatLog.length === 0 && sourceHighlights.length === 0 && (
              <p className="text-xs text-[var(--text-muted)] text-center py-8">
                Ask questions about the current page or highlight text to build annotated study margins.
              </p>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askSideAi();
            }}
            className="flex items-center gap-1.5 pt-2 border-t border-[var(--border-hairline)]"
          >
            <input
              value={chatQuestion}
              onChange={(e) => setChatQuestion(e.target.value)}
              placeholder={`Ask about Page ${currentPageObj?.page || 1}...`}
              className="flex-1 min-h-[36px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            />
            <button
              type="submit"
              disabled={chatBusy || !chatQuestion.trim()}
              className="min-h-[36px] px-3 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
            >
              {chatBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
