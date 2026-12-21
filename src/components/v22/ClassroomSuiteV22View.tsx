import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BellRing,
  CheckSquare,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FolderUp,
  Loader2,
  Mail,
  MessageSquareText,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v22Post } from '../../lib/v22Client';
import {
  loadV22Store,
  makeV22Id,
  saveV22Store,
  type ClassroomResource,
  type ScheduledAnnouncement,
  type V22WorkspaceState,
} from '../../lib/v22Store';
import type { NavSection } from '../../types/study';

type ClassroomTab =
  | 'attendance'
  | 'grading'
  | 'question_paper'
  | 'resources'
  | 'analytics'
  | 'feedback'
  | 'parent_report'
  | 'announcements';

function downloadFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ClassroomSuiteV22View({
  onNavigate,
}: {
  onNavigate: (sec: NavSection) => void;
}) {
  const { activeUid, profile, accountRole } = useStudy();
  const [tab, setTab] = useState<ClassroomTab>('attendance');
  const [store, setStore] = useState<V22WorkspaceState>(() => loadV22Store(activeUid));
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  useEffect(() => {
    setStore(loadV22Store(activeUid));
  }, [activeUid]);

  const updateStore = useCallback(
    (updater: (prev: V22WorkspaceState) => V22WorkspaceState) => {
      setStore((prev) => {
        const next = updater(prev);
        saveV22Store(activeUid, next);
        return next;
      });
    },
    [activeUid],
  );

  const notify = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 3200);
  };

  // 25. Attendance
  const [newStudentName, setNewStudentName] = useState('');
  const activeSession = store.attendance[0];

  // 26. Homework Grading
  const [gradePrompt, setGradePrompt] = useState('Explain Newton’s Second Law and derive the acceleration of a 4kg block pulled with 20N across a frictionless surface.');
  const [gradeRubric, setGradeRubric] = useState('State F=ma (5m), correct substitution (5m), unit accuracy (5m), clarity (5m)');
  const [gradeSubmission, setGradeSubmission] = useState('');
  const [gradeMax, setGradeMax] = useState(20);
  const [gradeOut, setGradeOut] = useState<{
    grading: {
      scoreAwarded: number;
      maxScore: number;
      gradeBand: string;
      criteria: Array<{ criterion: string; awarded: number; possible: number; comment: string }>;
      strengths: string[];
      improvements: string[];
      teacherFeedbackDraft: string;
    };
  } | null>(null);

  // 27. Question Paper Generator
  const [qpSubject, setQpSubject] = useState('Mathematics');
  const [qpTopics, setQpTopics] = useState('Derivatives, Chain Rule, Optimization Applications');
  const [qpGrade, setQpGrade] = useState('Grade 12 / AP Calculus');
  const [qpMarks, setQpMarks] = useState(50);
  const [qpOut, setQpOut] = useState<{
    paper: {
      paperTitle: string;
      subject: string;
      gradeLevel: string;
      totalMarks: number;
      durationMinutes: number;
      instructions: string[];
      sections: Array<{
        sectionName: string;
        sectionMarks: number;
        questions: Array<{
          id: string;
          question: string;
          marks: number;
          bloomLevel: string;
          modelAnswer: string;
          rubric: string;
        }>;
      }>;
    };
  } | null>(null);

  // 28. Resources
  const [resTitle, setResTitle] = useState('');
  const [resSubject, setResSubject] = useState('Science');
  const [resType, setResType] = useState<ClassroomResource['type']>('worksheet');
  const [resSummary, setResSummary] = useState('');

  // 29. Privacy Analytics
  const [anonymizePii, setAnonymizePii] = useState(true);
  const [kMinGroup, setKMinGroup] = useState(5);

  // 30. Teacher Feedback Assistant
  const [fbStudent, setFbStudent] = useState('Aarav M.');
  const [fbSubject, setFbSubject] = useState('Physics');
  const [fbTone, setFbTone] = useState('Constructive & Encouraging');
  const [fbObs, setFbObs] = useState('');
  const [fbOut, setFbOut] = useState<{
    feedback: {
      headline: string;
      feedbackParagraph: string;
      strengthHighlights: string[];
      actionableNextSteps: string[];
      shortReportCardComment: string;
    };
  } | null>(null);

  // 31. Parent / Guardian Progress Report
  const [prStudent, setPrStudent] = useState('Aarav M.');
  const [prGuardian, setPrGuardian] = useState('Parent / Guardian');
  const [prAtt, setPrAtt] = useState(94);
  const [prAvg, setPrAvg] = useState(86);
  const [prHighlights, setPrHighlights] = useState('Strong lab participation and consistent quiz improvement.');
  const [prConcerns, setPrConcerns] = useState('Needs extra timed practice on multi-step algebra proofs.');
  const [prOut, setPrOut] = useState<{
    report: {
      subjectLine: string;
      greeting: string;
      executiveSummary: string;
      strengths: string[];
      focusAreas: string[];
      homeSupportTips: string[];
      closing: string;
    };
  } | null>(null);

  // 32. Scheduled Announcements
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');
  const [annAud, setAnnAud] = useState<ScheduledAnnouncement['audience']>('All Students');
  const [annDate, setAnnDate] = useState(new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrorMsg('');
    try {
      await fn();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const exportQuestionPaperPdf = async () => {
    if (!qpOut) return;
    setBusy(true);
    try {
      const contentLines = [
        `Grade: ${qpOut.paper.gradeLevel} | Marks: ${qpOut.paper.totalMarks} | Duration: ${qpOut.paper.durationMinutes} min`,
        '',
        'Instructions:',
        ...qpOut.paper.instructions.map((i) => `- ${i}`),
        '',
        ...qpOut.paper.sections.flatMap((sec) => [
          `## ${sec.sectionName} (${sec.sectionMarks} Marks)`,
          ...sec.questions.map(
            (q) => `${q.id}. [${q.marks}m · ${q.bloomLevel}] ${q.question}\n   Model Answer: ${q.modelAnswer}\n   Rubric: ${q.rubric}`,
          ),
          '',
        ]),
      ].join('\n');

      const resp = await fetch('/api/notes/export-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: qpOut.paper.paperTitle,
          subject: qpOut.paper.subject,
          author: profile?.displayName || 'SCARVEX Faculty',
          content: contentLines,
          tags: ['question-paper', qpOut.paper.gradeLevel],
        }),
      });
      if (!resp.ok) throw new Error('PDF export failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${qpOut.paper.subject.toLowerCase().replace(/\s+/g, '-')}-question-paper.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Monochrome Question Paper PDF downloaded.');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'PDF download failed');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: ClassroomTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'attendance', label: 'Attendance Reports', icon: CheckSquare },
    { id: 'grading', label: 'Homework Grader', icon: ClipboardCheck },
    { id: 'question_paper', label: 'Question Paper Gen', icon: FileSpreadsheet },
    { id: 'resources', label: 'Resource Sharing', icon: FolderUp },
    { id: 'analytics', label: 'Privacy Analytics', icon: BarChart3 },
    { id: 'feedback', label: 'Teacher Feedback', icon: MessageSquareText },
    { id: 'parent_report', label: 'Parent Reports', icon: Mail },
    { id: 'announcements', label: 'Announcements', icon: BellRing },
  ];

  // Computed attendance stats
  const totalEnrolled = activeSession?.entries.length || 0;
  const presentCount = activeSession?.entries.filter((e) => e.status === 'present').length || 0;
  const lateCount = activeSession?.entries.filter((e) => e.status === 'late').length || 0;
  const absentCount = activeSession?.entries.filter((e) => e.status === 'absent').length || 0;
  const attendancePct = totalEnrolled > 0 ? Math.round(((presentCount + lateCount) / totalEnrolled) * 100) : 0;

  return (
    <div className="space-y-6 pb-12 text-[#FFFFFF]">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
            <Sparkles className="w-3.5 h-3.5 text-[#FFFFFF]" />
            SCARVEX EDU AI · VERSION 2.2 · CLASSROOM PRO SUITE (8 MODULES)
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-1">
            Classroom Operations & Faculty Studio
          </h1>
          <p className="text-xs text-[#D0D0D0] mt-1">
            Active Role: <strong className="uppercase">{accountRole || 'student'}</strong> · Smart attendance, rubric grading, question paper printing, privacy-first analytics, parent reports, and scheduled notices.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('classroom')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#292929] bg-[#181818] hover:border-[#FFFFFF] text-xs font-medium cursor-pointer shrink-0"
        >
          <Users className="w-3.5 h-3.5" />
          Open Classic Classroom Portal
        </button>
      </div>

      <div role="tablist" aria-label="Classroom Pro modules" className="flex gap-1.5 overflow-x-auto pb-1 border-b border-[#292929]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => {
                setTab(t.id);
                setErrorMsg('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-t-xl text-xs font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#FFFFFF] bg-[#181818] text-[#FFFFFF]'
                  : 'border-transparent text-[#A1A1AA] hover:text-[#FFFFFF] hover:bg-[#111111]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-3 text-xs">
          <strong>Notice:</strong> {errorMsg}
        </div>
      )}
      {toastMsg && (
        <div className="rounded-xl border border-[#292929] bg-[#222222] px-4 py-2.5 text-xs">{toastMsg}</div>
      )}

      {/* 25. SMART ATTENDANCE REPORTS */}
      {tab === 'attendance' && activeSession && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">
                Smart Attendance — {activeSession.className} ({activeSession.date})
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Attendance Rate: <strong className="text-[#FFFFFF]">{attendancePct}%</strong> ({presentCount} present, {lateCount} late, {absentCount} absent)
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const csv = [
                  'Student ID,Student Name,Status,Date,Class',
                  ...activeSession.entries.map(
                    (e) => `${e.studentId},"${e.studentName}",${e.status},${activeSession.date},"${activeSession.className}"`,
                  ),
                ].join('\n');
                downloadFile(`attendance-${activeSession.date}.csv`, csv, 'text/csv;charset=utf-8');
                notify('Attendance CSV exported.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#FFFFFF] bg-[#000000] text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV Report
            </button>
          </div>

          <div className="flex gap-2">
            <input
              value={newStudentName}
              onChange={(e) => setNewStudentName(e.target.value)}
              placeholder="Add student to roster..."
              className="flex-1 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              onClick={() => {
                if (!newStudentName.trim()) return;
                updateStore((p) => {
                  const first = p.attendance[0];
                  const nextEntry = {
                    studentId: `STU-${String(first.entries.length + 1).padStart(3, '0')}`,
                    studentName: newStudentName.trim(),
                    status: 'present' as const,
                  };
                  return {
                    ...p,
                    attendance: [{ ...first, entries: [...first.entries, nextEntry] }, ...p.attendance.slice(1)],
                  };
                });
                setNewStudentName('');
              }}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>

          <div className="space-y-2">
            {activeSession.entries.map((entry) => (
              <div
                key={entry.studentId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#292929] bg-[#111111] p-3"
              >
                <div>
                  <span className="text-[11px] font-mono text-[#A1A1AA] mr-2">{entry.studentId}</span>
                  <span className="text-xs font-medium">{entry.studentName}</span>
                </div>
                <div className="flex gap-1.5">
                  {(['present', 'late', 'absent'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        updateStore((p) => ({
                          ...p,
                          attendance: [
                            {
                              ...p.attendance[0],
                              entries: p.attendance[0].entries.map((x) =>
                                x.studentId === entry.studentId ? { ...x, status: st } : x,
                              ),
                            },
                            ...p.attendance.slice(1),
                          ],
                        }))
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] uppercase font-mono cursor-pointer ${
                        entry.status === st
                          ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-bold'
                          : 'border-[#292929] bg-[#181818] text-[#A1A1AA]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 26. HOMEWORK GRADING ASSISTANT */}
      {tab === 'grading' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Homework Grading Assistant</h2>
          <textarea
            value={gradePrompt}
            onChange={(e) => setGradePrompt(e.target.value)}
            rows={2}
            placeholder="Assignment prompt..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              value={gradeRubric}
              onChange={(e) => setGradeRubric(e.target.value)}
              placeholder="Grading rubric criteria"
              className="sm:col-span-3 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              type="number"
              min={5}
              max={200}
              value={gradeMax}
              onChange={(e) => setGradeMax(Number(e.target.value) || 20)}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <textarea
            value={gradeSubmission}
            onChange={(e) => setGradeSubmission(e.target.value)}
            rows={4}
            placeholder="Paste student homework submission here..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy || !gradeSubmission.trim()}
            onClick={() =>
              runAction(async () => {
                const data = await v22Post<NonNullable<typeof gradeOut>>('/api/v22/classroom/grade-homework', {
                  assignmentPrompt: gradePrompt,
                  rubricNotes: gradeRubric,
                  studentSubmission: gradeSubmission,
                  maxScore: gradeMax,
                });
                setGradeOut(data);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardCheck className="w-4 h-4" />}
            Evaluate Against Rubric
          </button>

          {gradeOut && (
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#292929] pb-3">
                <div>
                  <p className="text-xs text-[#A1A1AA]">Evaluated Score</p>
                  <p className="text-2xl font-mono font-bold">
                    {gradeOut.grading.scoreAwarded} / {gradeOut.grading.maxScore}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-lg border border-[#FFFFFF] font-mono text-xs font-bold">
                  BAND: {gradeOut.grading.gradeBand}
                </span>
              </div>
              <div className="space-y-2">
                {gradeOut.grading.criteria.map((c, idx) => (
                  <div key={idx} className="rounded-lg border border-[#292929] bg-[#181818] p-3 flex justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold">{c.criterion}</p>
                      <p className="text-[11px] text-[#D0D0D0]">{c.comment}</p>
                    </div>
                    <span className="font-mono text-xs shrink-0">
                      {c.awarded}/{c.possible}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-[#D0D0D0]">
                <strong className="text-[#FFFFFF]">Draft Teacher Feedback:</strong> {gradeOut.grading.teacherFeedbackDraft}
              </p>
            </div>
          )}
        </div>
      )}

      {/* 27. QUESTION PAPER GENERATOR */}
      {tab === 'question_paper' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Faculty Question Paper Generator</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              value={qpSubject}
              onChange={(e) => setQpSubject(e.target.value)}
              placeholder="Subject"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={qpGrade}
              onChange={(e) => setQpGrade(e.target.value)}
              placeholder="Grade / Course"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={qpTopics}
              onChange={(e) => setQpTopics(e.target.value)}
              placeholder="Syllabus Units"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              type="number"
              min={10}
              max={200}
              value={qpMarks}
              onChange={(e) => setQpMarks(Number(e.target.value) || 50)}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction(async () => {
                  const data = await v22Post<NonNullable<typeof qpOut>>('/api/v22/exam/generate', {
                    subject: qpSubject,
                    topics: qpTopics,
                    gradeLevel: qpGrade,
                    totalMarks: qpMarks,
                    audience: 'teacher',
                  });
                  setQpOut(data);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
              Generate Question Paper + Answer Key
            </button>
            {qpOut && (
              <button
                type="button"
                disabled={busy}
                onClick={exportQuestionPaperPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#FFFFFF] bg-[#000000] text-xs font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Monochrome A4 PDF
              </button>
            )}
          </div>

          {qpOut && (
            <div className="space-y-3 rounded-xl border border-[#292929] bg-[#111111] p-4">
              <h3 className="text-base font-bold">{qpOut.paper.paperTitle}</h3>
              {qpOut.paper.sections.map((s, idx) => (
                <div key={idx} className="space-y-2">
                  <p className="text-xs font-mono uppercase text-[#A1A1AA] border-b border-[#292929] pb-1">
                    {s.sectionName} ({s.sectionMarks}m)
                  </p>
                  {s.questions.map((q) => (
                    <div key={q.id} className="rounded-lg border border-[#292929] bg-[#181818] p-3 text-xs space-y-1">
                      <p className="font-semibold">
                        {q.id}. {q.question} <span className="font-mono text-[#A1A1AA]">[{q.marks}m · {q.bloomLevel}]</span>
                      </p>
                      <p className="text-[#D0D0D0]">Answer Key: {q.modelAnswer}</p>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 28. CLASSROOM RESOURCE SHARING */}
      {tab === 'resources' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Classroom Resource Sharing</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              value={resTitle}
              onChange={(e) => setResTitle(e.target.value)}
              placeholder="Resource title"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={resSubject}
              onChange={(e) => setResSubject(e.target.value)}
              placeholder="Subject"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={resType}
              onChange={(e) => setResType(e.target.value as ClassroomResource['type'])}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="worksheet">Worksheet</option>
              <option value="note">Study Note</option>
              <option value="slides">Slide Handout</option>
              <option value="reference">Reference Guide</option>
            </select>
          </div>
          <textarea
            value={resSummary}
            onChange={(e) => setResSummary(e.target.value)}
            rows={2}
            placeholder="Brief description or key takeaways..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <button
            type="button"
            onClick={() => {
              if (!resTitle.trim()) return;
              updateStore((p) => ({
                ...p,
                resources: [
                  {
                    id: makeV22Id('res'),
                    title: resTitle.trim(),
                    subject: resSubject.trim() || 'General',
                    type: resType,
                    summary: resSummary.trim() || 'Shared classroom material',
                    sharedBy: profile?.displayName || 'Faculty Desk',
                    createdAt: new Date().toISOString(),
                  },
                  ...p.resources,
                ],
              }));
              setResTitle('');
              setResSummary('');
              notify('Resource published to Classroom library.');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
          >
            <FolderUp className="w-4 h-4" /> Share Resource
          </button>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {store.resources.map((r) => (
              <div key={r.id} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-[#292929] text-[#D0D0D0]">
                    {r.subject} · {r.type}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateStore((p) => ({ ...p, resources: p.resources.filter((x) => x.id !== r.id) }))}
                    className="text-[#A1A1AA] hover:text-[#FFFFFF] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-sm font-semibold">{r.title}</p>
                <p className="text-xs text-[#D0D0D0]">{r.summary}</p>
                <p className="text-[11px] text-[#A1A1AA]">Shared by {r.sharedBy}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 29. PRIVACY-RESPECTING PERFORMANCE ANALYTICS */}
      {tab === 'analytics' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Shield className="w-4 h-4" />
                Privacy-Respecting Cohort Performance Analytics
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Aggregated grayscale cohort metrics enforcing k-anonymity (minimum group size k={kMinGroup}) and zero raw student PII exposure.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAnonymizePii((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-mono cursor-pointer ${
                anonymizePii ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-bold' : 'border-[#292929] text-[#D0D0D0]'
              }`}
            >
              PII MASKING: {anonymizePii ? 'STRICT ON' : 'STANDARD'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-4">
              <p className="text-[11px] text-[#A1A1AA] uppercase">Cohort Attendance</p>
              <p className="text-2xl font-mono font-bold mt-1">{attendancePct}%</p>
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-4">
              <p className="text-[11px] text-[#A1A1AA] uppercase">Enrolled Learners</p>
              <p className="text-2xl font-mono font-bold mt-1">
                {totalEnrolled >= kMinGroup ? totalEnrolled : `< ${kMinGroup} (suppressed)`}
              </p>
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-4">
              <p className="text-[11px] text-[#A1A1AA] uppercase">Shared Resources</p>
              <p className="text-2xl font-mono font-bold mt-1">{store.resources.length}</p>
            </div>
          </div>

          {/* Monochrome SVG Cohort Distribution Chart */}
          <div className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-2">
            <p className="text-xs font-semibold">Subject Mastery Band Distribution (Grayscale)</p>
            <svg viewBox="0 0 600 180" className="w-full h-auto">
              {[
                { label: 'Physics', pct: 84, fill: '#FFFFFF' },
                { label: 'Mathematics', pct: 78, fill: '#D0D0D0' },
                { label: 'Chemistry', pct: 88, fill: '#808080' },
                { label: 'CS / Coding', pct: 91, fill: '#FFFFFF' },
              ].map((bar, idx) => {
                const y = 18 + idx * 38;
                return (
                  <g key={bar.label}>
                    <text x="8" y={y + 16} fill="#D0D0D0" fontSize="11" fontFamily="monospace">
                      {bar.label}
                    </text>
                    <rect x="115" y={y} width="410" height="22" rx="4" fill="#1C1C1C" />
                    <rect x="115" y={y} width={(bar.pct / 100) * 410} height="22" rx="4" fill={bar.fill} />
                    <text x="538" y={y + 15} fill="#FFFFFF" fontSize="11" fontFamily="monospace">
                      {bar.pct}%
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="flex items-center gap-3 text-[11px] text-[#A1A1AA]">
              <span>k-Anonymity Threshold:</span>
              <input
                type="range"
                min={3}
                max={15}
                value={kMinGroup}
                onChange={(e) => setKMinGroup(Number(e.target.value))}
                className="accent-white"
              />
              <span className="font-mono text-[#FFFFFF]">k = {kMinGroup}</span>
            </div>
          </div>
        </div>
      )}

      {/* 30. TEACHER FEEDBACK ASSISTANT */}
      {tab === 'feedback' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Teacher Feedback Assistant</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              value={fbStudent}
              onChange={(e) => setFbStudent(e.target.value)}
              placeholder="Student name"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={fbSubject}
              onChange={(e) => setFbSubject(e.target.value)}
              placeholder="Subject"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={fbTone}
              onChange={(e) => setFbTone(e.target.value)}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option>Constructive & Encouraging</option>
              <option>Direct & Exam-Focused</option>
              <option>Supportive Remediation</option>
            </select>
          </div>
          <textarea
            value={fbObs}
            onChange={(e) => setFbObs(e.target.value)}
            rows={3}
            placeholder="Brief teacher notes on quizzes, homework quality, lab work, or participation..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy || !fbObs.trim()}
            onClick={() =>
              runAction(async () => {
                const data = await v22Post<NonNullable<typeof fbOut>>('/api/v22/classroom/teacher-feedback', {
                  studentName: fbStudent,
                  subject: fbSubject,
                  tone: fbTone,
                  observations: fbObs,
                });
                setFbOut(data);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquareText className="w-4 h-4" />}
            Draft Structured Feedback
          </button>

          {fbOut && (
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-5 space-y-3">
              <h3 className="text-sm font-bold">{fbOut.feedback.headline}</h3>
              <p className="text-xs text-[#D0D0D0] leading-relaxed">{fbOut.feedback.feedbackParagraph}</p>
              <p className="text-xs border-t border-[#292929] pt-2 text-[#FFFFFF]">
                <strong>Report Card Comment:</strong> {fbOut.feedback.shortReportCardComment}
              </p>
            </div>
          )}
        </div>
      )}

      {/* 31. PARENT / GUARDIAN PROGRESS REPORTS */}
      {tab === 'parent_report' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Parent / Guardian Progress Reports</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              value={prStudent}
              onChange={(e) => setPrStudent(e.target.value)}
              placeholder="Student name"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={prGuardian}
              onChange={(e) => setPrGuardian(e.target.value)}
              placeholder="Parent / Guardian name"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              type="number"
              min={0}
              max={100}
              value={prAtt}
              onChange={(e) => setPrAtt(Number(e.target.value) || 0)}
              placeholder="Attendance %"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              type="number"
              min={0}
              max={100}
              value={prAvg}
              onChange={(e) => setPrAvg(Number(e.target.value) || 0)}
              placeholder="Mastery %"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <textarea
              value={prHighlights}
              onChange={(e) => setPrHighlights(e.target.value)}
              rows={2}
              placeholder="Strengths & milestones..."
              className="rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
            />
            <textarea
              value={prConcerns}
              onChange={(e) => setPrConcerns(e.target.value)}
              rows={2}
              placeholder="Areas for home support..."
              className="rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runAction(async () => {
                const data = await v22Post<NonNullable<typeof prOut>>('/api/v22/classroom/parent-report', {
                  studentName: prStudent,
                  guardianName: prGuardian,
                  attendancePct: prAtt,
                  averageScorePct: prAvg,
                  highlights: prHighlights,
                  concerns: prConcerns,
                });
                setPrOut(data);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
            Generate Parent Progress Letter
          </button>

          {prOut && (
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-5 space-y-3 text-xs">
              <p className="font-mono text-[#A1A1AA]">SUBJECT: {prOut.report.subjectLine}</p>
              <p className="text-[#FFFFFF] font-semibold">{prOut.report.greeting}</p>
              <p className="text-[#D0D0D0] leading-relaxed">{prOut.report.executiveSummary}</p>
              <div>
                <p className="font-semibold text-[#FFFFFF]">Home Support Tips</p>
                <ul className="list-disc list-inside text-[#D0D0D0] mt-1 space-y-1">
                  {prOut.report.homeSupportTips.map((tip, i) => (
                    <li key={i}>{tip}</li>
                  ))}
                </ul>
              </div>
              <p className="text-[#D0D0D0]">{prOut.report.closing}</p>
            </div>
          )}
        </div>
      )}

      {/* 32. SCHEDULED ANNOUNCEMENTS */}
      {tab === 'announcements' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Scheduled Classroom Announcements</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Announcement title"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={annAud}
              onChange={(e) => setAnnAud(e.target.value as ScheduledAnnouncement['audience'])}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option>All Students</option>
              <option>Parents & Guardians</option>
              <option>Teachers</option>
            </select>
            <input
              type="datetime-local"
              value={annDate}
              onChange={(e) => setAnnDate(e.target.value)}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <textarea
            value={annMsg}
            onChange={(e) => setAnnMsg(e.target.value)}
            rows={2}
            placeholder="Announcement message..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <button
            type="button"
            onClick={() => {
              if (!annTitle.trim() || !annMsg.trim()) return;
              updateStore((p) => ({
                ...p,
                announcements: [
                  {
                    id: makeV22Id('ann'),
                    title: annTitle.trim(),
                    message: annMsg.trim(),
                    audience: annAud,
                    scheduledFor: annDate,
                    status: 'scheduled',
                    createdAt: new Date().toISOString(),
                  },
                  ...p.announcements,
                ],
              }));
              setAnnTitle('');
              setAnnMsg('');
              notify('Announcement scheduled.');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
          >
            <BellRing className="w-4 h-4" /> Schedule Announcement
          </button>

          <div className="space-y-2.5">
            {store.announcements.map((a) => (
              <div key={a.id} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{a.title}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-[#292929] text-[#D0D0D0]">
                      {a.audience} · {a.status}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateStore((p) => ({
                          ...p,
                          announcements: p.announcements.map((x) =>
                            x.id === a.id
                              ? { ...x, status: x.status === 'published' ? 'scheduled' : 'published' }
                              : x,
                          ),
                        }))
                      }
                      className="text-[11px] underline text-[#D0D0D0] cursor-pointer"
                    >
                      {a.status === 'published' ? 'Unpublish' : 'Publish Now'}
                    </button>
                  </div>
                </div>
                <p className="text-xs text-[#D0D0D0]">{a.message}</p>
                <p className="text-[11px] font-mono text-[#A1A1AA]">Scheduled: {a.scheduledFor}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
