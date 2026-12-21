import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  FolderKanban,
  HardDrive,
  Heart,
  ImagePlus,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Timer,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  fileToImageAttachment,
  fileToPdfAttachment,
  FlashcardMoodResponse,
  generateAiFlashcards,
  loadLibraryPdfAttachment,
  runFlashcardMoodAi,
} from '../lib/aiClient';
import { isEditableTarget, isGlobalModalOpen } from '../lib/keyboardShortcuts';
import { EmptyStateCard } from './PremiumUiPrimitives';
import {
  computeDeckDueCount,
  formatIntervalDays,
  formatRelativeDue,
  getCardStatus,
  previewRatingIntervals,
  ReviewRating,
} from '../lib/spacedRepetition';
import {
  DeckDifficulty,
  Flashcard,
  FlashcardDeck,
  ImageAttachment,
  PdfAttachment,
  ViewportMode,
} from '../types/study';
import { StudyArchiveExportModal } from './StudyArchiveExportModal';

const FLASHCARD_MOODS = [
  'Focused',
  'Tired',
  'Stressed',
  'Energized',
  'Bored',
  'Exam Cram',
] as const;

const DIFFICULTY_LEVELS: DeckDifficulty[] = ['Beginner', 'Intermediate', 'Advanced'];

const DIFFICULTY_BADGE_STYLES: Record<DeckDifficulty, string> = {
  Beginner: 'bg-[#181818] text-[#FFFFFF] border-[#292929]',
  Intermediate: 'bg-[#181818] text-[#FFFFFF] border-[#292929]',
  Advanced: 'bg-[#181818] text-[#FFFFFF] border-[#292929]',
};

const QUICK_TAG_SUGGESTIONS = ['exam-prep', 'formulas', 'definitions', 'revision', 'weak-areas'];

function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  raw.split(/[,\s]+/).forEach((part) => {
    const cleaned = part.trim().toLowerCase().replace(/^#+/, '').slice(0, 32);
    if (cleaned && !seen.has(cleaned) && out.length < 10) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  });
  return out;
}

type GroupByMode = 'none' | 'subject' | 'difficulty';

interface FlashcardsViewProps {
  viewport: ViewportMode;
  initialDeckId?: string | null;
}

export function FlashcardsView({ viewport, initialDeckId }: FlashcardsViewProps) {
  const {
    decks,
    cardsByDeck,
    notes,
    pdfs,
    offlineMode,
    studentClass,
    createDeck,
    updateDeckMetadata,
    deleteDeck,
    loadDeckCards,
    addCardToDeck,
    updateCardInDeck,
    deleteCardFromDeck,
    rateFlashcard,
    lastFlashcardSyncAt,
    awardXp,
    flashcardFlipDurationMs,
    setFlashcardFlipDurationMs,
    flashcardAutoFlipSec,
    setFlashcardAutoFlipSec,
  } = useStudy();

  const [activeDeckId, setActiveDeckId] = useState<string>(initialDeckId || '');
  const [studyMode, setStudyMode] = useState(Boolean(initialDeckId));
  const [studyQueueMode, setStudyQueueMode] = useState<'due' | 'all'>('all');
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [flipSettingsOpen, setFlipSettingsOpen] = useState(false);
  const [autoFlipLeft, setAutoFlipLeft] = useState<number | null>(null);
  const [autoFlipPaused, setAutoFlipPaused] = useState(false);
  const [sessionDone, setSessionDone] = useState(false);
  const [sessionStats, setSessionStats] = useState<Record<ReviewRating, number>>({
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  });
  const [lastRatingToast, setLastRatingToast] = useState<{
    rating: string;
    nextDueText: string;
  } | null>(null);

  // Interactive Swipe state
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const swipeGestureRef = useRef<{ startX: number; startY: number; swiping: boolean } | null>(null);
  const suppressNextClickRef = useRef(false);

  // Tag-based Filtering & Categorization state
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('All');
  const [difficultyFilter, setDifficultyFilter] = useState<DeckDifficulty | 'All'>('All');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [groupBy, setGroupBy] = useState<GroupByMode>('none');

  // Inline Deck Categorization, Title & Tag Editor state
  const [editMetaOpen, setEditMetaOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editDifficulty, setEditDifficulty] = useState<DeckDifficulty>('Intermediate');
  const [editTagInput, setEditTagInput] = useState('');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [metaSavedFeedback, setMetaSavedFeedback] = useState(false);
  const [confirmDeleteDeckId, setConfirmDeleteDeckId] = useState<string | null>(null);

  // Inline Card Editor state
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editCardFront, setEditCardFront] = useState('');
  const [editCardBack, setEditCardBack] = useState('');
  const [editCardHint, setEditCardHint] = useState('');

  // Mood AI in Flashcards
  const [selectedMood, setSelectedMood] = useState<string>('Focused');
  const [moodResult, setMoodResult] = useState<FlashcardMoodResponse | null>(null);
  const [moodBusy, setMoodBusy] = useState(false);
  const [moodError, setMoodError] = useState<string | null>(null);

  // Create Deck Form & Archive Export Modal
  const [newDeckOpen, setNewDeckOpen] = useState(false);
  const [exportArchiveOpen, setExportArchiveOpen] = useState(false);
  const flashcardExportSelection = useMemo(
    () => ({
      includeNotes: false,
      includeDecks: true,
      includeQuizzes: false,
      includePdfs: false,
      includeEvents: false,
      includeHomework: false,
    }),
    [],
  );
  const [deckTitle, setDeckTitle] = useState('');
  const [deckSubject, setDeckSubject] = useState('');
  const [deckDesc, setDeckDesc] = useState('');
  const [deckDifficulty, setDeckDifficulty] = useState<DeckDifficulty>('Intermediate');
  const [deckTagsInput, setDeckTagsInput] = useState('');

  // AI Flashcard Generator (Topic, Image, PDF, or Note + Mood + Difficulty + Tags)
  const [aiGenOpen, setAiGenOpen] = useState(false);
  const [aiSource, setAiSource] = useState<'topic' | 'image' | 'pdf' | 'note'>('topic');
  const [aiTopic, setAiTopic] = useState('');
  const [aiPdfId, setAiPdfId] = useState(pdfs[0]?.id ?? '');
  const [aiPdfFile, setAiPdfFile] = useState<PdfAttachment | null>(null);
  const [aiPdfParsing, setAiPdfParsing] = useState(false);
  const [aiNoteId, setAiNoteId] = useState(notes[0]?.id ?? '');
  const [aiImage, setAiImage] = useState<ImageAttachment | null>(null);
  const [aiTitle, setAiTitle] = useState('');
  const [aiCount, setAiCount] = useState(6);
  const [aiDifficulty, setAiDifficulty] = useState<DeckDifficulty>('Intermediate');
  const [aiTagsInput, setAiTagsInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  // Add Card Form
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [hint, setHint] = useState('');

  useEffect(() => {
    if (initialDeckId) {
      setActiveDeckId(initialDeckId);
      setStudyMode(true);
    }
  }, [initialDeckId]);

  useEffect(() => {
    if (activeDeckId) {
      loadDeckCards(activeDeckId);
      setCardIndex(0);
      setFlipped(false);
      setShowHint(false);
      setSessionDone(false);
      setEditingCardId(null);
    }
  }, [activeDeckId, loadDeckCards]);

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === activeDeckId) ?? null,
    [decks, activeDeckId],
  );

  // Sync inline metadata editor whenever active deck changes
  useEffect(() => {
    if (activeDeck) {
      setEditTitle(activeDeck.title || '');
      setEditDesc(activeDeck.description || '');
      setEditSubject(activeDeck.subject || 'General');
      setEditDifficulty(activeDeck.difficulty || 'Intermediate');
      setEditTags(Array.isArray(activeDeck.tags) ? activeDeck.tags : []);
      setEditTagInput('');
      setMetaSavedFeedback(false);
    }
    setEditMetaOpen(false);
  }, [activeDeck?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const cards: Flashcard[] = useMemo(
    () => (activeDeckId ? cardsByDeck[activeDeckId] || [] : []),
    [cardsByDeck, activeDeckId],
  );

  const dueCards: Flashcard[] = useMemo(() => {
    const now = Date.now();
    return cards.filter((c) => c.nextDueAt <= now);
  }, [cards]);

  const studyCards: Flashcard[] = useMemo(
    () => (studyQueueMode === 'due' ? dueCards : cards),
    [studyQueueMode, dueCards, cards],
  );

  const safeCardIndex = studyCards.length > 0 ? Math.min(cardIndex, studyCards.length - 1) : 0;
  const currentCard = studyCards[safeCardIndex] ?? null;

  const ratingPreviews = useMemo(
    () => (currentCard ? previewRatingIntervals(currentCard) : null),
    [currentCard],
  );

  // Reset auto-flip countdown when card changes, flips, or setting updates
  useEffect(() => {
    if (!studyMode || !currentCard || flipped || flashcardAutoFlipSec <= 0) {
      setAutoFlipLeft(null);
      return;
    }
    setAutoFlipLeft(flashcardAutoFlipSec);
    setAutoFlipPaused(false);
  }, [studyMode, currentCard?.id, safeCardIndex, activeDeckId, flipped, flashcardAutoFlipSec]);

  // Run 1-second auto-flip countdown while card front is visible and unpaused
  useEffect(() => {
    if (!studyMode || !currentCard || flipped || flashcardAutoFlipSec <= 0 || autoFlipPaused) {
      return;
    }
    const timer = window.setInterval(() => {
      setAutoFlipLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          setFlipped(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [studyMode, currentCard, flipped, flashcardAutoFlipSec, autoFlipPaused]);

  // Derived filter facets across all decks
  const availableSubjects = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of decks) {
      const subj = d.subject?.trim() || 'General';
      counts.set(subj, (counts.get(subj) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [decks]);

  const difficultyCounts = useMemo(() => {
    const counts: Record<DeckDifficulty, number> = {
      Beginner: 0,
      Intermediate: 0,
      Advanced: 0,
    };
    for (const d of decks) {
      const diff = d.difficulty || 'Intermediate';
      counts[diff] = (counts[diff] || 0) + 1;
    }
    return counts;
  }, [decks]);

  const availableTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of decks) {
      const tagList = Array.isArray(d.tags) ? d.tags : [];
      for (const t of tagList) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [decks]);

  const filteredDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return decks.filter((d) => {
      const subj = d.subject?.trim() || 'General';
      const diff = d.difficulty || 'Intermediate';
      const tagList = Array.isArray(d.tags) ? d.tags : [];

      if (subjectFilter !== 'All' && subj !== subjectFilter) return false;
      if (difficultyFilter !== 'All' && diff !== difficultyFilter) return false;
      if (selectedTags.length > 0 && !selectedTags.every((t) => tagList.includes(t))) {
        return false;
      }
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        subj.toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q) ||
        diff.toLowerCase().includes(q) ||
        tagList.some((t) => t.includes(q))
      );
    });
  }, [decks, searchQuery, subjectFilter, difficultyFilter, selectedTags]);

  const groupedDecks = useMemo(() => {
    if (groupBy === 'none') {
      return [{ label: 'All Decks', decks: filteredDecks }];
    }
    if (groupBy === 'difficulty') {
      return DIFFICULTY_LEVELS.map((level) => ({
        label: level,
        decks: filteredDecks.filter((d) => (d.difficulty || 'Intermediate') === level),
      })).filter((g) => g.decks.length > 0);
    }
    const map = new Map<string, FlashcardDeck[]>();
    for (const d of filteredDecks) {
      const subj = d.subject?.trim() || 'General';
      const list = map.get(subj) ?? [];
      list.push(d);
      map.set(subj, list);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([label, list]) => ({ label, decks: list }));
  }, [filteredDecks, groupBy]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    subjectFilter !== 'All' ||
    difficultyFilter !== 'All' ||
    selectedTags.length > 0;

  const resetFilters = () => {
    setSearchQuery('');
    setSubjectFilter('All');
    setDifficultyFilter('All');
    setSelectedTags([]);
  };

  const toggleTagFilter = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  useEffect(() => {
    setMoodResult(null);
    setMoodError(null);
  }, [cardIndex, activeDeckId]);

  const handleRunMoodAi = async (moodOverride?: string) => {
    const moodToUse = moodOverride ?? selectedMood;
    if (moodOverride) setSelectedMood(moodOverride);
    if (!activeDeck) return;
    setMoodBusy(true);
    setMoodError(null);
    try {
      const res = await runFlashcardMoodAi({
        mood: moodToUse,
        deckTitle: activeDeck.title,
        cardFront: currentCard?.front,
        cardBack: currentCard?.back,
        studentClass,
        offlineMode,
      });
      setMoodResult(res);
      await awardXp(10);
    } catch (err) {
      setMoodError(err instanceof Error ? err.message : 'Mood AI could not respond.');
    } finally {
      setMoodBusy(false);
    }
  };

  const startStudySession = (deckId: string, preferredQueue?: 'due' | 'all') => {
    const deckCards = cardsByDeck[deckId] || [];
    const hasDue = computeDeckDueCount(deckCards) > 0;
    setActiveDeckId(deckId);
    setStudyQueueMode(preferredQueue ?? (hasDue ? 'due' : 'all'));
    setCardIndex(0);
    setFlipped(false);
    setShowHint(false);
    setSessionDone(false);
    setSessionStats({ again: 0, hard: 0, good: 0, easy: 0 });
    setLastRatingToast(null);
    setStudyMode(true);
  };

  const handleRate = async (rating: ReviewRating) => {
    if (!activeDeckId || !currentCard) return;
    const labelMap: Record<ReviewRating, string> = {
      again: 'Again',
      hard: 'Hard',
      good: 'Good',
      easy: 'Easy',
    };
    const updated = await rateFlashcard(activeDeckId, currentCard, rating);
    setSessionStats((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));
    if (updated) {
      const dueStr = formatRelativeDue(updated.nextDueAt);
      const exactDate = new Date(updated.nextDueAt).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      });
      setLastRatingToast({
        rating: labelMap[rating],
        nextDueText:
          updated.intervalDays < 1
            ? `${formatIntervalDays(updated.intervalDays)} (${dueStr})`
            : `${formatIntervalDays(updated.intervalDays)} · ${exactDate}`,
      });
    }
    setFlipped(false);
    setShowHint(false);

    if (studyQueueMode === 'due') {
      // Rated cards leave the Due queue (except 'again' which stays due in 10m so also leaves immediate queue)
      if (studyCards.length <= 1) {
        setSessionDone(true);
        setCardIndex(0);
      } else {
        setCardIndex((i) => Math.min(i, studyCards.length - 2));
      }
    } else if (safeCardIndex < studyCards.length - 1) {
      setCardIndex(safeCardIndex + 1);
    } else {
      setSessionDone(true);
      setCardIndex(0);
    }
  };

  // Keyboard shortcuts for Flashcards (Space to launch/flip, ←/→ navigate, 1-4 SM-2 rate, H hint, P pause, R restart, Esc exit)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || isGlobalModalOpen()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (!studyMode) {
        if (
          e.code === 'Space' &&
          !newDeckOpen &&
          !aiGenOpen &&
          !exportArchiveOpen &&
          !editingCardId &&
          !editMetaOpen &&
          !confirmDeleteDeckId &&
          filteredDecks.length > 0
        ) {
          const targetDeck =
            filteredDecks.find((d) => d.id === activeDeckId) || filteredDecks[0];
          if (targetDeck) {
            e.preventDefault();
            startStudySession(targetDeck.id);
          }
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        setStudyMode(false);
        return;
      }
      if (sessionDone) {
        if (e.key.toLowerCase() === 'r' && activeDeck) {
          e.preventDefault();
          startStudySession(activeDeck.id, 'all');
        }
        return;
      }
      if (!currentCard) return;

      if (e.code === 'Space' || e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (e.key === 'ArrowRight' && studyCards.length > 0) {
        e.preventDefault();
        setFlipped(false);
        setShowHint(false);
        setCardIndex((safeCardIndex + 1) % studyCards.length);
      } else if (e.key === 'ArrowLeft' && studyCards.length > 0) {
        e.preventDefault();
        setFlipped(false);
        setShowHint(false);
        setCardIndex((safeCardIndex - 1 + studyCards.length) % studyCards.length);
      } else if (e.key.toLowerCase() === 'h' && currentCard.hint) {
        e.preventDefault();
        setShowHint((v) => !v);
      } else if (e.key.toLowerCase() === 'p' && flashcardAutoFlipSec > 0) {
        e.preventDefault();
        setAutoFlipPaused((p) => !p);
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        if (!flipped) {
          setFlipped(true);
          return;
        }
        const keyMap: Record<string, ReviewRating> = {
          '1': 'again',
          '2': 'hard',
          '3': 'good',
          '4': 'easy',
        };
        handleRate(keyMap[e.key]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    studyMode,
    currentCard,
    flipped,
    sessionDone,
    studyCards.length,
    safeCardIndex,
    flashcardAutoFlipSec,
    activeDeck,
    activeDeckId,
    filteredDecks,
    newDeckOpen,
    aiGenOpen,
    exportArchiveOpen,
    editingCardId,
    editMetaOpen,
    confirmDeleteDeckId,
  ]);

  const handleCreateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deckTitle.trim()) return;
    const created = await createDeck({
      title: deckTitle,
      subject: deckSubject || 'General',
      description: deckDesc,
      difficulty: deckDifficulty,
      tags: parseTagsInput(deckTagsInput),
    });
    setDeckTitle('');
    setDeckSubject('');
    setDeckDesc('');
    setDeckDifficulty('Intermediate');
    setDeckTagsInput('');
    setNewDeckOpen(false);
    setActiveDeckId(created.id);
    setStudyMode(false);
  };

  const handleSaveDeckMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeck) return;
    const extraTags = parseTagsInput(editTagInput);
    const mergedTags = Array.from(new Set([...editTags, ...extraTags])).slice(0, 10);
    await updateDeckMetadata(activeDeck.id, {
      title: editTitle.trim() || activeDeck.title,
      description: editDesc.trim(),
      subject: editSubject.trim() || 'General',
      difficulty: editDifficulty,
      tags: mergedTags,
    });
    setEditTags(mergedTags);
    setEditTagInput('');
    setMetaSavedFeedback(true);
    setTimeout(() => setMetaSavedFeedback(false), 2500);
  };

  const handleStartEditCard = (card: Flashcard) => {
    setEditingCardId(card.id);
    setEditCardFront(card.front);
    setEditCardBack(card.back);
    setEditCardHint(card.hint || '');
  };

  const handleSaveCardEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeck || !editingCardId || !editCardFront.trim() || !editCardBack.trim()) return;
    await updateCardInDeck(activeDeck.id, editingCardId, {
      front: editCardFront,
      back: editCardBack,
      hint: editCardHint,
    });
    setEditingCardId(null);
  };

  const handleAiGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiError(null);
    let sourceText = '';
    let resolvedTitle = aiTitle.trim();
    let pdfFile: PdfAttachment | null = null;

    if (aiSource === 'topic') {
      if (!aiTopic.trim()) {
        setAiError('Enter any subject or chapter topic to generate AI flashcards.');
        return;
      }
      resolvedTitle = resolvedTitle || aiTopic.trim();
      sourceText = `Topic: ${aiTopic.trim()} (Difficulty: ${aiDifficulty} | Student Level: ${studentClass})`;
    } else if (aiSource === 'image') {
      if (!aiImage) {
        setAiError('Upload a photo of your notes, textbook page, or whiteboard first.');
        return;
      }
      resolvedTitle = resolvedTitle || aiImage.name.replace(/\.[^.]+$/, '');
    } else if (aiSource === 'pdf') {
      if (aiPdfFile) {
        pdfFile = aiPdfFile;
        sourceText = aiPdfFile.extractedText || '';
        resolvedTitle = resolvedTitle || aiPdfFile.name.replace(/\.pdf$/i, '');
      } else {
        const pdf = pdfs.find((p) => p.id === (aiPdfId || pdfs[0]?.id));
        if (!pdf) {
          setAiError('Upload a PDF file here or pick one from your PDF Library first.');
          return;
        }
        sourceText = (Array.isArray(pdf.extractedPages) ? pdf.extractedPages : [])
          .join('\n\n')
          .slice(0, 18000);
        resolvedTitle = resolvedTitle || pdf.title;
        pdfFile = await loadLibraryPdfAttachment(pdf.id, pdf.fileName, pdf.pageCount);
      }
    } else {
      const note = notes.find((n) => n.id === (aiNoteId || notes[0]?.id));
      if (!note) {
        setAiError('Save a Study Note first.');
        return;
      }
      sourceText = note.content || '';
      resolvedTitle = resolvedTitle || note.title;
    }

    setAiBusy(true);
    try {
      const res = await generateAiFlashcards({
        title: resolvedTitle || 'AI Study Deck',
        sourceText,
        mood: selectedMood,
        count: aiCount,
        image: aiSource === 'image' ? aiImage : null,
        pdfFile,
        offlineMode,
      });
      const userTags = parseTagsInput(aiTagsInput);
      const subjectTag = (res.subject || 'general').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const finalTags =
        userTags.length > 0
          ? userTags
          : Array.from(new Set([subjectTag, aiSource, 'ai-deck'].filter(Boolean))).slice(0, 5);

      const topicsNote =
        res.analyzedTopics && res.analyzedTopics.length > 0
          ? ` Topics covered: ${res.analyzedTopics.join(', ')}.`
          : '';

      const created = await createDeck({
        title: res.deckTitle || resolvedTitle || 'AI Flashcards',
        subject: res.subject || 'General',
        description: `Generated by SCARVEX Mood AI (${selectedMood}) from ${aiSource}.${topicsNote}`,
        difficulty: aiDifficulty,
        tags: finalTags,
        initialCards: res.cards,
      });
      await awardXp(20);
      setAiGenOpen(false);
      setAiImage(null);
      setAiPdfFile(null);
      setAiTitle('');
      setAiTopic('');
      setAiTagsInput('');
      setActiveDeckId(created.id);
      setStudyMode(true);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate flashcards.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleAddCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeckId || !front.trim() || !back.trim()) return;
    await addCardToDeck(activeDeckId, { front, back, hint });
    setFront('');
    setBack('');
    setHint('');
  };

  const onCardSwipeStart = (clientX: number, clientY: number) => {
    swipeGestureRef.current = { startX: clientX, startY: clientY, swiping: false };
    setDragOffsetX(0);
  };

  const onCardSwipeMove = (clientX: number, clientY: number) => {
    const g = swipeGestureRef.current;
    if (!g) return;
    const dx = clientX - g.startX;
    const dy = clientY - g.startY;
    if (!g.swiping && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
      g.swiping = true;
    }
    if (g.swiping) {
      setDragOffsetX(Math.max(-130, Math.min(130, dx)));
    }
  };

  const onCardSwipeEnd = () => {
    const g = swipeGestureRef.current;
    swipeGestureRef.current = null;
    const finalDx = dragOffsetX;
    setDragOffsetX(0);

    if (!g?.swiping || studyCards.length === 0) return;
    suppressNextClickRef.current = true;
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 120);

    if (Math.abs(finalDx) >= 64) {
      if (flipped) {
        // When answer is visible: swipe left = Again, swipe right = Good
        handleRate(finalDx < 0 ? 'again' : 'good');
      } else {
        setShowHint(false);
        if (finalDx < 0) {
          setCardIndex((safeCardIndex + 1) % studyCards.length);
        } else {
          setCardIndex((safeCardIndex - 1 + studyCards.length) % studyCards.length);
        }
      }
    }
  };

  const renderDeckCard = (d: FlashcardDeck) => {
    const diff: DeckDifficulty = d.difficulty || 'Intermediate';
    const deckTags = Array.isArray(d.tags) ? d.tags : [];
    const loadedCards = cardsByDeck[d.id];
    const liveDue = loadedCards ? computeDeckDueCount(loadedCards) : d.dueCount;
    const liveCount = loadedCards ? loadedCards.length : d.cardCount;
    const isConfirmingDelete = confirmDeleteDeckId === d.id;

    return (
      <div
        key={d.id}
        className={`p-4 rounded-2xl border transition-colors ${
          activeDeckId === d.id
            ? 'bg-[var(--bg-elevated)] border-[var(--border-strong)]'
            : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => setActiveDeckId(d.id)}
            className="flex-1 text-left space-y-1.5 min-w-0"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
              <span className="truncate">{d.subject}</span>
              <span aria-hidden="true">·</span>
              <span>{liveCount} cards</span>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--text-secondary)]">{diff}</span>
            </div>
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
              {d.title}
            </h3>
            {d.description && (
              <p className="text-xs text-[var(--text-secondary)] line-clamp-2">{d.description}</p>
            )}
          </button>
          {isConfirmingDelete ? (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  deleteDeck(d.id);
                  if (activeDeckId === d.id) setActiveDeckId('');
                  setConfirmDeleteDeckId(null);
                }}
                className="px-2 py-1 rounded-lg bg-[#222222] border border-[#292929] text-[11px] font-medium text-[#FFFFFF] hover:bg-[#222222]"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteDeckId(null)}
                className="px-2 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              aria-label={`Delete ${d.title}`}
              onClick={() => setConfirmDeleteDeckId(d.id)}
              className="p-1.5 text-[var(--text-muted)] hover:text-[#FFFFFF] shrink-0 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {deckTags.length > 0 && (
          <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
            {deckTags.map((tag) => {
              const isSelected = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTagFilter(tag)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors ${
                    isSelected
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-transparent'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  #{tag}
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-3 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
          <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
            {liveDue > 0 ? `${liveDue} due now` : 'All caught up'}
          </span>
          <button
            type="button"
            onClick={() => startStudySession(d.id)}
            className="min-h-[38px] px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold whitespace-nowrap transition-colors"
          >
            Study Deck
          </button>
        </div>
      </div>
    );
  };

  // STUDY STUDIO VIEW
  if (activeDeck && studyMode) {
    const activeDiff: DeckDifficulty = activeDeck.difficulty || 'Intermediate';
    const reviewedTotal =
      sessionStats.again + sessionStats.hard + sessionStats.good + sessionStats.easy;
    const swipeThresholdReached = Math.abs(dragOffsetX) >= 64;
    const swipeDirection = dragOffsetX < 0 ? 'left' : 'right';

    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setStudyMode(false)}
              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Decks
            </button>

            {/* Study Queue Switcher: Due Now vs All Cards */}
            <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => {
                  setStudyQueueMode('due');
                  setCardIndex(0);
                  setFlipped(false);
                  setSessionDone(false);
                }}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                  studyQueueMode === 'due'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                Due ({dueCards.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudyQueueMode('all');
                  setCardIndex(0);
                  setFlipped(false);
                  setSessionDone(false);
                }}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                  studyQueueMode === 'all'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                All ({cards.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => setFlipSettingsOpen((v) => !v)}
              aria-expanded={flipSettingsOpen}
              className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                flipSettingsOpen || flashcardAutoFlipSec > 0
                  ? 'bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">
                {flashcardAutoFlipSec > 0
                  ? `Auto ${flashcardAutoFlipSec}s · ${flashcardFlipDurationMs}ms`
                  : `${flashcardFlipDurationMs}ms`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setExportArchiveOpen(true)}
              aria-label="Export flashcard collection as formatted PDF or JSON archive"
              className="min-h-[40px] px-3 rounded-xl bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
              <span>Export PDF / JSON</span>
            </button>
          </div>
          <div className="text-right space-y-0.5">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {activeDeck.title}
            </p>
            <p className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
              {activeDeck.subject} · {activeDiff} ·{' '}
              {studyCards.length === 0
                ? '0 in queue'
                : `Card ${safeCardIndex + 1} of ${studyCards.length}`}
            </p>
          </div>
        </div>

        {/* Thin Progress Track */}
        {studyCards.length > 0 && !sessionDone && (
          <div className="w-full h-1 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
              style={{ width: `${Math.round(((safeCardIndex + 1) / studyCards.length) * 100)}%` }}
            />
          </div>
        )}

        {/* Transient SM-2 Reschedule Feedback */}
        {lastRatingToast && (
          <div
            role="status"
            aria-live="polite"
            className="px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs"
          >
            <span className="text-[var(--text-secondary)]">
              Rated <strong className="text-[var(--text-primary)]">{lastRatingToast.rating}</strong> · Next due in{' '}
              <span className="font-mono text-[var(--text-primary)] tabular-nums">
                {lastRatingToast.nextDueText}
              </span>
            </span>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">Saved locally</span>
          </div>
        )}

        {/* INLINE FLASHCARD FLIP TIME CONTROLS */}
        {flipSettingsOpen && (
          <section className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-[var(--text-secondary)]" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Flashcard Flip Timing
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFlipSettingsOpen(false)}
                aria-label="Close flip timing controls"
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)] font-medium">Auto-Flip Timer</span>
                  <span className="font-mono text-[var(--text-primary)] tabular-nums">
                    {flashcardAutoFlipSec === 0 ? 'Manual (Off)' : `${flashcardAutoFlipSec}s`}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[0, 3, 5, 8, 10, 15, 30].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setFlashcardAutoFlipSec(sec)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-mono border transition-colors ${
                        flashcardAutoFlipSec === sec
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-transparent'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {sec === 0 ? 'Off' : `${sec}s`}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={1}
                  value={flashcardAutoFlipSec}
                  onChange={(e) => setFlashcardAutoFlipSec(Number(e.target.value))}
                  aria-label="Auto-flip timer seconds"
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)] font-medium">Flip Animation Speed</span>
                  <span className="font-mono text-[var(--text-primary)] tabular-nums">
                    {flashcardFlipDurationMs}ms
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { ms: 150, label: 'Fast' },
                    { ms: 300, label: 'Standard' },
                    { ms: 500, label: 'Smooth' },
                    { ms: 750, label: 'Slow' },
                  ].map((opt) => (
                    <button
                      key={opt.ms}
                      type="button"
                      onClick={() => setFlashcardFlipDurationMs(opt.ms)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs border transition-colors ${
                        flashcardFlipDurationMs === opt.ms
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-transparent'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={100}
                  max={1000}
                  step={50}
                  value={flashcardFlipDurationMs}
                  onChange={(e) => setFlashcardFlipDurationMs(Number(e.target.value))}
                  aria-label="Flip animation speed milliseconds"
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>
            </div>
          </section>
        )}

        {/* MOOD AI ADAPTIVE BAR IN FLASHCARD STUDIO */}
        <section className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Heart className="w-4 h-4 text-[var(--text-secondary)]" />
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Mood AI Coach
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Adapts explanations and mnemonics to your study state
              </span>
            </div>
            <button
              type="button"
              disabled={moodBusy || !currentCard}
              onClick={() => handleRunMoodAi()}
              className="min-h-[36px] px-3.5 rounded-xl bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
            >
              {moodBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Brain className="w-3.5 h-3.5" />
              )}
              {moodBusy ? 'Adapting...' : 'Adapt Card'}
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {FLASHCARD_MOODS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMood(m)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-medium border whitespace-nowrap transition-colors ${
                  selectedMood === m
                    ? 'bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {moodError && (
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
              <span>{moodError}</span>
              <button
                type="button"
                onClick={() => handleRunMoodAi()}
                className="px-2.5 py-1 rounded-lg bg-[#222222] text-[#FFFFFF] font-medium"
              >
                Retry
              </button>
            </div>
          )}

          {moodResult && (
            <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-semibold text-[var(--text-primary)]">
                  Mood: {selectedMood} · {moodResult.pacingTip}
                </span>
              </div>
              <p className="text-[var(--text-secondary)]">{moodResult.encouragement}</p>
              <div className="p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1">
                <p className="text-[11px] font-semibold text-[var(--text-primary)]">
                  Mood-Adapted Breakdown
                </p>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  {moodResult.adaptedExplanation}
                </p>
              </div>
              <p className="text-[var(--text-primary)]">
                <span className="font-semibold text-[var(--text-secondary)]">Memory Hook: </span>
                {moodResult.memoryHook}
              </p>
            </div>
          )}
        </section>

        {sessionDone || (!currentCard && cards.length > 0) ? (
          <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-center space-y-5">
            <div className="space-y-1.5">
              <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                {studyQueueMode === 'due' ? 'All due cards reviewed' : 'Deck review complete'}
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                {reviewedTotal > 0
                  ? `You completed ${reviewedTotal} spaced-repetition review${reviewedTotal === 1 ? '' : 's'} and updated all due dates locally.`
                  : 'No cards are currently due in this deck. Switch to All Cards to practice ahead.'}
              </p>
            </div>

            {reviewedTotal > 0 && (
              <div className="grid grid-cols-4 gap-2 max-w-md mx-auto">
                {(
                  [
                    ['Again', sessionStats.again],
                    ['Hard', sessionStats.hard],
                    ['Good', sessionStats.good],
                    ['Easy', sessionStats.easy],
                  ] as const
                ).map(([label, count]) => (
                  <div
                    key={label}
                    className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
                  >
                    <p className="font-mono text-base font-semibold text-[var(--text-primary)] tabular-nums">
                      {count}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">{label}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => startStudySession(activeDeck.id, 'all')}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold transition-colors"
              >
                Practice All Cards ({cards.length})
              </button>
              <button
                type="button"
                onClick={() => setStudyMode(false)}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] transition-colors"
              >
                Manage Deck
              </button>
            </div>
          </div>
        ) : !currentCard ? (
          <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-center space-y-3">
            <p className="text-sm text-[var(--text-secondary)]">This deck has no cards yet.</p>
            <button
              type="button"
              onClick={() => setStudyMode(false)}
              className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold"
            >
              Add Flashcards
            </button>
          </div>
        ) : (
          <>
            {/* INTERACTIVE 3D FLASHCARD WITH TOUCH & POINTER SWIPE PHYSICS */}
            <div
              onTouchStart={(e) => {
                const t = e.touches[0];
                if (t) onCardSwipeStart(t.clientX, t.clientY);
              }}
              onTouchMove={(e) => {
                const t = e.touches[0];
                if (t) onCardSwipeMove(t.clientX, t.clientY);
              }}
              onTouchEnd={onCardSwipeEnd}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse') onCardSwipeStart(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse' && swipeGestureRef.current) {
                  onCardSwipeMove(e.clientX, e.clientY);
                }
              }}
              onPointerUp={(e) => {
                if (e.pointerType === 'mouse') onCardSwipeEnd();
              }}
              onPointerCancel={onCardSwipeEnd}
              onClick={() => {
                if (suppressNextClickRef.current) return;
                setFlipped((v) => !v);
              }}
              role="button"
              tabIndex={0}
              aria-label={flipped ? 'Flashcard answer shown. Click to flip back to prompt.' : 'Flashcard prompt shown. Click or press Space to reveal answer.'}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  setFlipped((v) => !v);
                }
              }}
              className="relative perspective-1200 cursor-pointer select-none touch-pan-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] rounded-2xl"
            >
              {/* Live Swipe Action Feedback Overlay */}
              {Math.abs(dragOffsetX) > 22 && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-4 z-20 px-3 py-1 rounded-lg text-xs font-semibold border transition-opacity ${
                    swipeDirection === 'left' ? 'left-4' : 'right-4'
                  } ${
                    swipeThresholdReached
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-transparent opacity-100'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-strong)] opacity-85'
                  }`}
                >
                  {flipped
                    ? swipeDirection === 'left'
                      ? '← Rate Again'
                      : 'Rate Good →'
                    : swipeDirection === 'left'
                      ? '← Next Card'
                      : 'Prev Card →'}
                </div>
              )}

              <div
                style={{
                  transform: `translate3d(${dragOffsetX}px, 0, 0) rotate(${dragOffsetX * 0.03}deg)`,
                  transition: dragOffsetX === 0 ? 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)' : 'none',
                }}
              >
                <div
                  style={{ transitionDuration: `${flashcardFlipDurationMs}ms` }}
                  className={`relative w-full min-h-[290px] sm:min-h-[340px] preserve-3d transition-transform ease-out ${
                    flipped ? 'rotate-y-180' : ''
                  }`}
                >
                  {/* Front Face */}
                  <div className="absolute inset-0 backface-hidden rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 sm:p-10 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                      <span>
                        Prompt · {getCardStatus(currentCard)}
                      </span>
                      {flashcardAutoFlipSec > 0 && autoFlipLeft !== null && !flipped ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-[var(--text-primary)] tabular-nums inline-flex items-center gap-1">
                            <Timer className="w-3.5 h-3.5" />
                            {autoFlipPaused ? `Paused ${autoFlipLeft}s` : `Auto-flip ${autoFlipLeft}s`}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAutoFlipPaused((p) => !p);
                            }}
                            aria-label={autoFlipPaused ? 'Resume auto-flip' : 'Pause auto-flip'}
                            className="p-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                          >
                            {autoFlipPaused ? (
                              <Play className="w-3 h-3" />
                            ) : (
                              <Pause className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span>
                          {viewport === 'mobile' ? 'Tap to flip · Swipe next' : 'Click or press Space'}
                        </span>
                      )}
                    </div>

                    <p className="font-display text-xl sm:text-2xl font-medium text-[var(--text-primary)] text-center leading-snug">
                      {currentCard.front}
                    </p>

                    <div className="flex items-center justify-between text-xs">
                      {currentCard.hint ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowHint((v) => !v);
                          }}
                          className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 transition-colors"
                        >
                          {showHint ? `Hint: ${currentCard.hint}` : 'Show hint [H]'}
                        </button>
                      ) : (
                        <span />
                      )}
                      <span className="font-mono text-[var(--text-muted)] tabular-nums">
                        {formatRelativeDue(currentCard.nextDueAt)} · Ease {currentCard.easeFactor}
                      </span>
                    </div>
                  </div>

                  {/* Back Face */}
                  <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-6 sm:p-10 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] font-medium">
                      <span>Answer · Rep {currentCard.repetitions}</span>
                      <span className="font-mono text-[var(--text-muted)] tabular-nums">
                        SM-2 · Ease {currentCard.easeFactor}
                      </span>
                    </div>
                    <p className="text-base sm:text-lg text-[var(--text-primary)] text-center leading-relaxed whitespace-pre-wrap">
                      {currentCard.back}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] text-center">
                      Rate recall below (or swipe left for Again / right for Good)
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* DYNAMIC SM-2 SPACED-REPETITION RATING CONTROLS */}
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { id: 'again', label: 'Again', key: '1', hint: 'Reset' },
                    { id: 'hard', label: 'Hard', key: '2', hint: 'Shorter' },
                    { id: 'good', label: 'Good', key: '3', hint: 'Standard' },
                    { id: 'easy', label: 'Easy', key: '4', hint: 'Boost' },
                  ] as const
                ).map((r) => {
                  const nextLabel = ratingPreviews ? ratingPreviews[r.id].intervalLabel : '—';
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => handleRate(r.id)}
                      className={`min-h-[60px] p-2.5 rounded-xl border flex flex-col items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] ${
                        flipped
                          ? 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border-[var(--border-strong)]'
                          : 'bg-[var(--bg-surface)] hover:border-[var(--border-strong)] border-[var(--border-hairline)] opacity-85'
                      }`}
                    >
                      <span className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                        {r.label}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                        {nextLabel}
                      </span>
                      {viewport === 'desktop' && (
                        <span className="font-mono text-[10px] text-[var(--text-muted)] mt-0.5">
                          Key {r.key}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="hidden sm:flex items-center justify-center gap-2 text-[11px] font-mono text-[var(--text-muted)] pt-0.5">
                <span>Space Flip</span>
                <span>·</span>
                <span>←/→ Card</span>
                <span>·</span>
                <span>1–4 Rate</span>
                <span>·</span>
                <span>H Hint</span>
                {flashcardAutoFlipSec > 0 && (
                  <>
                    <span>·</span>
                    <span>P Pause</span>
                  </>
                )}
                <span>·</span>
                <span>? All Shortcuts</span>
              </p>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setFlipped(false);
                  setShowHint(false);
                  setCardIndex((safeCardIndex - 1 + studyCards.length) % studyCards.length);
                }}
                className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                Prev
              </button>
              <button
                type="button"
                onClick={() => setFlipped((v) => !v)}
                className="min-h-[42px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-[var(--accent-fg)] inline-flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {flipped ? 'Show Prompt' : 'Reveal Answer'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFlipped(false);
                  setShowHint(false);
                  setCardIndex((safeCardIndex + 1) % studyCards.length);
                }}
                className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Quiet Shortcut Legend */}
            <p className="text-[11px] text-[var(--text-muted)] text-center font-mono">
              {viewport === 'mobile'
                ? 'Tap card to flip · Swipe left/right to navigate or rate · Esc to exit'
                : 'Space Flip · ←/→ Navigate · 1–4 Rate (Again/Hard/Good/Easy) · H Hint · Esc Exit'}
            </p>
          </>
        )}

        <StudyArchiveExportModal
          open={exportArchiveOpen}
          onClose={() => setExportArchiveOpen(false)}
          viewport={viewport}
          initialTitle={`${activeDeck.title} — Flashcard Collection`}
          initialSelection={flashcardExportSelection}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            Flashcard Studio
          </h2>
          <p className="text-xs text-[var(--text-muted)] flex items-center gap-2 flex-wrap">
            <span>Spaced-repetition decks with SM-2 scheduling</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
              <HardDrive className="w-3 h-3" />
              {lastFlashcardSyncAt
                ? `Saved locally ${new Date(lastFlashcardSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'Synced with local storage for offline use'}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setAiGenOpen((v) => !v);
              setNewDeckOpen(false);
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4" />
            AI From PDF / Photo
          </button>
          <button
            type="button"
            onClick={() => {
              setNewDeckOpen((v) => !v);
              setAiGenOpen(false);
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Manual Deck
          </button>
          <button
            type="button"
            onClick={() => setExportArchiveOpen(true)}
            aria-label="Export flashcard collections as formatted PDF or JSON archive"
            className="min-h-[44px] px-3.5 rounded-xl bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-4 h-4 text-[#D0D0D0]" />
            <span>{viewport === 'mobile' ? 'Export' : 'Export PDF / JSON'}</span>
          </button>
        </div>
      </div>

      {/* AI Flashcards from Photo / PDF / Note */}
      {aiGenOpen && (
        <form
          onSubmit={handleAiGenerate}
          className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Generate AI Flashcards
            </h3>
            <button
              type="button"
              onClick={() => setAiGenOpen(false)}
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {(
              [
                ['topic', 'From Topic'],
                ['image', 'From Photo / Image'],
                ['pdf', 'From PDF'],
                ['note', 'From Study Note'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setAiSource(id)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium border transition-colors ${
                  aiSource === id
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--text-muted)]">
              Mood AI Style (tailors card length, tone &amp; mnemonics)
            </label>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {FLASHCARD_MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedMood(m)}
                  className={`min-h-[34px] px-3 rounded-xl text-xs border whitespace-nowrap transition-colors ${
                    selectedMood === m
                      ? 'bg-[#222222] border-[#808080] text-[#FFFFFF] font-medium'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {aiSource === 'topic' && (
            <input
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder="Enter any topic (e.g. Organic Chemistry Alcohols, World War II, Python OOP)..."
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
          )}

          {aiSource === 'image' && (
            <div>
              <input
                ref={imgInputRef}
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setAiError(null);
                  try {
                    const att = await fileToImageAttachment(file);
                    setAiImage(att);
                  } catch (err) {
                    setAiError(err instanceof Error ? err.message : 'Invalid image');
                  }
                }}
                className="hidden"
              />
              {aiImage ? (
                <div className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] flex items-center gap-3">
                  <img
                    src={aiImage.previewUrl}
                    alt={aiImage.name}
                    className="w-12 h-12 rounded-lg object-cover"
                  />
                  <span className="text-xs text-[var(--text-primary)] flex-1 truncate">
                    {aiImage.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAiImage(null)}
                    className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => imgInputRef.current?.click()}
                  className="w-full min-h-[48px] rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[#52525B] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] flex items-center justify-center gap-2"
                >
                  <ImagePlus className="w-4 h-4 text-[#D0D0D0]" />
                  Upload Notes / Textbook Photo
                </button>
              )}
            </div>
          )}

          {aiSource === 'pdf' && (
            <div className="space-y-2.5">
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setAiError(null);
                  setAiPdfParsing(true);
                  try {
                    setAiPdfFile(await fileToPdfAttachment(file));
                  } catch (err) {
                    setAiError(err instanceof Error ? err.message : 'Unable to read PDF file.');
                  } finally {
                    setAiPdfParsing(false);
                  }
                }}
                className="hidden"
              />
              {aiPdfFile ? (
                <div className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[#808080] flex items-center gap-3">
                  <FileText className="w-5 h-5 text-[#D0D0D0] shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {aiPdfFile.name}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                      {aiPdfFile.pageCount} pages · {Math.max(1, Math.round(aiPdfFile.sizeBytes / 1024))} KB · Deep topic analysis ready
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiPdfFile(null)}
                    className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={aiPdfParsing}
                    onClick={() => pdfInputRef.current?.click()}
                    className="w-full min-h-[46px] px-3 rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[#52525B] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    {aiPdfParsing ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#D0D0D0]" />
                    ) : (
                      <Upload className="w-4 h-4 text-[#D0D0D0]" />
                    )}
                    {aiPdfParsing ? 'Reading PDF pages...' : 'Upload PDF for Step-by-Step Topic Flashcards'}
                  </button>
                  {pdfs.length > 0 && (
                    <select
                      value={aiPdfId || pdfs[0]?.id || ''}
                      onChange={(e) => setAiPdfId(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
                    >
                      {pdfs.map((p) => (
                        <option key={p.id} value={p.id}>
                          Library PDF: {p.title} ({p.pageCount} pages)
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>
          )}

          {aiSource === 'note' && (
            <select
              value={aiNoteId || notes[0]?.id || ''}
              onChange={(e) => setAiNoteId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
            >
              {notes.length === 0 ? (
                <option value="">No Study Notes saved yet</option>
              ) : (
                notes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title} ({n.subject})
                  </option>
                ))
              )}
            </select>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              value={aiTitle}
              onChange={(e) => setAiTitle(e.target.value)}
              placeholder="Optional deck title..."
              className="sm:col-span-2 min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            />
            <select
              value={aiDifficulty}
              onChange={(e) => setAiDifficulty(e.target.value as DeckDifficulty)}
              aria-label="Deck difficulty"
              className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            >
              {DIFFICULTY_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
            <select
              value={aiCount}
              onChange={(e) => setAiCount(Number(e.target.value))}
              aria-label="Number of flashcards"
              className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            >
              {[5, 6, 8, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {n} Flashcards
                </option>
              ))}
            </select>
          </div>

          <input
            value={aiTagsInput}
            onChange={(e) => setAiTagsInput(e.target.value)}
            placeholder="Tags (comma-separated, e.g. exam-prep, chapter-4, formulas)..."
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
          />

          {aiError && (
            <p className="text-xs text-[#D0D0D0] p-2.5 rounded-xl bg-[#181818] border border-[#292929]">
              {aiError}
            </p>
          )}

          <button
            type="submit"
            disabled={aiBusy}
            className="min-h-[44px] px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
          >
            {aiBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {aiBusy ? 'Generating Flashcard Deck...' : 'Generate & Open Deck'}
          </button>
        </form>
      )}

      {/* Manual Deck Form with Subject, Difficulty & Tags */}
      {newDeckOpen && (
        <form
          onSubmit={handleCreateDeck}
          className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              required
              value={deckTitle}
              onChange={(e) => setDeckTitle(e.target.value)}
              placeholder="Deck title (e.g. Organic Chemistry)"
              className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            />
            <input
              value={deckSubject}
              onChange={(e) => setDeckSubject(e.target.value)}
              placeholder="Subject (e.g. Chemistry)"
              className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            />
            <select
              value={deckDifficulty}
              onChange={(e) => setDeckDifficulty(e.target.value as DeckDifficulty)}
              aria-label="Deck difficulty"
              className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            >
              {DIFFICULTY_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  Difficulty: {lvl}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              value={deckDesc}
              onChange={(e) => setDeckDesc(e.target.value)}
              placeholder="Short description"
              className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            />
            <div className="flex gap-2">
              <input
                value={deckTagsInput}
                onChange={(e) => setDeckTagsInput(e.target.value)}
                placeholder="Tags (e.g. exam-prep, formulas)"
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
              <button
                type="submit"
                className="px-4 min-h-[44px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium whitespace-nowrap"
              >
                Create
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-[var(--text-muted)]">Quick tags:</span>
            {QUICK_TAG_SUGGESTIONS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  const current = parseTagsInput(deckTagsInput);
                  if (!current.includes(t)) {
                    setDeckTagsInput([...current, t].join(', '));
                  }
                }}
                className="px-2 py-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-[11px] text-[var(--text-secondary)]"
              >
                +{t}
              </button>
            ))}
          </div>
        </form>
      )}

      {/* Tag-Based Filtering & Subject/Difficulty Categorization Bar */}
      {decks.length > 0 && (
        <section className="p-3.5 sm:p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
          <div className="flex items-center justify-between gap-2.5 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search decks by title, subject, difficulty, or #tag..."
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1">
                <FolderKanban className="w-3.5 h-3.5" />
                Organize:
              </span>
              {(
                [
                  ['none', 'Recent'],
                  ['subject', 'By Subject'],
                  ['difficulty', 'By Difficulty'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setGroupBy(mode)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs border transition-colors ${
                    groupBy === mode
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#808080] font-medium'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Subject & Difficulty Facet Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <span className="text-[11px] font-medium text-[var(--text-muted)] shrink-0">
                Subject:
              </span>
              <button
                type="button"
                onClick={() => setSubjectFilter('All')}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs border whitespace-nowrap transition-colors ${
                  subjectFilter === 'All'
                    ? 'bg-[#181818] border-[#808080] text-[#FFFFFF] font-medium'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                }`}
              >
                All ({decks.length})
              </button>
              {availableSubjects.map(([subj, count]) => (
                <button
                  key={subj}
                  type="button"
                  onClick={() => setSubjectFilter(subj)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-xs border whitespace-nowrap transition-colors ${
                    subjectFilter === subj
                      ? 'bg-[#181818] border-[#808080] text-[#FFFFFF] font-medium'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {subj} ({count})
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <span className="text-[11px] font-medium text-[var(--text-muted)] shrink-0">
                Difficulty:
              </span>
              <button
                type="button"
                onClick={() => setDifficultyFilter('All')}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs border whitespace-nowrap transition-colors ${
                  difficultyFilter === 'All'
                    ? 'bg-[var(--bg-elevated)] border-[#808080] text-[var(--text-primary)] font-medium'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                }`}
              >
                All
              </button>
              {DIFFICULTY_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDifficultyFilter(lvl)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-xs border whitespace-nowrap transition-colors ${
                    difficultyFilter === lvl
                      ? DIFFICULTY_BADGE_STYLES[lvl] + ' font-semibold'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {lvl} ({difficultyCounts[lvl]})
                </button>
              ))}
            </div>
          </div>

          {/* Tag Filter Strip */}
          {(availableTags.length > 0 || hasActiveFilters) && (
            <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-[var(--border-hairline)]">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 flex-1">
                <span className="text-[11px] font-medium text-[var(--text-muted)] inline-flex items-center gap-1 shrink-0">
                  <Tag className="w-3 h-3" />
                  Tags:
                </span>
                {availableTags.length === 0 ? (
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Add tags to any deck to filter across subjects.
                  </span>
                ) : (
                  availableTags.map(([tag, count]) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTagFilter(tag)}
                        className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-medium border whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[#52525B]'
                        }`}
                      >
                        #{tag} ({count})
                      </button>
                    );
                  })
                )}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-medium text-[#D0D0D0] hover:underline whitespace-nowrap shrink-0"
                >
                  Clear Filters ({filteredDecks.length}/{decks.length})
                </button>
              )}
            </div>
          )}
        </section>
      )}

      <div className={`grid gap-4 ${viewport === 'desktop' ? 'grid-cols-12' : 'grid-cols-1'}`}>
        {/* Decks Shelf */}
        <section className={`space-y-3 ${viewport === 'desktop' ? 'col-span-5' : ''}`}>
          {decks.length === 0 ? (
            <EmptyStateCard
              compact
              icon={Brain}
              title="No flashcard decks yet"
              description="Generate a spaced-repetition deck from a PDF, photo, or topic, or create a manual deck."
              actionLabel="Generate AI Deck"
              onAction={() => {
                setAiGenOpen(true);
                setNewDeckOpen(false);
              }}
            />
          ) : filteredDecks.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-center space-y-3">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No flashcard decks match your active filters
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Try clearing a tag, subject, or difficulty filter to see all {decks.length} decks.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[38px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            groupedDecks.map((group) => {
              const groupDue = group.decks.reduce((acc, d) => acc + Math.max(0, d.dueCount), 0);
              return (
                <div key={group.label} className="space-y-2.5">
                  {groupBy !== 'none' && (
                    <div className="flex items-center justify-between px-1 pt-1">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {group.label}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        {group.decks.length} deck{group.decks.length === 1 ? '' : 's'} · {groupDue}{' '}
                        due
                      </span>
                    </div>
                  )}
                  {group.decks.map(renderDeckCard)}
                </div>
              );
            })
          )}
        </section>

        {/* Card Management + Deck Categorization & Tag Editor */}
        <section
          className={`rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 sm:p-5 space-y-4 ${
            viewport === 'desktop' ? 'col-span-7' : ''
          }`}
        >
          {!activeDeck ? (
            <p className="text-sm text-[var(--text-secondary)]">
              Select a deck to organize its subject, difficulty, and tags, or manage its flashcards.
            </p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div className="space-y-1">
                  <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    {activeDeck.title}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] tabular-nums">
                    {activeDeck.subject} · {activeDeck.difficulty || 'Intermediate'} · {cards.length} cards · {dueCards.length} due now
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditMetaOpen((v) => !v)}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      editMetaOpen
                        ? 'bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Edit Deck
                  </button>
                  <button
                    type="button"
                    disabled={cards.length === 0}
                    onClick={() => startStudySession(activeDeck.id)}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold disabled:opacity-40 transition-colors"
                  >
                    Start Review
                  </button>
                </div>
              </div>

              {/* Inline Deck Title, Description, Subject, Difficulty & Tag Editor */}
              {editMetaOpen && (
                <form
                  onSubmit={handleSaveDeckMeta}
                  className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Edit Deck Details &amp; Tags
                    </span>
                    {metaSavedFeedback && (
                      <span className="text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        Saved locally
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] text-[var(--text-muted)]">Deck Title</label>
                      <input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder="Deck title"
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-[var(--text-muted)]">Description</label>
                      <input
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="Short deck summary..."
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] text-[var(--text-muted)]">Subject</label>
                      <input
                        value={editSubject}
                        onChange={(e) => setEditSubject(e.target.value)}
                        placeholder="e.g. Physics, Biology"
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-[var(--text-muted)]">Difficulty</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {DIFFICULTY_LEVELS.map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setEditDifficulty(lvl)}
                            className={`min-h-[40px] px-2 rounded-xl text-[11px] font-medium border transition-colors ${
                              editDifficulty === lvl
                                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-transparent font-semibold'
                                : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[11px] text-[var(--text-muted)]">
                      Tags ({editTags.length}/10)
                    </label>
                    {editTags.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {editTags.map((t) => (
                          <span
                            key={t}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-[11px] font-medium text-[var(--text-primary)]"
                          >
                            #{t}
                            <button
                              type="button"
                              aria-label={`Remove tag ${t}`}
                              onClick={() => setEditTags((prev) => prev.filter((x) => x !== t))}
                              className="hover:text-[#FFFFFF]"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        value={editTagInput}
                        onChange={(e) => setEditTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ',') {
                            e.preventDefault();
                            const added = parseTagsInput(editTagInput);
                            if (added.length > 0) {
                              setEditTags((prev) =>
                                Array.from(new Set([...prev, ...added])).slice(0, 10),
                              );
                              setEditTagInput('');
                            }
                          }
                        }}
                        placeholder="Add tag and press Enter (e.g. exam-prep)..."
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                      />
                      <button
                        type="submit"
                        className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold whitespace-nowrap"
                      >
                        Save Deck
                      </button>
                    </div>
                  </div>
                </form>
              )}

              <form
                onSubmit={handleAddCard}
                className="space-y-2.5 p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
              >
                <p className="text-xs font-medium text-[var(--text-secondary)]">Add New Card</p>
                <input
                  required
                  value={front}
                  onChange={(e) => setFront(e.target.value)}
                  placeholder="Front prompt / question..."
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                />
                <textarea
                  required
                  rows={2}
                  value={back}
                  onChange={(e) => setBack(e.target.value)}
                  placeholder="Back answer / derivation..."
                  className="w-full p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                />
                <div className="flex gap-2">
                  <input
                    value={hint}
                    onChange={(e) => setHint(e.target.value)}
                    placeholder="Optional hint..."
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                  <button
                    type="submit"
                    className="px-4 min-h-[42px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-[var(--accent-fg)] whitespace-nowrap"
                  >
                    Add Card
                  </button>
                </div>
              </form>

              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {cards.map((c) => {
                  const isEditing = editingCardId === c.id;
                  if (isEditing) {
                    return (
                      <form
                        key={c.id}
                        onSubmit={handleSaveCardEdit}
                        className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-2"
                      >
                        <input
                          required
                          value={editCardFront}
                          onChange={(e) => setEditCardFront(e.target.value)}
                          placeholder="Front prompt..."
                          className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                        />
                        <textarea
                          required
                          rows={2}
                          value={editCardBack}
                          onChange={(e) => setEditCardBack(e.target.value)}
                          placeholder="Back answer..."
                          className="w-full p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                        />
                        <div className="flex items-center gap-2">
                          <input
                            value={editCardHint}
                            onChange={(e) => setEditCardHint(e.target.value)}
                            placeholder="Optional hint..."
                            className="flex-1 min-h-[36px] px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                          />
                          <button
                            type="submit"
                            className="min-h-[36px] px-3 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCardId(null)}
                            className="min-h-[36px] px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-muted)]"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    );
                  }

                  const status = getCardStatus(c);
                  return (
                    <div
                      key={c.id}
                      className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="text-xs font-medium text-[var(--text-primary)]">{c.front}</p>
                        <p className="text-xs text-[var(--text-secondary)]">{c.back}</p>
                        <p className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                          {status} · {formatRelativeDue(c.nextDueAt)} · Ease {c.easeFactor} · Rep {c.repetitions}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label="Edit card"
                          onClick={() => handleStartEditCard(c)}
                          className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete card"
                          onClick={() => deleteCardFromDeck(activeDeck.id, c.id)}
                          className="p-1.5 text-[var(--text-muted)] hover:text-[#FFFFFF] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>

      <StudyArchiveExportModal
        open={exportArchiveOpen}
        onClose={() => setExportArchiveOpen(false)}
        viewport={viewport}
        initialTitle="SCARVEX Flashcard Collections"
        initialSelection={flashcardExportSelection}
      />
    </div>
  );
}
