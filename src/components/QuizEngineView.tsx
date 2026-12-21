import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  GraduationCap,
  ImagePlus,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  fileToImageAttachment,
  fileToPdfAttachment,
  generateAiQuiz,
  generateQuizHint,
  loadLibraryPdfAttachment,
  QuizHintResponse,
  streamEcosystemAi,
} from '../lib/aiClient';
import { buildQuizHistoryCsv, downloadCsvFile, getDateStamp } from '../lib/csvExport';
import { isEditableTarget, isGlobalModalOpen } from '../lib/keyboardShortcuts';
import { OPTION_LETTERS, prepareQuizAttempt } from '../lib/shuffle';
import {
  ImageAttachment,
  PdfAttachment,
  QuizQuestion,
  QuizRecord,
  ViewportMode,
} from '../types/study';
import { EmptyStateCard } from './PremiumUiPrimitives';

interface QuizEngineViewProps {
  viewport: ViewportMode;
  launchQuiz?: QuizRecord | null;
  initialQuiz?: QuizRecord | null;
  onClearLaunchQuiz?: () => void;
  onClearInitialQuiz?: () => void;
}

export function QuizEngineView({
  viewport,
  launchQuiz,
  initialQuiz,
  onClearLaunchQuiz,
  onClearInitialQuiz,
}: QuizEngineViewProps) {
  const { quizzes, notes, pdfs, offlineMode, saveQuiz, deleteQuiz, awardXp } = useStudy();

  const [sourceType, setSourceType] = useState<
    'topic' | 'note' | 'pdf' | 'image' | 'mock_exam' | 'predictor'
  >('topic');
  const [topic, setTopic] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState(notes[0]?.id ?? '');
  const [selectedPdfId, setSelectedPdfId] = useState(pdfs[0]?.id ?? '');
  const [uploadedPdf, setUploadedPdf] = useState<PdfAttachment | null>(null);
  const [pdfParsing, setPdfParsing] = useState(false);
  const [lastAnalyzedTopics, setLastAnalyzedTopics] = useState<string[]>([]);
  const [quizImage, setQuizImage] = useState<ImageAttachment | null>(null);
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [count, setCount] = useState(5);
  const [timerMin, setTimerMin] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const imgRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  // Active Quiz Runner State (always uses freshly randomized options via prepareQuizAttempt)
  const [builderMode, setBuilderMode] = useState<'exam' | 'practice'>('exam');
  const [runMode, setRunMode] = useState<'exam' | 'practice'>('exam');
  const [activeQuiz, setActiveQuiz] = useState<QuizRecord | null>(null);
  const [runQuestions, setRunQuestions] = useState<QuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [coachText, setCoachText] = useState<string | null>(null);
  const [coachBusy, setCoachBusy] = useState(false);
  const [mobileTab, setMobileTab] = useState<'generate' | 'saved'>('generate');

  // Dedicated Practice Mode state: per-question instant check, answer reveal, and 2-tier AI hints
  const [practiceChecked, setPracticeChecked] = useState<Record<number, boolean>>({});
  const [practiceRevealed, setPracticeRevealed] = useState<Record<number, boolean>>({});
  const [hintsByQuestion, setHintsByQuestion] = useState<Record<number, QuizHintResponse[]>>({});
  const [hintLoadingIdx, setHintLoadingIdx] = useState<number | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);

  // Short-Answer AI Grading Mode inside Practice Mode (Phase 6 multi-format assessment)
  const [shortAnswerOpen, setShortAnswerOpen] = useState(false);
  const [shortAnswerDraft, setShortAnswerDraft] = useState('');
  const [shortAnswerGrading, setShortAnswerGrading] = useState(false);
  const [shortAnswerResult, setShortAnswerResult] = useState<{
    scorePercent: number;
    passed: boolean;
    feedback: string;
  } | null>(null);

  const handleGradeShortAnswer = async () => {
    const q = runQuestions[currentIdx];
    if (!q || !activeQuiz || !shortAnswerDraft.trim()) return;
    setShortAnswerGrading(true);
    setShortAnswerResult(null);
    try {
      const resp = await fetch('/api/ai/grade-short-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quizTitle: activeQuiz.title,
          prompt: q.prompt,
          expectedAnswer: `${q.options[q.correctIndex]}. ${q.explanation}`,
          studentAnswer: shortAnswerDraft.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Short-answer grading unavailable.');
      setShortAnswerResult({
        scorePercent: Number(data.scorePercent) || 0,
        passed: Boolean(data.passed),
        feedback: String(data.feedback || ''),
      });
    } catch (err) {
      setShortAnswerResult({
        scorePercent: 0,
        passed: false,
        feedback: err instanceof Error ? err.message : 'Unable to grade short answer.',
      });
    } finally {
      setShortAnswerGrading(false);
    }
  };

  const QUICK_TOPICS = ['Physics', 'Calculus', 'Biology', 'World History', 'Python & DSA', 'Grammar'];

  const startRunner = (
    quiz: QuizRecord,
    customTimerMin = 0,
    mode: 'exam' | 'practice' = 'exam',
  ) => {
    const freshlyShuffled = prepareQuizAttempt(quiz.questions, true);
    setRunMode(mode);
    setActiveQuiz(quiz);
    setRunQuestions(freshlyShuffled);
    setCurrentIdx(0);
    setAnswers({});
    setSubmitted(false);
    setElapsedSec(0);
    setCoachText(null);
    setPracticeChecked({});
    setPracticeRevealed({});
    setHintsByQuestion({});
    setHintLoadingIdx(null);
    setHintError(null);
    setSecondsLeft(mode === 'practice' ? null : customTimerMin > 0 ? customTimerMin * 60 : null);
  };

  const handleRequestHint = async (qIdx: number) => {
    const q = runQuestions[qIdx];
    if (!q || !activeQuiz) return;
    const existing = hintsByQuestion[qIdx] ?? [];
    if (existing.length >= 2) return;
    const nextLevel: 1 | 2 = existing.length === 0 ? 1 : 2;
    setHintLoadingIdx(qIdx);
    setHintError(null);
    try {
      const hintRes = await generateQuizHint({
        quizTitle: activeQuiz.title,
        prompt: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        hintLevel: nextLevel,
        offlineMode,
      });
      setHintsByQuestion((prev) => ({
        ...prev,
        [qIdx]: [...(prev[qIdx] ?? []), hintRes],
      }));
    } catch (err) {
      setHintError(err instanceof Error ? err.message : 'Unable to generate a hint right now.');
    } finally {
      setHintLoadingIdx(null);
    }
  };

  const pendingQuiz = launchQuiz || initialQuiz;
  useEffect(() => {
    if (pendingQuiz) {
      startRunner(pendingQuiz, 0);
      onClearLaunchQuiz?.();
      onClearInitialQuiz?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQuiz]);

  // Countdown & elapsed timer
  useEffect(() => {
    if (!activeQuiz || submitted) return;
    const interval = setInterval(() => {
      setElapsedSec((s) => s + 1);
      setSecondsLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          handleFinishAttempt();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeQuiz, submitted]);

  const handleFinishAttempt = async () => {
    if (!activeQuiz || submitted) return;
    setSubmitted(true);
    const correctCount = runQuestions.filter((q, idx) => answers[idx] === q.correctIndex).length;
    const pct = Math.round((correctCount / Math.max(1, runQuestions.length)) * 100);
    await saveQuiz({
      id: activeQuiz.id,
      title: activeQuiz.title,
      sourceType: activeQuiz.sourceType,
      difficulty: activeQuiz.difficulty,
      score: correctCount,
      totalQuestions: runQuestions.length,
      completed: true,
      timeSpentSec: elapsedSec,
      questions: activeQuiz.questions,
    });
    await awardXp(correctCount * 15 + 10, {
      lessonCompleted: true,
      quizCompleted: true,
      quizScore: pct,
      actionType: 'quiz_complete',
      eventKey: `quiz_${activeQuiz.id}`,
      reason: `Completed quiz "${activeQuiz.title}" (${pct}%)`,
      badge: pct >= 90 ? 'Precision Scorer' : undefined,
    });
  };

  // Keyboard navigation during active Quiz Runner & Results review
  useEffect(() => {
    if (!activeQuiz || runQuestions.length === 0) return;

    const goToQuestion = (nextIdx: number) => {
      setHintError(null);
      setShortAnswerDraft('');
      setShortAnswerResult(null);
      setCurrentIdx(nextIdx);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || isGlobalModalOpen()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        setActiveQuiz(null);
        return;
      }

      if (submitted) {
        if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          startRunner(activeQuiz, timerMin, runMode);
        }
        return;
      }

      const activeQ = runQuestions[currentIdx];
      if (!activeQ) return;

      const isPractice = runMode === 'practice';
      const selectedOption = answers[currentIdx];
      const isChecked = Boolean(practiceChecked[currentIdx]);
      const isRevealed = Boolean(practiceRevealed[currentIdx]);
      const isCorrectSelection = selectedOption === activeQ.correctIndex;
      const optionLocked = isPractice && (isRevealed || (isChecked && isCorrectSelection));

      const selectOption = (optIdx: number) => {
        if (optionLocked || optIdx < 0 || optIdx >= activeQ.options.length) return;
        setAnswers((prev) => ({ ...prev, [currentIdx]: optIdx }));
        if (isPractice && isChecked && !isRevealed) {
          setPracticeChecked((prev) => ({ ...prev, [currentIdx]: false }));
        }
      };

      if (e.key === 'ArrowLeft') {
        if (currentIdx > 0) {
          e.preventDefault();
          goToQuestion(currentIdx - 1);
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        if (currentIdx < runQuestions.length - 1) {
          e.preventDefault();
          goToQuestion(currentIdx + 1);
        }
        return;
      }

      if (e.key === 'ArrowDown') {
        if (!optionLocked && activeQ.options.length > 0) {
          e.preventDefault();
          const nextOpt =
            selectedOption === undefined ? 0 : (selectedOption + 1) % activeQ.options.length;
          selectOption(nextOpt);
        }
        return;
      }

      if (e.key === 'ArrowUp') {
        if (!optionLocked && activeQ.options.length > 0) {
          e.preventDefault();
          const prevOpt =
            selectedOption === undefined
              ? activeQ.options.length - 1
              : (selectedOption - 1 + activeQ.options.length) % activeQ.options.length;
          selectOption(prevOpt);
        }
        return;
      }

      const lower = e.key.toLowerCase();
      const directMap: Record<string, number> = {
        '1': 0,
        '2': 1,
        '3': 2,
        '4': 3,
        a: 0,
        b: 1,
        c: 2,
        d: 3,
      };
      if (lower in directMap) {
        const optIdx = directMap[lower];
        if (optIdx < activeQ.options.length) {
          e.preventDefault();
          selectOption(optIdx);
        }
        return;
      }

      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        if (isPractice && selectedOption !== undefined && !isChecked && !isRevealed) {
          setPracticeChecked((prev) => ({ ...prev, [currentIdx]: true }));
        } else if (currentIdx < runQuestions.length - 1) {
          goToQuestion(currentIdx + 1);
        } else if (selectedOption !== undefined) {
          void handleFinishAttempt();
        }
        return;
      }

      if (lower === 'h' && isPractice && !isRevealed && !(isChecked && isCorrectSelection)) {
        const currentHintsCount = (hintsByQuestion[currentIdx] ?? []).length;
        if (hintLoadingIdx !== currentIdx && currentHintsCount < 2) {
          e.preventDefault();
          void handleRequestHint(currentIdx);
        }
        return;
      }

      if (lower === 'r' && isPractice && isChecked && !isCorrectSelection && !isRevealed) {
        e.preventDefault();
        setPracticeRevealed((prev) => ({ ...prev, [currentIdx]: true }));
        setAnswers((prev) => ({ ...prev, [currentIdx]: activeQ.correctIndex }));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeQuiz,
    runQuestions,
    currentIdx,
    submitted,
    runMode,
    answers,
    practiceChecked,
    practiceRevealed,
    hintsByQuestion,
    hintLoadingIdx,
    timerMin,
  ]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    let resolvedTopic = topic.trim();
    let sourceText = '';
    let pdfFile: PdfAttachment | null = null;
    const apiSourceType: 'topic' | 'note' | 'pdf' | 'mock_exam' | 'predictor' =
      sourceType === 'image' ? 'topic' : sourceType;

    if (sourceType === 'note') {
      const note = notes.find((n) => n.id === (selectedNoteId || notes[0]?.id));
      if (!note) {
        setError('Save at least one Study Note first.');
        return;
      }
      resolvedTopic = note.title;
      sourceText = note.content;
    } else if (sourceType === 'pdf') {
      if (uploadedPdf) {
        pdfFile = uploadedPdf;
        resolvedTopic = resolvedTopic || uploadedPdf.name.replace(/\.pdf$/i, '');
        sourceText = uploadedPdf.extractedText || '';
      } else {
        const pdf = pdfs.find((p) => p.id === (selectedPdfId || pdfs[0]?.id));
        if (!pdf) {
          setError('Upload a PDF document or choose one from your PDF Library first.');
          return;
        }
        resolvedTopic = resolvedTopic || pdf.title;
        sourceText = (Array.isArray(pdf.extractedPages) ? pdf.extractedPages : [])
          .join('\n\n')
          .slice(0, 22000);
        pdfFile = await loadLibraryPdfAttachment(pdf.id, pdf.fileName, pdf.pageCount);
      }
    } else if (sourceType === 'image') {
      if (!quizImage) {
        setError('Upload a photo of notes, textbook page, or diagram first.');
        return;
      }
      resolvedTopic = resolvedTopic || quizImage.name.replace(/\.[^.]+$/, '');
    } else if (!resolvedTopic) {
      setError('Enter a topic or exam subject.');
      return;
    }

    setGenerating(true);
    try {
      const res = await generateAiQuiz({
        topic: resolvedTopic,
        sourceText,
        sourceType: apiSourceType,
        difficulty,
        count,
        image: sourceType === 'image' ? quizImage : null,
        pdfFile,
        offlineMode,
      });
      setLastAnalyzedTopics(Array.isArray(res.analyzedTopics) ? res.analyzedTopics : []);
      const saved = await saveQuiz({
        title: res.title || `${resolvedTopic} Quiz`,
        sourceType: apiSourceType,
        difficulty,
        score: 0,
        totalQuestions: res.questions.length,
        completed: false,
        timeSpentSec: 0,
        questions: res.questions,
      });
      startRunner(
        saved,
        sourceType === 'mock_exam' && builderMode === 'exam' ? Math.max(timerMin, 10) : timerMin,
        builderMode,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate quiz.');
    } finally {
      setGenerating(false);
    }
  };

  // ACTIVE QUIZ RUNNER & POST-QUIZ REVIEW
  if (activeQuiz && runQuestions.length > 0) {
    const score = runQuestions.filter((q, idx) => answers[idx] === q.correctIndex).length;
    const pct = Math.round((score / runQuestions.length) * 100);
    const activeQ = runQuestions[currentIdx];

    if (submitted) {
      return (
        <div
          className={
            viewport === 'mobile'
              ? 'h-full min-h-0 flex flex-col gap-3 overflow-y-auto pb-2'
              : 'max-w-3xl mx-auto space-y-5'
          }
        >
          <div className="p-4 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs text-[#D0D0D0] font-semibold uppercase">
                {runMode === 'practice' ? 'Practice Session Complete' : 'Assessment Complete'}
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
                {activeQuiz.title}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] font-mono tabular-nums">
                Score: {score}/{runQuestions.length} ({pct}%) · Time {elapsedSec}s
                {runMode === 'practice'
                  ? ` · Hints used: ${Object.values(hintsByQuestion).reduce((acc, list) => acc + list.length, 0)}`
                  : ''}
              </p>
              {lastAnalyzedTopics.length > 0 && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Analyzed PDF Topics: {lastAnalyzedTopics.join(' · ')}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={coachBusy}
                onClick={async () => {
                  setCoachBusy(true);
                  try {
                    const missed = runQuestions
                      .map((q, i) => ({
                        q,
                        picked: answers[i],
                      }))
                      .filter((x) => x.picked !== x.q.correctIndex)
                      .map(
                        (x) =>
                          `Q: ${x.q.prompt} | Correct: ${x.q.options[x.q.correctIndex]} | Picked: ${x.picked !== undefined ? x.q.options[x.picked] : 'Skipped'}`,
                      )
                      .join('\n');
                    setCoachText('');
                    const res = await streamEcosystemAi(
                      {
                        tool: 'quiz_coach',
                        input: missed || `Scored 100% on ${activeQuiz.title}! Give 2 advanced extension takeaways.`,
                        context: `Quiz: ${activeQuiz.title} | Mode: ${runMode} | Score: ${score}/${runQuestions.length} (${pct}%)`,
                        offlineMode,
                      },
                      (partial) => setCoachText(partial),
                    );
                    setCoachText(res.output);
                  } catch (err) {
                    setCoachText(err instanceof Error ? err.message : 'AI Coach unavailable.');
                  } finally {
                    setCoachBusy(false);
                  }
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[#292929] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                {coachBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-[#D0D0D0]" />}
                {coachBusy ? 'Coaching...' : 'AI Mistake Coach'}
              </button>
              <button
                type="button"
                onClick={() => startRunner(activeQuiz, timerMin, runMode === 'practice' ? 'exam' : 'practice')}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Lightbulb className="w-3.5 h-3.5 text-[#D0D0D0]" />
                {runMode === 'practice' ? 'Try Exam Mode' : 'Practice Mode'}
              </button>
              <button
                type="button"
                onClick={() => startRunner(activeQuiz, timerMin, runMode)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry
              </button>
              <button
                type="button"
                onClick={() => setActiveQuiz(null)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap"
              >
                Done
              </button>
            </div>
          </div>

          {coachText && (
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-2">
              <p className="text-xs font-semibold text-[#D0D0D0] inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                SCARVEX AI Mistake &amp; Mastery Coach
              </p>
              <p className="text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                {coachText}
              </p>
            </div>
          )}

          <div className="space-y-3">
            {runQuestions.map((q, idx) => {
              const userPick = answers[idx];
              const right = userPick === q.correctIndex;
              return (
                <div
                  key={idx}
                  className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {idx + 1}. {q.prompt}
                    </p>
                    {right ? (
                      <CheckCircle2 className="w-4 h-4 text-[#D0D0D0] shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[#D0D0D0] shrink-0 mt-0.5" />
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {q.options.map((opt, oIdx) => {
                      const isCorrect = oIdx === q.correctIndex;
                      const isPicked = userPick === oIdx;
                      return (
                        <div
                          key={oIdx}
                          className={`px-3 py-2 rounded-xl border flex items-center gap-2 ${
                            isCorrect
                              ? 'bg-[#222222] border-[#808080] text-[var(--text-primary)] font-medium'
                              : isPicked
                                ? 'bg-[#181818] border-[#292929] text-[#D0D0D0] line-through'
                                : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                          }`}
                        >
                          <span className="font-mono font-semibold text-[#D0D0D0]">
                            {OPTION_LETTERS[oIdx] ?? String.fromCharCode(65 + oIdx)}.
                          </span>
                          <span>{opt}</span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed pt-1">
                    Explanation: {q.explanation}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    const isPractice = runMode === 'practice';
    const currentHints = hintsByQuestion[currentIdx] ?? [];
    const eliminatedIndices = new Set(
      currentHints
        .map((h) => h.eliminatedOptionIndex)
        .filter((v): v is number => typeof v === 'number' && v >= 0),
    );
    const selectedOption = answers[currentIdx];
    const isChecked = Boolean(practiceChecked[currentIdx]);
    const isRevealed = Boolean(practiceRevealed[currentIdx]);
    const isCorrectSelection = selectedOption === activeQ.correctIndex;

    return (
      <div
        className={
          viewport === 'mobile'
            ? 'h-full min-h-0 flex flex-col justify-between gap-2.5 overflow-hidden'
            : 'max-w-3xl mx-auto space-y-5'
        }
      >
        <div className="shrink-0 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-[#D0D0D0]">
                {isPractice ? 'Practice Mode · Instant Check & AI Hints' : 'Exam Mode'} · {activeQuiz.difficulty} · Q{currentIdx + 1}/{runQuestions.length}
              </p>
              <h2 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)] truncate">
                {activeQuiz.title}
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {secondsLeft !== null && !isPractice && (
                <span className="font-mono text-xs text-[var(--text-primary)] inline-flex items-center gap-1 tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
                </span>
              )}
              {isPractice && (
                <button
                  type="button"
                  disabled={hintLoadingIdx === currentIdx || currentHints.length >= 2 || isRevealed}
                  onClick={() => void handleRequestHint(currentIdx)}
                  className="min-h-[34px] px-3 rounded-lg bg-[var(--bg-surface)] hover:border-[#52525B] border border-[#292929] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-45 transition-colors"
                >
                  {hintLoadingIdx === currentIdx ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
                  ) : (
                    <Lightbulb className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  )}
                  {currentHints.length === 0
                    ? 'AI Hint'
                    : currentHints.length === 1
                      ? 'Deeper Hint (2/2)'
                      : 'Max Hints Used'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveQuiz(null)}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Exit
              </button>
            </div>
          </div>

          <div className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
            <div
              className="h-full bg-[#FFFFFF] transition-all duration-200"
              style={{ width: `${((currentIdx + 1) / runQuestions.length) * 100}%` }}
            />
          </div>
        </div>

        <div
          className={`p-4 sm:p-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col justify-between gap-3 sm:gap-5 ${
            viewport === 'mobile' ? 'flex-1 min-h-0 overflow-y-auto' : ''
          }`}
        >
          <div className="space-y-4">
            <h3 className="font-display text-base sm:text-xl font-medium text-[var(--text-primary)] leading-snug">
              {activeQ.prompt}
            </h3>

            {/* Progressive AI Hints Panel (Practice Mode) */}
            {isPractice && (currentHints.length > 0 || hintError) && (
              <div className="space-y-2">
                {currentHints.map((h, hIdx) => (
                  <div
                    key={hIdx}
                    className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[#D0D0D0] inline-flex items-center gap-1.5">
                        <Lightbulb className="w-3.5 h-3.5" />
                        Hint {h.hintLevel} of 2 · {h.conceptFocus}
                      </span>
                      {h.eliminatedOptionIndex !== null && (
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          1 distractor crossed out
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-primary)] leading-relaxed">{h.hint}</p>
                  </div>
                ))}
                {hintError && (
                  <p className="text-xs text-[#D0D0D0] px-3 py-2 rounded-xl bg-[#181818] border border-[#292929]">
                    {hintError}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2">
              {activeQ.options.map((opt, idx) => {
                const selected = selectedOption === idx;
                const isEliminated = isPractice && eliminatedIndices.has(idx) && !isChecked && !isRevealed;
                const showCorrectHighlight =
                  isPractice && (isRevealed || (isChecked && isCorrectSelection)) && idx === activeQ.correctIndex;
                const showWrongHighlight =
                  isPractice && isChecked && selected && !isCorrectSelection;

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={isPractice && (isRevealed || (isChecked && isCorrectSelection))}
                    onClick={() => {
                      setAnswers((prev) => ({ ...prev, [currentIdx]: idx }));
                      if (isPractice && isChecked && !isCorrectSelection) {
                        setPracticeChecked((prev) => ({ ...prev, [currentIdx]: false }));
                      }
                    }}
                    className={`w-full min-h-[44px] sm:min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm transition-colors flex items-center justify-between gap-2.5 ${
                      showCorrectHighlight
                        ? 'bg-[#181818] border-[#808080] text-[var(--text-primary)] font-medium'
                        : showWrongHighlight
                          ? 'bg-[#181818] border-[#808080] text-[#FFFFFF] font-medium'
                          : selected
                            ? 'bg-[#222222] border-[#808080] text-[var(--text-primary)] font-medium'
                            : isEliminated
                              ? 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)] line-through opacity-50'
                              : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[#52525B]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-xs text-[#D0D0D0] w-5 shrink-0">
                        {OPTION_LETTERS[idx] ?? String.fromCharCode(65 + idx)}.
                      </span>
                      <span>{opt}</span>
                    </span>
                    {showCorrectHighlight && <CheckCircle2 className="w-4 h-4 text-[#D0D0D0] shrink-0" />}
                    {showWrongHighlight && <XCircle className="w-4 h-4 text-[#D0D0D0] shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Practice Mode Instant Feedback Box */}
            {isPractice && (isChecked || isRevealed) && (
              <div
                className={`p-3.5 rounded-xl border space-y-2 ${
                  isCorrectSelection || isRevealed
                    ? 'bg-[var(--bg-canvas)] border-[#292929]'
                    : 'bg-[var(--bg-canvas)] border-[#292929]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className={`text-xs font-semibold inline-flex items-center gap-1.5 ${
                      isCorrectSelection
                        ? 'text-[#D0D0D0]'
                        : isRevealed
                          ? 'text-[#D0D0D0]'
                          : 'text-[#D0D0D0]'
                    }`}
                  >
                    {isCorrectSelection ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        Correct! Great reasoning.
                      </>
                    ) : isRevealed ? (
                      <>
                        <Eye className="w-4 h-4" />
                        Answer Revealed: Option {OPTION_LETTERS[activeQ.correctIndex]}
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4" />
                        Not quite — use an AI Hint or try another option.
                      </>
                    )}
                  </span>

                  {!isCorrectSelection && !isRevealed && (
                    <div className="flex items-center gap-1.5">
                      {currentHints.length < 2 && (
                        <button
                          type="button"
                          disabled={hintLoadingIdx === currentIdx}
                          onClick={() => void handleRequestHint(currentIdx)}
                          className="px-2.5 py-1 rounded-lg bg-[#222222] border border-[#292929] text-[11px] font-medium text-[#FFFFFF] inline-flex items-center gap-1"
                        >
                          <Lightbulb className="w-3 h-3" />
                          Get Hint
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPracticeRevealed((prev) => ({ ...prev, [currentIdx]: true }));
                          setAnswers((prev) => ({ ...prev, [currentIdx]: activeQ.correctIndex }));
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3" />
                        Reveal Answer
                      </button>
                    </div>
                  )}
                </div>
                {(isCorrectSelection || isRevealed) && (
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {activeQ.explanation}
                  </p>
                )}
              </div>
            )}
          </div>

          {isPractice && !isRevealed && !(isChecked && isCorrectSelection) && (
            <div className="pt-2 space-y-3 border-t border-[var(--border-hairline)]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={hintLoadingIdx === currentIdx || currentHints.length >= 2}
                    onClick={() => void handleRequestHint(currentIdx)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-45"
                  >
                    <Lightbulb className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    {currentHints.length === 0 ? 'Need a Hint?' : 'Get Deeper Hint'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShortAnswerOpen((v) => !v);
                      setShortAnswerResult(null);
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {shortAnswerOpen ? 'Hide Written Check' : 'Write Short Answer'}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={selectedOption === undefined}
                  onClick={() => setPracticeChecked((prev) => ({ ...prev, [currentIdx]: true }))}
                  className="min-h-[38px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Check Answer
                </button>
              </div>

              {shortAnswerOpen && (
                <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] space-y-2">
                  <p className="text-[11px] font-medium text-[#D0D0D0]">
                    Written Recall Check (AI-Graded Free Response)
                  </p>
                  <textarea
                    rows={2}
                    value={shortAnswerDraft}
                    onChange={(e) => setShortAnswerDraft(e.target.value)}
                    placeholder="Explain your answer in your own words to test deep understanding..."
                    className="w-full p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={shortAnswerGrading || !shortAnswerDraft.trim()}
                      onClick={() => void handleGradeShortAnswer()}
                      className="min-h-[34px] px-3.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
                    >
                      {shortAnswerGrading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      {shortAnswerGrading ? 'Grading...' : 'Grade Written Answer'}
                    </button>
                    {shortAnswerResult && (
                      <span
                        className={`text-xs font-mono font-semibold ${
                          shortAnswerResult.passed ? 'text-[#D0D0D0]' : 'text-[#FFFFFF]'
                        }`}
                      >
                        Score: {shortAnswerResult.scorePercent}%
                      </span>
                    )}
                  </div>
                  {shortAnswerResult && (
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {shortAnswerResult.feedback}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="shrink-0 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={currentIdx === 0}
            onClick={() => {
              setHintError(null);
              setShortAnswerDraft('');
              setShortAnswerResult(null);
              setCurrentIdx((i) => Math.max(0, i - 1));
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] disabled:opacity-40"
          >
            Previous
          </button>

          {currentIdx < runQuestions.length - 1 ? (
            <button
              type="button"
              onClick={() => {
                setHintError(null);
                setShortAnswerDraft('');
                setShortAnswerResult(null);
                setCurrentIdx((i) => i + 1);
              }}
              className="min-h-[44px] px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium"
            >
              Next Question
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinishAttempt}
              className="min-h-[44px] px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium"
            >
              {isPractice ? 'Finish Practice & Save' : 'Submit & Grade Quiz'}
            </button>
          )}
        </div>

        <p className="hidden sm:flex items-center justify-center gap-2 text-[11px] font-mono text-[var(--text-muted)] shrink-0">
          <span>←/→ Question</span>
          <span>·</span>
          <span>↑/↓ or 1–4/A–D Option</span>
          <span>·</span>
          <span>Space/Enter {isPractice ? 'Check / Next' : 'Next'}</span>
          {isPractice && (
            <>
              <span>·</span>
              <span>H Hint</span>
            </>
          )}
          <span>·</span>
          <span>Esc Exit</span>
          <span>·</span>
          <span>? Shortcuts</span>
        </p>
      </div>
    );
  }

  return (
    <div
      className={
        viewport === 'mobile'
          ? 'h-full min-h-0 flex flex-col gap-2.5 overflow-hidden'
          : 'space-y-6'
      }
    >
      {viewport === 'mobile' && (
        <div className="shrink-0 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => setMobileTab('generate')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
              mobileTab === 'generate'
                ? 'bg-[#FFFFFF] text-[#000000]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            AI Quiz Builder
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('saved')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
              mobileTab === 'saved'
                ? 'bg-[#FFFFFF] text-[#000000]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Saved Quizzes ({quizzes.length})
          </button>
        </div>
      )}

      {(viewport !== 'mobile' || mobileTab === 'generate') && (
        <section
          className={`p-4 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] ${
            viewport === 'mobile'
              ? 'flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-hidden'
              : 'space-y-5'
          }`}
        >
          <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h2 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)]">
                Interactive AI Quiz Engine
              </h2>
              <p className="text-[11px] sm:text-xs text-[var(--text-muted)]">
                Balanced A/B/C/D answers every round — run timed Exam Mode or guided Practice Mode with AI Hints.
              </p>
            </div>
            <div className="inline-flex p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] shrink-0">
              <button
                type="button"
                onClick={() => setBuilderMode('exam')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  builderMode === 'exam'
                    ? 'bg-[#FFFFFF] text-[#000000]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5" />
                Exam Mode
              </button>
              <button
                type="button"
                onClick={() => setBuilderMode('practice')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  builderMode === 'practice'
                    ? 'bg-[#FFFFFF] text-[#000000]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                Practice Mode
              </button>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                ['topic', 'Topic'],
                ['image', 'Photo'],
                ['pdf', 'PDF'],
                ['note', 'Notes'],
                ['mock_exam', 'Mock Exam'],
                ['predictor', 'Predictor'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSourceType(id)}
                className={`min-h-[36px] sm:min-h-[40px] px-3 rounded-xl text-xs border whitespace-nowrap shrink-0 transition-colors ${
                  sourceType === id
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#808080] font-medium'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleGenerate}
            className={viewport === 'mobile' ? 'flex-1 min-h-0 flex flex-col justify-between gap-2.5' : 'space-y-4'}
          >
            <div className="space-y-2.5">
              {sourceType === 'note' ? (
                <select
                  value={selectedNoteId || notes[0]?.id || ''}
                  onChange={(e) => setSelectedNoteId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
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
              ) : sourceType === 'pdf' ? (
                <div className="space-y-2.5">
                  <input
                    ref={pdfInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setError(null);
                      setPdfParsing(true);
                      try {
                        setUploadedPdf(await fileToPdfAttachment(file));
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Unable to read PDF file.');
                      } finally {
                        setPdfParsing(false);
                      }
                    }}
                    className="hidden"
                  />
                  {uploadedPdf ? (
                    <div className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[#808080] flex items-center gap-3">
                      <FileText className="w-5 h-5 text-[#D0D0D0] shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {uploadedPdf.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                          {uploadedPdf.pageCount} pages · {Math.max(1, Math.round(uploadedPdf.sizeBytes / 1024))} KB · Full PDF page analysis ready
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setUploadedPdf(null)}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={pdfParsing}
                        onClick={() => pdfInputRef.current?.click()}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[#52525B] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                      >
                        {pdfParsing ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#D0D0D0]" />
                        ) : (
                          <Upload className="w-4 h-4 text-[#D0D0D0]" />
                        )}
                        {pdfParsing ? 'Reading PDF pages...' : 'Upload PDF for Step-by-Step Topic Quiz'}
                      </button>
                      {pdfs.length > 0 && (
                        <select
                          value={selectedPdfId || pdfs[0]?.id || ''}
                          onChange={(e) => setSelectedPdfId(e.target.value)}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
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
                  <input
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Optional specific chapter or topic focus inside this PDF..."
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                  />
                </div>
              ) : sourceType === 'image' ? (
                <div className="space-y-2">
                  <input
                    ref={imgRef}
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setError(null);
                      try {
                        setQuizImage(await fileToImageAttachment(file));
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Invalid image');
                      }
                    }}
                    className="hidden"
                  />
                  {quizImage ? (
                    <div className="p-2 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] flex items-center gap-3">
                      <img
                        src={quizImage.previewUrl}
                        alt={quizImage.name}
                        className="w-10 h-10 rounded-lg object-cover"
                      />
                      <span className="text-xs text-[var(--text-primary)] flex-1 truncate">
                        {quizImage.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuizImage(null)}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => imgRef.current?.click()}
                      className="w-full min-h-[44px] rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[#52525B] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] flex items-center justify-center gap-2"
                    >
                      <ImagePlus className="w-4 h-4 text-[#D0D0D0]" />
                      Upload Textbook / Notes Photo
                    </button>
                  )}
                  <input
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Optional focus title..."
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <input
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder={
                      sourceType === 'predictor'
                        ? 'Enter upcoming exam syllabus...'
                        : sourceType === 'mock_exam'
                          ? 'Enter mock exam subject...'
                          : 'Enter any topic (e.g. Organic Chemistry)...'
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                  />
                  {/* 1-Tap Quick Topic Presets */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {QUICK_TOPICS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTopic(preset)}
                        className="min-h-[30px] px-2.5 rounded-lg bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="min-h-[42px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>

                <select
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="min-h-[42px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  {[4, 5, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n} Qs
                    </option>
                  ))}
                </select>

                <select
                  value={timerMin}
                  onChange={(e) => setTimerMin(Number(e.target.value))}
                  className="min-h-[42px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  <option value={0}>Untimed</option>
                  <option value={5}>5 min</option>
                  <option value={10}>10 min</option>
                  <option value={20}>20 min</option>
                </select>
              </div>

              {error && (
                <div className="text-xs text-[#D0D0D0] p-3 rounded-xl bg-[#181818] border border-[#292929] flex items-center justify-between gap-3">
                  <span className="leading-snug">{error}</span>
                  <button
                    type="submit"
                    disabled={generating}
                    className="min-h-[34px] px-3 rounded-lg bg-[#222222] hover:bg-[#222222] border border-[#292929] text-[#FFFFFF] font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Retry
                  </button>
                </div>
              )}

              {viewport === 'mobile' && !error && (
                <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] grid grid-cols-2 gap-2.5 text-[11px] text-[var(--text-secondary)]">
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">Balanced Options</p>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      Answers spread cleanly across A, B, C &amp; D
                    </p>
                  </div>
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">AI Mistake Coach</p>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      Instant concept breakdown after you submit
                    </p>
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={generating}
              className="w-full sm:w-auto min-h-[46px] px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {generating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : builderMode === 'practice' ? (
                <Lightbulb className="w-4 h-4" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {generating
                ? 'Generating Lightning Quiz...'
                : builderMode === 'practice'
                  ? 'Generate & Start Practice (Hints On)'
                  : 'Generate & Start Exam Quiz'}
            </button>
          </form>
        </section>
      )}

      {/* Weak-Topic Mastery Analytics & Revision Recommendations */}
      {(viewport !== 'mobile' || mobileTab === 'saved') &&
        quizzes.some((q) => q.completed && q.totalQuestions > 0) && (() => {
          const completed = quizzes.filter((q) => q.completed && q.totalQuestions > 0);
          const avgAccuracy = Math.round(
            completed.reduce((sum, q) => sum + (q.score / Math.max(1, q.totalQuestions)) * 100, 0) /
              completed.length,
          );
          const weakQuizzes = completed
            .filter((q) => (q.score / Math.max(1, q.totalQuestions)) * 100 < 75)
            .sort(
              (a, b) =>
                a.score / Math.max(1, a.totalQuestions) - b.score / Math.max(1, b.totalQuestions),
            )
            .slice(0, 3);
          return (
            <section className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    Assessment Mastery &amp; Weak-Topic Diagnostics
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {completed.length} completed assessment{completed.length === 1 ? '' : 's'} · Average accuracy{' '}
                    <span className="font-mono text-[#D0D0D0] font-semibold">{avgAccuracy}%</span>
                  </p>
                </div>
                <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                  {weakQuizzes.length === 0 ? 'All Topics Strong (≥75%)' : `${weakQuizzes.length} Weak Topic${weakQuizzes.length === 1 ? '' : 's'} Flagged`}
                </span>
              </div>
              {weakQuizzes.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {weakQuizzes.map((wq) => {
                    const pctScore = Math.round((wq.score / Math.max(1, wq.totalQuestions)) * 100);
                    return (
                      <div
                        key={wq.id}
                        className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {wq.title}
                          </p>
                          <p className="text-[11px] font-mono text-[#FFFFFF]">
                            {pctScore}% · Needs revision
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => startRunner(wq, 0, 'practice')}
                          className="min-h-[30px] px-2.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-[11px] font-semibold shrink-0"
                        >
                          Practice
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })()}

      {/* Saved Quizzes & Score History */}
      {(viewport !== 'mobile' || mobileTab === 'saved') && (
        <section
          className={
            viewport === 'mobile'
              ? 'flex-1 min-h-0 flex flex-col gap-2.5 overflow-y-auto'
              : 'space-y-3'
          }
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)]">
              Saved Quizzes &amp; Scores
            </h3>
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  `scarvex-quiz-history-${getDateStamp()}.csv`,
                  buildQuizHistoryCsv(quizzes),
                )
              }
              className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-surface)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
              Export CSV
            </button>
          </div>
          {quizzes.length === 0 ? (
            <EmptyStateCard
              compact
              icon={GraduationCap}
              title="No saved quizzes yet"
              description="Generate an exam or practice quiz from any topic, note, photo, or PDF above to track your mastery scores."
            />
          ) : (
            <div
              className={`grid gap-3 ${
                viewport === 'desktop'
                  ? 'grid-cols-3'
                  : viewport === 'tablet'
                    ? 'grid-cols-2'
                    : 'grid-cols-1'
              }`}
            >
              {quizzes.map((q) => (
                <div
                  key={q.id}
                  className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {q.difficulty} · {q.totalQuestions} Qs
                      </p>
                      <h4 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                        {q.title}
                      </h4>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete quiz"
                      onClick={() => deleteQuiz(q.id)}
                      className="p-1 text-[var(--text-muted)] hover:text-[#FFFFFF]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--border-hairline)]">
                    <span className="font-mono text-xs text-[#D0D0D0] tabular-nums truncate">
                      {q.completed
                        ? `Last: ${q.score}/${q.totalQuestions} (${Math.round(
                            (q.score / Math.max(1, q.totalQuestions)) * 100,
                          )}%)`
                        : 'Not completed'}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startRunner(q, 0, 'practice')}
                        title="Launch in Practice Mode with instant feedback and AI Hints"
                        className="min-h-[36px] px-2.5 rounded-xl bg-[var(--bg-canvas)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors"
                      >
                        <Lightbulb className="w-3 h-3 text-[#D0D0D0]" />
                        Practice
                      </button>
                      <button
                        type="button"
                        onClick={() => startRunner(q, 0, 'exam')}
                        className="min-h-[36px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-xs font-medium text-[#000000] inline-flex items-center gap-1"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        {q.completed ? 'Retry' : 'Start'}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
