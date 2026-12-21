import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileCheck2,
  FileDown,
  FileText,
  ImagePlus,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  evaluateExamPaper,
  exportPaperCorrectionPdf,
  fileToImageAttachment,
  fileToPdfAttachment,
} from '../lib/aiClient';
import { downloadBlobFile } from '../lib/noteExport';
import {
  ImageAttachment,
  PaperCorrectionResult,
  PdfAttachment,
} from '../types/study';
import { recordVerifiedProgressEvent } from '../lib/progressTracker';

const LOCAL_REPORTS_KEY = 'scarvex_paper_reports_v1';

interface CachedPaperReport {
  recordId: string;
  savedAt: number;
  result: PaperCorrectionResult;
}

function loadCachedReports(): Record<string, CachedPaperReport> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_REPORTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCachedReport(recordId: string, result: PaperCorrectionResult) {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadCachedReports();
    existing[recordId] = { recordId, savedAt: Date.now(), result };
    // Keep latest 25 detailed reports locally
    const entries = Object.values(existing)
      .sort((a, b) => b.savedAt - a.savedAt)
      .slice(0, 25);
    const trimmed: Record<string, CachedPaperReport> = {};
    entries.forEach((e) => {
      trimmed[e.recordId] = e;
    });
    window.localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore quota issues
  }
}

function removeCachedReport(recordId: string) {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadCachedReports();
    delete existing[recordId];
    window.localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(existing));
  } catch {
    // ignore
  }
}

function buildMarkdownReport(res: PaperCorrectionResult): string {
  const pct =
    typeof res.percentage === 'number'
      ? res.percentage
      : Math.round((res.totalAwarded / Math.max(1, res.maxMarks)) * 100);
  const passLine =
    res.mode === 'answer_key_only'
      ? 'AI Model Answer Key'
      : res.passed
        ? `PASSED (Pass Marks: ${res.passMarks ?? 0})`
        : `NEEDS IMPROVEMENT (Pass Marks: ${res.passMarks ?? 0})`;

  const lines: string[] = [
    `# SCARVEX EDU AI — Paper Evaluation Report`,
    '',
    `- **Student:** ${res.studentName || 'Student'}`,
    `- **Class / Grade:** ${res.studentClass || 'General'}`,
    `- **Subject:** ${res.subject || 'General'}`,
    ...(res.chapters ? [`- **Chapters / Topics:** ${res.chapters}`] : []),
    `- **Score:** ${res.totalAwarded} / ${res.maxMarks} (${pct}%)`,
    `- **Grade:** ${res.grade}`,
    `- **Status:** ${passLine}`,
    '',
    `## Overall Examiner Feedback`,
    res.overallFeedback,
    '',
    `## Question-by-Question Evaluation & AI Model Answers`,
    '',
  ];

  res.items.forEach((item, idx) => {
    lines.push(
      `### ${item.questionLabel || `Q${idx + 1}`}${item.topic ? ` — ${item.topic}` : ''} (${item.marksAwarded}/${item.marksPossible} marks)`,
    );
    if (item.topicMatchStatus) {
      lines.push(
        `- **Topic Alignment:** ${item.topicMatchStatus}${typeof item.topicMatchPercent === 'number' ? ` (${item.topicMatchPercent}%)` : ''}`,
      );
    }
    if (item.questionText) {
      lines.push(`- **Question:** ${item.questionText}`);
    }
    if (item.studentAnswerExtract && res.mode !== 'answer_key_only') {
      lines.push(`- **Student Response:** ${item.studentAnswerExtract}`);
    }
    if (item.mistakeFound && res.mode !== 'answer_key_only') {
      lines.push(`- **Mistakes / Gaps:** ${item.mistakeFound}`);
    }
    if (item.correctionSteps) {
      lines.push(`- **Correction Steps:** ${item.correctionSteps}`);
    }
    lines.push(`- **AI Model Answer:** ${item.modelAnswer}`);
    lines.push('');
  });

  if (res.studentStrengths && res.studentStrengths.length > 0) {
    lines.push(`## Student Strengths`);
    res.studentStrengths.forEach((s) => lines.push(`- ${s}`));
    lines.push('');
  }

  if (res.skillGaps && res.skillGaps.length > 0) {
    lines.push(`## Skills & Chapters to Improve`);
    res.skillGaps.forEach((g) => lines.push(`- ${g}`));
    lines.push('');
  }

  if (res.studyRecommendations.length > 0) {
    lines.push(`## Actionable Skill Improvement Plan`);
    res.studyRecommendations.forEach((r, i) => lines.push(`${i + 1}. ${r}`));
    lines.push('');
  }

  return lines.join('\n');
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'evaluation-report'
  );
}

type ReportTab = 'grading' | 'answer_key' | 'feedback';

export function PaperCorrectionView() {
  const {
    activeUid,
    studentClass: defaultStudentClass,
    offlineMode,
    records,
    saveEcosystemRecord,
    deleteEcosystemRecord,
    awardXp,
  } = useStudy();

  // Teacher Manual Review & Override State
  const [teacherReviewMode, setTeacherReviewMode] = useState(false);
  const [teacherApproved, setTeacherApproved] = useState(false);
  const [teacherNotesByIdx, setTeacherNotesByIdx] = useState<Record<number, string>>({});

  // Student & Exam Metadata
  const [studentName, setStudentName] = useState('');
  const [studentClass, setStudentClass] = useState(defaultStudentClass || 'Class 10');
  const [subject, setSubject] = useState('Physics');
  const [chapters, setChapters] = useState('');
  const [maxMarks, setMaxMarks] = useState(50);
  const [passMarks, setPassMarks] = useState(18);
  const [passMarksTouched, setPassMarksTouched] = useState(false);
  const [customFeedbackNote, setCustomFeedbackNote] = useState('');

  // Question Paper Inputs (PDF + Photo + Text)
  const [questionPaper, setQuestionPaper] = useState('');
  const [questionPdf, setQuestionPdf] = useState<PdfAttachment | null>(null);
  const [questionPhoto, setQuestionPhoto] = useState<ImageAttachment | null>(null);
  const [parsingQuestionPdf, setParsingQuestionPdf] = useState(false);

  // Student Answer Paper Inputs (PDF + Photo + Text)
  const [studentAnswer, setStudentAnswer] = useState('');
  const [answerPdf, setAnswerPdf] = useState<PdfAttachment | null>(null);
  const [answerPhoto, setAnswerPhoto] = useState<ImageAttachment | null>(null);
  const [parsingAnswerPdf, setParsingAnswerPdf] = useState(false);

  // Evaluation & Report UI State
  const [evaluatingMode, setEvaluatingMode] = useState<'full_grade' | 'answer_key_only' | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PaperCorrectionResult | null>(null);
  const [reportTab, setReportTab] = useState<ReportTab>('grading');
  const [expandedIdx, setExpandedIdx] = useState<number | null>(0);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [cachedReports, setCachedReports] = useState<Record<string, CachedPaperReport>>(() =>
    loadCachedReports(),
  );

  const computeGradeFromPct = (pct: number): string => {
    if (pct >= 90) return 'A+';
    if (pct >= 80) return 'A';
    if (pct >= 70) return 'B+';
    if (pct >= 60) return 'B';
    if (pct >= 50) return 'C';
    if (pct >= 35) return 'D';
    return 'F';
  };

  const handleOverrideItemMarks = (idx: number, rawMarks: number) => {
    if (!result) return;
    const nextItems = result.items.map((it, i) => {
      if (i !== idx) return it;
      const clamped = Math.max(0, Math.min(it.marksPossible, Number.isFinite(rawMarks) ? rawMarks : 0));
      const status =
        clamped >= it.marksPossible
          ? 'Correct'
          : clamped > 0
            ? 'Partially Correct'
            : 'Incorrect';
      return { ...it, marksAwarded: clamped, status };
    });
    const nextTotal = nextItems.reduce((sum, it) => sum + it.marksAwarded, 0);
    const nextPct = Math.round((nextTotal / Math.max(1, result.maxMarks)) * 100);
    setResult({
      ...result,
      items: nextItems,
      totalAwarded: nextTotal,
      percentage: nextPct,
      grade: computeGradeFromPct(nextPct),
      passed: nextTotal >= (result.passMarks ?? passMarks),
    });
    setTeacherApproved(false);
  };

  const questionBreakdown = useMemo(() => {
    if (!result) return { correct: 0, partial: 0, incorrect: 0, unanswered: 0 };
    let correct = 0;
    let partial = 0;
    let incorrect = 0;
    let unanswered = 0;
    result.items.forEach((it) => {
      const st = (it.status || '').toLowerCase();
      const ans = (it.studentAnswerExtract || '').trim().toLowerCase();
      if (!ans || ans.includes('unanswered') || ans.includes('not attempted') || st.includes('unanswered')) {
        unanswered += 1;
      } else if (it.marksAwarded >= it.marksPossible && it.marksPossible > 0) {
        correct += 1;
      } else if (it.marksAwarded > 0) {
        partial += 1;
      } else {
        incorrect += 1;
      }
    });
    return { correct, partial, incorrect, unanswered };
  }, [result]);

  const qPdfInputRef = useRef<HTMLInputElement | null>(null);
  const qImgInputRef = useRef<HTMLInputElement | null>(null);
  const aPdfInputRef = useRef<HTMLInputElement | null>(null);
  const aImgInputRef = useRef<HTMLInputElement | null>(null);

  const pastPapers = useMemo(
    () =>
      records.filter((r) => r.category === 'homework' && r.status.startsWith('paper_grade:')),
    [records],
  );

  const handleMaxMarksChange = (rawVal: number) => {
    const safeMax = Math.max(1, Math.min(500, rawVal || 50));
    setMaxMarks(safeMax);
    if (!passMarksTouched) {
      setPassMarks(Math.max(1, Math.round(safeMax * 0.35)));
    } else if (passMarks > safeMax) {
      setPassMarks(safeMax);
    }
  };

  const handleUploadPdf = async (
    file: File | undefined,
    target: 'question' | 'answer',
  ) => {
    if (!file) return;
    setError(null);
    if (target === 'question') setParsingQuestionPdf(true);
    else setParsingAnswerPdf(true);
    try {
      const attachment = await fileToPdfAttachment(file);
      if (target === 'question') setQuestionPdf(attachment);
      else setAnswerPdf(attachment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach PDF file.');
    } finally {
      if (target === 'question') setParsingQuestionPdf(false);
      else setParsingAnswerPdf(false);
    }
  };

  const handleUploadPhoto = async (
    file: File | undefined,
    target: 'question' | 'answer',
  ) => {
    if (!file) return;
    setError(null);
    try {
      const img = await fileToImageAttachment(file);
      if (target === 'question') setQuestionPhoto(img);
      else setAnswerPhoto(img);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach image.');
    }
  };

  const runEvaluation = async (mode: 'full_grade' | 'answer_key_only') => {
    setError(null);
    const hasQuestionSource = Boolean(
      questionPdf || questionPhoto || questionPaper.trim().length > 0,
    );
    const hasAnswerSource = Boolean(
      answerPdf || answerPhoto || studentAnswer.trim().length > 0,
    );

    if (mode === 'answer_key_only' && !hasQuestionSource) {
      setError(
        'Upload a Question Paper PDF/photo or paste the questions to generate the AI Answer Key.',
      );
      return;
    }

    if (mode === 'full_grade' && !hasAnswerSource && !hasQuestionSource) {
      setError(
        'Upload the Question Paper PDF and the Student Answer Paper PDF (or photo/text) to evaluate.',
      );
      return;
    }

    if (mode === 'full_grade' && !hasAnswerSource) {
      setError(
        'Attach the Student Answer Paper PDF/photo or paste the student answers — or click "Solve Question Paper Only" to generate the AI Answer Key.',
      );
      return;
    }

    const safeMax = Math.max(1, Math.min(500, maxMarks));
    const safePass = Math.max(0, Math.min(safeMax, passMarks));
    const resolvedStudent = studentName.trim() || 'Student';
    const resolvedClass = studentClass.trim() || 'General';
    const resolvedSubject = subject.trim() || 'General';

    setEvaluatingMode(mode);
    try {
      const graded = await evaluateExamPaper({
        studentName: resolvedStudent,
        studentClass: resolvedClass,
        subject: resolvedSubject,
        chapters: chapters.trim(),
        maxMarks: safeMax,
        passMarks: safePass,
        customFeedbackNote: customFeedbackNote.trim(),
        mode,
        questionPaper: questionPaper.trim(),
        questionPaperPdf: questionPdf,
        questionPaperImage: questionPhoto,
        studentAnswer: studentAnswer.trim(),
        studentAnswerPdf: answerPdf,
        studentAnswerImage: answerPhoto,
        offlineMode,
      });

      setResult(graded);
      setExpandedIdx(0);
      setReportTab(mode === 'answer_key_only' ? 'answer_key' : 'grading');

      const pct =
        typeof graded.percentage === 'number'
          ? graded.percentage
          : Math.round((graded.totalAwarded / Math.max(1, graded.maxMarks)) * 100);
      const statusSuffix =
        mode === 'answer_key_only'
          ? 'key'
          : graded.passed
            ? `pass_${graded.grade}`
            : `fail_${graded.grade}`;

      const titleStr =
        mode === 'answer_key_only'
          ? `Answer Key · ${resolvedSubject} (${resolvedClass})`
          : `${resolvedStudent} · ${resolvedSubject} — ${graded.totalAwarded}/${graded.maxMarks} (${graded.passed ? 'Pass' : 'Improve'})`;

      const savedRecord = await saveEcosystemRecord({
        category: 'homework',
        title: titleStr.slice(0, 195),
        summary: `${resolvedClass}${chapters.trim() ? ` · ${chapters.trim()}` : ''} — ${graded.overallFeedback}`.slice(
          0,
          7500,
        ),
        status: `paper_grade:${statusSuffix}`.slice(0, 38),
        score: Math.max(0, Math.min(100, pct)),
      });

      if (savedRecord?.id) {
        saveCachedReport(savedRecord.id, graded);
        setCachedReports(loadCachedReports());
      }

      await awardXp(mode === 'full_grade' ? 30 : 20, {
        quizScore: mode === 'full_grade' ? pct : undefined,
        badge: mode === 'full_grade' && pct >= 85 ? 'Honor Roll Paper' : undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to evaluate paper right now.');
    } finally {
      setEvaluatingMode(null);
    }
  };

  const handleExportPdf = async () => {
    if (!result) return;
    setError(null);
    setExportingPdf(true);
    try {
      const blob = await exportPaperCorrectionPdf({
        studentName: result.studentName || studentName.trim() || 'Student',
        studentClass: result.studentClass || studentClass.trim() || 'General',
        subject: result.subject || subject.trim() || 'General',
        chapters: result.chapters || chapters.trim(),
        result,
      });
      const filename = `${slugify(
        `${result.studentName || 'student'}-${result.subject || 'paper'}-evaluation`,
      )}.pdf`;
      downloadBlobFile(blob, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export evaluation PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!result) return;
    const md = buildMarkdownReport(result);
    const filename = `${slugify(
      `${result.studentName || 'student'}-${result.subject || 'paper'}-evaluation`,
    )}.md`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    downloadBlobFile(blob, filename);
  };

  const handleDeleteRecord = async (recId: string) => {
    await deleteEcosystemRecord(recId);
    removeCachedReport(recId);
    setCachedReports(loadCachedReports());
  };

  const scorePct = result
    ? typeof result.percentage === 'number'
      ? result.percentage
      : Math.round((result.totalAwarded / Math.max(1, result.maxMarks)) * 100)
    : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            AI Paper Correction &amp; Topic-Matched Grading
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Upload Question Paper &amp; Student Answer Paper PDFs. AI writes topic-aligned model
            answers, awards partial or full marks when topics match, and creates personalized skill
            feedback.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Student Info + Dual PDF Submission Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runEvaluation('full_grade');
          }}
          className="lg:col-span-5 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4"
        >
          {/* Student & Exam Metadata */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <User className="w-3.5 h-3.5 text-[#D0D0D0]" />
              <span>Student &amp; Exam Details</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">
                  Individual Student Name
                </label>
                <input
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">Class / Grade</label>
                <input
                  value={studentClass}
                  onChange={(e) => setStudentClass(e.target.value)}
                  placeholder="e.g. Class 10, B.Sc Sem 2"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">Subject</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Physics, Biology, History"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-xs text-[var(--text-secondary)]">Max Marks</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={maxMarks}
                    onChange={(e) => handleMaxMarksChange(Number(e.target.value))}
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[var(--text-secondary)]">Pass Marks</label>
                  <input
                    type="number"
                    min={0}
                    max={maxMarks}
                    value={passMarks}
                    onChange={(e) => {
                      setPassMarksTouched(true);
                      setPassMarks(
                        Math.max(0, Math.min(maxMarks, Number(e.target.value) || 0)),
                      );
                    }}
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[var(--text-secondary)]">
                Chapters / Topics Covered
              </label>
              <input
                value={chapters}
                onChange={(e) => setChapters(e.target.value)}
                placeholder="e.g. Ch. 3 Laws of Motion, Ch. 4 Work & Energy"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
              />
            </div>
          </div>

          <div className="border-t border-[var(--border-hairline)]" />

          {/* Section 1: Question Paper Upload (PDF + Photo + Optional Text) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#D0D0D0]" />
                1. Question Paper (PDF / Photo / Text)
              </label>
              <span className="text-[11px] text-[var(--text-muted)]">
                AI writes its own topic answers
              </span>
            </div>

            <input
              ref={qPdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleUploadPdf(file, 'question');
              }}
              className="hidden"
            />
            <input
              ref={qImgInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleUploadPhoto(file, 'question');
              }}
              className="hidden"
            />

            {questionPdf ? (
              <div className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[#808080] flex items-center gap-3">
                <FileText className="w-5 h-5 text-[#D0D0D0] shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {questionPdf.name}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                    Question Paper PDF · {questionPdf.pageCount} pages ·{' '}
                    {Math.max(1, Math.round(questionPdf.sizeBytes / 1024))} KB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuestionPdf(null)}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={parsingQuestionPdf}
                  onClick={() => qPdfInputRef.current?.click()}
                  className="min-h-[42px] px-3 rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[#52525B] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50"
                >
                  {parsingQuestionPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  )}
                  Question PDF
                </button>
                <button
                  type="button"
                  onClick={() => qImgInputRef.current?.click()}
                  className="min-h-[42px] px-3 rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[#52525B] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  Question Photo
                </button>
              </div>
            )}

            {questionPhoto && (
              <div className="p-2 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] flex items-center gap-2.5">
                <img
                  src={questionPhoto.previewUrl}
                  alt={questionPhoto.name}
                  className="w-10 h-10 rounded-lg object-cover border border-[var(--border-hairline)]"
                />
                <span className="text-xs text-[var(--text-primary)] flex-1 truncate">
                  {questionPhoto.name}
                </span>
                <button
                  type="button"
                  onClick={() => setQuestionPhoto(null)}
                  className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <textarea
              rows={2}
              value={questionPaper}
              onChange={(e) => setQuestionPaper(e.target.value)}
              placeholder="Optional: paste question text or marking scheme if not in PDF..."
              className="w-full p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>

          <div className="border-t border-[var(--border-hairline)]" />

          {/* Section 2: Student Answer Paper Upload (PDF + Photo + Optional Text) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <FileCheck2 className="w-3.5 h-3.5 text-[#D0D0D0]" />
                2. Student Answer Paper (PDF / Photo / Text)
              </label>
              <span className="text-[11px] text-[var(--text-muted)]">
                Topic-matched scoring
              </span>
            </div>

            <input
              ref={aPdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleUploadPdf(file, 'answer');
              }}
              className="hidden"
            />
            <input
              ref={aImgInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleUploadPhoto(file, 'answer');
              }}
              className="hidden"
            />

            {answerPdf ? (
              <div className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[#808080] flex items-center gap-3">
                <FileCheck2 className="w-5 h-5 text-[#D0D0D0] shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {answerPdf.name}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                    Answer Sheet PDF · {answerPdf.pageCount} pages ·{' '}
                    {Math.max(1, Math.round(answerPdf.sizeBytes / 1024))} KB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAnswerPdf(null)}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={parsingAnswerPdf}
                  onClick={() => aPdfInputRef.current?.click()}
                  className="min-h-[42px] px-3 rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[#52525B] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50"
                >
                  {parsingAnswerPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  )}
                  Answer PDF
                </button>
                <button
                  type="button"
                  onClick={() => aImgInputRef.current?.click()}
                  className="min-h-[42px] px-3 rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[#52525B] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  Answer Photo
                </button>
              </div>
            )}

            {answerPhoto && (
              <div className="p-2 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] flex items-center gap-2.5">
                <img
                  src={answerPhoto.previewUrl}
                  alt={answerPhoto.name}
                  className="w-10 h-10 rounded-lg object-cover border border-[var(--border-hairline)]"
                />
                <span className="text-xs text-[var(--text-primary)] flex-1 truncate">
                  {answerPhoto.name}
                </span>
                <button
                  type="button"
                  onClick={() => setAnswerPhoto(null)}
                  className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <textarea
              rows={2}
              value={studentAnswer}
              onChange={(e) => setStudentAnswer(e.target.value)}
              placeholder="Optional: paste typed student answers if not uploading a PDF/photo..."
              className="w-full p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>

          {/* Optional Teacher Rubric / Feedback Focus */}
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">
              Teacher Rubric / Feedback Focus (optional)
            </label>
            <input
              value={customFeedbackNote}
              onChange={(e) => setCustomFeedbackNote(e.target.value)}
              placeholder="e.g. Award partial step marks for formulas, focus feedback on units & diagrams"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] flex items-center justify-between gap-2">
              <p className="text-xs text-[#D0D0D0]">{error}</p>
              <button
                type="button"
                onClick={() => runEvaluation('full_grade')}
                className="text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-1 shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="submit"
              disabled={evaluatingMode !== null}
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {evaluatingMode === 'full_grade' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analyzing Papers &amp; Grading...
                </>
              ) : (
                <>
                  <FileCheck2 className="w-4 h-4" />
                  Analyze &amp; Grade Student Paper
                </>
              )}
            </button>

            <button
              type="button"
              disabled={evaluatingMode !== null}
              onClick={() => runEvaluation('answer_key_only')}
              className="w-full min-h-[42px] px-4 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {evaluatingMode === 'answer_key_only' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
                  Writing Topic-by-Topic Model Answers...
                </>
              ) : (
                <>
                  <BookOpenCheck className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  Solve Question Paper Only (AI Answer Key)
                </>
              )}
            </button>
          </div>
        </form>

        {/* Right: Grading Report Panel & Student History */}
        <section className="lg:col-span-7 space-y-4">
          {result ? (
            <div className="p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-5">
              {/* Scorecard Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs text-[#D0D0D0] font-semibold uppercase tracking-wider">
                    {result.mode === 'answer_key_only'
                      ? 'AI Topic-Aligned Answer Key'
                      : 'Student Evaluation Report'}
                  </p>
                  <h3 className="font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                    {result.mode === 'answer_key_only'
                      ? `${result.items.length} Questions Solved`
                      : `${result.totalAwarded} / ${result.maxMarks} Marks (${scorePct}%)`}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      {result.studentName || studentName || 'Student'}
                    </span>
                    {' · '}
                    {result.studentClass || studentClass}
                    {' · '}
                    {result.subject || subject}
                    {result.chapters ? ` · ${result.chapters}` : ''}
                  </p>
                  {result.mode !== 'answer_key_only' && (
                    <div className="flex items-center gap-3 pt-0.5 text-xs font-medium">
                      {result.passed ? (
                        <span className="inline-flex items-center gap-1.5 text-[#D0D0D0]">
                          <CheckCircle2 className="w-4 h-4" />
                          PASSED (Pass Mark: {result.passMarks ?? passMarks})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#D0D0D0]">
                          <AlertCircle className="w-4 h-4" />
                          NEEDS IMPROVEMENT (Pass Mark: {result.passMarks ?? passMarks})
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {result.mode !== 'answer_key_only' && (
                    <div className="w-16 h-16 rounded-2xl bg-[#FFFFFF] text-[#000000] flex flex-col items-center justify-center shrink-0">
                      <span className="text-[10px] uppercase opacity-80">Grade</span>
                      <span className="font-display text-2xl font-bold">{result.grade}</span>
                    </div>
                  )}
                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      disabled={exportingPdf}
                      onClick={handleExportPdf}
                      className="min-h-[34px] px-3 rounded-lg bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                    >
                      {exportingPdf ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
                      ) : (
                        <FileDown className="w-3.5 h-3.5 text-[#D0D0D0]" />
                      )}
                      Export PDF
                    </button>
                    <button
                      type="button"
                      onClick={handleExportMarkdown}
                      className="min-h-[34px] px-3 rounded-lg bg-[var(--bg-canvas)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export .md
                    </button>
                  </div>
                </div>
              </div>

              {/* Non-Definitive AI/OCR Notice + Teacher Manual Review & Breakdown Strip */}
              <div className="space-y-3">
                <div className="rounded-xl bg-[#111111] border border-[#52525B] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#E4E4E7]">
                    <strong>Review Notice:</strong> AI handwriting OCR and automated scoring are advisory—not definitive. Always verify ambiguous responses before finalizing grades.
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setTeacherReviewMode((v) => !v)}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                        teacherReviewMode
                          ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                          : 'bg-[#181818] text-[#FFFFFF] border-[#292929] hover:border-[#FFFFFF]'
                      }`}
                    >
                      {teacherReviewMode ? 'Exit Teacher Override' : 'Teacher Manual Override'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTeacherApproved(true);
                        if (activeUid) {
                          recordVerifiedProgressEvent(activeUid, {
                            category: 'paper_correction',
                            title: `${result.subject || subject} Paper Review`,
                            subject: result.subject || subject,
                            correctCount: questionBreakdown.correct,
                            incorrectCount: questionBreakdown.incorrect + questionBreakdown.unanswered,
                            accuracy: scorePct,
                            completed: true,
                          });
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold hover:bg-[#E4E4E7]"
                    >
                      {teacherApproved ? 'Approved ✓' : 'Approve Final Marks'}
                    </button>
                  </div>
                </div>

                {result.mode !== 'answer_key_only' && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { label: 'Correct', value: questionBreakdown.correct },
                      { label: 'Partially Correct', value: questionBreakdown.partial },
                      { label: 'Incorrect', value: questionBreakdown.incorrect },
                      { label: 'Unanswered', value: questionBreakdown.unanswered },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl bg-[#111111] border border-[#292929] px-3 py-2 text-center"
                      >
                        <p className="text-[10px] font-mono uppercase text-[#A1A1AA]">{stat.label}</p>
                        <p className="text-lg font-bold font-mono text-[#FFFFFF]">{stat.value}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Report View Tabs */}
              <div className="flex items-center gap-1.5 border-b border-[var(--border-hairline)] pb-3 overflow-x-auto no-scrollbar">
                {(
                  [
                    ['grading', `Grading & Topic Match (${result.items.length})`],
                    ['answer_key', 'AI Model Answer Key'],
                    ['feedback', 'Skill Feedback & Plan'],
                  ] as [ReportTab, string][]
                ).map(([tabId, label]) => (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => setReportTab(tabId)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs whitespace-nowrap transition-colors ${
                      reportTab === tabId
                        ? 'bg-[#FFFFFF] text-[#000000] font-medium'
                        : 'bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Tab 1: Question-by-Question Grading & Topic Alignment */}
              {reportTab === 'grading' && (
                <div className="space-y-2.5">
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {result.overallFeedback}
                  </p>
                  {result.items.map((item, idx) => {
                    const open = expandedIdx === idx;
                    const matchStatus = item.topicMatchStatus || item.status;
                    const isExact = matchStatus.toLowerCase().includes('exact');
                    const isPartial = matchStatus.toLowerCase().includes('partial');
                    return (
                      <div
                        key={idx}
                        className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedIdx(open ? null : idx)}
                          className="w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-3 text-left"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-semibold text-[#D0D0D0] shrink-0">
                                {item.questionLabel}
                              </span>
                              {item.topic && (
                                <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                                  {item.topic}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 flex-wrap">
                              <span
                                className={
                                  isExact
                                    ? 'text-[#D0D0D0] font-medium'
                                    : isPartial
                                      ? 'text-[#D0D0D0] font-medium'
                                      : 'text-[#D0D0D0] font-medium'
                                }
                              >
                                {matchStatus}
                              </span>
                              {typeof item.topicMatchPercent === 'number' && (
                                <span className="font-mono tabular-nums">
                                  · {item.topicMatchPercent}% topic match
                                </span>
                              )}
                              <span>· {item.status}</span>
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                              {item.marksAwarded}/{item.marksPossible}
                            </span>
                            {open ? (
                              <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                            )}
                          </div>
                        </button>

                        {open && (
                          <div className="px-4 pb-4 pt-3 border-t border-[var(--border-hairline)] space-y-3 text-xs">
                            {item.questionText && (
                              <div>
                                <p className="font-semibold text-[var(--text-muted)]">
                                  Question from Paper
                                </p>
                                <p className="text-[var(--text-primary)] mt-0.5 leading-relaxed">
                                  {item.questionText}
                                </p>
                              </div>
                            )}

                            {item.studentAnswerExtract && result.mode !== 'answer_key_only' && (
                              <div className="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
                                <p className="font-semibold text-[var(--text-muted)]">
                                  Student&apos;s Written Response
                                </p>
                                <p className="text-[var(--text-primary)] mt-0.5 whitespace-pre-wrap leading-relaxed">
                                  {item.studentAnswerExtract}
                                </p>
                              </div>
                            )}

                            {result.mode !== 'answer_key_only' && (
                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="font-semibold text-[var(--text-secondary)]">
                                    Evaluation &amp; Mistake Analysis
                                  </p>
                                  <span className="px-2 py-0.5 rounded bg-[#181818] border border-[#292929] font-mono text-[10px] text-[#E4E4E7]">
                                    Confidence:{' '}
                                    {!item.studentAnswerExtract || item.studentAnswerExtract.length < 15
                                      ? 'Low — Manual Review Advised'
                                      : (item.topicMatchPercent ?? 80) >= 75
                                        ? 'High'
                                        : 'Medium — Verify'}
                                  </span>
                                </div>
                                <p className="text-[var(--text-primary)] mt-0.5 leading-relaxed">
                                  {item.mistakeFound}
                                </p>

                                {teacherReviewMode && (
                                  <div className="p-3 rounded-xl bg-[#111111] border border-[#52525B] space-y-2 mt-2">
                                    <p className="text-[11px] font-mono uppercase text-[#FFFFFF]">
                                      Teacher Manual Override
                                    </p>
                                    <div className="flex flex-wrap items-center gap-3">
                                      <label className="text-xs text-[#E4E4E7] flex items-center gap-2">
                                        Marks Awarded:
                                        <input
                                          type="number"
                                          min={0}
                                          max={item.marksPossible}
                                          step={0.5}
                                          value={item.marksAwarded}
                                          onChange={(e) =>
                                            handleOverrideItemMarks(idx, Number(e.target.value))
                                          }
                                          className="w-20 rounded-lg bg-[#000000] border border-[#292929] px-2 py-1 text-xs font-mono text-[#FFFFFF]"
                                        />
                                        <span className="text-[#A1A1AA]">/ {item.marksPossible}</span>
                                      </label>
                                    </div>
                                    <input
                                      type="text"
                                      value={teacherNotesByIdx[idx] || ''}
                                      onChange={(e) =>
                                        setTeacherNotesByIdx((prev) => ({
                                          ...prev,
                                          [idx]: e.target.value,
                                        }))
                                      }
                                      placeholder="Add teacher review feedback note..."
                                      className="w-full rounded-lg bg-[#000000] border border-[#292929] px-2.5 py-1.5 text-xs text-[#FFFFFF]"
                                    />
                                  </div>
                                )}
                                {teacherNotesByIdx[idx] && !teacherReviewMode && (
                                  <p className="text-[11px] text-[#E4E4E7] bg-[#181818] border border-[#292929] rounded-lg px-2.5 py-1.5">
                                    <strong>Teacher Note:</strong> {teacherNotesByIdx[idx]}
                                  </p>
                                )}
                              </div>
                            )}

                            <div>
                              <p className="font-semibold text-[#D0D0D0]">
                                How to Improve / Correction Steps
                              </p>
                              <p className="text-[var(--text-primary)] mt-0.5 whitespace-pre-wrap leading-relaxed">
                                {item.correctionSteps}
                              </p>
                            </div>

                            <div className="p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                              <p className="font-semibold text-[var(--text-secondary)]">
                                AI Topic-Aligned Model Answer
                              </p>
                              <p className="text-[var(--text-primary)] mt-1 whitespace-pre-wrap leading-relaxed">
                                {item.modelAnswer}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Tab 2: Clean AI Model Answer Key */}
              {reportTab === 'answer_key' && (
                <div className="space-y-3">
                  {result.items.map((item, idx) => (
                    <article
                      key={idx}
                      className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2"
                    >
                      <div className="flex items-baseline justify-between gap-2 flex-wrap">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          <span className="font-mono text-[#D0D0D0] mr-2">
                            {item.questionLabel}
                          </span>
                          {item.topic || 'Question Solution'}
                        </p>
                        <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                          {item.marksPossible} marks
                        </span>
                      </div>
                      {item.questionText && (
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          {item.questionText}
                        </p>
                      )}
                      <div className="pt-2 border-t border-[var(--border-hairline)]">
                        <p className="text-[11px] font-semibold text-[#D0D0D0] mb-1">
                          Authoritative AI Answer
                        </p>
                        <p className="text-xs text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                          {item.modelAnswer}
                        </p>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {/* Tab 3: Personalized Skill Feedback & Improvement Plan */}
              {reportTab === 'feedback' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1.5">
                    <p className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#D0D0D0]" />
                      Examiner Summary for {result.studentName || studentName || 'Student'}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {result.overallFeedback}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {result.studentStrengths && result.studentStrengths.length > 0 && (
                      <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2">
                        <p className="text-xs font-semibold text-[#D0D0D0] inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Demonstrated Strengths
                        </p>
                        <ul className="space-y-1.5 text-xs text-[var(--text-primary)]">
                          {result.studentStrengths.map((s, i) => (
                            <li key={i} className="leading-relaxed">
                              — {s}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {result.skillGaps && result.skillGaps.length > 0 && (
                      <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2">
                        <p className="text-xs font-semibold text-[#D0D0D0] inline-flex items-center gap-1.5">
                          <Target className="w-3.5 h-3.5" />
                          Skill Gaps &amp; Weak Topics
                        </p>
                        <ul className="space-y-1.5 text-xs text-[var(--text-primary)]">
                          {result.skillGaps.map((g, i) => (
                            <li key={i} className="leading-relaxed">
                              — {g}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {result.studyRecommendations.length > 0 && (
                    <div className="p-4 rounded-xl bg-[#181818] border border-[#292929] space-y-2">
                      <p className="text-xs font-semibold text-[#D0D0D0]">
                        Step-by-Step Skill Improvement Plan
                      </p>
                      <ol className="space-y-1.5 text-xs text-[var(--text-primary)]">
                        {result.studyRecommendations.map((rec, i) => (
                          <li key={i} className="flex items-start gap-2 leading-relaxed">
                            <span className="font-mono text-[#D0D0D0] tabular-nums shrink-0">
                              {i + 1}.
                            </span>
                            <span>{rec}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-center space-y-3">
              <FileCheck2 className="w-8 h-8 text-[#D0D0D0] mx-auto" />
              <div className="space-y-1">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Ready for Deep Question &amp; Answer PDF Grading
                </h3>
                <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
                  Enter the student&apos;s name, class, subject, chapters, and pass marks, then
                  attach the Question Paper PDF and Student Answer Paper PDF. SCARVEX reads every
                  page, writes topic-matched answers, awards partial or full marks, and builds a
                  downloadable evaluation report.
                </p>
              </div>
            </div>
          )}

          {/* Individual Student Grading History */}
          {pastPapers.length > 0 && (
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-[var(--text-secondary)]">
                  Graded Student Papers ({pastPapers.length})
                </h4>
                <span className="text-[11px] text-[var(--text-muted)]">
                  Select a saved paper to reopen full breakdown
                </span>
              </div>
              <div className="space-y-2">
                {pastPapers.slice(0, 8).map((rec) => {
                  const hasCached = Boolean(cachedReports[rec.id]);
                  return (
                    <div
                      key={rec.id}
                      className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-start justify-between gap-3"
                    >
                      <button
                        type="button"
                        disabled={!hasCached}
                        onClick={() => {
                          const cached = cachedReports[rec.id];
                          if (cached) {
                            setResult(cached.result);
                            setExpandedIdx(0);
                            setReportTab(
                              cached.result.mode === 'answer_key_only' ? 'answer_key' : 'grading',
                            );
                          }
                        }}
                        className="min-w-0 flex-1 text-left disabled:cursor-default group"
                      >
                        <p className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-[#FFFFFF] truncate transition-colors">
                          {rec.title}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 mt-0.5">
                          {rec.summary}
                        </p>
                      </button>
                      <button
                        type="button"
                        aria-label="Delete graded record"
                        onClick={() => handleDeleteRecord(rec.id)}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[#FFFFFF] shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
