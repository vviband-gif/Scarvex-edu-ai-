import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  ChevronDown,
  Download,
  FileCode2,
  FileDown,
  FileJson,
  FileText,
  Folder,
  Layers,
  Loader2,
  Music,
  Plus,
  Printer,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useStudy } from '../context/StudyContext';
import {
  exportStudyNotePdf,
  generateAiFlashcards,
  generateAiQuiz,
  runEcosystemAi,
} from '../lib/aiClient';
import {
  downloadBlobFile,
  exportNoteAsEpub,
  exportNoteAsHtml,
  exportNoteAsMarkdown,
  printNoteViaHiddenIframe,
} from '../lib/noteExport';
import { slugifyFilename } from '../lib/pdfSummaryExport';
import type { MusicStudioLaunchSeed } from '../types/music';
import { QuizRecord, StudyNote, ViewportMode } from '../types/study';
import { StudyArchiveExportModal } from './StudyArchiveExportModal';
import { EmptyStateCard } from './PremiumUiPrimitives';

const noteSlideVariants = {
  enter: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? 18 : -18,
  }),
  center: {
    opacity: 1,
    x: 0,
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? -14 : 14,
  }),
};

interface NotesViewProps {
  viewport: ViewportMode;
  onLaunchQuiz?: (quiz: QuizRecord) => void;
  onLaunchGeneratedQuiz?: (quiz: QuizRecord) => void;
  onOpenDeck?: (deckId: string) => void;
  onTurnIntoSong?: (seed: MusicStudioLaunchSeed) => void;
}

export function NotesView({
  viewport,
  onLaunchQuiz,
  onLaunchGeneratedQuiz,
  onOpenDeck,
  onTurnIntoSong,
}: NotesViewProps) {
  const { profile, notes, offlineMode, saveNote, deleteNote, saveQuiz, createDeck, awardXp } = useStudy();
  const launchQuizHandler = onLaunchQuiz ?? onLaunchGeneratedQuiz;

  const [selectedId, setSelectedId] = useState<string>(notes[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');

  const [title, setTitle] = useState(notes[0]?.title ?? '');
  const [subject, setSubject] = useState(notes[0]?.subject ?? 'General');
  const [folder, setFolder] = useState(notes[0]?.folder ?? 'Core Notes');
  const [tagsInput, setTagsInput] = useState((notes[0]?.tags ?? []).join(', '));
  const [content, setContent] = useState(notes[0]?.content ?? '');

  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [switchDirection, setSwitchDirection] = useState<1 | -1>(1);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [pdfFontStyle, setPdfFontStyle] = useState<'sans' | 'serif' | 'mono'>('sans');
  const pdfAccentTheme = 'ink' as const;
  const [pdfPageSize, setPdfPageSize] = useState<'A4' | 'LETTER'>('A4');
  const [pdfIncludeMeta, setPdfIncludeMeta] = useState(true);
  const [pdfIncludeFooter, setPdfIncludeFooter] = useState(true);
  const [pdfIncludeToc, setPdfIncludeToc] = useState(true);
  const [pdfIncludeAiSummary, setPdfIncludeAiSummary] = useState(true);
  const [aiBusy, setAiBusy] = useState<'quiz' | 'cards' | 'summary' | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [exportMenuOpen]);

  const folders = useMemo(() => {
    const set = new Set<string>(['All']);
    notes.forEach((n) => set.add(n.folder || 'Core Notes'));
    return Array.from(set);
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (folderFilter !== 'All' && n.folder !== folderFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.subject.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q)
      );
    });
  }, [notes, search, folderFilter]);

  const selectNote = (note: StudyNote) => {
    if (note.id === selectedId) return;
    const prevIdx = filteredNotes.findIndex((n) => n.id === selectedId);
    const nextIdx = filteredNotes.findIndex((n) => n.id === note.id);
    setSwitchDirection(prevIdx !== -1 && nextIdx !== -1 && nextIdx < prevIdx ? -1 : 1);
    setSelectedId(note.id);
    setTitle(note.title);
    setSubject(note.subject);
    setFolder(note.folder);
    setTagsInput(note.tags.join(', '));
    setContent(note.content);
    setAiSummary(null);
    setFeedback(null);
    setExportMenuOpen(false);
  };

  const handleNewNote = () => {
    setSwitchDirection(-1);
    setSelectedId('');
    setTitle('');
    setSubject('General');
    setFolder(folderFilter === 'All' ? 'Core Notes' : folderFilter);
    setTagsInput('');
    setContent('');
    setAiSummary(null);
    setFeedback(null);
    setExportMenuOpen(false);
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!title.trim() && !content.trim()) {
      setFeedback('Enter a title or study content before saving.');
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveNote({
        id: selectedId || undefined,
        title: title.trim() || 'Untitled Note',
        subject: subject.trim() || 'General',
        folder: folder.trim() || 'Core Notes',
        tags: tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 10),
        content,
      });
      setSelectedId(saved.id);
      setFeedback('Note saved and synchronized.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateQuiz = async () => {
    if (!content.trim()) {
      setFeedback('Add study content to this note before generating a quiz.');
      return;
    }
    setAiBusy('quiz');
    setFeedback(null);
    try {
      const res = await generateAiQuiz({
        topic: title || 'Study Note Quiz',
        sourceText: content,
        sourceType: 'note',
        difficulty: 'Intermediate',
        count: 5,
        offlineMode,
      });
      const saved = await saveQuiz({
        title: res.title || `${title || 'Note'} Quiz`,
        sourceType: 'note',
        difficulty: 'Intermediate',
        score: 0,
        totalQuestions: res.questions.length,
        completed: false,
        timeSpentSec: 0,
        questions: res.questions,
      });
      await awardXp(20);
      if (launchQuizHandler) {
        launchQuizHandler(saved);
      } else {
        setFeedback('Quiz generated and saved to Quizzes!');
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Quiz generation failed.');
    } finally {
      setAiBusy(null);
    }
  };

  const handleGenerateFlashcards = async () => {
    if (!content.trim()) {
      setFeedback('Add study content to this note before generating flashcards.');
      return;
    }
    setAiBusy('cards');
    setFeedback(null);
    try {
      const res = await generateAiFlashcards({
        title: title || 'Generated Deck',
        sourceText: content,
        count: 6,
        offlineMode,
      });
      const deck = await createDeck({
        title: res.deckTitle || `${title || 'Study'} Flashcards`,
        subject: res.subject || subject || 'General',
        description: `Auto-generated from study note "${title || 'Untitled'}"`,
        initialCards: res.cards,
      });
      await awardXp(25);
      if (onOpenDeck) {
        onOpenDeck(deck.id);
      } else {
        setFeedback(`Deck "${deck.title}" created with ${res.cards.length} flashcards.`);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Flashcard generation failed.');
    } finally {
      setAiBusy(null);
    }
  };

  const handleSummarizeNote = async () => {
    if (!content.trim()) {
      setFeedback('Write or paste study content before running AI Summarize.');
      return;
    }
    setAiBusy('summary');
    setFeedback(null);
    setAiSummary(null);
    try {
      const res = await runEcosystemAi({
        tool: 'note_summarize',
        input: content,
        context: `Note Title: ${title || 'Untitled'} | Subject: ${subject}`,
        offlineMode,
      });
      setAiSummary(res.output);
      await awardXp(15);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'AI summary failed.');
    } finally {
      setAiBusy(null);
    }
  };

  const parsedTags = useMemo(
    () =>
      tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 10),
    [tagsInput],
  );

  const wordCount = useMemo(() => {
    const trimmed = content.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [content]);

  const buildBaseExportInput = () => ({
    title: title.trim() || 'Untitled Study Note',
    subject: subject.trim() || 'General',
    folder: folder.trim() || 'Core Notes',
    tags: parsedTags,
    content,
    author: profile?.displayName || 'SCARVEX Scholar',
    aiSummary,
  });

  const handleExportMarkdown = () => {
    setExportMenuOpen(false);
    if (!title.trim() && !content.trim()) {
      setFeedback('Add a title or content to this note before exporting Markdown.');
      return;
    }
    const filename = exportNoteAsMarkdown(buildBaseExportInput());
    setFeedback(`Exported formatted Markdown (${filename}).`);
  };

  const handleExportHtml = () => {
    setExportMenuOpen(false);
    if (!title.trim() && !content.trim()) {
      setFeedback('Add a title or content to this note before exporting HTML.');
      return;
    }
    const filename = exportNoteAsHtml(buildBaseExportInput());
    setFeedback(`Exported standalone HTML document (${filename}).`);
  };

  const handleExportEpub = () => {
    setExportMenuOpen(false);
    if (!title.trim() && !content.trim()) {
      setFeedback('Add a title or content to this note before exporting EPUB.');
      return;
    }
    const filename = exportNoteAsEpub(buildBaseExportInput());
    setFeedback(`Exported EPUB e-book with Table of Contents (${filename}).`);
  };

  const openPdfExportModal = () => {
    setExportMenuOpen(false);
    if (!title.trim() && !content.trim()) {
      setFeedback('Add a title or content to this note before exporting PDF.');
      return;
    }
    setFeedback(null);
    setPdfModalOpen(true);
  };

  const previewHeadings = useMemo(() => {
    const out: { level: 1 | 2 | 3; text: string }[] = [];
    let inFence = false;
    for (const rawLine of content.split('\n')) {
      const t = rawLine.trim();
      if (t.startsWith('```')) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      if (t.startsWith('### ')) {
        out.push({ level: 3, text: t.slice(4).trim() });
      } else if (t.startsWith('## ')) {
        out.push({ level: 2, text: t.slice(3).trim() });
      } else if (t.startsWith('# ')) {
        out.push({ level: 1, text: t.slice(2).trim() });
      }
    }
    return out;
  }, [content]);

  const buildPdfPayload = () => ({
    title: title.trim() || 'Untitled Study Note',
    subject: subject.trim() || 'General',
    folder: folder.trim() || 'Core Notes',
    tags: parsedTags,
    content,
    author: profile?.displayName || 'SCARVEX Scholar',
    aiSummary: pdfIncludeAiSummary ? aiSummary : null,
    fontStyle: pdfFontStyle,
    accentTheme: pdfAccentTheme,
    pageSize: pdfPageSize,
    includeMetadata: pdfIncludeMeta,
    includeFooter: pdfIncludeFooter,
    includeToc: pdfIncludeToc,
  });

  const handleExportPdf = async () => {
    if (!title.trim() && !content.trim()) {
      setFeedback('Add a title or content to this note before exporting PDF.');
      return;
    }
    const payload = buildPdfPayload();

    if (offlineMode) {
      printNoteViaHiddenIframe(payload);
      setPdfModalOpen(false);
      setFeedback('Opened clean offline print-to-PDF layout for your study note.');
      return;
    }

    setExportingPdf(true);
    setFeedback(null);
    try {
      const pdfBlob = await exportStudyNotePdf(payload);
      const filename = `${slugifyFilename(payload.title)}.pdf`;
      downloadBlobFile(pdfBlob, filename);
      setPdfModalOpen(false);
      setFeedback(`Exported styled ${pdfPageSize} PDF (${filename}).`);
    } catch {
      printNoteViaHiddenIframe(payload);
      setPdfModalOpen(false);
      setFeedback('Opened print-to-PDF fallback for your study note.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintPdf = () => {
    if (!title.trim() && !content.trim()) return;
    printNoteViaHiddenIframe(buildPdfPayload());
    setPdfModalOpen(false);
    setFeedback('Opened print-to-PDF dialog for your styled study note.');
  };

  const renderInlineMd = (text: string): React.ReactNode[] => {
    const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
    return tokens.map((tok, i) => {
      if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
        return (
          <strong key={i} className="font-semibold text-[#D0D0D0]">
            {tok.slice(2, -2)}
          </strong>
        );
      }
      if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
        return (
          <code
            key={i}
            className="px-1 py-0.5 rounded bg-[#181818] border border-[#D0D0D0] font-mono text-[10.5px] text-[#D0D0D0]"
          >
            {tok.slice(1, -1)}
          </code>
        );
      }
      if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
        return (
          <em key={i} className="italic">
            {tok.slice(1, -1)}
          </em>
        );
      }
      return <React.Fragment key={i}>{tok}</React.Fragment>;
    });
  };

  const previewAccentText = 'text-[#000000]';
  const previewHeading2Text = 'text-[#141414]';

  const renderStyledPreviewLines = (raw: string) => {
    const lines = raw.split('\n');
    const nodes: React.ReactNode[] = [];
    let inCode = false;
    let codeBuf: string[] = [];
    let tableRows: string[][] = [];

    const flushTable = (keySuffix: string) => {
      if (tableRows.length === 0) return;
      const dataRows = tableRows.filter(
        (cells) => !cells.every((c) => /^:?-{2,}:?$/.test(c.trim())),
      );
      tableRows = [];
      if (dataRows.length === 0) return;
      const header = dataRows[0];
      const bodyRows = dataRows.slice(1);
      nodes.push(
        <div key={`tbl-${keySuffix}`} className="my-2.5 overflow-x-auto rounded-md border border-[#D0D0D0]">
          <table className="w-full border-collapse text-[11px] text-[#000000]">
            <thead>
              <tr className="bg-[#D0D0D0]/40 border-b border-[#808080]">
                {header.map((cell, ci) => (
                  <th
                    key={`th-${ci}`}
                    className="px-2.5 py-1.5 text-left font-semibold text-[#000000] border-r last:border-r-0 border-[#D0D0D0]"
                  >
                    {renderInlineMd(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => (
                <tr key={`tr-${ri}`} className="border-b last:border-b-0 border-[#D0D0D0] odd:bg-[#FFFFFF] even:bg-[#D0D0D0]/20">
                  {header.map((_, ci) => (
                    <td
                      key={`td-${ri}-${ci}`}
                      className="px-2.5 py-1.5 text-[#141414] border-r last:border-r-0 border-[#D0D0D0]"
                    >
                      {renderInlineMd(row[ci] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    };

    lines.forEach((line, idx) => {
      const t = line.trim();
      if (t.startsWith('```')) {
        flushTable(`pre-${idx}`);
        if (inCode) {
          nodes.push(
            <pre
              key={`code-${idx}`}
              className="my-2 p-2.5 rounded-md bg-[#181818] border border-[#D0D0D0] font-mono text-[11px] text-[#D0D0D0] overflow-x-auto"
            >
              <code>{codeBuf.join('\n')}</code>
            </pre>,
          );
          codeBuf = [];
          inCode = false;
        } else {
          inCode = true;
        }
        return;
      }
      if (inCode) {
        codeBuf.push(line);
        return;
      }
      if (t.startsWith('|') && t.endsWith('|') && t.length > 2) {
        const cells = t
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim());
        if (cells.length >= 2) {
          tableRows.push(cells);
          return;
        }
      }
      flushTable(`line-${idx}`);

      if (!t) {
        nodes.push(<div key={`sp-${idx}`} className="h-2" />);
        return;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
        nodes.push(<hr key={`hr-${idx}`} className="my-3 border-[#D0D0D0]" />);
        return;
      }
      if (t.startsWith('# ')) {
        nodes.push(
          <h4 key={`h1-${idx}`} className="text-base font-bold text-[#000000] mt-3 mb-1">
            {renderInlineMd(t.slice(2))}
          </h4>,
        );
        return;
      }
      if (t.startsWith('## ')) {
        nodes.push(
          <h5
            key={`h2-${idx}`}
            className={`text-sm font-bold ${previewHeading2Text} border-b border-[#D0D0D0] pb-0.5 mt-3 mb-1.5`}
          >
            {renderInlineMd(t.slice(3))}
          </h5>,
        );
        return;
      }
      if (t.startsWith('### ')) {
        nodes.push(
          <h6 key={`h3-${idx}`} className="text-xs font-bold text-[#303030] mt-2.5 mb-1">
            {renderInlineMd(t.slice(4))}
          </h6>,
        );
        return;
      }
      if (t.startsWith('> ')) {
        nodes.push(
          <blockquote
            key={`bq-${idx}`}
            className="my-2 px-3 py-2 rounded bg-[#D0D0D0]/20 border border-[#808080] text-xs italic text-[#303030]"
          >
            {renderInlineMd(t.slice(2))}
          </blockquote>,
        );
        return;
      }
      const checkMatch = t.match(/^[-*]\s+\[([ xX])\]\s+(.+)$/);
      if (checkMatch) {
        const done = checkMatch[1].toLowerCase() === 'x';
        nodes.push(
          <p key={`chk-${idx}`} className="text-xs text-[#141414] pl-2 leading-relaxed">
            <span className={`font-mono font-bold mr-1.5 ${done ? 'text-[#000000]' : 'text-[#A1A1AA]'}`}>
              {done ? '[x]' : '[ ]'}
            </span>
            {renderInlineMd(checkMatch[2])}
          </p>,
        );
        return;
      }
      const bulletMatch = t.match(/^[-*•]\s+(.+)$/);
      if (bulletMatch) {
        nodes.push(
          <p key={`ul-${idx}`} className="text-xs text-[#141414] pl-3 leading-relaxed">
            <span className={`${previewAccentText} font-bold mr-1.5`}>•</span>
            {renderInlineMd(bulletMatch[1])}
          </p>,
        );
        return;
      }
      const numMatch = t.match(/^(\d+[.)])\s+(.+)$/);
      if (numMatch) {
        nodes.push(
          <p key={`ol-${idx}`} className="text-xs text-[#141414] pl-2 leading-relaxed">
            <span className={`${previewAccentText} font-semibold mr-1.5 tabular-nums`}>{numMatch[1]}</span>
            {renderInlineMd(numMatch[2])}
          </p>,
        );
        return;
      }
      nodes.push(
        <p key={`p-${idx}`} className="text-xs text-[#141414] leading-relaxed">
          {renderInlineMd(t)}
        </p>,
      );
    });

    flushTable('end');

    if (inCode && codeBuf.length > 0) {
      nodes.push(
        <pre
          key="code-end"
          className="my-2 p-2.5 rounded-md bg-[#181818] border border-[#D0D0D0] font-mono text-[11px] text-[#D0D0D0] overflow-x-auto"
        >
          <code>{codeBuf.join('\n')}</code>
        </pre>,
      );
    }

    return nodes;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1 p-1 rounded-2xl bg-[#111111] border border-[#292929] overflow-x-auto max-w-full no-scrollbar">
          {folders.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFolderFilter(f)}
              className={`min-h-[36px] px-3 rounded-xl text-xs whitespace-nowrap inline-flex items-center gap-1.5 transition-all active:scale-[0.97] ${
                folderFilter === f
                  ? 'bg-[#FFFFFF] text-[#000000] font-semibold'
                  : 'text-[#A1A1AA] hover:text-[#FFFFFF] hover:bg-[#181818]'
              }`}
            >
              <Folder className="w-3.5 h-3.5" />
              {f}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setArchiveModalOpen(true)}
            aria-label="Export study collections and notes as formatted PDF or JSON archive"
            className="min-h-[42px] px-3.5 rounded-xl bg-[#181818] text-[#FFFFFF] border border-[#292929] hover:border-[#52525B] active:scale-[0.97] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-all"
          >
            <Download className="w-4 h-4 text-[#A1A1AA]" />
            <span>{viewport === 'mobile' ? 'Export' : 'Export Collection'}</span>
          </button>

          <button
            type="button"
            onClick={handleNewNote}
            className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] active:scale-[0.97] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all"
          >
            <Plus className="w-4 h-4" />
            New Note
          </button>
        </div>
      </div>

      <div className={`grid gap-4 ${viewport === 'desktop' ? 'grid-cols-12' : 'grid-cols-1'}`}>
        {/* Notes List */}
        <section
          className={`rounded-2xl bg-[#111111] border border-[#292929] p-3.5 space-y-3 ${
            viewport === 'desktop' ? 'col-span-4 max-h-[70vh] overflow-y-auto' : 'max-h-[260px] overflow-y-auto'
          }`}
        >
          <div className="relative">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes..."
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] placeholder:text-[#71717A] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>

          {filteredNotes.length === 0 ? (
            <EmptyStateCard
              compact
              icon={FileText}
              title="No matching notes"
              description="Create a fresh study note or switch folders to view your library."
              actionLabel="New Note"
              onAction={handleNewNote}
            />
          ) : (
            <div className="space-y-1.5">
              {filteredNotes.map((n) => {
                const isActive = selectedId === n.id;
                return (
                  <motion.div
                    key={n.id}
                    layout="position"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className={`relative flex items-start justify-between gap-2 p-3 rounded-xl border transition-colors ${
                      isActive
                        ? 'bg-[#181818] border-[#808080]'
                        : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectNote(n)}
                      className="flex-1 min-w-0 text-left space-y-1"
                    >
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {n.title}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {n.subject} · {n.folder}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                        {n.content}
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete note"
                      onClick={() => {
                        deleteNote(n.id);
                        if (selectedId === n.id) handleNewNote();
                      }}
                      className="p-2 text-[var(--text-muted)] hover:text-[#FFFFFF] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>

        {/* Note Editor + One-Click AI Generators */}
        <form
          onSubmit={handleSave}
          className={`rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 sm:p-5 flex flex-col gap-4 ${
            viewport === 'desktop' ? 'col-span-8' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[var(--border-hairline)] pb-3">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={handleGenerateQuiz}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#D0D0D0]" />
                {aiBusy === 'quiz' ? 'Generating Quiz...' : 'AI Quiz from Note'}
              </button>
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={handleGenerateFlashcards}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition-colors"
              >
                <Layers className="w-3.5 h-3.5 text-[#D0D0D0]" />
                {aiBusy === 'cards' ? 'Generating Deck...' : 'AI Flashcards from Note'}
              </button>
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={handleSummarizeNote}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#D0D0D0]" />
                {aiBusy === 'summary' ? 'Summarizing...' : 'AI Summarize'}
              </button>
              {onTurnIntoSong && (
                <button
                  type="button"
                  onClick={() =>
                    onTurnIntoSong({
                      sourceType: selectedId ? 'note' : 'chapter',
                      topic: title.trim() || 'Study Note Song',
                      subject: subject.trim() || 'General Science',
                      sourceTitle: title.trim() || 'Study Note',
                      sourceText: content,
                      noteId: selectedId || undefined,
                    })
                  }
                  className="min-h-[40px] px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#808080] text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Music className="w-3.5 h-3.5 text-[#FFFFFF]" />
                  Turn into Song
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={exportingPdf}
                onClick={openPdfExportModal}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition-colors"
              >
                {exportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
                ) : (
                  <FileDown className="w-3.5 h-3.5 text-[#D0D0D0]" />
                )}
                <span>Export PDF</span>
              </button>

              {/* Multi-Format Export Dropdown Menu (EPUB, HTML, PDF, Markdown) */}
              <div ref={exportMenuRef} className="relative">
                <button
                  type="button"
                  disabled={exportingPdf}
                  aria-haspopup="menu"
                  aria-expanded={exportMenuOpen}
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition-colors ${
                    exportMenuOpen
                      ? 'bg-[#181818] border-[#808080] text-[#D0D0D0]'
                      : 'bg-[var(--bg-elevated)] hover:border-[#52525B] border-[var(--border-hairline)] text-[var(--text-primary)]'
                  }`}
                >
                  {exportingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
                  ) : (
                    <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  )}
                  <span>Export</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-150 ${
                      exportMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <AnimatePresence>
                  {exportMenuOpen && (
                    <motion.div
                      role="menu"
                      aria-label="Export note formats"
                      initial={{ opacity: 0, y: -6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute right-0 mt-2 w-60 z-30 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-xl p-1.5 space-y-0.5"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleExportEpub}
                        className="w-full min-h-[42px] px-2.5 py-2 rounded-lg text-left hover:bg-[var(--bg-elevated)] transition-colors flex items-start gap-2.5"
                      >
                        <BookMarked className="w-4 h-4 text-[#D0D0D0] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[var(--text-primary)] whitespace-nowrap">
                            EPUB E-Book (.epub)
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            Reflowable e-reader book with TOC
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleExportHtml}
                        className="w-full min-h-[42px] px-2.5 py-2 rounded-lg text-left hover:bg-[var(--bg-elevated)] transition-colors flex items-start gap-2.5"
                      >
                        <FileCode2 className="w-4 h-4 text-[#D0D0D0] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[var(--text-primary)] whitespace-nowrap">
                            HTML Webpage (.html)
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            Standalone styled HTML5 document
                          </p>
                        </div>
                      </button>

                      <div className="my-1 border-t border-[var(--border-hairline)]" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={openPdfExportModal}
                        className="w-full min-h-[42px] px-2.5 py-2 rounded-lg text-left hover:bg-[var(--bg-elevated)] transition-colors flex items-start gap-2.5"
                      >
                        <FileDown className="w-4 h-4 text-[#D0D0D0] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[var(--text-primary)] whitespace-nowrap">
                            Styled PDF (.pdf)
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            Preview layout, fonts &amp; print A4/Letter
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleExportMarkdown}
                        className="w-full min-h-[42px] px-2.5 py-2 rounded-lg text-left hover:bg-[var(--bg-elevated)] transition-colors flex items-start gap-2.5"
                      >
                        <FileText className="w-4 h-4 text-[#D0D0D0] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[var(--text-primary)] whitespace-nowrap">
                            Markdown (.md)
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            Plain structured Markdown source
                          </p>
                        </div>
                      </button>

                      <div className="my-1 border-t border-[var(--border-hairline)]" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setArchiveModalOpen(true);
                        }}
                        className="w-full min-h-[42px] px-2.5 py-2 rounded-lg text-left hover:bg-[var(--bg-elevated)] transition-colors flex items-start gap-2.5"
                      >
                        <FileJson className="w-4 h-4 text-[#D0D0D0] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[var(--text-primary)] whitespace-nowrap">
                            Collection PDF / JSON Archive
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            Export notes, summaries &amp; flashcards
                          </p>
                        </div>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Note'}
              </button>
            </div>
          </div>

          {/* Animated Note Document Body (Smooth Directional Slide & Fade on Note Switch) */}
          <div className="relative overflow-hidden flex-1 flex flex-col">
            <AnimatePresence mode="wait" initial={false} custom={switchDirection}>
              <motion.div
                key={selectedId || 'new-note'}
                custom={switchDirection}
                variants={noteSlideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.19, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-col gap-4 flex-1"
              >
                <div className="flex items-baseline justify-between gap-3 flex-wrap">
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Note title..."
                    className="flex-1 min-w-[200px] bg-transparent font-display text-xl font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                  <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums shrink-0">
                    {wordCount} words · {Math.max(1, Math.ceil(wordCount / 200))} min read
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Subject (e.g. Physics)"
                    className="h-11 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                  />
                  <input
                    value={folder}
                    onChange={(e) => setFolder(e.target.value)}
                    placeholder="Folder (e.g. STEM Core)"
                    className="h-11 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                  />
                  <input
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="Tags (comma-separated)"
                    className="h-11 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                  />
                </div>

                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={viewport === 'mobile' ? 10 : 14}
                  placeholder="Write key definitions, proofs, lecture takeaways, and formulas..."
                  className="w-full flex-1 p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] leading-relaxed placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF] resize-y"
                />

                {aiSummary && (
                  <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[#292929] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#D0D0D0] inline-flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        AI Note Summary
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setContent((prev) => `${prev.trim()}\n\n--- AI SUMMARY ---\n${aiSummary}`);
                          setAiSummary(null);
                          setFeedback('Summary appended to your note — tap Save Note to sync.');
                        }}
                        className="text-xs font-medium text-[#D0D0D0] hover:underline"
                      >
                        Append to Note
                      </button>
                    </div>
                    <p className="text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                      {aiSummary}
                    </p>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {feedback && (
            <p className="text-[#FFFFFF] font-medium">{feedback}</p>
          )}
        </form>
      </div>

      {/* Cleanly Styled Study Note PDF Preview & Export Modal */}
      {pdfModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Export Study Note as PDF"
        >
          <div
            onClick={() => !exportingPdf && setPdfModalOpen(false)}
            className="absolute inset-0 bg-black/75"
          />
          <div className="relative z-10 w-full max-w-4xl max-h-[90vh] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Export Study Note as Styled PDF
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Preview formatting and typography before downloading your document
                </p>
              </div>
              <button
                type="button"
                aria-label="Close export modal"
                onClick={() => !exportingPdf && setPdfModalOpen(false)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body: Controls + Live Styled Paper Sheet */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto">
              {/* Left: PDF Style Options */}
              <div className="lg:col-span-4 p-5 border-b lg:border-b-0 lg:border-r border-[var(--border-hairline)] space-y-5">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">Typography Style</p>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                    {(
                      [
                        ['sans', 'Sans'],
                        ['serif', 'Serif'],
                        ['mono', 'Mono'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPdfFontStyle(id)}
                        className={`min-h-[36px] rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                          pdfFontStyle === id
                            ? 'bg-[#FFFFFF] text-[#000000]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">Paper Format</p>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                    {(
                      [
                        ['A4', 'A4 (210 × 297mm)'],
                        ['LETTER', 'US Letter'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPdfPageSize(id)}
                        className={`min-h-[36px] px-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                          pdfPageSize === id
                            ? 'bg-[#FFFFFF] text-[#000000]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">Document Sections</p>
                  <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={pdfIncludeMeta}
                      onChange={(e) => setPdfIncludeMeta(e.target.checked)}
                      className="w-4 h-4 rounded accent-[#FFFFFF]"
                    />
                    <span>Include subject, folder, author &amp; tags</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={pdfIncludeFooter}
                      onChange={(e) => setPdfIncludeFooter(e.target.checked)}
                      className="w-4 h-4 rounded accent-[#FFFFFF]"
                    />
                    <span>Include running footer &amp; page numbers</span>
                  </label>
                  {previewHeadings.length > 0 && (
                    <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={pdfIncludeToc}
                        onChange={(e) => setPdfIncludeToc(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#FFFFFF]"
                      />
                      <span className="tabular-nums">
                        Include Table of Contents ({previewHeadings.length} headings)
                      </span>
                    </label>
                  )}
                  {aiSummary && (
                    <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={pdfIncludeAiSummary}
                        onChange={(e) => setPdfIncludeAiSummary(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#FFFFFF]"
                      />
                      <span>Append AI Executive Summary</span>
                    </label>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={handleExportPdf}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-50 transition-colors"
                  >
                    {exportingPdf ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileDown className="w-4 h-4" />
                    )}
                    {exportingPdf ? 'Generating PDF...' : `Download ${pdfPageSize} PDF`}
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintPdf}
                    className="w-full min-h-[40px] px-4 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    Print / Save PDF (Offline)
                  </button>
                </div>
              </div>

              {/* Right: Live Styled Paper Preview */}
              <div className="lg:col-span-8 p-5 bg-[var(--bg-canvas)] overflow-y-auto max-h-[65vh]">
                <div
                  className={`mx-auto max-w-[600px] bg-[#FFFFFF] text-[#000000] rounded-xl shadow-lg border border-[#D0D0D0] p-7 sm:p-9 space-y-3 ${
                    pdfFontStyle === 'serif'
                      ? 'font-serif'
                      : pdfFontStyle === 'mono'
                        ? 'font-mono'
                        : 'font-sans'
                  }`}
                >
                  <div className="text-[10px] font-sans tracking-wide text-[#A1A1AA]">
                    <span className="font-bold text-[#000000]">
                      SCARVEX EDU AI
                    </span>
                    {' · '}Study Notes{' · '}
                    {new Date().toLocaleDateString('en-US', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    })}
                  </div>

                  <h4 className="text-xl font-bold text-[#000000] leading-snug">
                    {title.trim() || 'Untitled Study Note'}
                  </h4>

                  {pdfIncludeMeta && (
                    <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
                      Subject: {subject.trim() || 'General'} · Folder: {folder.trim() || 'Core Notes'} ·
                      Prepared by: {profile?.displayName || 'SCARVEX Scholar'}
                      {parsedTags.length > 0 ? ` · Tags: ${parsedTags.join(', ')}` : ''}
                    </p>
                  )}

                  <div className="border-b-2 border-[#000000] pt-1" />

                  {pdfIncludeToc && previewHeadings.length > 0 && (
                    <div className="my-2.5 p-3 rounded-lg bg-[#D0D0D0]/20 border border-[#D0D0D0] space-y-1">
                      <p className="text-[10px] font-sans font-bold uppercase tracking-wider text-[#000000]">
                        Contents
                      </p>
                      <ul className="space-y-0.5">
                        {previewHeadings.map((h, i) => (
                          <li
                            key={`toc-${i}`}
                            className={`text-[11px] text-[#303030] leading-snug ${
                              h.level === 1
                                ? 'font-semibold text-[#000000]'
                                : h.level === 2
                                  ? 'pl-3'
                                  : 'pl-6 text-[#A1A1AA]'
                            }`}
                          >
                            {h.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="space-y-1 pt-2">
                    {content.trim() ? (
                      renderStyledPreviewLines(content)
                    ) : (
                      <p className="text-xs italic text-[#A1A1AA]">
                        No study content recorded in this note yet.
                      </p>
                    )}
                  </div>

                  {pdfIncludeAiSummary && aiSummary && (
                    <div className="pt-4 mt-4 border-t border-[#D0D0D0] space-y-1.5">
                      <p className="text-xs font-bold text-[#000000]">AI Executive Summary</p>
                      <div className="space-y-1">{renderStyledPreviewLines(aiSummary)}</div>
                    </div>
                  )}

                  {pdfIncludeFooter && (
                    <div className="pt-6 mt-6 border-t border-[#D0D0D0] flex items-center justify-between text-[10px] font-sans text-[#A1A1AA]">
                      <span className="truncate">
                        SCARVEX EDU AI · {subject.trim() || 'General'} ·{' '}
                        {(title.trim() || 'Untitled Study Note').slice(0, 42)}
                      </span>
                      <span className="shrink-0 tabular-nums">Page 1 of 1</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <StudyArchiveExportModal
        open={archiveModalOpen}
        onClose={() => setArchiveModalOpen(false)}
        viewport={viewport}
        initialFolderFilter={folderFilter}
        initialTitle={
          folderFilter === 'All'
            ? 'SCARVEX Study Notes & Collections'
            : `SCARVEX Notes — ${folderFilter}`
        }
      />
    </div>
  );
}
