import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  Download,
  Eye,
  FileJson,
  FileText,
  Loader2,
  Square,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useStudy } from '../context/StudyContext';
import {
  buildStudyArchivePayload,
  exportStudyArchiveAsJson,
  exportStudyArchiveAsPdf,
  printStudyArchiveOfflineFallback,
  serializeStudyArchiveJson,
  type StudyArchivePdfOptions,
  type StudyArchiveSelection,
} from '../lib/studyArchiveExport';
import type { ViewportMode } from '../types/study';

const DEFAULT_SELECTION: StudyArchiveSelection = {
  includeNotes: true,
  includeDecks: true,
  includeQuizzes: true,
  includePdfs: true,
  includeEvents: true,
  includeHomework: true,
};

interface StudyArchiveExportModalProps {
  open: boolean;
  onClose: () => void;
  viewport: ViewportMode;
  initialFolderFilter?: string;
  initialTitle?: string;
  initialFormat?: 'pdf' | 'json';
  initialSelection?: Partial<StudyArchiveSelection>;
  /** Optional extra tab content (e.g., CSV reports inside Study Hub) */
  extraTabLabel?: string;
  extraTabContent?: React.ReactNode;
}

export const StudyArchiveExportModal: React.FC<StudyArchiveExportModalProps> = ({
  open,
  onClose,
  viewport,
  initialFolderFilter = 'All',
  initialTitle,
  initialFormat = 'pdf',
  initialSelection,
  extraTabLabel,
  extraTabContent,
}) => {
  const {
    profile,
    accountRole,
    studentClass,
    notes,
    decks,
    cardsByDeck,
    loadDeckCards,
    quizzes,
    pdfs,
    events,
    homeworkTasks,
    offlineMode,
  } = useStudy();

  const [modeTab, setModeTab] = useState<'archive' | 'extra'>('archive');
  const [format, setFormat] = useState<'pdf' | 'json'>(initialFormat);
  const [archiveTitle, setArchiveTitle] = useState(
    initialTitle || 'SCARVEX Study Collections & Notes',
  );
  const [folderFilter, setFolderFilter] = useState(initialFolderFilter);
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [selection, setSelection] = useState<StudyArchiveSelection>({
    ...DEFAULT_SELECTION,
    ...initialSelection,
  });
  const [pdfOptions, setPdfOptions] = useState<StudyArchivePdfOptions>({
    pageSize: 'A4',
    fontStyle: 'sans',
    includeToc: true,
    flashcardLayout: 'cards',
  });
  const [hydratingDecks, setHydratingDecks] = useState(false);
  const [jsonPreviewOpen, setJsonPreviewOpen] = useState(false);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFormat(initialFormat);
      setFolderFilter(initialFolderFilter);
      setSubjectFilter('All');
      setArchiveTitle(initialTitle || 'SCARVEX Study Collections & Notes');
      setSelection({ ...DEFAULT_SELECTION, ...initialSelection });
      setNotice(null);
      setErrorMsg(null);
      setCopiedJson(false);
    }
  }, [open, initialFolderFilter, initialTitle, initialFormat, initialSelection]);

  // Hydrate any uncached flashcard decks so exported PDFs and JSON archives include all cards
  useEffect(() => {
    if (!open || !selection.includeDecks || decks.length === 0) return;
    const missingDecks = decks.filter(
      (d) => d.cardCount > 0 && (!cardsByDeck[d.id] || cardsByDeck[d.id].length === 0),
    );
    if (missingDecks.length === 0) return;

    let cancelled = false;
    setHydratingDecks(true);
    Promise.all(missingDecks.slice(0, 20).map((d) => loadDeckCards(d.id).catch(() => [])))
      .finally(() => {
        if (!cancelled) setHydratingDecks(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, selection.includeDecks, decks, cardsByDeck, loadDeckCards]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const folders = useMemo(() => {
    const set = new Set<string>(['All']);
    notes.forEach((n) => set.add(n.folder || 'Core Notes'));
    return Array.from(set);
  }, [notes]);

  const subjects = useMemo(() => {
    const set = new Set<string>(['All']);
    notes.forEach((n) => n.subject && set.add(n.subject));
    decks.forEach((d) => d.subject && set.add(d.subject));
    events.forEach((e) => e.subject && set.add(e.subject));
    homeworkTasks.forEach((h) => h.subject && set.add(h.subject));
    return Array.from(set);
  }, [notes, decks, events, homeworkTasks]);

  const previewPayload = useMemo(
    () =>
      buildStudyArchivePayload({
        source: {
          profile,
          role: accountRole,
          studentClass,
          notes,
          decks,
          cardsByDeck,
          quizzes,
          pdfs,
          events,
          homeworkTasks,
        },
        selection,
        archiveTitle,
        folderFilter,
        subjectFilter,
      }),
    [
      profile,
      accountRole,
      studentClass,
      notes,
      decks,
      cardsByDeck,
      quizzes,
      pdfs,
      events,
      homeworkTasks,
      selection,
      archiveTitle,
      folderFilter,
      subjectFilter,
    ],
  );

  const jsonPreviewSnippet = useMemo(() => {
    if (!jsonPreviewOpen || format !== 'json') return '';
    const raw = JSON.stringify(previewPayload, null, 2);
    return raw.length > 4800
      ? `${raw.slice(0, 4800)}\n… (truncated in preview; full archive included on download)`
      : raw;
  }, [jsonPreviewOpen, format, previewPayload]);

  const selectedCountTotal =
    previewPayload.summary.notesCount +
    previewPayload.summary.decksCount +
    previewPayload.summary.quizzesCount +
    previewPayload.summary.pdfsCount +
    previewPayload.summary.eventsCount +
    previewPayload.summary.homeworkCount;

  const toggleItem = (key: keyof StudyArchiveSelection) => {
    setSelection((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applyPreset = (preset: 'all' | 'notes_summaries' | 'flashcards') => {
    if (preset === 'all') {
      setSelection({ ...DEFAULT_SELECTION });
    } else if (preset === 'notes_summaries') {
      setSelection({
        includeNotes: true,
        includeDecks: false,
        includeQuizzes: false,
        includePdfs: true,
        includeEvents: false,
        includeHomework: false,
      });
    } else {
      setSelection({
        includeNotes: false,
        includeDecks: true,
        includeQuizzes: false,
        includePdfs: false,
        includeEvents: false,
        includeHomework: false,
      });
    }
  };

  const handleCopyJson = async () => {
    if (selectedCountTotal === 0) return;
    try {
      const { jsonText } = await serializeStudyArchiveJson(previewPayload);
      await navigator.clipboard.writeText(jsonText);
      setCopiedJson(true);
      setNotice('Copied structured JSON archive (with SHA-256 checksum) to clipboard.');
      window.setTimeout(() => setCopiedJson(false), 2400);
    } catch {
      setErrorMsg('Clipboard copy unavailable — use Download JSON Archive instead.');
    }
  };

  const handleExport = async () => {
    if (selectedCountTotal === 0) {
      setErrorMsg('Select at least one collection containing saved study items.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      if (format === 'json') {
        const filename = await exportStudyArchiveAsJson(previewPayload);
        setNotice(`Exported structured JSON archive (${filename}) with SHA-256 checksum.`);
      } else {
        try {
          const { filename, usedOfflineFallback } = await exportStudyArchiveAsPdf({
            payload: previewPayload,
            pdfOptions,
            offlineMode,
          });
          setNotice(
            usedOfflineFallback
              ? 'Opened offline monochrome print-to-PDF dialog for your study archive.'
              : `Exported formatted ${pdfOptions.pageSize} PDF (${filename}).`,
          );
        } catch {
          printStudyArchiveOfflineFallback(previewPayload);
          setNotice('Opened print-to-PDF fallback for your study archive.');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  const filteredNotesCount = notes.filter(
    (n) =>
      (folderFilter === 'All' || (n.folder || 'Core Notes') === folderFilter) &&
      (subjectFilter === 'All' ||
        (n.subject || 'General').toLowerCase() === subjectFilter.toLowerCase()),
  ).length;

  const filteredDecks = decks.filter(
    (d) =>
      subjectFilter === 'All' ||
      (d.subject || 'General').toLowerCase() === subjectFilter.toLowerCase(),
  );
  const filteredCardsCount = filteredDecks.reduce(
    (acc, d) => acc + (cardsByDeck[d.id]?.length || 0),
    0,
  );
  const filteredEventsCount = events.filter(
    (e) =>
      subjectFilter === 'All' ||
      (e.subject || 'General').toLowerCase() === subjectFilter.toLowerCase(),
  ).length;
  const filteredHomeworkCount = homeworkTasks.filter(
    (h) =>
      subjectFilter === 'All' ||
      (h.subject || 'General').toLowerCase() === subjectFilter.toLowerCase(),
  ).length;

  const collectionItems: Array<{
    key: keyof StudyArchiveSelection;
    label: string;
    countLabel: string;
  }> = [
    {
      key: 'includeNotes',
      label: 'Study Notes',
      countLabel: `${filteredNotesCount} notes`,
    },
    {
      key: 'includePdfs',
      label: 'Document Summaries',
      countLabel: `${pdfs.length} guides`,
    },
    {
      key: 'includeDecks',
      label: 'Flashcard Collections',
      countLabel: `${filteredDecks.length} decks · ${filteredCardsCount} cards`,
    },
    {
      key: 'includeQuizzes',
      label: 'Quizzes & Banks',
      countLabel: `${quizzes.length} quizzes`,
    },
    {
      key: 'includeEvents',
      label: 'Study Planner',
      countLabel: `${filteredEventsCount} blocks`,
    },
    {
      key: 'includeHomework',
      label: 'Homework Checklist',
      countLabel: `${filteredHomeworkCount} tasks`,
    },
  ];

  const fontPreviewClass =
    pdfOptions.fontStyle === 'serif'
      ? 'font-serif'
      : pdfOptions.fontStyle === 'mono'
        ? 'font-mono'
        : 'font-sans';

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="study-archive-export-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75"
          />

          <motion.div
            initial={viewport === 'mobile' ? { y: '100%' } : { opacity: 0, scale: 0.96 }}
            animate={viewport === 'mobile' ? { y: 0 } : { opacity: 1, scale: 1 }}
            exit={viewport === 'mobile' ? { y: '100%' } : { opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={`relative z-10 w-full max-h-[88dvh] overflow-y-auto bg-[#181818] border-[#292929] shadow-2xl ${
              viewport === 'mobile'
                ? 'rounded-t-3xl border-t px-5 pt-3 pb-7'
                : 'max-w-xl rounded-2xl border p-6'
            }`}
          >
            {viewport === 'mobile' && (
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#303030]" />
            )}

            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#A1A1AA]">
                  SCARVEX Archive Exporter
                </p>
                <h2
                  id="study-archive-export-title"
                  className="mt-0.5 text-lg font-semibold text-[#FFFFFF]"
                >
                  Export Study Collections &amp; Notes
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  Export notes, summaries, flashcard collections, quizzes, and planner data as a monochrome PDF booklet or structured JSON archive.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close export modal"
                onClick={onClose}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#A1A1AA] hover:bg-[#222222] hover:text-[#FFFFFF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {extraTabLabel && extraTabContent && (
              <div className="mb-4 flex gap-2 border-b border-[#292929] pb-3">
                <button
                  type="button"
                  onClick={() => setModeTab('archive')}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    modeTab === 'archive'
                      ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                      : 'border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-[#52525B]'
                  }`}
                >
                  PDF &amp; JSON Archive
                </button>
                <button
                  type="button"
                  onClick={() => setModeTab('extra')}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    modeTab === 'extra'
                      ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                      : 'border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-[#52525B]'
                  }`}
                >
                  {extraTabLabel}
                </button>
              </div>
            )}

            {modeTab === 'extra' && extraTabContent ? (
              extraTabContent
            ) : (
              <div className="space-y-4">
                {/* Format Selector */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFormat('pdf')}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                      format === 'pdf'
                        ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                        : 'border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-[#52525B]'
                    }`}
                  >
                    <FileText className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">Formatted PDF (.pdf)</div>
                      <div
                        className={`text-[11px] ${
                          format === 'pdf' ? 'text-[#303030]' : 'text-[#A1A1AA]'
                        }`}
                      >
                        Monochrome print-ready booklet
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormat('json')}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                      format === 'json'
                        ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                        : 'border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-[#52525B]'
                    }`}
                  >
                    <FileJson className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">JSON Archive (.json)</div>
                      <div
                        className={`text-[11px] ${
                          format === 'json' ? 'text-[#303030]' : 'text-[#A1A1AA]'
                        }`}
                      >
                        Structured v1.1 + SHA-256
                      </div>
                    </div>
                  </button>
                </div>

                {/* Title, Folder & Subject Scope */}
                <div className="space-y-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] text-[#A1A1AA]">Archive Title</label>
                    <input
                      type="text"
                      value={archiveTitle}
                      onChange={(e) => setArchiveTitle(e.target.value)}
                      placeholder="SCARVEX Study Collections & Notes"
                      className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#A1A1AA]">Notes Folder</label>
                      <select
                        value={folderFilter}
                        onChange={(e) => setFolderFilter(e.target.value)}
                        className="w-full rounded-lg border border-[#292929] bg-[#111111] px-2.5 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                      >
                        {folders.map((f) => (
                          <option key={f} value={f}>
                            {f === 'All' ? 'All Folders' : f}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#A1A1AA]">Subject Scope</label>
                      <select
                        value={subjectFilter}
                        onChange={(e) => setSubjectFilter(e.target.value)}
                        className="w-full rounded-lg border border-[#292929] bg-[#111111] px-2.5 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                      >
                        {subjects.map((s) => (
                          <option key={s} value={s}>
                            {s === 'All' ? 'All Subjects' : s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Selectable Collections + Quick Presets */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
                    <span className="font-semibold uppercase tracking-wider">
                      Included Collections
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyPreset('all')}
                        className="rounded border border-[#292929] bg-[#111111] px-2 py-0.5 text-[10px] text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPreset('notes_summaries')}
                        className="rounded border border-[#292929] bg-[#111111] px-2 py-0.5 text-[10px] text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                      >
                        Notes &amp; Summaries
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPreset('flashcards')}
                        className="rounded border border-[#292929] bg-[#111111] px-2 py-0.5 text-[10px] text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                      >
                        Flashcards
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    {collectionItems.map((item) => {
                      const active = selection[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => toggleItem(item.key)}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition ${
                            active
                              ? 'border-[#FFFFFF] bg-[#222222] text-[#FFFFFF]'
                              : 'border-[#292929] bg-[#111111] text-[#A1A1AA] hover:border-[#52525B]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {active ? (
                              <CheckSquare className="h-3.5 w-3.5 shrink-0 text-[#FFFFFF]" />
                            ) : (
                              <Square className="h-3.5 w-3.5 shrink-0 text-[#A1A1AA]" />
                            )}
                            <span className="truncate text-xs font-medium">{item.label}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-[#A1A1AA]">
                            {item.countLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {hydratingDecks && (
                    <p className="flex items-center gap-1.5 font-mono text-[11px] text-[#A1A1AA]">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Syncing full flashcard deck contents for export…
                    </p>
                  )}
                </div>

                {/* PDF Layout Options & Live Monochrome Sheet Preview */}
                {format === 'pdf' && (
                  <div className="space-y-2.5 rounded-xl border border-[#292929] bg-[#111111] p-3.5">
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] text-[#A1A1AA]">Page Size</label>
                        <select
                          value={pdfOptions.pageSize}
                          onChange={(e) =>
                            setPdfOptions((p) => ({
                              ...p,
                              pageSize: e.target.value === 'LETTER' ? 'LETTER' : 'A4',
                            }))
                          }
                          className="w-full rounded-lg border border-[#292929] bg-[#181818] px-2.5 py-1.5 text-xs text-[#FFFFFF]"
                        >
                          <option value="A4">A4 (International)</option>
                          <option value="LETTER">US Letter</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-[#A1A1AA]">Typography</label>
                        <select
                          value={pdfOptions.fontStyle}
                          onChange={(e) =>
                            setPdfOptions((p) => ({
                              ...p,
                              fontStyle:
                                e.target.value === 'serif' || e.target.value === 'mono'
                                  ? e.target.value
                                  : 'sans',
                            }))
                          }
                          className="w-full rounded-lg border border-[#292929] bg-[#181818] px-2.5 py-1.5 text-xs text-[#FFFFFF]"
                        >
                          <option value="sans">Clean Sans</option>
                          <option value="serif">Academic Serif</option>
                          <option value="mono">Technical Mono</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-[#A1A1AA]">
                          Flashcard Layout
                        </label>
                        <select
                          value={pdfOptions.flashcardLayout}
                          onChange={(e) =>
                            setPdfOptions((p) => ({
                              ...p,
                              flashcardLayout:
                                e.target.value === 'compact' ? 'compact' : 'cards',
                            }))
                          }
                          className="w-full rounded-lg border border-[#292929] bg-[#181818] px-2.5 py-1.5 text-xs text-[#FFFFFF]"
                        >
                          <option value="cards">Study Card Boxes</option>
                          <option value="compact">Compact Q/A List</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPdfOptions((p) => ({ ...p, includeToc: !p.includeToc }))
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#181818] px-2.5 py-1.5 text-xs text-[#FFFFFF] hover:border-[#FFFFFF]"
                      >
                        {pdfOptions.includeToc ? (
                          <CheckSquare className="h-3.5 w-3.5" />
                        ) : (
                          <Square className="h-3.5 w-3.5 text-[#A1A1AA]" />
                        )}
                        Include Table of Contents
                      </button>

                      <button
                        type="button"
                        onClick={() => setPdfPreviewOpen((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#292929] bg-[#181818] px-2.5 py-1.5 text-[11px] text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                      >
                        <Eye className="h-3 w-3" />
                        {pdfPreviewOpen ? 'Hide Sheet Preview' : 'Preview PDF Layout'}
                      </button>
                    </div>

                    {pdfPreviewOpen && (
                      <div
                        className={`rounded-lg border border-[#D0D0D0] bg-[#FFFFFF] p-4 text-[#000000] space-y-2.5 ${fontPreviewClass}`}
                      >
                        <div className="flex items-center justify-between text-[9px] font-sans uppercase tracking-wider text-[#A1A1AA]">
                          <span className="font-bold text-[#000000]">SCARVEX EDU AI</span>
                          <span>
                            {pdfOptions.pageSize} · Monochrome Print Edition
                          </span>
                        </div>
                        <div className="border-b-2 border-[#000000] pb-2">
                          <p className="text-sm font-bold leading-snug text-[#000000]">
                            {previewPayload.archiveTitle}
                          </p>
                          <p className="text-[10px] text-[#303030]">
                            {previewPayload.author} · {previewPayload.folderFilter} ·{' '}
                            {previewPayload.subjectFilter}
                          </p>
                        </div>
                        <div className="grid grid-cols-4 gap-1.5 rounded border border-[#292929] p-2 text-center font-sans">
                          <div>
                            <div className="text-[8px] uppercase text-[#A1A1AA]">Notes</div>
                            <div className="text-xs font-bold tabular-nums">
                              {previewPayload.summary.notesCount}
                            </div>
                          </div>
                          <div>
                            <div className="text-[8px] uppercase text-[#A1A1AA]">Summaries</div>
                            <div className="text-xs font-bold tabular-nums">
                              {previewPayload.summary.pdfsCount}
                            </div>
                          </div>
                          <div>
                            <div className="text-[8px] uppercase text-[#A1A1AA]">Flashcards</div>
                            <div className="text-xs font-bold tabular-nums">
                              {previewPayload.summary.decksCount}d /{' '}
                              {previewPayload.summary.cardsCount}c
                            </div>
                          </div>
                          <div>
                            <div className="text-[8px] uppercase text-[#A1A1AA]">Quizzes</div>
                            <div className="text-xs font-bold tabular-nums">
                              {previewPayload.summary.quizzesCount}
                            </div>
                          </div>
                        </div>
                        {pdfOptions.includeToc && (
                          <div className="rounded border border-[#D0D0D0] px-2.5 py-1.5 text-[10px] text-[#303030]">
                            <span className="font-bold text-[#000000]">Contents: </span>
                            {[
                              previewPayload.summary.notesCount > 0 ? 'Study Notes' : '',
                              previewPayload.summary.decksCount > 0
                                ? `Flashcard Decks (${pdfOptions.flashcardLayout === 'cards' ? 'Card Boxes' : 'Compact'})`
                                : '',
                              previewPayload.summary.quizzesCount > 0 ? 'Quizzes' : '',
                              previewPayload.summary.pdfsCount > 0 ? 'Document Summaries' : '',
                              previewPayload.summary.eventsCount +
                                previewPayload.summary.homeworkCount >
                              0
                                ? 'Planner & Homework'
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'No sections selected'}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* JSON Archive Preview Controls */}
                {format === 'json' && (
                  <div className="space-y-2 rounded-xl border border-[#292929] bg-[#111111] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#A1A1AA]">
                        Schema: <span className="text-[#D0D0D0]">scarvex.study_archive.v1 (1.1)</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setJsonPreviewOpen((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#292929] bg-[#181818] px-2.5 py-1 text-[11px] text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                        >
                          <Eye className="h-3 w-3" />
                          {jsonPreviewOpen ? 'Hide JSON' : 'Preview JSON'}
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyJson}
                          disabled={selectedCountTotal === 0}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#292929] bg-[#181818] px-2.5 py-1 text-[11px] text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF] disabled:opacity-40"
                        >
                          {copiedJson ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedJson ? 'Copied' : 'Copy JSON'}
                        </button>
                      </div>
                    </div>
                    {jsonPreviewOpen && (
                      <pre className="max-h-48 overflow-auto rounded-lg border border-[#292929] bg-[#000000] p-2.5 font-mono text-[11px] leading-relaxed text-[#D0D0D0]">
                        {jsonPreviewSnippet}
                      </pre>
                    )}
                  </div>
                )}

                {errorMsg && (
                  <div className="rounded-lg border border-[#808080] bg-[#222222] px-3 py-2 text-xs text-[#FFFFFF]">
                    {errorMsg}
                  </div>
                )}

                {notice && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-lg border border-[#FFFFFF] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{notice}</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 border-t border-[#292929] pt-3">
                  <span className="font-mono text-[11px] text-[#A1A1AA]">
                    {selectedCountTotal} item{selectedCountTotal === 1 ? '' : 's'} ready
                  </span>
                  <button
                    type="button"
                    onClick={handleExport}
                    disabled={busy || hydratingDecks || selectedCountTotal === 0}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] transition hover:bg-[#E4E4E7] disabled:opacity-40"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    {busy
                      ? 'Generating Archive…'
                      : format === 'pdf'
                        ? `Download ${pdfOptions.pageSize} PDF`
                        : 'Download JSON Archive'}
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
