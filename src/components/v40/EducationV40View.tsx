import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckSquare,
  Download,
  FileImage,
  FunctionSquare,
  GitBranch,
  GraduationCap,
  HelpCircle,
  LineChart,
  ListTree,
  Loader2,
  Scan,
  Sparkles,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { evaluateSafeMath } from '../../lib/safeMathParser';
import { v40Post } from '../../lib/v40Client';
import { loadV40Store, saveV40Store, type V40StoreState } from '../../lib/v40Store';

type Edu40Tab =
  | 'syllabus'
  | 'qbank'
  | 'textbook'
  | 'diagram'
  | 'formula'
  | 'graph'
  | 'concepts'
  | 'difficulty'
  | 'exam';

function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function EducationV40View() {
  const { activeUid } = useStudy();
  const [tab, setTab] = useState<Edu40Tab>('syllabus');
  const [store, setStore] = useState<V40StoreState>(() => loadV40Store(activeUid));
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setStore(loadV40Store(activeUid));
  }, [activeUid]);

  const updateStore = useCallback(
    (fn: (prev: V40StoreState) => V40StoreState) => {
      setStore((prev) => {
        const next = fn(prev);
        saveV40Store(activeUid, next);
        return next;
      });
    },
    [activeUid],
  );

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrorMsg('');
    try {
      await fn();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Education request failed');
    } finally {
      setBusy(false);
    }
  };

  // #11 Syllabus Mapper & #12 Chapter Navigator
  const [courseName, setCourseName] = useState('AP Physics C — Mechanics & Electricity');
  const [syllabusNotes, setSyllabusNotes] = useState('');
  const [selectedChapterId, setSelectedChapterId] = useState(store.syllabusChapters[0]?.id || '');

  // #13 Question Bank Builder
  const [qbTopic, setQbTopic] = useState('Electromagnetic Induction & Lenz Law');
  const [qbCount, setQbCount] = useState(6);
  const [qbOut, setQbOut] = useState<{
    bankTitle: string;
    questions: Array<{
      id: string;
      type: string;
      bloom: string;
      difficulty: string;
      prompt: string;
      options?: string[];
      answer: string;
      explanation: string;
    }>;
  } | null>(null);

  // #14 Interactive Textbook Reader
  const [tbExcerpt, setTbExcerpt] = useState(
    'In a damped harmonic oscillator, the restoring force F = -kx acts alongside a velocity-dependent damping force F_d = -bv. Solving m·x\'\' + b·x\' + k·x = 0 yields underdamped, critically damped, or overdamped regimes depending on whether b^2 - 4mk is negative, zero, or positive.',
  );
  const [tbQuestion, setTbQuestion] = useState('What does critical damping mean physically for a robot suspension?');
  const [tbOut, setTbOut] = useState<{
    explanation: string;
    workedExample: string;
    marginTerms: Array<{ term: string; gloss: string }>;
    quickCheckQuestion: string;
    quickCheckAnswer: string;
  } | null>(null);
  const [tbReveal, setTbReveal] = useState(false);

  // #15 Diagram Explainer
  const [diagImg, setDiagImg] = useState('');
  const [diagMime, setDiagMime] = useState('image/png');
  const [diagText, setDiagText] = useState('Carnot heat engine P-V indicator diagram with isothermal and adiabatic strokes');
  const [diagOut, setDiagOut] = useState<{
    diagramTitle: string;
    overview: string;
    labeledParts: Array<{ part: string; function: string }>;
    processFlow: string[];
    examTip: string;
  } | null>(null);

  // #16 Formula Recognition
  const [formImg, setFormImg] = useState('');
  const [formMime, setFormMime] = useState('image/png');
  const [formRaw, setFormRaw] = useState('F = G * (m1 * m2) / r^2');
  const [formOut, setFormOut] = useState<{
    formulaName: string;
    plainNotation: string;
    latex: string;
    domain: string;
    variables: Array<{ symbol: string; meaning: string; siUnit: string }>;
    rearrangements: string[];
    workedNumericalExample: string;
  } | null>(null);

  const readImageFile = (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoad: (dataUrl: string, mime: string) => void,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorMsg('Only JPEG, PNG, or WebP images are supported.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setErrorMsg('Image exceeds 6 MB maximum size.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoad(reader.result, file.type);
        setErrorMsg('');
      }
    };
    reader.readAsDataURL(file);
  };

  // #17 Mathematics Graph Studio (Zero-Eval Multi-Function Canvas + Calculus Metrics)
  const [fn1, setFn1] = useState('sin(x) * 2');
  const [fn2, setFn2] = useState('0.25 * x^2 - 2');
  const [xRange, setXRange] = useState(8);
  const [probeX, setProbeX] = useState(1.0);
  const [graphErr, setGraphErr] = useState('');
  const [calcMetrics, setCalcMetrics] = useState<{ y: number; dy: number; integral0ToX: number } | null>(null);
  const graphCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (tab !== 'graph') return;
    const canvas = graphCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    const toPx = (x: number) => ((x + xRange) / (2 * xRange)) * w;
    const toPy = (y: number) => h / 2 - (y / xRange) * (h / 2);

    // Monochrome coordinate grid
    ctx.strokeStyle = '#1C1C1C';
    ctx.lineWidth = 1;
    for (let g = -xRange; g <= xRange; g++) {
      ctx.beginPath();
      ctx.moveTo(toPx(g), 0);
      ctx.lineTo(toPx(g), h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, toPy(g));
      ctx.lineTo(w, toPy(g));
      ctx.stroke();
    }
    ctx.strokeStyle = '#808080';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();

    let errText = '';
    const plotExpr = (expr: string, stroke: string, dashed: boolean) => {
      if (!expr.trim()) return;
      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = dashed ? 1.8 : 2.4;
      if (dashed) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      let started = false;
      for (let px = 0; px <= w; px += 2) {
        const x = (px / w) * (2 * xRange) - xRange;
        try {
          const y = evaluateSafeMath(expr, x);
          if (!Number.isFinite(y) || Math.abs(y) > xRange * 4) {
            started = false;
            continue;
          }
          const py = toPy(y);
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        } catch (err) {
          errText = err instanceof Error ? err.message : 'Invalid math syntax';
          break;
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    plotExpr(fn1, '#FFFFFF', false);
    plotExpr(fn2, '#808080', true);

    try {
      const y = evaluateSafeMath(fn1, probeX);
      const eps = 1e-4;
      const dy = (evaluateSafeMath(fn1, probeX + eps) - evaluateSafeMath(fn1, probeX - eps)) / (2 * eps);
      // Simpson numerical integral from 0 to probeX
      const steps = 60;
      const dx = probeX / steps;
      let area = 0;
      for (let i = 0; i <= steps; i++) {
        const xi = i * dx;
        const coeff = i === 0 || i === steps ? 1 : i % 2 === 1 ? 4 : 2;
        const yi = evaluateSafeMath(fn1, xi);
        if (Number.isFinite(yi)) area += coeff * yi;
      }
      const integral0ToX = (dx / 3) * area;
      setCalcMetrics({ y, dy, integral0ToX });

      // Draw tangent marker at probeX
      if (Number.isFinite(y)) {
        const cx = toPx(probeX);
        const cy = toPy(y);
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(cx, cy, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    } catch {
      setCalcMetrics(null);
    }
    setGraphErr(errText);
  }, [tab, fn1, fn2, xRange, probeX]);

  // #18 Concept Relationship Explorer
  const [conceptRoot, setConceptRoot] = useState('Thermodynamics');
  const [conceptGraph, setConceptGraph] = useState<{
    root: string;
    nodes: Array<{ id: string; label: string; role: string; summary: string }>;
    edges: Array<{ from: string; to: string; label: string }>;
  } | null>(null);
  const [activeNodeId, setActiveNodeId] = useState('');

  // #19 Learning Difficulty Analyzer
  const [diffText, setDiffText] = useState('');
  const [diffOut, setDiffOut] = useState<{
    difficultyScore100: number;
    gradeBand: string;
    cognitiveLoad: string;
    bottleneckTerms: string[];
    prerequisitesNeeded: string[];
    scaffoldingSteps: string[];
  } | null>(null);

  // #20 Exam Preparation Coach
  const [examName, setExamName] = useState('JEE / AP STEM Finals');
  const [examDays, setExamDays] = useState(21);
  const [examWeak, setExamWeak] = useState('Gauss Law, Integration by Parts, Chemical Kinetics');
  const [examOut, setExamOut] = useState<{
    readinessStrategy: string;
    highYieldTopics: string[];
    countdownSchedule: Array<{ window: string; focus: string; mockTarget: string }>;
    examDayTactics: string[];
  } | null>(null);

  const TABS: Array<{ id: Edu40Tab; label: string; badge: string; icon: React.ReactNode }> = [
    { id: 'syllabus', label: 'Syllabus & Chapters', badge: '11-12', icon: <ListTree className="w-3.5 h-3.5" /> },
    { id: 'qbank', label: 'Question Bank', badge: '13', icon: <HelpCircle className="w-3.5 h-3.5" /> },
    { id: 'textbook', label: 'Textbook Reader', badge: '14', icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'diagram', label: 'Diagram Explainer', badge: '15', icon: <FileImage className="w-3.5 h-3.5" /> },
    { id: 'formula', label: 'Formula Scan', badge: '16', icon: <Scan className="w-3.5 h-3.5" /> },
    { id: 'graph', label: 'Math Graph Studio', badge: '17', icon: <LineChart className="w-3.5 h-3.5" /> },
    { id: 'concepts', label: 'Concept Graph', badge: '18', icon: <GitBranch className="w-3.5 h-3.5" /> },
    { id: 'difficulty', label: 'Difficulty Analyzer', badge: '19', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'exam', label: 'Exam Coach', badge: '20', icon: <GraduationCap className="w-3.5 h-3.5" /> },
  ];

  const completedCh = store.syllabusChapters.filter((c) => c.completed).length;

  return (
    <div className="space-y-6">
      <div className="bg-[#111111] border border-[#292929] p-6">
        <p className="text-[11px] uppercase tracking-[0.2em] text-[#A1A1AA]">
          SCARVEX EDU AI · CURRICULUM ENGINE
        </p>
        <h1 className="text-2xl font-bold text-[#FFFFFF] mt-1 tracking-tight">
          Education & Curriculum Engine
        </h1>
        <p className="text-sm text-[#D0D0D0] mt-1 max-w-3xl">
          Syllabus mapping, interactive chapter navigation, Bloom-tagged question banks, margin-assisted textbook reading, multimodal diagram & formula vision analysis, calculus graphing, concept maps, difficulty diagnostics, and exam countdown coaching.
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
                <span className={`text-[10px] font-mono px-1 ${active ? 'bg-[#000000] text-[#FFFFFF]' : 'bg-[#222222] text-[#A1A1AA]'}`}>
                  {t.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && <div className="bg-[#181818] border border-[#FFFFFF] px-4 py-3 text-xs text-[#FFFFFF]">{errorMsg}</div>}

      {/* ══ #11 SYLLABUS MAPPER & #12 CHAPTER NAVIGATOR ══ */}
      {tab === 'syllabus' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-[#111111] border border-[#292929] p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#FFFFFF]">#11 AI Syllabus Mapper</h2>
            <input
              type="text"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="Course or board syllabus name"
              className="w-full bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <textarea
              value={syllabusNotes}
              onChange={(e) => setSyllabusNotes(e.target.value)}
              rows={4}
              placeholder="Optional: paste official syllabus topics..."
              className="w-full bg-[#181818] border border-[#292929] p-3 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v40Post<{
                    syllabus: {
                      courseTitle: string;
                      chapters: V40StoreState['syllabusChapters'];
                    };
                  }>('/api/v40/edu/syllabus-map', { course: courseName, syllabusText: syllabusNotes });
                  updateStore((s) => ({
                    ...s,
                    syllabusTitle: res.syllabus.courseTitle,
                    syllabusChapters: res.syllabus.chapters.map((c) => ({ ...c, completed: false })),
                  }));
                  setSelectedChapterId(res.syllabus.chapters[0]?.id || '');
                })
              }
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Map Course Syllabus
            </button>
          </div>

          <div className="lg:col-span-2 bg-[#111111] border border-[#292929] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">#12 Chapter Navigator</div>
                <h3 className="text-base font-bold text-[#FFFFFF]">{store.syllabusTitle}</h3>
              </div>
              <span className="text-xs font-mono text-[#FFFFFF]">
                {completedCh}/{store.syllabusChapters.length} Completed
              </span>
            </div>

            <div className="space-y-3">
              {store.syllabusChapters.map((ch) => {
                const isSel = selectedChapterId === ch.id;
                return (
                  <div
                    key={ch.id}
                    className={`border p-4 space-y-2 ${isSel ? 'bg-[#222222] border-[#FFFFFF]' : 'bg-[#181818] border-[#292929]'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedChapterId(ch.id)}
                        className="text-left text-sm font-semibold text-[#FFFFFF]"
                      >
                        Ch {ch.number}. {ch.title}
                      </button>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-[11px] font-mono text-[#A1A1AA]">
                          {ch.weightPct}% · {ch.hours}h
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateStore((s) => ({
                              ...s,
                              syllabusChapters: s.syllabusChapters.map((x) =>
                                x.id === ch.id ? { ...x, completed: !x.completed } : x,
                              ),
                            }))
                          }
                          className="inline-flex items-center gap-1 text-xs text-[#FFFFFF]"
                        >
                          <CheckSquare className={`w-4 h-4 ${ch.completed ? 'opacity-100' : 'opacity-30'}`} />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[#D0D0D0]">{ch.keyOutcome}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {ch.subtopics.map((st, idx) => (
                        <span key={idx} className="text-[11px] px-2 py-0.5 bg-[#111111] border border-[#292929] text-[#D0D0D0]">
                          {st}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ══ #13 QUESTION BANK BUILDER ══ */}
      {tab === 'qbank' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#FFFFFF]">#13 Question Bank Builder</h2>
            {qbOut && (
              <button
                type="button"
                onClick={() => {
                  const header = 'ID,Type,Bloom,Difficulty,Prompt,Answer,Explanation';
                  const rows = qbOut.questions.map((q) =>
                    [q.id, q.type, q.bloom, q.difficulty, q.prompt, q.answer, q.explanation]
                      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
                      .join(','),
                  );
                  downloadText('scarvex-question-bank.csv', [header, ...rows].join('\n'), 'text/csv;charset=utf-8');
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
              value={qbTopic}
              onChange={(e) => setQbTopic(e.target.value)}
              className="flex-1 min-w-[220px] bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <input
              type="number"
              min={3}
              max={20}
              value={qbCount}
              onChange={(e) => setQbCount(Number(e.target.value) || 6)}
              className="w-20 bg-[#181818] border border-[#292929] px-3 py-2 text-sm font-mono text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v40Post<{ bank: NonNullable<typeof qbOut> }>('/api/v40/edu/question-bank', {
                    topic: qbTopic,
                    count: qbCount,
                  });
                  setQbOut(res.bank);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Build Question Bank
            </button>
          </div>
          {qbOut && (
            <div className="space-y-3 pt-3 border-t border-[#292929]">
              {qbOut.questions.map((q) => (
                <div key={q.id} className="bg-[#181818] border border-[#292929] p-4 space-y-2 text-xs">
                  <div className="flex justify-between font-mono text-[#A1A1AA]">
                    <span>
                      {q.id} · {q.type} · Bloom: {q.bloom}
                    </span>
                    <span className="text-[#FFFFFF]">{q.difficulty}</span>
                  </div>
                  <p className="text-sm font-semibold text-[#FFFFFF]">{q.prompt}</p>
                  {q.options && q.options.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[#D0D0D0]">
                      {q.options.map((o, idx) => (
                        <div key={idx} className="bg-[#111111] border border-[#292929] px-2.5 py-1.5">
                          {o}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="text-[#FFFFFF] pt-1 border-t border-[#292929]">Answer: {q.answer}</div>
                  <div className="text-[#A1A1AA]">{q.explanation}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══ #14 INTERACTIVE TEXTBOOK READER ══ */}
      {tab === 'textbook' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#111111] border border-[#292929] p-5 space-y-3">
            <h2 className="text-base font-bold text-[#FFFFFF]">#14 Interactive Textbook Reader</h2>
            <textarea
              value={tbExcerpt}
              onChange={(e) => setTbExcerpt(e.target.value)}
              rows={8}
              className="w-full bg-[#181818] border border-[#292929] p-3 text-sm text-[#FFFFFF] leading-relaxed"
            />
            <input
              type="text"
              value={tbQuestion}
              onChange={(e) => setTbQuestion(e.target.value)}
              placeholder="Ask a margin question about this section..."
              className="w-full bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v40Post<{ guide: NonNullable<typeof tbOut> }>('/api/v40/edu/textbook-assist', {
                    excerpt: tbExcerpt,
                    question: tbQuestion,
                  });
                  setTbOut(res.guide);
                  setTbReveal(false);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
              Explain Highlighted Section
            </button>
          </div>
          <div className="bg-[#111111] border border-[#292929] p-5 space-y-4">
            <div className="text-[11px] font-mono uppercase text-[#A1A1AA]">Margin AI Companion</div>
            {!tbOut ? (
              <p className="text-xs text-[#A1A1AA]">Paste a textbook passage and click Explain Highlighted Section to inspect margin glossary terms and worked examples.</p>
            ) : (
              <>
                <p className="text-sm text-[#FFFFFF] leading-relaxed">{tbOut.explanation}</p>
                <div className="bg-[#181818] border-l-2 border-[#FFFFFF] p-3 text-xs text-[#D0D0D0]">
                  <span className="font-mono uppercase text-[10px] text-[#A1A1AA] block mb-1">Worked Example</span>
                  {tbOut.workedExample}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {tbOut.marginTerms.map((m, i) => (
                    <div key={i} className="bg-[#181818] border border-[#292929] p-2.5 text-xs">
                      <div className="font-bold text-[#FFFFFF]">{m.term}</div>
                      <div className="text-[#A1A1AA] mt-0.5">{m.gloss}</div>
                    </div>
                  ))}
                </div>
                <div className="bg-[#181818] border border-[#292929] p-3 text-xs space-y-1.5">
                  <div className="font-semibold text-[#FFFFFF]">Quick Check: {tbOut.quickCheckQuestion}</div>
                  {tbReveal ? (
                    <div className="text-[#D0D0D0]">{tbOut.quickCheckAnswer}</div>
                  ) : (
                    <button type="button" onClick={() => setTbReveal(true)} className="underline text-[#FFFFFF]">
                      Reveal Answer
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ══ #15 DIAGRAM EXPLAINER ══ */}
      {tab === 'diagram' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#15 Multimodal Diagram Explainer</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="block bg-[#181818] border border-dashed border-[#808080] hover:border-[#FFFFFF] p-5 text-center cursor-pointer">
                <FileImage className="w-5 h-5 text-[#FFFFFF] mx-auto mb-1" />
                <span className="text-xs text-[#D0D0D0]">Optional: Upload Diagram Photo (JPEG/PNG/WebP &le; 6MB)</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => readImageFile(e, (url, mime) => { setDiagImg(url); setDiagMime(mime); })}
                  className="hidden"
                />
              </label>
              {diagImg && <img src={diagImg} alt="Diagram preview" className="w-full max-h-48 object-contain bg-[#000000] border border-[#292929] grayscale" />}
              <input
                type="text"
                value={diagText}
                onChange={(e) => setDiagText(e.target.value)}
                placeholder="Or describe the diagram to break down..."
                className="w-full bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const res = await v40Post<{ explanation: NonNullable<typeof diagOut> }>('/api/v40/edu/diagram-explain', {
                      imageBase64: diagImg,
                      mimeType: diagMime,
                      description: diagText,
                    });
                    setDiagOut(res.explanation);
                  })
                }
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Explain Diagram
              </button>
            </div>
            <div className="bg-[#181818] border border-[#292929] p-4 space-y-3 text-xs">
              {!diagOut ? (
                <p className="text-[#A1A1AA]">Upload a diagram or submit a description to get labeled parts, process steps, and exam tips.</p>
              ) : (
                <>
                  <div className="text-sm font-bold text-[#FFFFFF]">{diagOut.diagramTitle}</div>
                  <p className="text-[#D0D0D0]">{diagOut.overview}</p>
                  <div className="space-y-1.5">
                    {diagOut.labeledParts.map((p, i) => (
                      <div key={i} className="bg-[#111111] border border-[#292929] p-2">
                        <span className="font-bold text-[#FFFFFF]">{p.part}:</span>{' '}
                        <span className="text-[#D0D0D0]">{p.function}</span>
                      </div>
                    ))}
                  </div>
                  <div className="border-l-2 border-[#FFFFFF] pl-3 text-[#FFFFFF]">Exam Tip: {diagOut.examTip}</div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══ #16 FORMULA RECOGNITION ══ */}
      {tab === 'formula' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#16 Formula Recognition & Dimensional Solver</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="block bg-[#181818] border border-dashed border-[#808080] hover:border-[#FFFFFF] p-5 text-center cursor-pointer">
                <Scan className="w-5 h-5 text-[#FFFFFF] mx-auto mb-1" />
                <span className="text-xs text-[#D0D0D0]">Optional: Scan Handwritten/Printed Formula Photo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => readImageFile(e, (url, mime) => { setFormImg(url); setFormMime(mime); })}
                  className="hidden"
                />
              </label>
              {formImg && <img src={formImg} alt="Formula preview" className="w-full max-h-40 object-contain bg-[#000000] border border-[#292929] grayscale" />}
              <input
                type="text"
                value={formRaw}
                onChange={(e) => setFormRaw(e.target.value)}
                placeholder="Or enter raw formula (e.g. E = m*c^2)"
                className="w-full bg-[#181818] border border-[#292929] px-3 py-2 text-sm font-mono text-[#FFFFFF]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const res = await v40Post<{ formula: NonNullable<typeof formOut> }>('/api/v40/edu/formula-recognize', {
                      imageBase64: formImg,
                      mimeType: formMime,
                      rawFormula: formRaw,
                    });
                    setFormOut(res.formula);
                  })
                }
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FunctionSquare className="w-3.5 h-3.5" />}
                Recognize & Solve Formula
              </button>
            </div>

            <div className="bg-[#181818] border border-[#292929] p-4 space-y-3 text-xs">
              {!formOut ? (
                <p className="text-[#A1A1AA]">Scan an equation or type a formula to extract LaTeX, variable SI units, algebraic rearrangements, and a worked numerical example.</p>
              ) : (
                <>
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-bold text-[#FFFFFF]">{formOut.formulaName}</span>
                    <span className="font-mono text-[#A1A1AA]">{formOut.domain}</span>
                  </div>
                  <div className="bg-[#111111] border border-[#FFFFFF] p-3 font-mono text-[#FFFFFF]">{formOut.latex || formOut.plainNotation}</div>
                  <div className="space-y-1">
                    {formOut.variables.map((v, i) => (
                      <div key={i} className="flex justify-between border-b border-[#292929] py-1">
                        <span className="font-mono font-bold text-[#FFFFFF]">{v.symbol}</span>
                        <span className="text-[#D0D0D0]">{v.meaning}</span>
                        <span className="font-mono text-[#A1A1AA]">{v.siUnit}</span>
                      </div>
                    ))}
                  </div>
                  <div className="text-[#D0D0D0] whitespace-pre-wrap">{formOut.workedNumericalExample}</div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══ #17 MATHEMATICS GRAPH STUDIO (ZERO-EVAL) ══ */}
      {tab === 'graph' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#17 Mathematics Graph Studio (Zero-Eval Calculus Plotter)</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="text-xs text-[#D0D0D0] space-y-1">
              <span className="font-mono text-[#FFFFFF]">f(x) [Solid White]</span>
              <input
                type="text"
                value={fn1}
                onChange={(e) => setFn1(e.target.value)}
                className="w-full bg-[#181818] border border-[#292929] px-3 py-1.5 font-mono text-[#FFFFFF]"
              />
            </label>
            <label className="text-xs text-[#D0D0D0] space-y-1">
              <span className="font-mono text-[#A1A1AA]">g(x) [Dashed Grey]</span>
              <input
                type="text"
                value={fn2}
                onChange={(e) => setFn2(e.target.value)}
                className="w-full bg-[#181818] border border-[#292929] px-3 py-1.5 font-mono text-[#FFFFFF]"
              />
            </label>
            <label className="text-xs text-[#D0D0D0] space-y-1">
              <span className="font-mono">Range: ±{xRange}</span>
              <input type="range" min={3} max={20} value={xRange} onChange={(e) => setXRange(Number(e.target.value))} className="w-full accent-white" />
            </label>
            <label className="text-xs text-[#D0D0D0] space-y-1">
              <span className="font-mono">Probe x = {probeX.toFixed(2)}</span>
              <input
                type="range"
                min={-xRange}
                max={xRange}
                step={0.1}
                value={probeX}
                onChange={(e) => setProbeX(Number(e.target.value))}
                className="w-full accent-white"
              />
            </label>
          </div>
          {graphErr && <div className="text-xs font-mono text-[#FFFFFF] bg-[#181818] border border-[#FFFFFF] px-3 py-2">{graphErr}</div>}
          <canvas ref={graphCanvasRef} width={760} height={340} className="w-full max-w-4xl bg-[#000000] border border-[#292929]" />
          {calcMetrics && (
            <div className="grid grid-cols-3 gap-3 max-w-2xl text-xs font-mono">
              <div className="bg-[#181818] border border-[#292929] p-3">
                <div className="text-[#A1A1AA]">f({probeX.toFixed(2)})</div>
                <div className="text-[#FFFFFF] text-base font-bold">{calcMetrics.y.toFixed(4)}</div>
              </div>
              <div className="bg-[#181818] border border-[#292929] p-3">
                <div className="text-[#A1A1AA]">f&apos;({probeX.toFixed(2)}) Slope</div>
                <div className="text-[#FFFFFF] text-base font-bold">{calcMetrics.dy.toFixed(4)}</div>
              </div>
              <div className="bg-[#181818] border border-[#292929] p-3">
                <div className="text-[#A1A1AA]">&int;0→x f(t)dt</div>
                <div className="text-[#FFFFFF] text-base font-bold">{calcMetrics.integral0ToX.toFixed(4)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ #18 CONCEPT RELATIONSHIP EXPLORER ══ */}
      {tab === 'concepts' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#18 Concept Relationship Explorer</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={conceptRoot}
              onChange={(e) => setConceptRoot(e.target.value)}
              className="flex-1 bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v40Post<{ graph: NonNullable<typeof conceptGraph> }>('/api/v40/edu/concept-graph', {
                    concept: conceptRoot,
                  });
                  setConceptGraph(res.graph);
                  setActiveNodeId(res.graph.nodes[0]?.id || '');
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitBranch className="w-3.5 h-3.5" />}
              Map Relationships
            </button>
          </div>
          {conceptGraph && conceptGraph.nodes.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2">
              <div className="lg:col-span-2 bg-[#000000] border border-[#292929] p-3">
                <svg viewBox="0 0 600 320" className="w-full h-72" role="img" aria-label="Concept relationship graph">
                  {(() => {
                    const positions: Record<string, { x: number; y: number }> = {};
                    conceptGraph.nodes.forEach((n, idx) => {
                      if (idx === 0) {
                        positions[n.id] = { x: 300, y: 160 };
                      } else {
                        const angle = ((idx - 1) / Math.max(1, conceptGraph.nodes.length - 1)) * Math.PI * 2;
                        positions[n.id] = { x: 300 + Math.cos(angle) * 195, y: 160 + Math.sin(angle) * 112 };
                      }
                    });
                    return (
                      <>
                        {conceptGraph.edges.map((e, i) => {
                          const a = positions[e.from];
                          const b = positions[e.to];
                          if (!a || !b) return null;
                          return (
                            <g key={i}>
                              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#808080" strokeWidth="1.2" />
                              <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 4} textAnchor="middle" fill="#808080" fontSize="9">
                                {e.label.slice(0, 14)}
                              </text>
                            </g>
                          );
                        })}
                        {conceptGraph.nodes.map((n) => {
                          const p = positions[n.id];
                          const isSel = activeNodeId === n.id;
                          return (
                            <g key={n.id} onClick={() => setActiveNodeId(n.id)} className="cursor-pointer">
                              <rect
                                x={p.x - 54}
                                y={p.y - 16}
                                width="108"
                                height="32"
                                fill={isSel ? '#FFFFFF' : '#141414'}
                                stroke="#FFFFFF"
                                strokeWidth={isSel ? '2' : '1'}
                              />
                              <text
                                x={p.x}
                                y={p.y + 4}
                                textAnchor="middle"
                                fill={isSel ? '#000000' : '#FFFFFF'}
                                fontSize="10"
                                fontFamily="monospace"
                              >
                                {n.label.slice(0, 15)}
                              </text>
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
              </div>
              <div className="bg-[#181818] border border-[#292929] p-4 space-y-2 text-xs">
                {(() => {
                  const node = conceptGraph.nodes.find((n) => n.id === activeNodeId) || conceptGraph.nodes[0];
                  return (
                    <>
                      <div className="font-mono uppercase text-[10px] text-[#A1A1AA]">{node.role}</div>
                      <div className="text-sm font-bold text-[#FFFFFF]">{node.label}</div>
                      <p className="text-[#D0D0D0] leading-relaxed">{node.summary}</p>
                    </>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ #19 LEARNING DIFFICULTY ANALYZER ══ */}
      {tab === 'difficulty' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#19 Learning Difficulty Analyzer</h2>
          <textarea
            value={diffText}
            onChange={(e) => setDiffText(e.target.value)}
            rows={5}
            placeholder="Paste a chapter excerpt, proof, or exam question to score cognitive load and prerequisites..."
            className="w-full bg-[#181818] border border-[#292929] p-3 text-sm text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v40Post<{ difficulty: NonNullable<typeof diffOut> }>('/api/v40/edu/difficulty-analyze', {
                  material: diffText,
                });
                setDiffOut(res.difficulty);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
            Analyze Difficulty
          </button>
          {diffOut && (
            <div className="space-y-4 pt-4 border-t border-[#292929]">
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="bg-[#181818] border border-[#292929] p-3">
                  <div className="text-[10px] font-mono text-[#A1A1AA]">DIFFICULTY</div>
                  <div className="text-xl font-bold font-mono text-[#FFFFFF]">{diffOut.difficultyScore100}/100</div>
                </div>
                <div className="bg-[#181818] border border-[#292929] p-3">
                  <div className="text-[10px] font-mono text-[#A1A1AA]">LEVEL</div>
                  <div className="text-sm font-bold text-[#FFFFFF] mt-1">{diffOut.gradeBand}</div>
                </div>
                <div className="bg-[#181818] border border-[#292929] p-3">
                  <div className="text-[10px] font-mono text-[#A1A1AA]">LOAD</div>
                  <div className="text-sm font-bold text-[#FFFFFF] mt-1">{diffOut.cognitiveLoad}</div>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-[#181818] border border-[#292929] p-4">
                  <div className="font-mono uppercase text-[10px] text-[#A1A1AA] mb-1">Prerequisites Required</div>
                  <ul className="list-disc pl-5 text-[#D0D0D0] space-y-1">
                    {diffOut.prerequisitesNeeded.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
                <div className="bg-[#181818] border border-[#292929] p-4">
                  <div className="font-mono uppercase text-[10px] text-[#A1A1AA] mb-1">Scaffolding Sequence</div>
                  <ol className="list-decimal pl-5 text-[#D0D0D0] space-y-1">
                    {diffOut.scaffoldingSteps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ #20 EXAM PREPARATION COACH ══ */}
      {tab === 'exam' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#20 Exam Preparation Coach</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <input
              type="text"
              value={examName}
              onChange={(e) => setExamName(e.target.value)}
              className="bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <input
              type="number"
              min={1}
              max={365}
              value={examDays}
              onChange={(e) => setExamDays(Number(e.target.value) || 14)}
              className="bg-[#181818] border border-[#292929] px-3 py-2 text-sm font-mono text-[#FFFFFF]"
            />
            <input
              type="text"
              value={examWeak}
              onChange={(e) => setExamWeak(e.target.value)}
              placeholder="Weak areas..."
              className="md:col-span-2 bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v40Post<{ coach: NonNullable<typeof examOut> }>('/api/v40/edu/exam-coach', {
                  examName,
                  daysLeft: examDays,
                  weakAreas: examWeak,
                });
                setExamOut(res.coach);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GraduationCap className="w-3.5 h-3.5" />}
            Generate {examDays}-Day Exam Plan
          </button>

          {examOut && (
            <div className="space-y-4 pt-4 border-t border-[#292929]">
              <p className="text-sm text-[#FFFFFF] bg-[#181818] border-l-2 border-[#FFFFFF] p-4">{examOut.readinessStrategy}</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {examOut.countdownSchedule.map((c, i) => (
                  <div key={i} className="bg-[#181818] border border-[#292929] p-4 space-y-1 text-xs">
                    <div className="font-mono font-bold text-[#FFFFFF]">{c.window}</div>
                    <div className="text-[#D0D0D0]">{c.focus}</div>
                    <div className="text-[#A1A1AA] pt-1 border-t border-[#292929]">Mock Target: {c.mockTarget}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
