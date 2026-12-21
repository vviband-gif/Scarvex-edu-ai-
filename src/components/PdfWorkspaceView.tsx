import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  BookOpen,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  FileDown,
  FileText,
  Highlighter,
  Layers,
  ListChecks,
  Loader2,
  Music,
  NotebookPen,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  generateAiFlashcards,
  generateAiPdfStudyPack,
  generateAiQuiz,
  loadLibraryPdfAttachment,
} from '../lib/aiClient';
import { loadPdfBlob, savePdfBlob } from '../lib/localCache';
import {
  buildFormattedPdfSummaryNote,
  downloadMarkdownNote,
  HIGHLIGHT_META,
  slugifyFilename,
} from '../lib/pdfSummaryExport';
import { exportFormattedSummaryNotePdf } from '../lib/studyArchiveExport';
import { EmptyStateCard, ErrorStateCard } from './PremiumUiPrimitives';
import { prepareQuizAttempt } from '../lib/shuffle';
import type { MusicStudioLaunchSeed } from '../types/music';
import {
  HighlightColor,
  PdfAnnotation,
  PdfDocument,
  PdfTopicStep,
  QuizQuestion,
  QuizRecord,
  ViewportMode,
} from '../types/study';
import { StudyArchiveExportModal } from './StudyArchiveExportModal';
import { runDeepPdfAnalysis, type DeepPdfAnalysisResult } from '../lib/nextGenClient';
import { recordVerifiedProgressEvent } from '../lib/progressTracker';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type PackTab =
  | 'annotations'
  | 'deep_ocr'
  | 'topics'
  | 'summary'
  | 'chapters'
  | 'questions'
  | 'definitions'
  | 'formulas'
  | 'revision'
  | 'mindmap'
  | 'quiz'
  | 'flashcards';

const HIGHLIGHT_COLORS: HighlightColor[] = ['purple', 'amber', 'emerald', 'sky'];

interface PdfWorkspaceViewProps {
  viewport: ViewportMode;
  initialPdfId?: string;
  initialPage?: number;
  onOpenPdfTutor?: (pdfId: string) => void;
  onAskInAssistant?: (pdfId: string) => void;
  onLaunchQuiz?: (quiz: QuizRecord) => void;
  onOpenNotes?: () => void;
  onTurnIntoSong?: (seed: MusicStudioLaunchSeed) => void;
  onOpenPodcast?: (seed: { title: string; text: string }) => void;
  onOpenStoryVideo?: (seed: { title: string; text: string }) => void;
}

/** Splits page text so matching highlighted passages render with colored marks. */
function renderHighlightedPageText(text: string, pageAnnotations: PdfAnnotation[]): React.ReactNode {
  const highlights = pageAnnotations.filter((a) => a.highlightedText.trim().length >= 2);
  if (highlights.length === 0) return text;

  const lowerText = text.toLowerCase();
  const spans: { start: number; end: number; color: HighlightColor; note: string }[] = [];

  for (const ann of highlights) {
    const needle = ann.highlightedText.trim().toLowerCase();
    const idx = lowerText.indexOf(needle);
    if (idx === -1) continue;
    const end = idx + needle.length;
    const overlaps = spans.some((s) => idx < s.end && end > s.start);
    if (!overlaps) {
      spans.push({ start: idx, end, color: ann.color, note: ann.note });
    }
  }

  if (spans.length === 0) return text;
  spans.sort((a, b) => a.start - b.start);

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  spans.forEach((sp, i) => {
    if (sp.start > cursor) {
      nodes.push(<React.Fragment key={`t_${i}`}>{text.slice(cursor, sp.start)}</React.Fragment>);
    }
    nodes.push(
      <mark
        key={`m_${i}`}
        title={sp.note || HIGHLIGHT_META[sp.color].label}
        className={HIGHLIGHT_META[sp.color].markClass}
      >
        {text.slice(sp.start, sp.end)}
      </mark>,
    );
    cursor = sp.end;
  });
  if (cursor < text.length) {
    nodes.push(<React.Fragment key="t_end">{text.slice(cursor)}</React.Fragment>);
  }
  return nodes;
}

export function PdfWorkspaceView({
  viewport,
  initialPdfId,
  initialPage = 1,
  onOpenPdfTutor,
  onAskInAssistant,
  onLaunchQuiz,
  onOpenNotes,
  onTurnIntoSong,
  onOpenPodcast,
  onOpenStoryVideo,
}: PdfWorkspaceViewProps) {
  const {
    activeUid,
    profile,
    pdfs,
    offlineMode,
    savePdfDocument,
    updatePdfStudyPack,
    updatePdfAnnotations,
    deletePdfDocument,
    saveNote,
    saveQuiz,
    createDeck,
    awardXp,
  } = useStudy();
  const [deepAnalysis, setDeepAnalysis] = useState<DeepPdfAnalysisResult | null>(null);
  const [deepMeta, setDeepMeta] = useState<{ model: string; ocrPages: number[] } | null>(null);
  const [deepLoading, setDeepLoading] = useState(false);
  const openTutorHandler = onOpenPdfTutor ?? onAskInAssistant;

  const [selectedPdfId, setSelectedPdfId] = useState<string>(initialPdfId || pdfs[0]?.id || '');
  const [pageNum, setPageNum] = useState<number>(initialPage);
  const [zoom, setZoom] = useState<number>(1.0);
  const [uploading, setUploading] = useState(false);
  const [generatingPack, setGeneratingPack] = useState(false);
  const [topicActionBusy, setTopicActionBusy] = useState<string | null>(null);
  const [packActionStatus, setPackActionStatus] = useState<string | null>(null);
  const [flippedCardIdx, setFlippedCardIdx] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [packTab, setPackTab] = useState<PackTab>('annotations');
  const [inspectorOpen, setInspectorOpen] = useState(viewport !== 'mobile');
  const [hasBinaryCanvas, setHasBinaryCanvas] = useState(false);
  const [readerMode, setReaderMode] = useState<'canvas' | 'highlight'>('canvas');

  // Highlight & Annotation capture state
  const [selectedPassage, setSelectedPassage] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [draftColor, setDraftColor] = useState<HighlightColor>('purple');
  const [manualFormOpen, setManualFormOpen] = useState(false);
  const [annotationPageFilter, setAnnotationPageFilter] = useState<'all' | 'current'>('all');
  const [annotationColorFilter, setAnnotationColorFilter] = useState<HighlightColor | 'all'>('all');
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');

  // Export Summary Note Modal state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportTitle, setExportTitle] = useState('');
  const [exportSubject, setExportSubject] = useState('General');
  const [exportGroupBy, setExportGroupBy] = useState<'page' | 'category'>('page');
  const [exportIncludePack, setExportIncludePack] = useState(true);
  const [exportSaving, setExportSaving] = useState(false);
  const [exportingSummaryPdf, setExportingSummaryPdf] = useState(false);
  const [archiveExportOpen, setArchiveExportOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [savedToNotesDone, setSavedToNotesDone] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);
  const summaryArchiveSelection = useMemo(
    () => ({
      includeNotes: true,
      includeDecks: false,
      includeQuizzes: false,
      includePdfs: true,
      includeEvents: false,
      includeHomework: false,
    }),
    [],
  );

  // Randomized Practice Quiz state inside PDF Study Pack
  const [shuffledPractice, setShuffledPractice] = useState<QuizQuestion[]>([]);
  const [practiceAnswers, setPracticeAnswers] = useState<Record<number, number>>({});
  const [practiceSubmitted, setPracticeSubmitted] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textPaneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialPdfId) {
      setSelectedPdfId(initialPdfId);
      setPageNum(initialPage);
    }
  }, [initialPdfId, initialPage]);

  useEffect(() => {
    if (!selectedPdfId && pdfs.length > 0) {
      setSelectedPdfId(pdfs[0].id);
    }
  }, [pdfs, selectedPdfId]);

  const activePdf: PdfDocument | null = useMemo(
    () => pdfs.find((p) => p.id === selectedPdfId) ?? null,
    [pdfs, selectedPdfId],
  );

  const annotations: PdfAnnotation[] = useMemo(
    () => (Array.isArray(activePdf?.annotations) ? activePdf.annotations : []),
    [activePdf],
  );

  const currentPageAnnotations = useMemo(
    () => annotations.filter((a) => a.page === pageNum),
    [annotations, pageNum],
  );

  const filteredAnnotations = useMemo(() => {
    return annotations
      .filter((a) => (annotationPageFilter === 'current' ? a.page === pageNum : true))
      .filter((a) => (annotationColorFilter === 'all' ? true : a.color === annotationColorFilter))
      .sort((a, b) => a.page - b.page || b.createdAt - a.createdAt);
  }, [annotations, annotationPageFilter, annotationColorFilter, pageNum]);

  // Reset transient selection when switching page or document
  useEffect(() => {
    setSelectedPassage('');
    setEditingAnnId(null);
  }, [activePdf?.id, pageNum]);

  // Re-shuffle PDF practice quiz whenever study pack changes or opens
  useEffect(() => {
    if (activePdf?.studyPack?.practiceQuiz?.length) {
      setShuffledPractice(prepareQuizAttempt(activePdf.studyPack.practiceQuiz));
      setPracticeAnswers({});
      setPracticeSubmitted(false);
    } else {
      setShuffledPractice([]);
    }
  }, [activePdf?.id, activePdf?.studyPack]);

  // Render PDF binary page to canvas from IndexedDB when available
  useEffect(() => {
    let cancelled = false;
    async function renderPage() {
      if (!activePdf) {
        setHasBinaryCanvas(false);
        return;
      }
      const buffer = await loadPdfBlob(activePdf.id).catch(() => null);
      if (cancelled || !buffer || !canvasRef.current) {
        setHasBinaryCanvas(false);
        return;
      }
      try {
        const loadingTask = pdfjsLib.getDocument({ data: buffer.slice(0) });
        const pdf = await loadingTask.promise;
        const safePage = Math.min(Math.max(1, pageNum), pdf.numPages);
        const page = await pdf.getPage(safePage);
        const viewportPdf = page.getViewport({ scale: zoom * 1.25 });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        canvas.width = viewportPdf.width;
        canvas.height = viewportPdf.height;
        await page.render({ canvasContext: ctx, viewport: viewportPdf, canvas }).promise;
        if (!cancelled) setHasBinaryCanvas(true);
      } catch {
        if (!cancelled) setHasBinaryCanvas(false);
      }
    }
    renderPage();
    return () => {
      cancelled = true;
    };
  }, [activePdf, pageNum, zoom, readerMode]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please select a valid .pdf document.');
      return;
    }

    setUploading(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer.slice(0) }).promise;
      const totalPages = pdf.numPages;
      const maxExtract = Math.min(totalPages, 35);
      const extractedPages: string[] = [];

      for (let i = 1; i <= maxExtract; i++) {
        const pg = await pdf.getPage(i);
        const content = await pg.getTextContent();
        const text = content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        extractedPages.push(text || `[Page ${i} contains visual/scanned content]`);
      }

      const pdfId = `pdf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      await savePdfBlob(pdfId, arrayBuffer);

      const saved = await savePdfDocument({
        id: pdfId,
        title: file.name.replace(/\.pdf$/i, ''),
        fileName: file.name,
        pageCount: totalPages,
        fileSizeBytes: file.size,
        extractedPages,
        studyPack: null,
        annotations: [],
      });

      setSelectedPdfId(saved.id);
      setPageNum(1);
      await awardXp(25, {
        pdfSession: true,
        actionType: 'pdf_session',
        eventKey: `pdf_upload_${saved.id}`,
        reason: `Uploaded PDF "${saved.title}"`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse PDF document.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleGenerateStudyPack = async () => {
    if (!activePdf) return;
    setError(null);
    setPackActionStatus(null);
    setGeneratingPack(true);
    try {
      const pdfFile = await loadLibraryPdfAttachment(
        activePdf.id,
        activePdf.fileName,
        activePdf.pageCount,
      );
      const pack = await generateAiPdfStudyPack({
        title: activePdf.title,
        pages: activePdf.extractedPages,
        pdfFile,
        offlineMode,
      });
      await updatePdfStudyPack(activePdf.id, pack);
      setFlippedCardIdx({});
      setPackTab(pack.topicBreakdown && pack.topicBreakdown.length > 0 ? 'topics' : 'summary');
      setInspectorOpen(true);
      await awardXp(40, {
        lessonCompleted: true,
        pdfSession: true,
        actionType: 'pdf_session',
        eventKey: `pdf_pack_${activePdf.id}`,
        reason: `Generated Deep Step-by-Step Study Pack for "${activePdf.title}"`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate PDF study pack.');
    } finally {
      setGeneratingPack(false);
    }
  };

  const handleGenerateQuizFromPdf = async (focusTopic?: PdfTopicStep) => {
    if (!activePdf) return;
    const busyKey = focusTopic ? `topic-quiz-${focusTopic.topicNumber}` : 'full-quiz';
    setError(null);
    setPackActionStatus(null);
    setTopicActionBusy(busyKey);
    try {
      const pdfFile = await loadLibraryPdfAttachment(
        activePdf.id,
        activePdf.fileName,
        activePdf.pageCount,
      );
      const basePagesText = (Array.isArray(activePdf.extractedPages) ? activePdf.extractedPages : [])
        .join('\n\n')
        .slice(0, 22000);
      const focusContext = focusTopic
        ? `FOCUS STRICTLY ON TOPIC ${focusTopic.topicNumber}: "${focusTopic.topicTitle}" (${focusTopic.pageRange}).\nTopic Overview: ${focusTopic.overview}\nStep-by-step points:\n${focusTopic.stepByStepExplanation.join('\n')}\n\nDocument excerpt:\n${basePagesText.slice(0, 12000)}`
        : basePagesText;

      const res = await generateAiQuiz({
        topic: focusTopic ? `${activePdf.title} — ${focusTopic.topicTitle}` : activePdf.title,
        sourceText: focusContext,
        sourceType: 'pdf',
        difficulty: 'Intermediate',
        count: focusTopic ? 5 : 8,
        pdfFile,
        offlineMode,
      });

      const saved = await saveQuiz({
        title: res.title || (focusTopic ? `${focusTopic.topicTitle} Quiz` : `${activePdf.title} PDF Quiz`),
        sourceType: 'pdf',
        difficulty: 'Intermediate',
        score: 0,
        totalQuestions: res.questions.length,
        completed: false,
        timeSpentSec: 0,
        questions: res.questions,
      });

      await awardXp(20, { pdfSession: true });
      if (onLaunchQuiz) {
        onLaunchQuiz(saved);
      } else {
        setPackActionStatus(`Saved "${saved.title}" (${saved.totalQuestions} questions) to Quiz Engine.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate quiz from this PDF.');
    } finally {
      setTopicActionBusy(null);
    }
  };

  const handleGenerateFlashcardsFromPdf = async (focusTopic?: PdfTopicStep) => {
    if (!activePdf) return;
    const busyKey = focusTopic ? `topic-cards-${focusTopic.topicNumber}` : 'full-cards';
    setError(null);
    setPackActionStatus(null);
    setTopicActionBusy(busyKey);
    try {
      const pdfFile = await loadLibraryPdfAttachment(
        activePdf.id,
        activePdf.fileName,
        activePdf.pageCount,
      );
      const basePagesText = (Array.isArray(activePdf.extractedPages) ? activePdf.extractedPages : [])
        .join('\n\n')
        .slice(0, 18000);
      const focusContext = focusTopic
        ? `FOCUS STRICTLY ON TOPIC ${focusTopic.topicNumber}: "${focusTopic.topicTitle}" (${focusTopic.pageRange}).\nOverview: ${focusTopic.overview}\nSteps:\n${focusTopic.stepByStepExplanation.join('\n')}\n\nPDF context:\n${basePagesText.slice(0, 10000)}`
        : basePagesText;

      const res = await generateAiFlashcards({
        title: focusTopic ? `${focusTopic.topicTitle} (${activePdf.title})` : activePdf.title,
        sourceText: focusContext,
        mood: 'Focused',
        count: focusTopic ? 6 : 10,
        pdfFile,
        offlineMode,
      });

      const topicsSummary =
        res.analyzedTopics && res.analyzedTopics.length > 0
          ? `Topics analyzed: ${res.analyzedTopics.join(', ')}`
          : `Generated from full PDF analysis of ${activePdf.title}.`;

      const created = await createDeck({
        title: res.deckTitle || (focusTopic ? focusTopic.topicTitle : `${activePdf.title} Flashcards`),
        subject: res.subject || 'General',
        description: topicsSummary,
        difficulty: 'Intermediate',
        tags: ['pdf-analysis', ...(focusTopic ? ['topic-deck'] : ['full-pdf'])],
        initialCards: res.cards,
      });

      await awardXp(20, { pdfSession: true });
      setPackActionStatus(
        `Saved "${created.title}" (${res.cards.length} flashcards) to Flashcard Studio.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate flashcards from this PDF.');
    } finally {
      setTopicActionBusy(null);
    }
  };

  const handleSavePackFlashcards = async () => {
    if (!activePdf?.studyPack?.flashcards?.length) return;
    setError(null);
    setTopicActionBusy('save-pack-cards');
    try {
      const cards = activePdf.studyPack.flashcards;
      const created = await createDeck({
        title: `${activePdf.title} — Study Pack Cards`,
        subject: 'PDF Study Pack',
        description: `Step-by-step flashcards extracted directly from "${activePdf.title}".`,
        difficulty: 'Intermediate',
        tags: ['pdf-study-pack', 'ai-deck'],
        initialCards: cards.map((c) => ({
          front: c.front,
          back: c.back,
          hint: c.hint || (c.topic ? `Topic: ${c.topic}` : ''),
        })),
      });
      await awardXp(15, { pdfSession: true });
      setPackActionStatus(`Saved "${created.title}" (${cards.length} cards) to Flashcard Studio.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save flashcard deck.');
    } finally {
      setTopicActionBusy(null);
    }
  };

  const handleRetryPractice = () => {
    if (!activePdf?.studyPack?.practiceQuiz) return;
    setShuffledPractice(prepareQuizAttempt(activePdf.studyPack.practiceQuiz, true));
    setPracticeAnswers({});
    setPracticeSubmitted(false);
  };

  const captureTextSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const raw = sel.toString().replace(/\s+/g, ' ').trim();
    if (raw.length < 3) return;
    if (textPaneRef.current && sel.anchorNode && !textPaneRef.current.contains(sel.anchorNode)) {
      return;
    }
    setSelectedPassage(raw.slice(0, 1000));
  };

  const handleAddAnnotation = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activePdf) return;
    const text = selectedPassage.trim();
    const note = draftNote.trim();
    if (!text && !note) return;

    const newItem: PdfAnnotation = {
      id: `ann_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      page: pageNum,
      highlightedText: text,
      note,
      color: draftColor,
      createdAt: Date.now(),
    };

    const next = [newItem, ...annotations].slice(0, 100);
    await updatePdfAnnotations(activePdf.id, next);
    setSelectedPassage('');
    setDraftNote('');
    setManualFormOpen(false);
    setPackTab('annotations');
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }
    await awardXp(5);
  };

  const handleDeleteAnnotation = async (annId: string) => {
    if (!activePdf) return;
    const next = annotations.filter((a) => a.id !== annId);
    await updatePdfAnnotations(activePdf.id, next);
  };

  const handleSaveEditedAnnotation = async (annId: string) => {
    if (!activePdf) return;
    const next = annotations.map((a) =>
      a.id === annId ? { ...a, note: editingNoteText.trim().slice(0, 1200) } : a,
    );
    await updatePdfAnnotations(activePdf.id, next);
    setEditingAnnId(null);
    setEditingNoteText('');
  };

  const openExportModal = () => {
    if (!activePdf) return;
    setExportTitle(`${activePdf.title} — Summary Note`);
    setExportSubject('General');
    setExportIncludePack(Boolean(activePdf.studyPack));
    setExportStatus(null);
    setSavedToNotesDone(false);
    setCopiedMarkdown(false);
    setExportModalOpen(true);
  };

  const formattedSummaryMarkdown = useMemo(() => {
    if (!activePdf || !exportModalOpen) return '';
    return buildFormattedPdfSummaryNote({
      pdf: activePdf,
      annotations,
      noteTitle: exportTitle || `${activePdf.title} — Summary Note`,
      groupBy: exportGroupBy,
      includeStudyPack: exportIncludePack && Boolean(activePdf.studyPack),
    });
  }, [activePdf, annotations, exportModalOpen, exportTitle, exportGroupBy, exportIncludePack]);

  const handleSaveSummaryToNotes = async () => {
    if (!activePdf || !formattedSummaryMarkdown) return;
    setExportSaving(true);
    setExportStatus(null);
    try {
      const usedCategories = Array.from(
        new Set(annotations.map((a) => HIGHLIGHT_META[a.color].shortLabel.toLowerCase())),
      );
      await saveNote({
        title: exportTitle.trim() || `${activePdf.title} — Summary Note`,
        subject: exportSubject.trim() || 'General',
        folder: 'PDF Summaries',
        tags: ['pdf-highlights', 'annotations', ...usedCategories].slice(0, 10),
        content: formattedSummaryMarkdown,
      });
      await awardXp(15);
      setSavedToNotesDone(true);
      setExportStatus('Saved formatted summary note to Study Notes (Folder: PDF Summaries).');
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Unable to save summary note.');
    } finally {
      setExportSaving(false);
    }
  };

  const handleDownloadMarkdown = () => {
    if (!activePdf || !formattedSummaryMarkdown) return;
    const fname = `${slugifyFilename(exportTitle || activePdf.title)}.md`;
    downloadMarkdownNote(fname, formattedSummaryMarkdown);
    setExportStatus(`Downloaded ${fname}`);
  };

  const handleDownloadSummaryPdf = async () => {
    if (!activePdf || !formattedSummaryMarkdown) return;
    setExportingSummaryPdf(true);
    setExportStatus(null);
    try {
      const { filename, usedOfflineFallback } = await exportFormattedSummaryNotePdf({
        title: exportTitle.trim() || `${activePdf.title} — Summary Note`,
        subject: exportSubject.trim() || 'General',
        author: profile?.displayName || 'SCARVEX Scholar',
        markdownContent: formattedSummaryMarkdown,
        pdf: exportIncludePack ? activePdf : null,
        offlineMode,
      });
      setExportStatus(
        usedOfflineFallback
          ? 'Opened offline monochrome print-to-PDF dialog for your summary.'
          : `Downloaded formatted PDF (${filename}).`,
      );
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Unable to export formatted PDF.');
    } finally {
      setExportingSummaryPdf(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!formattedSummaryMarkdown) return;
    try {
      await navigator.clipboard.writeText(formattedSummaryMarkdown);
      setCopiedMarkdown(true);
      setExportStatus('Copied formatted summary note to clipboard.');
      setTimeout(() => setCopiedMarkdown(false), 2500);
    } catch {
      setExportStatus('Copy blocked by browser — use Download .md or Save to Study Notes.');
    }
  };

  const handleRunDeepOcrAnalysis = async () => {
    if (!activePdf || deepLoading) return;
    setDeepLoading(true);
    setError(null);
    setPackTab('deep_ocr');
    try {
      const basePages = Array.isArray(activePdf.extractedPages) && activePdf.extractedPages.length > 0
        ? activePdf.extractedPages.slice(0, 20).map((text, idx) => ({ pageNumber: idx + 1, text: text || '' }))
        : [{ pageNumber: 1, text: activePdf.studyPack?.fullSummary || '' }];

      const pagesPayload: Array<{ pageNumber: number; text: string; imageBase64?: string; mimeType?: string }> =
        basePages.map((p) => ({ ...p }));

      // For low-text/scanned pages (<90 chars), render page via pdfjs-dist for Vision OCR
      const lowTextIndices = pagesPayload
        .map((p, idx) => (p.text.trim().length < 90 ? idx : -1))
        .filter((i) => i >= 0)
        .slice(0, 5);

      if (lowTextIndices.length > 0) {
        const buf = await loadPdfBlob(activePdf.id).catch(() => null);
        if (buf) {
          const pdfDoc = await pdfjsLib.getDocument({ data: buf }).promise;
          for (const idx of lowTextIndices) {
            const pNum = pagesPayload[idx].pageNumber;
            if (pNum <= pdfDoc.numPages) {
              const page = await pdfDoc.getPage(pNum);
              const vp = page.getViewport({ scale: 1.35 });
              const c = document.createElement('canvas');
              c.width = Math.min(1280, Math.round(vp.width));
              c.height = Math.min(1680, Math.round(vp.height));
              const cCtx = c.getContext('2d');
              if (cCtx) {
                await page.render({ canvasContext: cCtx, viewport: vp, canvas: c } as Parameters<typeof page.render>[0]).promise;
                pagesPayload[idx].imageBase64 = c.toDataURL('image/jpeg', 0.82);
                pagesPayload[idx].mimeType = 'image/jpeg';
              }
            }
          }
        }
      }

      const res = await runDeepPdfAnalysis({
        title: activePdf.title,
        language: profile?.preferredLanguage || 'English',
        pages: pagesPayload,
      });
      setDeepAnalysis(res.analysis);
      setDeepMeta({ model: res.meta.model, ocrPages: res.meta.ocrPagesProcessed });
      if (activeUid) {
        recordVerifiedProgressEvent(activeUid, {
          category: 'pdf',
          title: `Deep Analysis: ${activePdf.title}`,
          subject: 'PDF Study',
          completed: true,
        });
      }
      await awardXp(20, { pdfSession: true, reason: `PDF Deep OCR: ${activePdf.title}` });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deep PDF OCR analysis failed.');
    } finally {
      setDeepLoading(false);
    }
  };

  const renderStudyPackPanel = () => {
    if (!activePdf) return null;
    const pack = activePdf.studyPack;

    const allTabs: [PackTab, string, boolean][] = [
      ['annotations', `Annotations (${annotations.length})`, true],
      ['deep_ocr', 'Deep OCR & Citations', true],
      [
        'topics',
        `Step-by-Step Topics${pack?.topicBreakdown?.length ? ` (${pack.topicBreakdown.length})` : ''}`,
        Boolean(pack),
      ],
      ['summary', 'Summary', Boolean(pack)],
      ['chapters', 'Chapters', Boolean(pack)],
      ['questions', 'Questions', Boolean(pack)],
      ['definitions', 'Definitions', Boolean(pack)],
      ['formulas', 'Formulas', Boolean(pack)],
      ['revision', 'Revision', Boolean(pack)],
      ['mindmap', 'Mind Map', Boolean(pack)],
      ['quiz', 'Practice Quiz', Boolean(pack)],
      [
        'flashcards',
        `Flashcards${pack?.flashcards?.length ? ` (${pack.flashcards.length})` : ''}`,
        Boolean(pack),
      ],
    ];

    return (
      <div className="flex flex-col h-full min-h-0">
        <div className="p-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Annotations &amp; AI Study Pack
            </h3>
            <p className="text-[11px] text-[var(--text-muted)] truncate max-w-[240px]">
              {activePdf.title}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {openTutorHandler && (
              <button
                type="button"
                onClick={() => openTutorHandler(activePdf.id)}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Bot className="w-3.5 h-3.5 text-[#D0D0D0]" />
                PDF Tutor
              </button>
            )}
            {onTurnIntoSong && (
              <button
                type="button"
                onClick={() =>
                  onTurnIntoSong({
                    sourceType: 'pdf',
                    topic: activePdf.title,
                    sourceTitle: activePdf.title,
                    pdfId: activePdf.id,
                  })
                }
                className="min-h-[38px] px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#808080] text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Music className="w-3.5 h-3.5 text-[#FFFFFF]" />
                PDF to Song
              </button>
            )}
            {onOpenPodcast && (
              <button
                type="button"
                onClick={() =>
                  onOpenPodcast({
                    title: activePdf.title,
                    text:
                      activePdf.extractedPages.join('\n\n') ||
                      activePdf.studyPack?.fullSummary ||
                      activePdf.title,
                  })
                }
                className="min-h-[38px] px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                PDF to Podcast
              </button>
            )}
            {onOpenStoryVideo && (
              <button
                type="button"
                onClick={() =>
                  onOpenStoryVideo({
                    title: activePdf.title,
                    text:
                      activePdf.extractedPages.join('\n\n') ||
                      activePdf.studyPack?.fullSummary ||
                      activePdf.title,
                  })
                }
                className="min-h-[38px] px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                PDF to Story/Video
              </button>
            )}
            <button
              type="button"
              disabled={deepLoading}
              onClick={() => void handleRunDeepOcrAnalysis()}
              className="min-h-[38px] px-3 rounded-xl bg-[#181818] hover:border-[#FFFFFF] border border-[#52525B] text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition-colors"
            >
              {deepLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
              {deepLoading ? 'Analyzing OCR...' : 'Deep OCR Analysis'}
            </button>
            <button
              type="button"
              disabled={generatingPack}
              onClick={handleGenerateStudyPack}
              className="min-h-[38px] px-3 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {generatingPack ? 'Building...' : pack ? 'Regenerate Pack' : 'Generate Study Pack'}
            </button>
          </div>
        </div>

        {/* Inspector Tab Strip */}
        <div className="flex items-center gap-1 px-3 py-2 border-b border-[var(--border-hairline)] overflow-x-auto no-scrollbar">
          {allTabs.map(([id, label, available]) => (
            <button
              key={id}
              type="button"
              disabled={!available}
              onClick={() => setPackTab(id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap transition-colors ${
                packTab === id
                  ? 'bg-[#FFFFFF] text-[#000000] font-medium'
                  : available
                    ? 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] opacity-40 cursor-not-allowed'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
          {packTab === 'deep_ocr' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#111111] border border-[#292929] p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-[#FFFFFF]">Accurate PDF OCR &amp; Page-Cited Analysis</h4>
                  <p className="text-xs text-[#A1A1AA]">
                    Detects headings, formulas, tables, questions, and runs Vision OCR on scanned pages without inventing missing text.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={deepLoading}
                  onClick={() => void handleRunDeepOcrAnalysis()}
                  className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {deepLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {deepLoading ? 'Running Vision OCR...' : 'Run Deep OCR Analysis'}
                </button>
              </div>

              {deepMeta && (
                <div className="text-[11px] font-mono text-[#A1A1AA] px-1">
                  Model: {deepMeta.model} · Scanned Vision OCR Pages:{' '}
                  {deepMeta.ocrPages.length > 0 ? deepMeta.ocrPages.join(', ') : 'None required (text layer detected)'}
                </div>
              )}

              {deepAnalysis?.unreadableWarnings && deepAnalysis.unreadableWarnings.length > 0 && (
                <div className="rounded-xl bg-[#181818] border border-[#FFFFFF] p-3.5 space-y-1">
                  <p className="text-xs font-bold text-[#FFFFFF]">Unreadable / Unclear Page Warnings</p>
                  {deepAnalysis.unreadableWarnings.map((w, i) => (
                    <p key={i} className="text-xs text-[#E4E4E7]">
                      • {w}
                    </p>
                  ))}
                </div>
              )}

              {deepAnalysis ? (
                <div className="space-y-4">
                  {deepAnalysis.summary && (
                    <div className="rounded-xl bg-[#181818] border border-[#292929] p-4 space-y-1.5">
                      <h5 className="text-xs font-mono uppercase text-[#A1A1AA]">Grounded Summary</h5>
                      <p className="text-xs text-[#FFFFFF] leading-relaxed whitespace-pre-wrap">
                        {deepAnalysis.summary}
                      </p>
                    </div>
                  )}

                  {deepAnalysis.headings && deepAnalysis.headings.length > 0 && (
                    <div className="rounded-xl bg-[#181818] border border-[#292929] p-4 space-y-2">
                      <h5 className="text-xs font-mono uppercase text-[#A1A1AA]">Detected Headings &amp; Chapters</h5>
                      <div className="space-y-1.5">
                        {deepAnalysis.headings.map((h, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setPageNum(Math.max(1, Math.min(activePdf.pageCount, h.page)))}
                            className="w-full flex items-center justify-between text-left px-2.5 py-1.5 rounded-lg bg-[#111111] border border-[#292929] hover:border-[#FFFFFF] text-xs"
                          >
                            <span className="text-[#FFFFFF]">{h.title}</span>
                            <span className="font-mono text-[11px] text-[#A1A1AA]">[Page {h.page}]</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {deepAnalysis.formulas && deepAnalysis.formulas.length > 0 && (
                    <div className="rounded-xl bg-[#181818] border border-[#292929] p-4 space-y-2">
                      <h5 className="text-xs font-mono uppercase text-[#A1A1AA]">Detected Formulas &amp; Equations</h5>
                      {deepAnalysis.formulas.map((f, i) => (
                        <div key={i} className="p-2.5 rounded-lg bg-[#111111] border border-[#292929] space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="font-mono text-xs text-[#FFFFFF]">{f.expression}</span>
                            <span className="font-mono text-[11px] text-[#A1A1AA]">[Page {f.page}]</span>
                          </div>
                          <p className="text-[11px] text-[#A1A1AA]">{f.meaning}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {deepAnalysis.detectedQuestions && deepAnalysis.detectedQuestions.length > 0 && (
                    <div className="rounded-xl bg-[#181818] border border-[#292929] p-4 space-y-2">
                      <h5 className="text-xs font-mono uppercase text-[#A1A1AA]">Detected Questions in Document</h5>
                      {deepAnalysis.detectedQuestions.map((q, i) => (
                        <div key={i} className="p-2.5 rounded-lg bg-[#111111] border border-[#292929] text-xs text-[#E4E4E7]">
                          <span className="font-mono font-bold text-[#FFFFFF] mr-2">{q.number}</span>
                          {q.text} <span className="font-mono text-[#A1A1AA]">[Page {q.page}]</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {deepAnalysis.revisionPlan && deepAnalysis.revisionPlan.length > 0 && (
                    <div className="rounded-xl bg-[#181818] border border-[#292929] p-4 space-y-2">
                      <h5 className="text-xs font-mono uppercase text-[#A1A1AA]">Topic-Wise Revision Plan</h5>
                      {deepAnalysis.revisionPlan.map((step, i) => (
                        <div key={i} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#111111] border border-[#292929] text-xs">
                          <span className="text-[#FFFFFF]">{step.step}</span>
                          <span className="font-mono text-[11px] text-[#A1A1AA] shrink-0">
                            {step.focusPages} · {step.estimatedMinutes}m
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                !deepLoading && (
                  <div className="rounded-xl bg-[#181818] border border-[#292929] p-5 text-center text-xs text-[#A1A1AA]">
                    Click <strong>Run Deep OCR Analysis</strong> above to extract page-cited headings, formulas, tables, scanned-page Vision OCR text, and revision plans.
                  </div>
                )
              )}
            </div>
          )}

          {packTab === 'annotations' && (
            <div className="space-y-4">
              {/* Annotations Header & Export Summary Note CTA */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAnnotationPageFilter('all')}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs border transition-colors ${
                      annotationPageFilter === 'all'
                        ? 'bg-[#181818] border-[#808080] text-[#FFFFFF] font-medium'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    All Pages ({annotations.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnnotationPageFilter('current')}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs border transition-colors ${
                      annotationPageFilter === 'current'
                        ? 'bg-[#181818] border-[#808080] text-[#FFFFFF] font-medium'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    Page {pageNum} ({currentPageAnnotations.length})
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setManualFormOpen((v) => !v)}
                    className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    Add Note
                  </button>
                  <button
                    type="button"
                    disabled={annotations.length === 0}
                    onClick={openExportModal}
                    className="min-h-[36px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Export Summary Note
                  </button>
                </div>
              </div>

              {/* Color Category Filter */}
              {annotations.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => setAnnotationColorFilter('all')}
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] border whitespace-nowrap transition-colors ${
                      annotationColorFilter === 'all'
                        ? 'bg-[var(--bg-elevated)] border-[#808080] text-[var(--text-primary)] font-medium'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                    }`}
                  >
                    All Types
                  </button>
                  {HIGHLIGHT_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setAnnotationColorFilter(color)}
                      className={`min-h-[30px] px-2.5 rounded-lg text-[11px] border whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                        annotationColorFilter === color
                          ? HIGHLIGHT_META[color].badgeClass + ' font-medium'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${HIGHLIGHT_META[color].swatchClass}`} />
                      {HIGHLIGHT_META[color].shortLabel}
                    </button>
                  ))}
                </div>
              )}

              {/* Manual Add Highlight / Annotation Form */}
              {manualFormOpen && (
                <form
                  onSubmit={handleAddAnnotation}
                  className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[#292929] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      New Highlight &amp; Annotation · Page {pageNum}
                    </span>
                    <button
                      type="button"
                      onClick={() => setManualFormOpen(false)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {HIGHLIGHT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setDraftColor(c)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] border inline-flex items-center gap-1.5 transition-colors ${
                          draftColor === c
                            ? HIGHLIGHT_META[c].badgeClass + ' font-medium'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${HIGHLIGHT_META[c].swatchClass}`} />
                        {HIGHLIGHT_META[c].shortLabel}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    value={selectedPassage}
                    onChange={(e) => setSelectedPassage(e.target.value)}
                    placeholder="Highlighted quote or excerpt from this page (optional)..."
                    className="w-full p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                  />
                  <textarea
                    rows={2}
                    value={draftNote}
                    onChange={(e) => setDraftNote(e.target.value)}
                    placeholder="Your study annotation, takeaway, or question..."
                    className="w-full p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setManualFormOpen(false)}
                      className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={!selectedPassage.trim() && !draftNote.trim()}
                      className="min-h-[36px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium disabled:opacity-40"
                    >
                      Save Highlight
                    </button>
                  </div>
                </form>
              )}

              {/* Annotations List or Helpful Empty State */}
              {filteredAnnotations.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-center space-y-3">
                  <Highlighter className="w-6 h-6 text-[#D0D0D0] mx-auto" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {annotations.length === 0
                        ? 'No highlights or annotations yet'
                        : 'No annotations match this filter'}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] max-w-xs mx-auto leading-relaxed">
                      Switch the reader to <span className="font-medium text-[var(--text-primary)]">Highlight Text</span> to select any passage directly, or tap <span className="font-medium text-[var(--text-primary)]">Add Note</span> to annotate Page {pageNum}.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        setReaderMode('highlight');
                        if (viewport === 'mobile') setInspectorOpen(false);
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Highlighter className="w-3.5 h-3.5" />
                      Highlight Page Text
                    </button>
                    <button
                      type="button"
                      onClick={() => setManualFormOpen(true)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)]"
                    >
                      Add Page Note
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredAnnotations.map((ann) => {
                    const meta = HIGHLIGHT_META[ann.color];
                    const isEditing = editingAnnId === ann.id;
                    return (
                      <div
                        key={ann.id}
                        className={`p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] border-l-4 ${meta.borderClass} space-y-2`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                setPageNum(ann.page);
                                if (viewport === 'mobile') setInspectorOpen(false);
                              }}
                              className="px-2 py-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-hairline)] font-mono text-[11px] text-[#D0D0D0] hover:border-[#52525B] transition-colors"
                            >
                              Page {ann.page}
                            </button>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-medium border ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Edit annotation"
                              onClick={() => {
                                setEditingAnnId(ann.id);
                                setEditingNoteText(ann.note);
                              }}
                              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Delete annotation"
                              onClick={() => handleDeleteAnnotation(ann.id)}
                              className="p-1.5 text-[var(--text-muted)] hover:text-[#FFFFFF] transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {ann.highlightedText && (
                          <blockquote className="text-xs text-[var(--text-primary)] bg-[var(--bg-canvas)] px-3 py-2 rounded-lg border border-[var(--border-hairline)] leading-relaxed italic">
                            &ldquo;{ann.highlightedText}&rdquo;
                          </blockquote>
                        )}

                        {isEditing ? (
                          <div className="space-y-2">
                            <textarea
                              rows={2}
                              value={editingNoteText}
                              onChange={(e) => setEditingNoteText(e.target.value)}
                              placeholder="Write your annotation..."
                              className="w-full p-2 rounded-lg bg-[var(--bg-canvas)] border border-[#808080] text-xs text-[var(--text-primary)] focus:outline-none"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingAnnId(null)}
                                className="px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveEditedAnnotation(ann.id)}
                                className="px-2.5 py-1 rounded-lg bg-[#FFFFFF] text-[#000000] text-[11px] font-medium"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          ann.note && (
                            <p className="text-xs text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                              {ann.note}
                            </p>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {packActionStatus && (
            <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] flex items-center justify-between gap-2">
              <p className="text-xs text-[var(--text-primary)] inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#D0D0D0] shrink-0" />
                <span>{packActionStatus}</span>
              </p>
              <button
                type="button"
                onClick={() => setPackActionStatus(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {packTab !== 'annotations' && !pack && (
            <div className="flex flex-col items-center justify-center py-10 text-center space-y-3">
              <BookOpen className="w-6 h-6 text-[#D0D0D0]" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No Study Pack generated yet
              </p>
              <p className="text-xs text-[var(--text-secondary)] max-w-xs">
                AI reads every page of this PDF deeply — not just the title — to build step-by-step
                topic walkthroughs, chapter summaries, flashcards, formulas, and quizzes.
              </p>
            </div>
          )}

          {pack && packTab === 'topics' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap pb-3 border-b border-[var(--border-hairline)]">
                <div>
                  <h4 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    Step-by-Step Topic Analysis
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Full-page deep breakdown · Generate quizzes or flashcards per topic
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    disabled={topicActionBusy !== null}
                    onClick={() => handleGenerateQuizFromPdf()}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                  >
                    {topicActionBusy === 'full-quiz' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ListChecks className="w-3.5 h-3.5" />
                    )}
                    Full PDF Quiz
                  </button>
                  <button
                    type="button"
                    disabled={topicActionBusy !== null}
                    onClick={() => handleGenerateFlashcardsFromPdf()}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-strong)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                  >
                    {topicActionBusy === 'full-cards' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Brain className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    )}
                    Full PDF Flashcards
                  </button>
                </div>
              </div>

              {pack.topicBreakdown && pack.topicBreakdown.length > 0 ? (
                <div className="space-y-3.5">
                  {pack.topicBreakdown.map((step, idx) => {
                    const quizBusy = topicActionBusy === `topic-quiz-${step.topicNumber}`;
                    const cardsBusy = topicActionBusy === `topic-cards-${step.topicNumber}`;
                    return (
                      <article
                        key={`${step.topicNumber}-${idx}`}
                        className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-mono text-[11px] text-[#D0D0D0] tabular-nums">
                              Topic {String(step.topicNumber || idx + 1).padStart(2, '0')} · {step.pageRange}
                            </p>
                            <h5 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                              {step.topicTitle}
                            </h5>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={topicActionBusy !== null}
                              onClick={() => handleGenerateQuizFromPdf(step)}
                              className="min-h-[30px] px-2 rounded-lg bg-[var(--bg-canvas)] hover:border-[#52525B] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                            >
                              {quizBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin text-[#D0D0D0]" />
                              ) : (
                                <ListChecks className="w-3 h-3 text-[#D0D0D0]" />
                              )}
                              Quiz
                            </button>
                            <button
                              type="button"
                              disabled={topicActionBusy !== null}
                              onClick={() => handleGenerateFlashcardsFromPdf(step)}
                              className="min-h-[30px] px-2 rounded-lg bg-[var(--bg-canvas)] hover:border-[#52525B] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                            >
                              {cardsBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin text-[#D0D0D0]" />
                              ) : (
                                <Brain className="w-3 h-3 text-[#D0D0D0]" />
                              )}
                              Cards
                            </button>
                          </div>
                        </div>

                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          {step.overview}
                        </p>

                        {step.stepByStepExplanation.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                              Step-by-Step Walkthrough
                            </p>
                            <ol className="space-y-1.5">
                              {step.stepByStepExplanation.map((line, sIdx) => (
                                <li
                                  key={sIdx}
                                  className="flex gap-2 text-xs text-[var(--text-primary)] leading-relaxed"
                                >
                                  <span className="font-mono text-[11px] text-[#D0D0D0] tabular-nums shrink-0 mt-0.5">
                                    {sIdx + 1}.
                                  </span>
                                  <span>{line}</span>
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}

                        {step.keyPoints.length > 0 && (
                          <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1">
                            <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                              Key Takeaways
                            </p>
                            <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                              {step.keyPoints.map((kp, kIdx) => (
                                <li key={kIdx}>— {kp}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {step.examTip && (
                          <p className="text-[#FFFFFF] bg-[#181818] border border-[#292929] rounded-lg px-2.5 py-2 leading-relaxed">
                            <span className="font-semibold">Exam Tip:</span> {step.examTip}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="p-5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-center space-y-2">
                  <p className="text-xs text-[var(--text-secondary)]">
                    This Study Pack was built with an earlier format. Tap{' '}
                    <span className="font-medium text-[var(--text-primary)]">Regenerate Pack</span>{' '}
                    above to run deep step-by-step topic analysis on every page.
                  </p>
                </div>
              )}
            </div>
          )}

          {pack && packTab === 'summary' && (
            <div className="space-y-3">
              <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Executive Summary
              </h4>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                {pack.fullSummary}
              </p>
            </div>
          )}

          {pack && packTab === 'chapters' && (
            <div className="space-y-3">
              {pack.chapterSummaries.map((ch, idx) => (
                <div
                  key={idx}
                  className="pb-3 border-b border-[var(--border-hairline)] last:border-0 space-y-1"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="font-medium text-[var(--text-primary)]">{ch.title}</h4>
                    <span className="font-mono text-xs text-[var(--text-muted)] shrink-0">
                      {ch.pageRange}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {ch.summary}
                  </p>
                </div>
              ))}
            </div>
          )}

          {pack && packTab === 'questions' && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <h4 className="text-xs font-medium text-[var(--text-muted)]">
                  Important Exam Questions
                </h4>
                {pack.importantQuestions.map((q, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-1"
                  >
                    <p className="text-xs font-medium text-[var(--text-primary)]">{q.question}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{q.answer}</p>
                  </div>
                ))}
              </div>
              <div className="space-y-2.5">
                <h4 className="text-xs font-medium text-[var(--text-muted)]">Short Questions</h4>
                {pack.shortQuestions.map((q, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-1"
                  >
                    <p className="text-xs font-medium text-[var(--text-primary)]">{q.question}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{q.answer}</p>
                  </div>
                ))}
              </div>
              <div className="space-y-2.5">
                <h4 className="text-xs font-medium text-[var(--text-muted)]">
                  Long Analytical Questions
                </h4>
                {pack.longQuestions.map((q, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-1"
                  >
                    <p className="text-xs font-medium text-[var(--text-primary)]">{q.question}</p>
                    <p className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap">
                      {q.outline}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {pack && packTab === 'definitions' && (
            <div className="divide-y divide-[var(--border-hairline)]">
              {pack.definitions.map((d, i) => (
                <div key={i} className="py-2.5 space-y-1">
                  <p className="text-sm font-medium text-[var(--text-primary)]">{d.term}</p>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {d.definition}
                  </p>
                </div>
              ))}
            </div>
          )}

          {pack && packTab === 'formulas' && (
            <div className="space-y-3">
              {pack.formulas.map((f, i) => (
                <div
                  key={i}
                  className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-1.5"
                >
                  <p className="text-xs font-medium text-[var(--text-primary)]">{f.name}</p>
                  <p className="font-mono text-[#FFFFFF] bg-[var(--bg-canvas)] px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)]">
                    {f.expression}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">{f.usage}</p>
                </div>
              ))}
            </div>
          )}

          {pack && packTab === 'revision' && (
            <ul className="space-y-2.5">
              {pack.revisionNotes.map((note, i) => (
                <li
                  key={i}
                  className="flex gap-2.5 text-xs text-[var(--text-secondary)] leading-relaxed"
                >
                  <span className="font-mono text-[#D0D0D0] tabular-nums shrink-0">
                    {String(i + 1).padStart(2, '0')}.
                  </span>
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          )}

          {pack && packTab === 'mindmap' && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] font-semibold text-[#FFFFFF]">
                {activePdf.title}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {pack.mindMapNodes.map((node, i) => (
                  <div
                    key={i}
                    className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-2"
                  >
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {node.branch}
                    </p>
                    <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                      {node.children.map((ch, idx) => (
                        <li key={idx}>— {ch}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {pack && packTab === 'quiz' && (
            <div className="space-y-4">
              {shuffledPractice.map((q, qIdx) => {
                const chosen = practiceAnswers[qIdx];
                return (
                  <div
                    key={qIdx}
                    className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-2.5"
                  >
                    <p className="text-xs font-medium text-[var(--text-primary)]">
                      {qIdx + 1}. {q.prompt}
                    </p>
                    <div className="space-y-1.5">
                      {q.options.map((opt, oIdx) => {
                        const selected = chosen === oIdx;
                        const isCorrect = oIdx === q.correctIndex;
                        let cls =
                          'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[#52525B]';
                        if (practiceSubmitted) {
                          if (isCorrect)
                            cls =
                              'bg-[#181818] border-[#808080] text-[var(--text-primary)] font-medium';
                          else if (selected)
                            cls =
                              'bg-[#181818] border-[#808080] text-[var(--text-muted)] line-through';
                        } else if (selected) {
                          cls =
                            'bg-[#181818] border-[#808080] text-[var(--text-primary)] font-medium';
                        }
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            disabled={practiceSubmitted}
                            onClick={() =>
                              setPracticeAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                            }
                            className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition-colors ${cls}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {practiceSubmitted && (
                      <p className="text-[11px] text-[var(--text-secondary)] pt-1">
                        {chosen === q.correctIndex ? 'Correct — ' : 'Explanation — '}
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}

              <div className="flex items-center gap-2 flex-wrap">
                {!practiceSubmitted ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPracticeSubmitted(true);
                      const correct = shuffledPractice.filter(
                        (q, idx) => practiceAnswers[idx] === q.correctIndex,
                      ).length;
                      awardXp(correct * 10);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-medium"
                  >
                    Check Answers
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRetryPractice}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-strong)] text-[var(--text-primary)] text-xs font-medium"
                  >
                    Retry (Reshuffle Options)
                  </button>
                )}
                <button
                  type="button"
                  disabled={topicActionBusy !== null}
                  onClick={() => handleGenerateQuizFromPdf()}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  {topicActionBusy === 'full-quiz' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
                  ) : (
                    <ListChecks className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  )}
                  Generate Full 8-Q Quiz
                </button>
              </div>
            </div>
          )}

          {pack && packTab === 'flashcards' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap pb-3 border-b border-[var(--border-hairline)]">
                <div>
                  <h4 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    Topic-Mapped PDF Flashcards
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Tap any card to flip · Save directly to Flashcard Studio
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {pack.flashcards && pack.flashcards.length > 0 && (
                    <button
                      type="button"
                      disabled={topicActionBusy !== null}
                      onClick={handleSavePackFlashcards}
                      className="min-h-[34px] px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                    >
                      {topicActionBusy === 'save-pack-cards' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Layers className="w-3.5 h-3.5" />
                      )}
                      Save Deck ({pack.flashcards.length})
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={topicActionBusy !== null}
                    onClick={() => handleGenerateFlashcardsFromPdf()}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-strong)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                  >
                    {topicActionBusy === 'full-cards' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    )}
                    New 10-Card Deck
                  </button>
                </div>
              </div>

              {pack.flashcards && pack.flashcards.length > 0 ? (
                <div className="space-y-2.5">
                  {pack.flashcards.map((card, cIdx) => {
                    const isFlipped = Boolean(flippedCardIdx[cIdx]);
                    return (
                      <button
                        key={cIdx}
                        type="button"
                        onClick={() =>
                          setFlippedCardIdx((prev) => ({ ...prev, [cIdx]: !prev[cIdx] }))
                        }
                        className="w-full text-left p-3.5 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] space-y-1.5 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono text-[#D0D0D0] tabular-nums">
                            Card {String(cIdx + 1).padStart(2, '0')}
                            {card.topic ? ` · ${card.topic}` : ''}
                          </span>
                          <span className="text-[var(--text-muted)]">
                            {isFlipped ? 'Answer' : 'Tap to flip'}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-[var(--text-primary)] leading-relaxed">
                          {isFlipped ? card.back : card.front}
                        </p>
                        {!isFlipped && card.hint && (
                          <p className="text-[11px] text-[var(--text-muted)]">Hint: {card.hint}</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="p-5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-center space-y-2">
                  <p className="text-xs text-[var(--text-secondary)]">
                    No flashcards saved in this pack yet. Generate a fresh 10-card deck from every
                    page of this PDF.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  const showCanvas = hasBinaryCanvas && readerMode === 'canvas';
  const currentPageText =
    activePdf?.extractedPages?.[pageNum - 1] || 'No extracted text available for this page.';

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full pb-1">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Upload className="w-4 h-4" />
            {uploading ? 'Parsing PDF...' : 'Upload PDF'}
          </button>

          {pdfs.map((doc) => (
            <button
              key={doc.id}
              type="button"
              onClick={() => {
                setSelectedPdfId(doc.id);
                setPageNum(1);
              }}
              className={`min-h-[44px] px-3 rounded-xl border text-xs whitespace-nowrap shrink-0 transition-colors ${
                activePdf?.id === doc.id
                  ? 'bg-[#181818] border-[#808080] text-[#FFFFFF] font-medium'
                  : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {doc.title}
            </button>
          ))}
        </div>

        {activePdf && (
          <div className="flex items-center gap-2 flex-wrap">
            {annotations.length > 0 && (
              <button
                type="button"
                onClick={openExportModal}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#808080] font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <FileDown className="w-3.5 h-3.5" />
                Export Summary ({annotations.length})
              </button>
            )}
            {viewport !== 'desktop' && (
              <button
                type="button"
                onClick={() => setInspectorOpen((v) => !v)}
                className="min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-[#D0D0D0]" />
                {inspectorOpen ? 'Hide Tools' : `Annotations & AI (${annotations.length})`}
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <ErrorStateCard
          title="Document action could not complete"
          message={error}
          onRetry={() => setError(null)}
        />
      )}

      {!activePdf ? (
        <EmptyStateCard
          icon={FileText}
          title="Upload a PDF to launch the Document Workspace"
          description="Highlight passages, add page annotations, export formatted summary notes, and generate structured AI Study Packs cached offline."
          actionLabel={uploading ? 'Parsing PDF...' : 'Select PDF Document'}
          onAction={() => fileInputRef.current?.click()}
        />
      ) : (
        <div
          className={`grid gap-4 ${
            viewport === 'desktop'
              ? 'grid-cols-12 h-[72vh]'
              : viewport === 'tablet' && inspectorOpen
                ? 'grid-cols-2 h-[70vh]'
                : 'grid-cols-1'
          }`}
        >
          {/* PDF READER PANE */}
          <section
            className={`rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col overflow-hidden ${
              viewport === 'desktop' ? 'col-span-6' : 'min-h-[62dvh]'
            }`}
          >
            <div className="px-3.5 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={pageNum <= 1}
                  onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                  className="w-9 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)] disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-mono text-xs text-[var(--text-primary)] px-2 tabular-nums">
                  {pageNum} / {activePdf.pageCount}
                </span>
                <button
                  type="button"
                  disabled={pageNum >= activePdf.pageCount}
                  onClick={() => setPageNum((p) => Math.min(activePdf.pageCount, p + 1))}
                  className="w-9 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)] disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Reader Mode Switch: PDF Canvas vs Highlight Text */}
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                {hasBinaryCanvas && (
                  <button
                    type="button"
                    onClick={() => setReaderMode('canvas')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      readerMode === 'canvas'
                        ? 'bg-[#FFFFFF] text-[#000000]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    PDF View
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setReaderMode('highlight')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                    !showCanvas
                      ? 'bg-[#FFFFFF] text-[#000000]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Highlighter className="w-3 h-3" />
                  Highlight Text
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {showCanvas && (
                  <>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
                      className="w-9 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono text-[11px] text-[var(--text-muted)] w-10 text-center tabular-nums">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))))}
                      className="w-9 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  title="Delete PDF"
                  onClick={() => {
                    deletePdfDocument(activePdf.id);
                    setSelectedPdfId('');
                  }}
                  className="w-9 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-muted)] hover:text-[#FFFFFF]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-[var(--bg-canvas)] flex flex-col items-center gap-3">
              <canvas
                ref={canvasRef}
                className={`max-w-full rounded border border-[var(--border-hairline)] bg-white ${
                  showCanvas ? 'block' : 'hidden'
                }`}
              />

              {!showCanvas && (
                <div className="w-full max-w-2xl space-y-3">
                  {/* Selection Highlight Capture Bar */}
                  {selectedPassage ? (
                    <form
                      onSubmit={handleAddAnnotation}
                      className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[#808080] shadow-sm space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs text-[var(--text-primary)] italic line-clamp-2">
                          &ldquo;{selectedPassage}&rdquo;
                        </p>
                        <button
                          type="button"
                          onClick={() => setSelectedPassage('')}
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {HIGHLIGHT_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setDraftColor(c)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] border inline-flex items-center gap-1.5 transition-colors ${
                              draftColor === c
                                ? HIGHLIGHT_META[c].badgeClass + ' font-medium'
                                : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full ${HIGHLIGHT_META[c].swatchClass}`} />
                            {HIGHLIGHT_META[c].shortLabel}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          value={draftNote}
                          onChange={(e) => setDraftNote(e.target.value)}
                          placeholder="Add an optional annotation for this highlight..."
                          className="flex-1 min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                        />
                        <button
                          type="submit"
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5"
                        >
                          <Highlighter className="w-3.5 h-3.5" />
                          Save
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Highlighter className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />
                        Select any sentence below to highlight and annotate it.
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0 tabular-nums">
                        {currentPageAnnotations.length} on p.{pageNum}
                      </span>
                    </div>
                  )}

                  <div
                    ref={textPaneRef}
                    onMouseUp={captureTextSelection}
                    onTouchEnd={captureTextSelection}
                    className="w-full p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3 select-text"
                  >
                    <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                      <span>Interactive Highlight Reader — Page {pageNum}</span>
                      <span className="truncate max-w-[180px]">{activePdf.fileName}</span>
                    </div>
                    <p className="text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                      {renderHighlightedPageText(currentPageText, currentPageAnnotations)}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* DESKTOP / TABLET SPLIT ANNOTATIONS & AI INSPECTOR */}
          {(viewport === 'desktop' || (viewport === 'tablet' && inspectorOpen)) && (
            <section
              className={`rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden flex flex-col ${
                viewport === 'desktop' ? 'col-span-6' : ''
              }`}
            >
              {renderStudyPackPanel()}
            </section>
          )}
        </div>
      )}

      {/* MOBILE BOTTOM-SHEET ANNOTATIONS & AI DRAWER */}
      {viewport === 'mobile' && inspectorOpen && activePdf && (
        <div className="fixed inset-0 z-50 flex items-end">
          <div
            onClick={() => setInspectorOpen(false)}
            className="absolute inset-0 bg-black/75"
          />
          <div className="relative z-10 w-full h-[80dvh] rounded-t-3xl bg-[var(--bg-surface)] border-t border-[var(--border-hairline)] flex flex-col overflow-hidden">
            <div className="pt-2.5 pb-1 flex items-center justify-between px-4">
              <div className="w-10 h-1 bg-[var(--border-strong)] rounded-full mx-auto" />
              <button
                type="button"
                onClick={() => setInspectorOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">{renderStudyPackPanel()}</div>
          </div>
        </div>
      )}

      {/* EXPORT FORMATTED SUMMARY NOTE MODAL */}
      {exportModalOpen && activePdf && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdf-export-summary-title"
        >
          <div
            onClick={() => setExportModalOpen(false)}
            className="absolute inset-0 bg-black/75"
          />
          <div
            className={`relative z-10 w-full bg-[var(--bg-surface)] border-[var(--border-hairline)] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden ${
              viewport === 'mobile'
                ? 'rounded-t-3xl border-t'
                : 'max-w-2xl rounded-2xl border'
            }`}
          >
            <div className="p-4 sm:p-5 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3">
              <div>
                <h2
                  id="pdf-export-summary-title"
                  className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)]"
                >
                  Export Formatted Summary Note
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Compiles {annotations.length} highlight{annotations.length === 1 ? '' : 's'} &amp;
                  annotation{annotations.length === 1 ? '' : 's'} from {activePdf.title}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close export modal"
                onClick={() => setExportModalOpen(false)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  value={exportTitle}
                  onChange={(e) => setExportTitle(e.target.value)}
                  placeholder="Summary note title..."
                  className="sm:col-span-2 min-h-[42px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                />
                <input
                  value={exportSubject}
                  onChange={(e) => setExportSubject(e.target.value)}
                  placeholder="Subject (e.g. Biology)"
                  className="min-h-[42px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                />
              </div>

              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-[var(--text-muted)]">Organize:</span>
                  <button
                    type="button"
                    onClick={() => setExportGroupBy('page')}
                    className={`min-h-[34px] px-3 rounded-lg text-xs border transition-colors ${
                      exportGroupBy === 'page'
                        ? 'bg-[#181818] border-[#808080] text-[#FFFFFF] font-medium'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    By Page
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportGroupBy('category')}
                    className={`min-h-[34px] px-3 rounded-lg text-xs border transition-colors ${
                      exportGroupBy === 'category'
                        ? 'bg-[#181818] border-[#808080] text-[#FFFFFF] font-medium'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    By Category
                  </button>
                </div>

                {activePdf.studyPack && (
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exportIncludePack}
                      onChange={(e) => setExportIncludePack(e.target.checked)}
                      className="rounded accent-[#FFFFFF]"
                    />
                    Include AI Study Pack overview
                  </label>
                )}
              </div>

              {/* Formatted Summary Note Preview */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  Formatted Summary Preview (Markdown)
                </p>
                <pre className="w-full max-h-[260px] overflow-auto p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] whitespace-pre-wrap font-mono leading-relaxed">
                  {formattedSummaryMarkdown}
                </pre>
              </div>

              {exportStatus && (
                <div
                  role="status"
                  className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-[#FFFFFF] flex items-center justify-between gap-2 flex-wrap"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    {exportStatus}
                  </span>
                  {savedToNotesDone && onOpenNotes && (
                    <button
                      type="button"
                      onClick={() => {
                        setExportModalOpen(false);
                        onOpenNotes();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#FFFFFF] text-[#000000] text-[11px] font-medium"
                    >
                      Open Notes
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-end gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] hover:border-[#FFFFFF] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
              >
                {copiedMarkdown ? <Check className="w-3.5 h-3.5 text-[#D0D0D0]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedMarkdown ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] hover:border-[#FFFFFF] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                .md
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportModalOpen(false);
                  setArchiveExportOpen(true);
                }}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] hover:border-[#FFFFFF] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                JSON Archive
              </button>
              <button
                type="button"
                disabled={exportingSummaryPdf}
                onClick={handleDownloadSummaryPdf}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#181818] hover:border-[#FFFFFF] border border-[#808080] text-xs font-semibold text-[#FFFFFF] inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
              >
                {exportingSummaryPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                {exportingSummaryPdf ? 'Building PDF...' : 'Download PDF'}
              </button>
              <button
                type="button"
                disabled={exportSaving}
                onClick={handleSaveSummaryToNotes}
                className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
              >
                <NotebookPen className="w-3.5 h-3.5" />
                {exportSaving ? 'Saving...' : 'Save to Study Notes'}
              </button>
            </div>
          </div>
        </div>
      )}

      <StudyArchiveExportModal
        open={archiveExportOpen}
        onClose={() => setArchiveExportOpen(false)}
        viewport={viewport}
        initialFormat="json"
        initialTitle={
          activePdf ? `${activePdf.title} — Study Archive` : 'SCARVEX Summaries & Notes Archive'
        }
        initialSelection={summaryArchiveSelection}
      />
    </div>
  );
}
