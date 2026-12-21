import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Check,
  Code2,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Layers,
  NotebookPen,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  buildFullStudyReportCsv,
  buildLearningAnalyticsCsv,
  buildQuizHistoryCsv,
  downloadCsvFile,
  getDateStamp,
} from '../lib/csvExport';
import { QuizRecord, ViewportMode } from '../types/study';
import { CodingAssistantView } from './CodingAssistantView';
import { FlashcardsView } from './FlashcardsView';
import { NotesView } from './NotesView';
import { PaperCorrectionView } from './PaperCorrectionView';
import { PdfWorkspaceView } from './PdfWorkspaceView';
import { QuizEngineView } from './QuizEngineView';
import { StudyArchiveExportModal } from './StudyArchiveExportModal';

type StudySubTab = 'flashcards' | 'quizzes' | 'notes' | 'pdf' | 'paper' | 'coding';
type ExportKind = 'full' | 'quizzes' | 'analytics';

interface StudyHubViewProps {
  viewport: ViewportMode;
  initialSubTab?: StudySubTab;
  initialDeckId?: string | null;
  initialQuiz?: QuizRecord | null;
  onAskPdfInAssistant: (pdfId: string) => void;
  onStartQuiz: (quiz: QuizRecord) => void;
  onClearInitialQuiz: () => void;
}

export function StudyHubView({
  viewport,
  initialSubTab = 'flashcards',
  initialDeckId = null,
  initialQuiz = null,
  onAskPdfInAssistant,
  onStartQuiz,
  onClearInitialQuiz,
}: StudyHubViewProps) {
  const {
    profile,
    studentClass,
    quizzes,
    decks,
    notes,
    pdfs,
    chats,
    events,
    homeworkTasks,
    totalDueFlashcards,
  } = useStudy();

  const [subTab, setSubTab] = useState<StudySubTab>(initialSubTab);
  const [exportOpen, setExportOpen] = useState(false);
  const [downloadedNotice, setDownloadedNotice] = useState<string | null>(null);

  const tabs: { id: StudySubTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'flashcards', label: 'Flashcards', icon: Layers },
    { id: 'quizzes', label: 'Quizzes', icon: BookOpen },
    { id: 'notes', label: 'Notes', icon: NotebookPen },
    { id: 'pdf', label: 'PDF Lab', icon: FileText },
    { id: 'paper', label: 'Paper Check', icon: FileCheck2 },
    { id: 'coding', label: 'Coding AI', icon: Code2 },
  ];

  const stats = useMemo(() => {
    const completed = quizzes.filter((q) => q.completed);
    const avgPct =
      completed.length > 0
        ? Math.round(
            completed.reduce(
              (acc, q) => acc + (q.score / Math.max(1, q.totalQuestions)) * 100,
              0,
            ) / completed.length,
          )
        : 0;
    return {
      totalQuizzes: quizzes.length,
      completedQuizzes: completed.length,
      avgPct,
      totalDecks: decks.length,
      xp: profile?.xp ?? 0,
      streak: profile?.streakDays ?? 1,
    };
  }, [quizzes, decks, profile]);

  const handleExport = (kind: ExportKind) => {
    const stamp = getDateStamp();
    const payload = {
      profile,
      studentClass,
      quizzes,
      decks,
      notes,
      pdfs,
      chats,
      events,
      homeworkTasks,
      totalDueFlashcards,
    };

    let filename = '';
    let content = '';

    if (kind === 'full') {
      filename = `scarvex-study-report-${stamp}.csv`;
      content = buildFullStudyReportCsv(payload);
    } else if (kind === 'quizzes') {
      filename = `scarvex-quiz-history-${stamp}.csv`;
      content = buildQuizHistoryCsv(quizzes);
    } else {
      filename = `scarvex-learning-analytics-${stamp}.csv`;
      content = buildLearningAnalyticsCsv(payload);
    }

    downloadCsvFile(filename, content);
    setDownloadedNotice(`Downloaded ${filename}`);
    setTimeout(() => {
      setDownloadedNotice((prev) => (prev === `Downloaded ${filename}` ? null : prev));
    }, 3500);
  };

  return (
    <div className="space-y-5">
      {/* Study Hub Horizontal Tab Switcher + CSV Export Trigger */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-1 px-1 min-w-0">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#808080] shadow-sm'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setExportOpen(true)}
          aria-label="Export study collections and notes as PDF, JSON, or CSV"
          className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-surface)] hover:border-[#FFFFFF] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
          <span>{viewport === 'mobile' ? 'Export' : 'Export Archive'}</span>
        </button>
      </div>

      {subTab === 'flashcards' && (
        <FlashcardsView viewport={viewport} initialDeckId={initialDeckId} />
      )}
      {subTab === 'quizzes' && (
        <QuizEngineView
          viewport={viewport}
          initialQuiz={initialQuiz}
          onClearInitialQuiz={onClearInitialQuiz}
        />
      )}
      {subTab === 'notes' && (
        <NotesView
          viewport={viewport}
          onLaunchGeneratedQuiz={(q) => {
            onStartQuiz(q);
            setSubTab('quizzes');
          }}
        />
      )}
      {subTab === 'pdf' && (
        <PdfWorkspaceView
          viewport={viewport}
          onAskInAssistant={onAskPdfInAssistant}
          onLaunchQuiz={(q) => {
            onStartQuiz(q);
            setSubTab('quizzes');
          }}
          onOpenNotes={() => setSubTab('notes')}
        />
      )}
      {subTab === 'paper' && <PaperCorrectionView />}
      {subTab === 'coding' && <CodingAssistantView />}

      {/* Unified Study Archive (PDF / JSON) & CSV Spreadsheets Modal */}
      <StudyArchiveExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        viewport={viewport}
        extraTabLabel="CSV Spreadsheets"
        extraTabContent={
          <div className="space-y-4">
            <p className="text-xs text-[#A1A1AA]">
              Download tabular CSV spreadsheets of your learning analytics and quiz history for Excel or Google Sheets.
            </p>

            {/* Clean Live Data Preview Strip */}
            <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[#111111] border border-[#292929]">
              <div>
                <p className="text-[11px] text-[#A1A1AA]">Quizzes</p>
                <p className="font-mono text-base font-semibold text-[#FFFFFF] tabular-nums">
                  {stats.totalQuizzes}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#A1A1AA]">Avg Accuracy</p>
                <p className="font-mono text-base font-semibold text-[#D0D0D0] tabular-nums">
                  {stats.avgPct}%
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#A1A1AA]">XP · Streak</p>
                <p className="font-mono text-base font-semibold text-[#FFFFFF] tabular-nums">
                  {stats.xp} · {stats.streak}d
                </p>
              </div>
            </div>

            {/* 3 Real CSV Download Actions */}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => handleExport('full')}
                className="w-full p-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-left flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#000000]/10 flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-4 h-4 text-[#000000]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#000000] truncate">
                      Full Study Report (Analytics + Quiz History)
                    </p>
                    <p className="text-[11px] text-[#303030] truncate">
                      Includes KPIs, all {stats.totalQuizzes} quizzes &amp; {stats.totalDecks} flashcard decks
                    </p>
                  </div>
                </div>
                <Download className="w-4 h-4 text-[#000000] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleExport('quizzes')}
                className="w-full p-3.5 rounded-xl bg-[#181818] hover:border-[#FFFFFF] border border-[#292929] text-left flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#222222] text-[#D0D0D0] flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#FFFFFF] truncate">
                      Quiz History Only (.csv)
                    </p>
                    <p className="text-[11px] text-[#A1A1AA] truncate">
                      Flat table of dates, topics, difficulty, scores &amp; time spent
                    </p>
                  </div>
                </div>
                <Download className="w-4 h-4 text-[#A1A1AA] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleExport('analytics')}
                className="w-full p-3.5 rounded-xl bg-[#181818] hover:border-[#FFFFFF] border border-[#292929] text-left flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#222222] text-[#D0D0D0] flex items-center justify-center shrink-0">
                    <BarChart3 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#FFFFFF] truncate">
                      Learning Analytics Summary (.csv)
                    </p>
                    <p className="text-[11px] text-[#A1A1AA] truncate">
                      XP, streaks, daily goals, mastery rates &amp; completed tasks
                    </p>
                  </div>
                </div>
                <Download className="w-4 h-4 text-[#A1A1AA] shrink-0" />
              </button>
            </div>

            {downloadedNotice && (
              <div
                role="status"
                className="px-3 py-2 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0] flex items-center gap-2"
              >
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{downloadedNotice}</span>
              </div>
            )}
          </div>
        }
      />
    </div>
  );
}
