import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CalendarPlus,
  Check,
  CheckSquare,
  Download,
  FileBarChart,
  Headphones,
  Layers,
  ListChecks,
  Loader2,
  Mic,
  MicOff,
  Music,
  NotebookPen,
  Presentation,
  Printer,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { buildSharedStudentContext, loadBrainPermissions } from '../../lib/studentBrainContext';
import { saveV21AgentRun } from '../../lib/v21Store';
import { MonoMarkdown as MarkdownRenderer } from './MonoMarkdown';
import type { MusicStudioLaunchSeed } from '../../types/music';
import type { NavSection } from '../../types/study';
import type { AiResponseMeta } from '../../types/v21';

interface ProductivitySuiteViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenMusicStudio: (seed?: MusicStudioLaunchSeed) => void;
}

type ProductivityTab =
  | 'revision'
  | 'timetable'
  | 'deadlines'
  | 'voice'
  | 'media'
  | 'report';

interface RevisionSession {
  title: string;
  subject: string;
  date: string;
  startTime: string;
  durationMin: number;
  intervalTag: string;
  method: string;
}

interface RevisionScheduleResult {
  strategySummary: string;
  sessions: RevisionSession[];
  meta?: AiResponseMeta;
}

interface TimetableBlock {
  startTime: string;
  durationMin: number;
  subject: string;
  title: string;
  focusType: string;
}

interface TimetableDay {
  dayLabel: string;
  date: string;
  blocks: TimetableBlock[];
}

interface TimetableResult {
  optimizationNotes: string;
  days: TimetableDay[];
  meta?: AiResponseMeta;
}

interface DetectedDeadlineTask {
  title: string;
  subject: string;
  dueDate: string;
  priority: 'urgent' | 'high' | 'normal';
  estimatedMinutes: number;
  checklist: string[];
  sourceSnippet: string;
}

interface DeadlineResult {
  summary: string;
  tasks: DetectedDeadlineTask[];
  meta?: AiResponseMeta;
}

interface VoiceNotesResult {
  title: string;
  subject: string;
  tags: string[];
  markdownContent: string;
  actionItems: string[];
  flashcards: Array<{ front: string; back: string; hint: string }>;
  meta?: AiResponseMeta;
}

interface LearningReportResult {
  reportTitle: string;
  periodLabel: string;
  overallStanding: string;
  executiveNarrative: string;
  strengths: string[];
  growthAreas: string[];
  subjectBreakdown: Array<{
    subject: string;
    status: string;
    scoreEstimate: number;
    recommendation: string;
  }>;
  fourteenDayPlan: Array<{
    week: string;
    focus: string;
    actions: string[];
  }>;
  mentorNote: string;
  generatedAtIso?: string;
  meta?: AiResponseMeta;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const TABS: Array<{ id: ProductivityTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'revision', label: 'Revision Scheduler', icon: CalendarClock },
  { id: 'timetable', label: 'Timetable Optimizer', icon: CalendarPlus },
  { id: 'deadlines', label: 'Homework & Deadlines', icon: ListChecks },
  { id: 'voice', label: 'Voice-to-Notes', icon: Mic },
  { id: 'media', label: 'Audio & Media Studio', icon: Headphones },
  { id: 'report', label: 'Learning Report', icon: FileBarChart },
];

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export const ProductivitySuiteView: React.FC<ProductivitySuiteViewProps> = ({
  onNavigate,
  onOpenMusicStudio,
}) => {
  const {
    activeUid,
    isGuest,
    accountRole,
    profile,
    notes,
    pdfs,
    quizzes,
    decks,
    totalDueFlashcards,
    events,
    homeworkTasks,
    saveStudyEvent,
    saveNote,
    createDeck,
    addHomeworkTask,
    toggleHomeworkTask,
    deleteHomeworkTask,
    awardXp,
  } = useStudy();

  const [activeTab, setActiveTab] = useState<ProductivityTab>('revision');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const notify = (msg: string) => {
    setErrorBanner(null);
    setStatusBanner(msg);
  };
  const fail = (msg: string) => {
    setStatusBanner(null);
    setErrorBanner(msg);
  };

  // =========================================================================
  // 1. SMART REVISION SCHEDULER (Item 11)
  // =========================================================================
  const suggestedWeakTopics = useMemo(() => {
    const weak = quizzes
      .filter((q) => (q.totalQuestions ? (q.score / q.totalQuestions) * 100 < 75 : false))
      .map((q) => q.title)
      .slice(0, 4);
    const noteTopics = notes.slice(0, 3).map((n) => n.subject || n.title);
    return Array.from(new Set([...weak, ...noteTopics])).filter(Boolean);
  }, [quizzes, notes]);

  const [revTopicsText, setRevTopicsText] = useState(
    suggestedWeakTopics.length ? suggestedWeakTopics.join(', ') : 'Thermodynamics, Organic Reaction Mechanisms, Calculus Integration',
  );
  const [revExamDate, setRevExamDate] = useState(addDaysIso(14));
  const [revDailyMinutes, setRevDailyMinutes] = useState(60);
  const [revLoading, setRevLoading] = useState(false);
  const [revResult, setRevResult] = useState<RevisionScheduleResult | null>(null);
  const [revSyncing, setRevSyncing] = useState(false);

  const handleBuildRevisionSchedule = async () => {
    const topics = revTopicsText
      .split(/[\n,]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (topics.length === 0) {
      fail('Enter at least one topic to schedule spaced revision.');
      return;
    }
    setRevLoading(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/productivity/revision-schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topics,
          examDate: revExamDate,
          dailyMinutes: revDailyMinutes,
          startDate: todayIsoDate(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Revision scheduling failed.');
      setRevResult(data as RevisionScheduleResult);
      await awardXp(20, { reason: 'Generated Ebbinghaus revision schedule' });
      notify(`Scheduled ${(data.sessions || []).length} spaced-repetition revision blocks.`);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Revision scheduling failed.');
    } finally {
      setRevLoading(false);
    }
  };

  const handlePushRevisionToPlanner = async () => {
    if (!revResult || !revResult.sessions.length) return;
    setRevSyncing(true);
    try {
      for (const s of revResult.sessions.slice(0, 14)) {
        await saveStudyEvent({
          title: `${s.title} (${s.intervalTag})`,
          subject: s.subject || 'Revision',
          date: s.date || todayIsoDate(),
          startTime: s.startTime || '18:00',
          durationMin: Math.min(180, Math.max(15, Number(s.durationMin) || 30)),
          completed: false,
        });
      }
      notify(`Added ${Math.min(14, revResult.sessions.length)} revision sessions to Study Planner.`);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Failed to sync sessions to planner.');
    } finally {
      setRevSyncing(false);
    }
  };

  // =========================================================================
  // 2. AI TIMETABLE OPTIMIZER (Item 23)
  // =========================================================================
  const [ttSubjects, setTtSubjects] = useState('Mathematics, Physics, Chemistry, Computer Science, English');
  const [ttHours, setTtHours] = useState(3);
  const [ttPeak, setTtPeak] = useState('Morning (07:00 - 11:00)');
  const [ttWeak, setTtWeak] = useState('Calculus, Electromagnetism');
  const [ttLoading, setTtLoading] = useState(false);
  const [ttResult, setTtResult] = useState<TimetableResult | null>(null);
  const [ttSyncing, setTtSyncing] = useState(false);

  const handleOptimizeTimetable = async () => {
    if (!ttSubjects.trim()) {
      fail('List your subjects to generate an optimized 7-day timetable.');
      return;
    }
    setTtLoading(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/productivity/timetable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjects: ttSubjects.trim(),
          dailyHours: ttHours,
          peakWindow: ttPeak,
          weakAreas: ttWeak.trim(),
          startDate: todayIsoDate(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Timetable optimization failed.');
      setTtResult(data as TimetableResult);
      await awardXp(20, { reason: 'Optimized 7-day AI timetable' });
      notify('7-day cognitive-peak timetable ready.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Timetable optimization failed.');
    } finally {
      setTtLoading(false);
    }
  };

  const handleApplyTimetable = async () => {
    if (!ttResult || !ttResult.days.length) return;
    setTtSyncing(true);
    try {
      let count = 0;
      for (const day of ttResult.days.slice(0, 7)) {
        for (const blk of (day.blocks || []).slice(0, 4)) {
          await saveStudyEvent({
            title: `${blk.title} (${blk.focusType})`,
            subject: blk.subject || 'Study',
            date: day.date || todayIsoDate(),
            startTime: blk.startTime || '08:00',
            durationMin: Math.min(180, Math.max(15, Number(blk.durationMin) || 45)),
            completed: false,
          });
          count += 1;
        }
      }
      notify(`Applied ${count} timetable blocks to Study Planner.`);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to save timetable to planner.');
    } finally {
      setTtSyncing(false);
    }
  };

  // =========================================================================
  // 3. HOMEWORK ORGANIZER & SMART DEADLINE DETECTOR (Items 24 & 25)
  // =========================================================================
  const [dlInput, setDlInput] = useState(
    'Physics lab report on Ohm’s Law is due this Friday. Complete Chapter 5 Algebra problem set (questions 1-20) by next Monday. Submit Biology photosynthesis essay draft in 10 days.',
  );
  const [dlLoading, setDlLoading] = useState(false);
  const [dlResult, setDlResult] = useState<DeadlineResult | null>(null);
  const [manualHwTitle, setManualHwTitle] = useState('');
  const [manualHwSubject, setManualHwSubject] = useState('General');
  const [manualHwDue, setManualHwDue] = useState(addDaysIso(3));

  const handleDetectDeadlines = async () => {
    if (dlInput.trim().length < 10) {
      fail('Paste a syllabus snippet, teacher announcement, or assignment list first.');
      return;
    }
    setDlLoading(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/productivity/deadlines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: dlInput.trim(),
          todayIso: todayIsoDate(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Deadline detection failed.');
      setDlResult(data as DeadlineResult);
      await awardXp(15, { reason: 'Extracted homework deadlines with AI' });
      notify(`Detected ${(data.tasks || []).length} actionable homework items.`);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Deadline detection failed.');
    } finally {
      setDlLoading(false);
    }
  };

  const handleAddDetectedTask = async (t: DetectedDeadlineTask) => {
    addHomeworkTask({
      title: t.title,
      subject: t.subject || 'General',
      dueDate: t.dueDate || addDaysIso(3),
      done: false,
    });
    await saveStudyEvent({
      title: `Due: ${t.title}`,
      subject: t.subject || 'Homework',
      date: t.dueDate || addDaysIso(3),
      startTime: '17:00',
      durationMin: Math.min(180, Math.max(20, Number(t.estimatedMinutes) || 45)),
      completed: false,
    });
    notify(`Added "${t.title}" to Homework Organizer & Study Planner.`);
  };

  // =========================================================================
  // 4. VOICE-TO-NOTES (Item 26)
  // =========================================================================
  const [voiceSubject, setVoiceSubject] = useState('General');
  const [voiceLanguage, setVoiceLanguage] = useState('English');
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [audioUploading, setAudioUploading] = useState(false);
  const [voiceFormatting, setVoiceFormatting] = useState(false);
  const [voiceResult, setVoiceResult] = useState<VoiceNotesResult | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const toggleLiveDictation = () => {
    if (isRecording) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsRecording(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      fail('Live browser speech recognition is unavailable here. Upload an audio recording or paste your transcript below.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = voiceLanguage === 'Hindi' ? 'hi-IN' : voiceLanguage === 'Telugu' ? 'te-IN' : voiceLanguage === 'Tamil' ? 'ta-IN' : 'en-US';
      rec.onresult = (event) => {
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          if (event.results[i].isFinal) {
            finalChunk += `${event.results[i][0].transcript} `;
          }
        }
        if (finalChunk.trim()) {
          setVoiceTranscript((prev) => `${prev ? `${prev.trim()} ` : ''}${finalChunk.trim()}`);
        }
      };
      rec.onerror = (ev) => {
        setIsRecording(false);
        fail(`Microphone dictation stopped (${ev.error || 'permission required'}). You can also upload an audio clip.`);
      };
      rec.onend = () => setIsRecording(false);
      recognitionRef.current = rec;
      rec.start();
      setIsRecording(true);
      setErrorBanner(null);
      notify('Listening via microphone. Speak clearly and click Stop when finished.');
    } catch {
      setIsRecording(false);
      fail('Unable to start microphone dictation in this browser.');
    }
  };

  const handleUploadAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      fail('Audio file must be under 10 MB.');
      return;
    }
    setAudioUploading(true);
    setErrorBanner(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read audio file.'));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.split(',')[1] || '';
      const resp = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: file.type || 'audio/webm',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Audio transcription failed.');
      const text = String(data.transcript || data.text || '').trim();
      if (text) {
        setVoiceTranscript((prev) => (prev ? `${prev}\n${text}` : text));
        notify('Transcribed uploaded audio clip. Click "Structure into Study Notes" next.');
      }
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Audio transcription failed.');
    } finally {
      setAudioUploading(false);
    }
  };

  const handleStructureVoiceNotes = async () => {
    if (voiceTranscript.trim().length < 12) {
      fail('Record or enter at least a sentence of spoken notes first.');
      return;
    }
    setVoiceFormatting(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/productivity/voice-to-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: voiceTranscript.trim(),
          subject: voiceSubject,
          language: voiceLanguage,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Voice-to-notes structuring failed.');
      setVoiceResult(data as VoiceNotesResult);
      await awardXp(20, { reason: 'Structured voice recording into study notes' });
      notify('Structured voice transcript into clean Markdown notes and flashcards.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Voice-to-notes formatting failed.');
    } finally {
      setVoiceFormatting(false);
    }
  };

  // =========================================================================
  // 5. AUDIO & MEDIA STUDIO LAUNCHER (Items 27, 28, 29)
  // =========================================================================
  const [quickSongTopic, setQuickSongTopic] = useState('Newton’s Laws of Motion');
  const [quickSongSubject, setQuickSongSubject] = useState('Physics');

  // =========================================================================
  // 6. PERSONAL LEARNING REPORT GENERATOR (Item 30)
  // =========================================================================
  const [reportPeriod, setReportPeriod] = useState('Current Term (Last 30 Days)');
  const [reportLoading, setReportLoading] = useState(false);
  const [reportResult, setReportResult] = useState<LearningReportResult | null>(null);

  const handleGenerateReport = async () => {
    setReportLoading(true);
    setErrorBanner(null);
    try {
      const permissions = loadBrainPermissions();
      const studentContext = buildSharedStudentContext({
        permissions,
        role: accountRole,
        profile,
        notes,
        pdfs,
        quizzes,
        decks,
        totalDueFlashcards,
        events,
        homeworkTasks,
      });

      const resp = await fetch('/api/v21/productivity/learning-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: profile?.displayName || 'Scholar',
          role: accountRole,
          periodLabel: reportPeriod,
          studentContext,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Report generation failed.');
      const parsed = data as LearningReportResult;
      setReportResult(parsed);
      await saveV21AgentRun({
        uid: activeUid || 'guest',
        isGuest,
        kind: 'learning_report',
        agentId: 'personal_learning_report',
        title: parsed.reportTitle || `Learning Report (${reportPeriod})`,
        subject: 'Analytics',
        summary: parsed.executiveNarrative || '',
        payload: parsed,
        providerUsed: parsed.meta?.providerLabel || 'SCARVEX Analytics AI',
      });
      await awardXp(25, { reason: 'Generated Personal Learning Report' });
      notify('Personal Learning Report generated and archived.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Learning report generation failed.');
    } finally {
      setReportLoading(false);
    }
  };

  const handleDownloadReportMarkdown = () => {
    if (!reportResult) return;
    const md = `# ${reportResult.reportTitle}
**Student:** ${profile?.displayName || 'Scholar'}
**Period:** ${reportResult.periodLabel}
**Standing:** ${reportResult.overallStanding}
**Generated:** ${new Date(reportResult.generatedAtIso || Date.now()).toLocaleString()}

## Executive Evaluation
${reportResult.executiveNarrative}

## Strengths
${reportResult.strengths.map((s) => `- ${s}`).join('\n')}

## Priority Growth Areas
${reportResult.growthAreas.map((g) => `- ${g}`).join('\n')}

## Subject Breakdown
${reportResult.subjectBreakdown.map((sb) => `- **${sb.subject}** (${sb.scoreEstimate}% · ${sb.status}): ${sb.recommendation}`).join('\n')}

## 14-Day Action Plan
${reportResult.fourteenDayPlan.map((w) => `### ${w.week}: ${w.focus}\n${w.actions.map((a) => `- ${a}`).join('\n')}`).join('\n\n')}

---
*Mentor Note:* ${reportResult.mentorNote}
`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scarvex-learning-report-${todayIsoDate()}.md`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Downloaded Markdown learning report.');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-[#292929] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#A1A1AA]">
            SCARVEX · Academic Productivity
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#FFFFFF] sm:text-3xl">
            Productivity Suite
          </h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Spaced revision scheduling, cognitive timetable optimization, automatic deadline extraction, voice-to-notes, audio media study studios, and formal learning reports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('planner')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs font-medium text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            Open Study Planner
          </button>
          <button
            type="button"
            onClick={() => onNavigate('study_tools_v21')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
          >
            Study Lab
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#292929] pb-4">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id);
                setErrorBanner(null);
              }}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                active
                  ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                  : 'border-[#292929] bg-[#181818] text-[#D0D0D0] hover:border-[#52525B] hover:text-[#FFFFFF]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {statusBanner && (
        <div className="flex items-center justify-between rounded-lg border border-[#FFFFFF] bg-[#181818] px-4 py-2.5 text-xs text-[#FFFFFF]">
          <span>{statusBanner}</span>
          <button type="button" onClick={() => setStatusBanner(null)} className="text-[#A1A1AA] hover:text-[#FFFFFF]">
            Dismiss
          </button>
        </div>
      )}
      {errorBanner && (
        <div className="flex items-center justify-between rounded-lg border border-[#808080] bg-[#222222] px-4 py-2.5 text-xs text-[#FFFFFF]">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner(null)} className="text-[#D0D0D0] hover:text-[#FFFFFF]">
            Dismiss
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 1: SMART REVISION SCHEDULER                                   */}
      {/* ================================================================= */}
      {activeTab === 'revision' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">Smart Revision Scheduler (Ebbinghaus Spaced Review)</h2>
              <p className="text-xs text-[#A1A1AA]">
                Generates Day 1, 3, 7, and final mock active-recall sessions calibrated to your exam date and daily budget.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs text-[#A1A1AA]">Topics to Master (comma-separated)</label>
                <input
                  type="text"
                  value={revTopicsText}
                  onChange={(e) => setRevTopicsText(e.target.value)}
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-[#A1A1AA]">Target Exam</label>
                  <input
                    type="date"
                    value={revExamDate}
                    onChange={(e) => setRevExamDate(e.target.value)}
                    className="w-full rounded-lg border border-[#292929] bg-[#111111] px-2.5 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#A1A1AA]">Min / Day</label>
                  <input
                    type="number"
                    min={20}
                    max={360}
                    value={revDailyMinutes}
                    onChange={(e) => setRevDailyMinutes(Number(e.target.value) || 60)}
                    className="w-full rounded-lg border border-[#292929] bg-[#111111] px-2.5 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleBuildRevisionSchedule}
                disabled={revLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {revLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="h-3.5 w-3.5" />}
                {revLoading ? 'Calculating Intervals…' : 'Build Revision Schedule'}
              </button>
            </div>
          </div>

          {revResult && (
            <div className="space-y-4 rounded-xl border border-[#292929] bg-[#181818] p-5">
              <div className="flex flex-col gap-3 border-b border-[#292929] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#FFFFFF]">Spaced Revision Timeline</h3>
                  <p className="mt-1 text-xs text-[#D0D0D0]">{revResult.strategySummary}</p>
                </div>
                <button
                  type="button"
                  onClick={handlePushRevisionToPlanner}
                  disabled={revSyncing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
                >
                  {revSyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarPlus className="h-3.5 w-3.5" />}
                  Add All to Study Planner
                </button>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {revResult.sessions.map((s, idx) => (
                  <div key={idx} className="rounded-lg border border-[#292929] bg-[#111111] p-3.5 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#A1A1AA]">
                      <span className="font-mono">
                        {s.date} · {s.startTime} · {s.durationMin}m
                      </span>
                      <span className="font-semibold text-[#FFFFFF]">{s.intervalTag}</span>
                    </div>
                    <div className="text-sm font-semibold text-[#FFFFFF]">{s.title}</div>
                    <div className="text-xs text-[#A1A1AA]">{s.subject}</div>
                    <p className="pt-1 text-xs text-[#D0D0D0]">{s.method}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: AI TIMETABLE OPTIMIZER                                     */}
      {/* ================================================================= */}
      {activeTab === 'timetable' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">AI Timetable Optimizer</h2>
              <p className="text-xs text-[#A1A1AA]">
                Aligns high-difficulty subjects with your cognitive peak window and interleaves practice across 7 days.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#A1A1AA]">Subjects</label>
                <input
                  type="text"
                  value={ttSubjects}
                  onChange={(e) => setTtSubjects(e.target.value)}
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#A1A1AA]">Weak / High-Priority Topics</label>
                <input
                  type="text"
                  value={ttWeak}
                  onChange={(e) => setTtWeak(e.target.value)}
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#A1A1AA]">Peak Cognitive Window</label>
                <select
                  value={ttPeak}
                  onChange={(e) => setTtPeak(e.target.value)}
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                >
                  <option value="Early Morning (05:30 - 09:00)">Early Morning (05:30 - 09:00)</option>
                  <option value="Morning (07:00 - 11:00)">Morning (07:00 - 11:00)</option>
                  <option value="Afternoon (14:00 - 18:00)">Afternoon (14:00 - 18:00)</option>
                  <option value="Evening (18:00 - 22:00)">Evening (18:00 - 22:00)</option>
                  <option value="Late Night (21:00 - 01:00)">Late Night (21:00 - 01:00)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#A1A1AA]">Daily Study Hours</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={ttHours}
                  onChange={(e) => setTtHours(Number(e.target.value) || 3)}
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleOptimizeTimetable}
                disabled={ttLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {ttLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarPlus className="h-3.5 w-3.5" />}
                {ttLoading ? 'Optimizing Week…' : 'Optimize 7-Day Timetable'}
              </button>
            </div>
          </div>

          {ttResult && (
            <div className="space-y-4 rounded-xl border border-[#292929] bg-[#181818] p-5">
              <div className="flex flex-col gap-3 border-b border-[#292929] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#FFFFFF]">Optimized Weekly Schedule</h3>
                  <p className="mt-1 text-xs text-[#D0D0D0]">{ttResult.optimizationNotes}</p>
                </div>
                <button
                  type="button"
                  onClick={handleApplyTimetable}
                  disabled={ttSyncing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
                >
                  {ttSyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  Apply Timetable to Planner
                </button>
              </div>

              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {ttResult.days.map((day, idx) => (
                  <div key={idx} className="rounded-lg border border-[#292929] bg-[#111111] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-[#292929] pb-2">
                      <span className="text-sm font-bold text-[#FFFFFF]">{day.dayLabel}</span>
                      <span className="font-mono text-[11px] text-[#A1A1AA]">{day.date}</span>
                    </div>
                    <div className="space-y-2">
                      {(day.blocks || []).map((b, bIdx) => (
                        <div key={bIdx} className="rounded-md border border-[#292929] bg-[#181818] p-2.5">
                          <div className="flex items-center justify-between font-mono text-[11px] text-[#A1A1AA]">
                            <span>
                              {b.startTime} · {b.durationMin}m
                            </span>
                            <span className="text-[#D0D0D0]">{b.focusType}</span>
                          </div>
                          <div className="mt-1 text-xs font-semibold text-[#FFFFFF]">{b.title}</div>
                          <div className="text-[11px] text-[#A1A1AA]">{b.subject}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: HOMEWORK ORGANIZER & SMART DEADLINE DETECTOR               */}
      {/* ================================================================= */}
      {activeTab === 'deadlines' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">Smart Deadline Detector</h2>
              <p className="text-xs text-[#A1A1AA]">
                Paste teacher announcements, syllabi, or class chats. AI resolves relative dates and builds checklists ready for your Homework Organizer.
              </p>
            </div>
            <textarea
              rows={4}
              value={dlInput}
              onChange={(e) => setDlInput(e.target.value)}
              placeholder="Paste syllabus or homework announcements..."
              className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleDetectDeadlines}
                disabled={dlLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {dlLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ListChecks className="h-3.5 w-3.5" />}
                {dlLoading ? 'Scanning Deadlines…' : 'Detect Deadlines & Tasks'}
              </button>
            </div>
          </div>

          {dlResult && dlResult.tasks.length > 0 && (
            <div className="space-y-3 rounded-xl border border-[#292929] bg-[#181818] p-5">
              <div className="border-b border-[#292929] pb-3">
                <h3 className="text-sm font-bold text-[#FFFFFF]">Detected Tasks ({dlResult.tasks.length})</h3>
                <p className="text-xs text-[#A1A1AA]">{dlResult.summary}</p>
              </div>
              <div className="space-y-3">
                {dlResult.tasks.map((t, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col gap-3 rounded-lg border border-[#292929] bg-[#111111] p-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="text-xs text-[#A1A1AA]">
                        {t.subject} · Due <span className="font-mono text-[#FFFFFF]">{t.dueDate}</span> · Priority:{' '}
                        <span className="uppercase text-[#FFFFFF]">{t.priority}</span> · ~{t.estimatedMinutes}m
                      </div>
                      <div className="text-sm font-semibold text-[#FFFFFF]">{t.title}</div>
                      {t.checklist?.length > 0 && (
                        <ul className="space-y-0.5 text-xs text-[#D0D0D0]">
                          {t.checklist.map((c, cIdx) => (
                            <li key={cIdx}>• {c}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddDetectedTask(t)}
                      className="shrink-0 rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                    >
                      Add to Homework & Planner
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live Homework Organizer */}
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#FFFFFF]">Active Homework Organizer</h3>
                <p className="text-xs text-[#A1A1AA]">
                  {homeworkTasks.filter((h) => !h.done).length} pending · {homeworkTasks.filter((h) => h.done).length} completed
                </p>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-4">
              <input
                type="text"
                value={manualHwTitle}
                onChange={(e) => setManualHwTitle(e.target.value)}
                placeholder="Quick add homework task..."
                className="sm:col-span-2 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
              <input
                type="text"
                value={manualHwSubject}
                onChange={(e) => setManualHwSubject(e.target.value)}
                placeholder="Subject"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
              <div className="flex gap-2">
                <input
                  type="date"
                  value={manualHwDue}
                  onChange={(e) => setManualHwDue(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-[#292929] bg-[#111111] px-2 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!manualHwTitle.trim()) return;
                    addHomeworkTask({
                      title: manualHwTitle.trim(),
                      subject: manualHwSubject.trim() || 'General',
                      dueDate: manualHwDue || todayIsoDate(),
                      done: false,
                    });
                    setManualHwTitle('');
                    notify('Added task to Homework Organizer.');
                  }}
                  className="rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                >
                  Add
                </button>
              </div>
            </div>

            {homeworkTasks.length === 0 ? (
              <div className="rounded-lg border border-[#292929] bg-[#111111] p-6 text-center text-xs text-[#A1A1AA]">
                No homework tasks tracked yet. Detect deadlines above or add a task manually.
              </div>
            ) : (
              <div className="divide-y divide-[#292929] rounded-lg border border-[#292929] bg-[#111111]">
                {homeworkTasks.map((hw) => (
                  <div key={hw.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleHomeworkTask(hw.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      {hw.done ? (
                        <CheckSquare className="h-4 w-4 shrink-0 text-[#FFFFFF]" />
                      ) : (
                        <Square className="h-4 w-4 shrink-0 text-[#A1A1AA]" />
                      )}
                      <div className="min-w-0">
                        <div className={`truncate text-sm font-medium ${hw.done ? 'text-[#A1A1AA] line-through' : 'text-[#FFFFFF]'}`}>
                          {hw.title}
                        </div>
                        <div className="text-[11px] text-[#A1A1AA]">
                          {hw.subject} · Due {hw.dueDate}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteHomeworkTask(hw.id)}
                      className="text-[#A1A1AA] hover:text-[#FFFFFF]"
                      title="Delete homework task"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: VOICE-TO-NOTES                                             */}
      {/* ================================================================= */}
      {activeTab === 'voice' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">Voice-to-Notes Studio</h2>
              <p className="text-xs text-[#A1A1AA]">
                Dictate lecture summaries live via microphone or upload an audio clip, then structure into clean Markdown notes and flashcards.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={voiceSubject}
                onChange={(e) => setVoiceSubject(e.target.value)}
                placeholder="Subject (e.g., Modern History)"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
              <select
                value={voiceLanguage}
                onChange={(e) => setVoiceLanguage(e.target.value)}
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              >
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
                <option value="Telugu">Telugu</option>
                <option value="Tamil">Tamil</option>
                <option value="Kannada">Kannada</option>
                <option value="Malayalam">Malayalam</option>
              </select>
            </div>

            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*"
              onChange={handleUploadAudioFile}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleLiveDictation}
                className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
                  isRecording
                    ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                    : 'border-[#FFFFFF] bg-[#000000] text-[#FFFFFF] hover:bg-[#222222]'
                }`}
              >
                {isRecording ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                {isRecording ? 'Stop Dictation' : 'Start Live Microphone'}
              </button>
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                disabled={audioUploading}
                className="inline-flex items-center gap-2 rounded-lg border border-[#292929] bg-[#111111] px-3.5 py-2 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF] disabled:opacity-50"
              >
                {audioUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                {audioUploading ? 'Transcribing Audio…' : 'Upload Audio File'}
              </button>
            </div>

            <textarea
              rows={6}
              value={voiceTranscript}
              onChange={(e) => setVoiceTranscript(e.target.value)}
              placeholder="Live speech transcript will appear here—or type/paste your spoken notes..."
              className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleStructureVoiceNotes}
                disabled={voiceFormatting}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {voiceFormatting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <NotebookPen className="h-3.5 w-3.5" />}
                {voiceFormatting ? 'Structuring Notes…' : 'Structure into Study Notes'}
              </button>
            </div>
          </div>

          {voiceResult && (
            <div className="space-y-4 rounded-xl border border-[#292929] bg-[#181818] p-5">
              <div className="flex flex-col gap-3 border-b border-[#292929] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs text-[#A1A1AA]">
                    {voiceResult.subject} · {voiceResult.tags.join(' · ')}
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-[#FFFFFF]">{voiceResult.title}</h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await saveNote({
                        title: voiceResult.title,
                        subject: voiceResult.subject || voiceSubject,
                        folder: 'Voice Notes',
                        tags: ['voice-notes', ...voiceResult.tags].slice(0, 5),
                        content: voiceResult.markdownContent,
                      });
                      notify('Saved formatted voice note to Study Notes.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                  >
                    <NotebookPen className="h-3.5 w-3.5" />
                    Save to Notes
                  </button>
                  {voiceResult.flashcards.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await createDeck({
                          title: `${voiceResult.title} — Cards`,
                          subject: voiceResult.subject || voiceSubject,
                          description: 'Generated from voice notes.',
                          tags: ['voice-notes', 'v2.1'],
                          initialCards: voiceResult.flashcards,
                        });
                        notify(`Saved ${voiceResult.flashcards.length} flashcards.`);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFFFFF] bg-[#000000] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222]"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Save {voiceResult.flashcards.length} Flashcards
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                <MarkdownRenderer content={voiceResult.markdownContent} />
              </div>

              {voiceResult.actionItems.length > 0 && (
                <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Follow-Up Study Actions
                  </div>
                  <ul className="space-y-1 text-xs text-[#D0D0D0]">
                    {voiceResult.actionItems.map((a, i) => (
                      <li key={i}>• {a}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 5: AUDIO & MEDIA STUDY STUDIO (Items 27, 28, 29)              */}
      {/* ================================================================= */}
      {activeTab === 'media' && (
        <div className="grid gap-5 md:grid-cols-3">
          {/* Item 27: AI Study Podcast Generator */}
          <div className="flex flex-col justify-between rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div className="space-y-2">
              <Headphones className="h-6 w-6 text-[#FFFFFF]" />
              <div className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Audio Overview</div>
              <h3 className="text-base font-bold text-[#FFFFFF]">AI Study Podcast Generator</h3>
              <p className="text-xs leading-relaxed text-[#D0D0D0]">
                Turn any notebook sources, PDFs, or pasted chapters into a two-host conversational study podcast with playable audio synthesis inside Notebook Studio.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('notebooks')}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
            >
              Launch Podcast Studio
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Item 28: Topic-to-Song AI Studio */}
          <div className="flex flex-col justify-between rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div className="space-y-3">
              <Music className="h-6 w-6 text-[#FFFFFF]" />
              <div className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">SCARVEX AI Music Studio</div>
              <h3 className="text-base font-bold text-[#FFFFFF]">Topic-to-Song Integration</h3>
              <p className="text-xs leading-relaxed text-[#D0D0D0]">
                Launch directly into SCARVEX AI Music Studio with your topic pre-loaded to synthesize sung educational melodies across 10 genres and regional languages.
              </p>
              <div className="space-y-2 pt-1">
                <input
                  type="text"
                  value={quickSongTopic}
                  onChange={(e) => setQuickSongTopic(e.target.value)}
                  placeholder="Topic for song..."
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
                <input
                  type="text"
                  value={quickSongSubject}
                  onChange={(e) => setQuickSongSubject(e.target.value)}
                  placeholder="Subject"
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenMusicStudio({
                  topic: quickSongTopic.trim() || 'Photosynthesis',
                  subject: quickSongSubject.trim() || 'Science',
                  sourceType: 'topic',
                })
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
            >
              Compose Learning Song
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Item 29: AI Presentation Narrator */}
          <div className="flex flex-col justify-between rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div className="space-y-2">
              <Presentation className="h-6 w-6 text-[#FFFFFF]" />
              <div className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Slide Deck & Voice</div>
              <h3 className="text-base font-bold text-[#FFFFFF]">AI Presentation Narrator</h3>
              <p className="text-xs leading-relaxed text-[#D0D0D0]">
                Generate structured academic slide decks with speaker scripts and synchronized slide-by-slide voice narration inside Presentations & Notebook Studio.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('notebooks')}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
            >
              Open Presentation Narrator
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 6: PERSONAL LEARNING REPORT GENERATOR (Item 30)               */}
      {/* ================================================================= */}
      {activeTab === 'report' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#FFFFFF]">Personal Learning Report Generator</h2>
                <p className="text-xs text-[#A1A1AA]">
                  Synthesizes your real XP ({profile?.xp ?? 0}), {profile?.streakDays ?? 0}-day streak, {quizzes.length} quizzes, {notes.length} notes, and {decks.length} decks into a printable academic report.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={reportPeriod}
                  onChange={(e) => setReportPeriod(e.target.value)}
                  className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleGenerateReport}
                  disabled={reportLoading}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
                >
                  {reportLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileBarChart className="h-3.5 w-3.5" />}
                  {reportLoading ? 'Generating Report…' : 'Generate Report'}
                </button>
              </div>
            </div>
          </div>

          {reportResult && (
            <div className="space-y-5 rounded-xl border border-[#292929] bg-[#181818] p-6">
              <div className="flex flex-col gap-3 border-b border-[#292929] pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs text-[#A1A1AA]">
                    {profile?.displayName || 'Scholar'} · {reportResult.periodLabel} · Standing:{' '}
                    <span className="font-semibold text-[#FFFFFF]">{reportResult.overallStanding}</span>
                  </p>
                  <h3 className="mt-1 text-xl font-bold text-[#FFFFFF]">{reportResult.reportTitle}</h3>
                </div>
                <div className="flex flex-wrap gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={handleDownloadReportMarkdown}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Markdown
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print Report
                  </button>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[#D0D0D0]">{reportResult.executiveNarrative}</p>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Demonstrated Strengths
                  </div>
                  <ul className="space-y-1.5 text-xs text-[#FFFFFF]">
                    {reportResult.strengths.map((s, i) => (
                      <li key={i}>• {s}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Priority Growth Areas
                  </div>
                  <ul className="space-y-1.5 text-xs text-[#D0D0D0]">
                    {reportResult.growthAreas.map((g, i) => (
                      <li key={i}>• {g}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {reportResult.subjectBreakdown.length > 0 && (
                <div className="space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Subject Mastery Breakdown
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {reportResult.subjectBreakdown.map((sb, i) => {
                      const pct = Math.min(100, Math.max(0, Number(sb.scoreEstimate) || 0));
                      return (
                        <div key={i} className="rounded-lg border border-[#292929] bg-[#111111] p-3.5 space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#FFFFFF]">{sb.subject}</span>
                            <span className="font-mono text-[#D0D0D0]">
                              {pct}% · {sb.status}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#222222]">
                            <div className="h-full bg-[#FFFFFF]" style={{ width: `${pct}%` }} />
                          </div>
                          <p className="text-xs text-[#A1A1AA]">{sb.recommendation}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {reportResult.fourteenDayPlan.length > 0 && (
                <div className="grid gap-4 md:grid-cols-2">
                  {reportResult.fourteenDayPlan.map((w, i) => (
                    <div key={i} className="rounded-lg border border-[#292929] bg-[#111111] p-4 space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-[#FFFFFF]">
                        {w.week} · {w.focus}
                      </div>
                      <ul className="space-y-1 text-xs text-[#D0D0D0]">
                        {(w.actions || []).map((act, aIdx) => (
                          <li key={aIdx}>• {act}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}

              {reportResult.mentorNote && (
                <div className="border-t border-[#292929] pt-4 text-xs italic text-[#D0D0D0]">
                  “{reportResult.mentorNote}”
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
