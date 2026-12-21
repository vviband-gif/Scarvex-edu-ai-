import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bot,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eraser,
  FileText,
  FolderKanban,
  HelpCircle,
  Loader2,
  PenTool,
  Play,
  Plus,
  Presentation,
  RotateCcw,
  Save,
  Sparkles,
  Store,
  Table,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v22Post } from '../../lib/v22Client';
import { v30Post } from '../../lib/v30Client';
import { loadV30Store, makeV30Id, saveV30Store, type V30StoreState } from '../../lib/v30Store';

type Classroom30Tab =
  | 'projects'
  | 'doc'
  | 'qa'
  | 'assistant'
  | 'presentation'
  | 'rubric'
  | 'marketplace'
  | 'whiteboard'
  | 'timer'
  | 'analytics';

function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ClassroomV30View() {
  const { activeUid, profile, saveNote } = useStudy();
  const [tab, setTab] = useState<Classroom30Tab>('projects');
  const [store, setStore] = useState<V30StoreState>(() => loadV30Store(activeUid));
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setStore(loadV30Store(activeUid));
  }, [activeUid]);

  const updateStore = useCallback(
    (fn: (prev: V30StoreState) => V30StoreState) => {
      setStore((prev) => {
        const next = fn(prev);
        saveV30Store(activeUid, next);
        return next;
      });
    },
    [activeUid],
  );

  const notify = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3000);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrorMsg('');
    try {
      await fn();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  // ── 41. Virtual Group Projects ──
  const [projTitle, setProjTitle] = useState('');
  const [projSubject, setProjSubject] = useState('STEM Capstone');
  const [projMembers, setProjMembers] = useState('Aarav, Diya, Kabir');
  const [newTaskDrafts, setNewTaskDrafts] = useState<Record<string, string>>({});

  // ── 43. Live Q&A ──
  const [qaInput, setQaInput] = useState('');
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});

  // ── 44. AI Classroom Assistant ──
  const [assistGrade, setAssistGrade] = useState('Grade 11 Physics');
  const [assistReq, setAssistReq] = useState('Design a 45-minute inquiry lab on Hooke Law and Simple Harmonic Motion');
  const [assistOut, setAssistOut] = useState<{
    lessonHook: string;
    teachingPlan: string[];
    differentiationTips: string[];
    exitTicketQuestions: string[];
  } | null>(null);

  // ── 45. Presentation Room ──
  const [presTopic, setPresTopic] = useState('Renewable Energy Storage & Grid Electrochemistry');
  const [presCount, setPresCount] = useState(6);
  const [presDeck, setPresDeck] = useState<{
    deckTitle: string;
    subtitle: string;
    slides: Array<{
      slideNumber: number;
      title: string;
      keyStat: string;
      bullets: string[];
      speakerNotes: string;
    }>;
  } | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);

  // ── 46. Assignment Rubrics ──
  const [rubricPrompt, setRubricPrompt] = useState('Autonomous Robotics Sensor Calibration & Engineering Report');
  const [rubricPoints, setRubricPoints] = useState(100);
  const [rubricOut, setRubricOut] = useState<{
    rubricTitle: string;
    totalPoints: number;
    criteria: Array<{
      name: string;
      weightPoints: number;
      exemplary: string;
      proficient: string;
      developing: string;
      needsSupport: string;
    }>;
  } | null>(null);

  // ── 47. Teacher Resource Marketplace ──
  const [mktSearch, setMktSearch] = useState('');
  const [mktTitle, setMktTitle] = useState('');
  const [mktSubject, setMktSubject] = useState('Mathematics');
  const [mktGrade, setMktGrade] = useState('Grade 11-12');
  const [mktDesc, setMktDesc] = useState('');

  // ── 48. Collaborative Whiteboard ──
  const wbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wbDrawingRef = useRef(false);
  const [wbTool, setWbTool] = useState<'pen' | 'eraser'>('pen');
  const [wbWidth, setWbWidth] = useState(3);
  const [wbReady, setWbReady] = useState(false);

  const clearWhiteboard = useCallback(() => {
    const c = wbCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, c.width, c.height);
    // Subtle monochrome drafting grid
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 1;
    for (let x = 32; x < c.width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, c.height);
      ctx.stroke();
    }
    for (let y = 32; y < c.height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(c.width, y);
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    if (tab === 'whiteboard' && !wbReady) {
      clearWhiteboard();
      setWbReady(true);
    }
  }, [tab, wbReady, clearWhiteboard]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = wbCanvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * c.width,
      y: ((e.clientY - rect.top) / rect.height) * c.height,
    };
  };

  // ── 49. Group Study Timer ──
  const [timerMinutes, setTimerMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [completedSprints, setCompletedSprints] = useState(0);
  const [sprintLabel, setSprintLabel] = useState('Group Problem-Solving Sprint');

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setCompletedSprints((c) => c + 1);
          return timerMinutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerMinutes]);

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Analytics computed metrics (#50)
  const totalTasks = store.groupProjects.reduce((s, p) => s + p.tasks.length, 0);
  const doneTasks = store.groupProjects.reduce((s, p) => s + p.tasks.filter((t) => t.done).length, 0);
  const taskCompletionPct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;
  const qaResolvedPct = store.liveQa.length
    ? Math.round((store.liveQa.filter((q) => q.answered).length / store.liveQa.length) * 100)
    : 0;
  const totalDownloads = store.marketplace.reduce((s, r) => s + r.downloads, 0);

  const TABS: Array<{ id: Classroom30Tab; label: string; badge: string; icon: React.ReactNode }> = [
    { id: 'projects', label: 'Group Projects', badge: '41', icon: <FolderKanban className="w-3.5 h-3.5" /> },
    { id: 'doc', label: 'Collab Doc', badge: '42', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'qa', label: 'Live Q&A', badge: '43', icon: <HelpCircle className="w-3.5 h-3.5" /> },
    { id: 'assistant', label: 'AI Assistant', badge: '44', icon: <Bot className="w-3.5 h-3.5" /> },
    { id: 'presentation', label: 'Presentation Room', badge: '45', icon: <Presentation className="w-3.5 h-3.5" /> },
    { id: 'rubric', label: 'Rubrics', badge: '46', icon: <Table className="w-3.5 h-3.5" /> },
    { id: 'marketplace', label: 'Resource Market', badge: '47', icon: <Store className="w-3.5 h-3.5" /> },
    { id: 'whiteboard', label: 'Whiteboard', badge: '48', icon: <PenTool className="w-3.5 h-3.5" /> },
    { id: 'timer', label: 'Group Timer', badge: '49', icon: <Clock className="w-3.5 h-3.5" /> },
    { id: 'analytics', label: 'Analytics', badge: '50', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  ];

  const docWords = store.collabDocBody.trim() ? store.collabDocBody.trim().split(/\s+/).length : 0;

  return (
    <div className="space-y-6">
      <div className="bg-[#111111] border border-[#292929] p-6">
        <p className="text-[11px] uppercase tracking-[0.2em] text-[#A1A1AA]">
          SCARVEX EDU AI · COLLABORATIVE CLASSROOM
        </p>
        <h1 className="text-2xl font-bold text-[#FFFFFF] mt-1 tracking-tight">
          Collaborative Classroom
        </h1>
        <p className="text-sm text-[#D0D0D0] mt-1 max-w-3xl">
          Virtual group project boards, shared lab document studio, live Q&A queue, AI teaching assistant, monochrome presentation deck room, analytic rubrics, teacher resource marketplace, interactive whiteboard, group study sprint timer, and classroom analytics.
        </p>

        <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-[#292929]">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setErrorMsg('');
                }}
                className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                    : 'bg-[#181818] text-[#D0D0D0] border-[#292929] hover:border-[#FFFFFF] hover:text-[#FFFFFF]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                <span
                  className={`text-[10px] font-mono px-1 ${
                    active ? 'bg-[#000000] text-[#FFFFFF]' : 'bg-[#222222] text-[#A1A1AA]'
                  }`}
                >
                  {t.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="bg-[#181818] border border-[#FFFFFF] px-4 py-3 text-xs text-[#FFFFFF]">{errorMsg}</div>
      )}
      {notice && (
        <div className="bg-[#222222] border border-[#808080] px-4 py-2.5 text-xs text-[#FFFFFF]">{notice}</div>
      )}

      {/* ══ MODULE 41: VIRTUAL GROUP PROJECTS ══ */}
      {tab === 'projects' && (
        <div className="space-y-5">
          <div className="bg-[#111111] border border-[#292929] p-5 space-y-3">
            <h2 className="text-base font-bold text-[#FFFFFF]">#41 Virtual Group Projects</h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <input
                type="text"
                value={projTitle}
                onChange={(e) => setProjTitle(e.target.value)}
                placeholder="New project title..."
                className="md:col-span-2 bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <input
                type="text"
                value={projSubject}
                onChange={(e) => setProjSubject(e.target.value)}
                placeholder="Subject"
                className="bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <input
                type="text"
                value={projMembers}
                onChange={(e) => setProjMembers(e.target.value)}
                placeholder="Members (comma-separated)"
                className="bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (!projTitle.trim()) return;
                updateStore((s) => ({
                  ...s,
                  groupProjects: [
                    {
                      id: makeV30Id('gp'),
                      title: projTitle.trim(),
                      subject: projSubject.trim() || 'General',
                      members: projMembers
                        .split(',')
                        .map((m) => m.trim())
                        .filter(Boolean),
                      tasks: [],
                      createdAt: new Date().toISOString(),
                    },
                    ...s.groupProjects,
                  ],
                }));
                setProjTitle('');
                notify('Group project created.');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              <Plus className="w-3.5 h-3.5" /> Create Project
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {store.groupProjects.map((proj) => {
              const done = proj.tasks.filter((t) => t.done).length;
              return (
                <div key={proj.id} className="bg-[#111111] border border-[#292929] p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">{proj.subject}</div>
                      <h3 className="text-sm font-bold text-[#FFFFFF]">{proj.title}</h3>
                      <div className="text-xs text-[#A1A1AA] mt-1">Team: {proj.members.join(' · ') || 'Solo'}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-[#FFFFFF]">
                        {done}/{proj.tasks.length}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateStore((s) => ({
                            ...s,
                            groupProjects: s.groupProjects.filter((x) => x.id !== proj.id),
                          }))
                        }
                        className="p-1 text-[#A1A1AA] hover:text-[#FFFFFF]"
                        aria-label="Delete project"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {proj.tasks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          updateStore((s) => ({
                            ...s,
                            groupProjects: s.groupProjects.map((p) =>
                              p.id === proj.id
                                ? {
                                    ...p,
                                    tasks: p.tasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)),
                                  }
                                : p,
                            ),
                          }))
                        }
                        className="w-full text-left flex items-center justify-between gap-3 bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] px-3 py-2 text-xs"
                      >
                        <span className="flex items-center gap-2 text-[#FFFFFF]">
                          <CheckSquare className={`w-3.5 h-3.5 ${t.done ? 'opacity-100' : 'opacity-30'}`} />
                          <span className={t.done ? 'line-through text-[#A1A1AA]' : 'text-[#FFFFFF]'}>{t.text}</span>
                        </span>
                        <span className="text-[10px] font-mono text-[#A1A1AA] shrink-0">{t.assignee}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newTaskDrafts[proj.id] || ''}
                      onChange={(e) => setNewTaskDrafts((p) => ({ ...p, [proj.id]: e.target.value }))}
                      placeholder="Add milestone task..."
                      className="flex-1 bg-[#181818] border border-[#292929] px-3 py-1.5 text-xs text-[#FFFFFF]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const txt = (newTaskDrafts[proj.id] || '').trim();
                        if (!txt) return;
                        updateStore((s) => ({
                          ...s,
                          groupProjects: s.groupProjects.map((p) =>
                            p.id === proj.id
                              ? {
                                  ...p,
                                  tasks: [
                                    ...p.tasks,
                                    {
                                      id: makeV30Id('tsk'),
                                      text: txt,
                                      assignee: proj.members[p.tasks.length % Math.max(1, proj.members.length)] || 'Team',
                                      done: false,
                                    },
                                  ],
                                }
                              : p,
                          ),
                        }));
                        setNewTaskDrafts((p) => ({ ...p, [proj.id]: '' }));
                      }}
                      className="px-3 py-1.5 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
                    >
                      Add
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ══ MODULE 42: COLLABORATIVE DOCUMENT EDITOR ══ */}
      {tab === 'doc' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#FFFFFF]">#42 Collaborative Document Editor</h2>
              <p className="text-xs text-[#A1A1AA]">
                {docWords} words · {store.collabDocBody.length} chars · Auto-saved locally per workspace
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  saveNote({
                    title: store.collabDocTitle || 'Collaborative Classroom Document',
                    subject: 'Classroom Collaboration',
                    folder: 'Classroom Notes',
                    content: store.collabDocBody,
                    tags: ['v30', 'collab-doc'],
                  });
                  notify('Saved collaborative document to Study Notes.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
              >
                <Save className="w-3.5 h-3.5" /> Save to Notes
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadText(
                    `${(store.collabDocTitle || 'document').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`,
                    `# ${store.collabDocTitle}\n\n${store.collabDocBody}`,
                    'text/markdown;charset=utf-8',
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
              >
                <Download className="w-3.5 h-3.5" /> Export .MD
              </button>
            </div>
          </div>

          <input
            type="text"
            value={store.collabDocTitle}
            onChange={(e) => updateStore((s) => ({ ...s, collabDocTitle: e.target.value }))}
            className="w-full bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none px-3 py-2 text-sm font-bold text-[#FFFFFF]"
          />
          <textarea
            value={store.collabDocBody}
            onChange={(e) => updateStore((s) => ({ ...s, collabDocBody: e.target.value }))}
            rows={14}
            className="w-full bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none p-4 text-sm font-mono text-[#FFFFFF] leading-relaxed"
          />
        </div>
      )}

      {/* ══ MODULE 43: LIVE Q&A ══ */}
      {tab === 'qa' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <h2 className="text-base font-bold text-[#FFFFFF]">#43 Live Classroom Q&A Queue</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={qaInput}
              onChange={(e) => setQaInput(e.target.value)}
              placeholder="Post a live lecture question..."
              className="flex-1 bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              onClick={() => {
                if (!qaInput.trim()) return;
                updateStore((s) => ({
                  ...s,
                  liveQa: [
                    {
                      id: makeV30Id('qa'),
                      author: profile?.displayName || 'Participant',
                      question: qaInput.trim(),
                      upvotes: 1,
                      answered: false,
                    },
                    ...s.liveQa,
                  ],
                }));
                setQaInput('');
              }}
              className="px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              Ask Live
            </button>
          </div>

          <div className="space-y-3">
            {store.liveQa.map((q) => (
              <div key={q.id} className="bg-[#181818] border border-[#292929] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">
                      {q.author} · {q.answered ? 'ANSWERED' : 'OPEN'}
                    </div>
                    <p className="text-sm font-semibold text-[#FFFFFF] mt-1">{q.question}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateStore((s) => ({
                        ...s,
                        liveQa: s.liveQa.map((x) => (x.id === q.id ? { ...x, upvotes: x.upvotes + 1 } : x)),
                      }))
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-[#111111] border border-[#292929] hover:border-[#FFFFFF] text-[#FFFFFF]"
                  >
                    <ThumbsUp className="w-3 h-3" /> {q.upvotes}
                  </button>
                </div>
                {q.answerText && (
                  <div className="bg-[#111111] border-l-2 border-[#FFFFFF] p-3 text-xs text-[#D0D0D0]">
                    {q.answerText}
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={answerDrafts[q.id] || ''}
                    onChange={(e) => setAnswerDrafts((p) => ({ ...p, [q.id]: e.target.value }))}
                    placeholder="Write instructor or peer answer..."
                    className="flex-1 bg-[#111111] border border-[#292929] px-3 py-1.5 text-xs text-[#FFFFFF]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const ans = (answerDrafts[q.id] || '').trim();
                      if (!ans) return;
                      updateStore((s) => ({
                        ...s,
                        liveQa: s.liveQa.map((x) => (x.id === q.id ? { ...x, answered: true, answerText: ans } : x)),
                      }));
                      setAnswerDrafts((p) => ({ ...p, [q.id]: '' }));
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
                  >
                    Post Answer
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ══ MODULE 44: AI CLASSROOM ASSISTANT ══ */}
      {tab === 'assistant' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#44 AI Classroom Assistant</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <input
              type="text"
              value={assistGrade}
              onChange={(e) => setAssistGrade(e.target.value)}
              placeholder="Grade / Course"
              className="bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <input
              type="text"
              value={assistReq}
              onChange={(e) => setAssistReq(e.target.value)}
              placeholder="Teaching objective or lesson design request..."
              className="md:col-span-3 bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v30Post<{ classroomHelp: NonNullable<typeof assistOut> }>(
                  '/api/v30/classroom/assistant',
                  { grade: assistGrade, request: assistReq },
                );
                setAssistOut(res.classroomHelp);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Generate Lesson Toolkit
          </button>

          {assistOut && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-[#292929]">
              <div className="bg-[#181818] border border-[#292929] p-4 space-y-2 md:col-span-2">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Opening Lesson Hook</div>
                <p className="text-sm text-[#FFFFFF]">{assistOut.lessonHook}</p>
              </div>
              <div className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Teaching Sequence</div>
                <ol className="list-decimal pl-5 text-xs text-[#D0D0D0] space-y-1.5">
                  {assistOut.teachingPlan.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </div>
              <div className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Differentiation & Exit Tickets</div>
                <ul className="list-disc pl-5 text-xs text-[#D0D0D0] space-y-1">
                  {assistOut.differentiationTips.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
                <div className="pt-2 border-t border-[#292929] space-y-1">
                  {assistOut.exitTicketQuestions.map((q, i) => (
                    <div key={i} className="text-xs text-[#FFFFFF]">
                      Exit Ticket {i + 1}: {q}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 45: PRESENTATION ROOM ══ */}
      {tab === 'presentation' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#45 Monochrome Classroom Presentation Room</h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={presTopic}
              onChange={(e) => setPresTopic(e.target.value)}
              className="flex-1 min-w-[220px] bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <input
              type="number"
              min={3}
              max={12}
              value={presCount}
              onChange={(e) => setPresCount(Number(e.target.value) || 6)}
              className="w-20 bg-[#181818] border border-[#292929] px-3 py-2 text-sm font-mono text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v22Post<{ deck: NonNullable<typeof presDeck> }>('/api/v22/creative/presentation', {
                    topic: presTopic,
                    slideCount: presCount,
                    audience: 'Classroom Seminar',
                  });
                  setPresDeck(res.deck);
                  setSlideIdx(0);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Presentation className="w-3.5 h-3.5" />}
              Build Slide Deck
            </button>
          </div>

          {presDeck && presDeck.slides.length > 0 && (
            <div className="space-y-4">
              <div className="bg-[#000000] border-2 border-[#FFFFFF] p-8 min-h-[280px] flex flex-col justify-between">
                <div className="flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
                  <span>{presDeck.deckTitle.toUpperCase()}</span>
                  <span>
                    SLIDE {slideIdx + 1} / {presDeck.slides.length}
                  </span>
                </div>
                <div className="my-6 space-y-4">
                  <h3 className="text-2xl font-bold text-[#FFFFFF]">{presDeck.slides[slideIdx].title}</h3>
                  {presDeck.slides[slideIdx].keyStat && (
                    <div className="inline-block px-3 py-1 bg-[#FFFFFF] text-[#000000] text-xs font-mono font-bold">
                      {presDeck.slides[slideIdx].keyStat}
                    </div>
                  )}
                  <ul className="list-disc pl-6 space-y-2 text-sm text-[#D0D0D0]">
                    {presDeck.slides[slideIdx].bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
                <div className="flex items-center justify-between pt-4 border-t border-[#292929]">
                  <span className="text-xs text-[#A1A1AA] max-w-xl">
                    Speaker Notes: {presDeck.slides[slideIdx].speakerNotes}
                  </span>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={slideIdx === 0}
                      onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                      className="p-2 border border-[#FFFFFF] text-[#FFFFFF] disabled:opacity-30"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={slideIdx >= presDeck.slides.length - 1}
                      onClick={() => setSlideIdx((i) => Math.min(presDeck.slides.length - 1, i + 1))}
                      className="p-2 border border-[#FFFFFF] text-[#FFFFFF] disabled:opacity-30"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 46: ASSIGNMENT RUBRICS ══ */}
      {tab === 'rubric' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#FFFFFF]">#46 Analytic Assignment Rubric Builder</h2>
            {rubricOut && (
              <button
                type="button"
                onClick={() => {
                  const header = 'Criterion,Points,Exemplary,Proficient,Developing,Needs Support';
                  const rows = rubricOut.criteria.map((c) =>
                    [c.name, c.weightPoints, c.exemplary, c.proficient, c.developing, c.needsSupport]
                      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
                      .join(','),
                  );
                  downloadText('scarvex-rubric.csv', [header, ...rows].join('\n'), 'text/csv;charset=utf-8');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={rubricPrompt}
              onChange={(e) => setRubricPrompt(e.target.value)}
              className="flex-1 min-w-[240px] bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <input
              type="number"
              min={10}
              max={500}
              value={rubricPoints}
              onChange={(e) => setRubricPoints(Number(e.target.value) || 100)}
              className="w-24 bg-[#181818] border border-[#292929] px-3 py-2 text-sm font-mono text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v30Post<{ rubric: NonNullable<typeof rubricOut> }>('/api/v30/classroom/rubric', {
                    assignment: rubricPrompt,
                    totalPoints: rubricPoints,
                  });
                  setRubricOut(res.rubric);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Table className="w-3.5 h-3.5" />}
              Generate Rubric
            </button>
          </div>

          {rubricOut && (
            <div className="overflow-x-auto pt-2">
              <table className="w-full text-left border-collapse border border-[#292929] text-xs">
                <thead>
                  <tr className="bg-[#222222] text-[#FFFFFF] font-mono">
                    <th className="p-3 border border-[#292929]">Criterion</th>
                    <th className="p-3 border border-[#292929]">Pts</th>
                    <th className="p-3 border border-[#292929]">Exemplary</th>
                    <th className="p-3 border border-[#292929]">Proficient</th>
                    <th className="p-3 border border-[#292929]">Developing</th>
                    <th className="p-3 border border-[#292929]">Needs Support</th>
                  </tr>
                </thead>
                <tbody>
                  {rubricOut.criteria.map((c, idx) => (
                    <tr key={idx} className="bg-[#181818] text-[#D0D0D0]">
                      <td className="p-3 border border-[#292929] font-semibold text-[#FFFFFF]">{c.name}</td>
                      <td className="p-3 border border-[#292929] font-mono text-[#FFFFFF]">{c.weightPoints}</td>
                      <td className="p-3 border border-[#292929]">{c.exemplary}</td>
                      <td className="p-3 border border-[#292929]">{c.proficient}</td>
                      <td className="p-3 border border-[#292929]">{c.developing}</td>
                      <td className="p-3 border border-[#292929]">{c.needsSupport}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 47: TEACHER RESOURCE MARKETPLACE ══ */}
      {tab === 'marketplace' && (
        <div className="space-y-5">
          <div className="bg-[#111111] border border-[#292929] p-5 space-y-3">
            <h2 className="text-base font-bold text-[#FFFFFF]">#47 Teacher Resource Marketplace</h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <input
                type="text"
                value={mktTitle}
                onChange={(e) => setMktTitle(e.target.value)}
                placeholder="Resource title..."
                className="md:col-span-2 bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <input
                type="text"
                value={mktSubject}
                onChange={(e) => setMktSubject(e.target.value)}
                placeholder="Subject"
                className="bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <input
                type="text"
                value={mktGrade}
                onChange={(e) => setMktGrade(e.target.value)}
                placeholder="Grade Level"
                className="bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={mktDesc}
                onChange={(e) => setMktDesc(e.target.value)}
                placeholder="Brief pedagogical description..."
                className="flex-1 bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!mktTitle.trim()) return;
                  updateStore((s) => ({
                    ...s,
                    marketplace: [
                      {
                        id: makeV30Id('mkt'),
                        title: mktTitle.trim(),
                        subject: mktSubject.trim() || 'General',
                        grade: mktGrade.trim() || 'All Grades',
                        author: profile?.displayName || 'Faculty Member',
                        downloads: 0,
                        description: mktDesc.trim() || 'Structured classroom curriculum packet.',
                      },
                      ...s.marketplace,
                    ],
                  }));
                  setMktTitle('');
                  setMktDesc('');
                  notify('Published resource to Teacher Marketplace.');
                }}
                className="px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
              >
                Publish
              </button>
            </div>
          </div>

          <div className="bg-[#111111] border border-[#292929] p-5 space-y-4">
            <input
              type="text"
              value={mktSearch}
              onChange={(e) => setMktSearch(e.target.value)}
              placeholder="Filter marketplace by title or subject..."
              className="w-full bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {store.marketplace
                .filter(
                  (r) =>
                    !mktSearch.trim() ||
                    r.title.toLowerCase().includes(mktSearch.toLowerCase()) ||
                    r.subject.toLowerCase().includes(mktSearch.toLowerCase()),
                )
                .map((r) => (
                  <div key={r.id} className="bg-[#181818] border border-[#292929] p-4 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[#A1A1AA]">
                        <span>
                          {r.subject} · {r.grade}
                        </span>
                        <span>{r.downloads} downloads</span>
                      </div>
                      <h3 className="text-sm font-bold text-[#FFFFFF] mt-1">{r.title}</h3>
                      <p className="text-xs text-[#D0D0D0] mt-1">{r.description}</p>
                      <div className="text-[11px] text-[#A1A1AA] mt-2">By {r.author}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        updateStore((s) => ({
                          ...s,
                          marketplace: s.marketplace.map((x) =>
                            x.id === r.id ? { ...x, downloads: x.downloads + 1 } : x,
                          ),
                        }));
                        downloadText(
                          `${r.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`,
                          `${r.title}\nSubject: ${r.subject} (${r.grade})\nAuthor: ${r.author}\n\n${r.description}`,
                        );
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Packet
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* ══ MODULE 48: COLLABORATIVE WHITEBOARD ══ */}
      {tab === 'whiteboard' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#FFFFFF]">#48 Monochrome Interactive Whiteboard</h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setWbTool('pen')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs border ${
                  wbTool === 'pen' ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]' : 'bg-[#181818] text-[#D0D0D0] border-[#292929]'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" /> White Chalk
              </button>
              <button
                type="button"
                onClick={() => setWbTool('eraser')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs border ${
                  wbTool === 'eraser' ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]' : 'bg-[#181818] text-[#D0D0D0] border-[#292929]'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" /> Eraser
              </button>
              <input
                type="range"
                min={1}
                max={16}
                value={wbWidth}
                onChange={(e) => setWbWidth(Number(e.target.value))}
                className="w-24 accent-white"
              />
              <button
                type="button"
                onClick={clearWhiteboard}
                className="px-3 py-1.5 text-xs bg-[#181818] text-[#FFFFFF] border border-[#292929] hover:border-[#FFFFFF]"
              >
                Clear Board
              </button>
              <button
                type="button"
                onClick={() => {
                  const c = wbCanvasRef.current;
                  if (!c) return;
                  const a = document.createElement('a');
                  a.href = c.toDataURL('image/png');
                  a.download = 'scarvex-whiteboard.png';
                  a.click();
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
              >
                <Download className="w-3.5 h-3.5" /> Save PNG
              </button>
            </div>
          </div>

          <canvas
            ref={wbCanvasRef}
            width={920}
            height={420}
            onPointerDown={(e) => {
              const c = wbCanvasRef.current;
              const ctx = c?.getContext('2d');
              if (!c || !ctx) return;
              wbDrawingRef.current = true;
              const pt = getCanvasPoint(e);
              ctx.beginPath();
              ctx.moveTo(pt.x, pt.y);
            }}
            onPointerMove={(e) => {
              if (!wbDrawingRef.current) return;
              const c = wbCanvasRef.current;
              const ctx = c?.getContext('2d');
              if (!c || !ctx) return;
              const pt = getCanvasPoint(e);
              ctx.strokeStyle = wbTool === 'eraser' ? '#000000' : '#FFFFFF';
              ctx.lineWidth = wbTool === 'eraser' ? wbWidth * 3 : wbWidth;
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.lineTo(pt.x, pt.y);
              ctx.stroke();
            }}
            onPointerUp={() => {
              wbDrawingRef.current = false;
            }}
            onPointerLeave={() => {
              wbDrawingRef.current = false;
            }}
            className="w-full bg-[#000000] border border-[#292929] touch-none cursor-crosshair"
          />
        </div>
      )}

      {/* ══ MODULE 49: GROUP STUDY TIMER ══ */}
      {tab === 'timer' && (
        <div className="bg-[#111111] border border-[#292929] p-8 flex flex-col items-center text-center space-y-6">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
              #49 SYNCHRONIZED GROUP STUDY SPRINT
            </div>
            <input
              type="text"
              value={sprintLabel}
              onChange={(e) => setSprintLabel(e.target.value)}
              className="bg-transparent border-b border-[#292929] focus:border-[#FFFFFF] focus:outline-none text-center text-base font-semibold text-[#FFFFFF] px-2 py-1"
            />
          </div>

          <div className="text-6xl md:text-7xl font-mono font-black tracking-wider text-[#FFFFFF] bg-[#000000] border border-[#FFFFFF] px-10 py-6">
            {formatClock(secondsLeft)}
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            {[15, 25, 45, 60].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerMinutes(m);
                  setSecondsLeft(m * 60);
                }}
                className={`px-3 py-1.5 text-xs font-mono border ${
                  timerMinutes === m
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                    : 'bg-[#181818] text-[#D0D0D0] border-[#292929]'
                }`}
              >
                {m}m
              </button>
            ))}
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              <Play className="w-3.5 h-3.5" /> {timerRunning ? 'Pause Sprint' : 'Start Sprint'}
            </button>
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setSecondsLeft(timerMinutes * 60);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>

          <div className="text-xs font-mono text-[#A1A1AA]">
            Completed Group Sprints This Session: <span className="text-[#FFFFFF]">{completedSprints}</span>
          </div>
        </div>
      )}

      {/* ══ MODULE 50: CLASSROOM ANALYTICS ══ */}
      {tab === 'analytics' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-6">
          <h2 className="text-base font-bold text-[#FFFFFF]">#50 Privacy-Respecting Classroom Analytics</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Active Projects', value: String(store.groupProjects.length) },
              { label: 'Task Completion', value: `${taskCompletionPct}%` },
              { label: 'Q&A Resolved', value: `${qaResolvedPct}%` },
              { label: 'Resource Downloads', value: String(totalDownloads) },
            ].map((k) => (
              <div key={k.label} className="bg-[#181818] border border-[#292929] p-4">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">{k.label}</div>
                <div className="text-2xl font-bold font-mono text-[#FFFFFF] mt-1">{k.value}</div>
              </div>
            ))}
          </div>

          <div className="bg-[#181818] border border-[#292929] p-5">
            <div className="text-[11px] font-mono uppercase text-[#A1A1AA] mb-3">
              Monochrome Classroom Engagement Metrics (%)
            </div>
            <svg viewBox="0 0 600 150" className="w-full h-40" role="img" aria-label="Classroom analytics chart">
              <line x1="30" y1="120" x2="570" y2="120" stroke="#303030" />
              {[
                { label: 'Tasks Done', val: taskCompletionPct },
                { label: 'Q&A Solved', val: qaResolvedPct },
                {
                  label: 'Avg Mastery',
                  val: store.masteryList.length
                    ? Math.round(store.masteryList.reduce((s, m) => s + m.masteryPct, 0) / store.masteryList.length)
                    : 0,
                },
                { label: 'Doc Activity', val: Math.min(100, Math.round(docWords / 2)) },
              ].map((bar, i) => {
                const x = 60 + i * 130;
                const h = Math.max(6, (bar.val / 100) * 90);
                const y = 120 - h;
                return (
                  <g key={bar.label}>
                    <rect x={x} y={y} width="64" height={h} fill={i % 2 === 0 ? '#FFFFFF' : '#D0D0D0'} />
                    <text x={x + 32} y={y - 6} textAnchor="middle" fill="#FFFFFF" fontSize="11" fontFamily="monospace">
                      {bar.val}%
                    </text>
                    <text x={x + 32} y="138" textAnchor="middle" fill="#808080" fontSize="10">
                      {bar.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
