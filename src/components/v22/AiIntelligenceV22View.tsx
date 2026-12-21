import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BookA,
  BookOpenCheck,
  Brain,
  Calculator,
  Camera,
  Check,
  CheckCircle2,
  Compass,
  Cpu,
  FileSpreadsheet,
  GitBranch,
  GraduationCap,
  Loader2,
  Microscope,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v22Get, v22Post, type V22ApiMeta, type V22CapabilitiesResponse } from '../../lib/v22Client';
import {
  loadV22Store,
  makeV22Id,
  saveV22Store,
  type LearningMemoryItem,
  type V22WorkspaceState,
} from '../../lib/v22Store';
import type { NavSection } from '../../types/study';

type AiTab =
  | 'orchestrator'
  | 'memory'
  | 'research'
  | 'workflow'
  | 'coach'
  | 'doubt_camera'
  | 'formulas'
  | 'simulator'
  | 'exam'
  | 'mistakes'
  | 'revision'
  | 'pathways'
  | 'dictionary'
  | 'focus';

interface FormulaEntry {
  id: string;
  subject: 'Physics' | 'Mathematics' | 'Chemistry' | 'Computer Science';
  name: string;
  expression: string;
  description: string;
  inputs: Array<{ key: string; label: string; unit: string; defaultVal: number }>;
  compute: (vals: Record<string, number>) => { label: string; value: string };
}

const FORMULA_LIBRARY: FormulaEntry[] = [
  {
    id: 'kinematics_disp',
    subject: 'Physics',
    name: 'Uniform Acceleration Displacement',
    expression: 's = u·t + ½·a·t²',
    description: 'Calculates displacement under constant linear acceleration.',
    inputs: [
      { key: 'u', label: 'Initial Velocity (u)', unit: 'm/s', defaultVal: 10 },
      { key: 'a', label: 'Acceleration (a)', unit: 'm/s²', defaultVal: 9.8 },
      { key: 't', label: 'Time (t)', unit: 's', defaultVal: 3 },
    ],
    compute: (v) => ({
      label: 'Displacement (s)',
      value: `${(v.u * v.t + 0.5 * v.a * v.t * v.t).toFixed(2)} m`,
    }),
  },
  {
    id: 'kinetic_energy',
    subject: 'Physics',
    name: 'Translational Kinetic Energy',
    expression: 'KE = ½·m·v²',
    description: 'Energy possessed by a mass m moving at speed v.',
    inputs: [
      { key: 'm', label: 'Mass (m)', unit: 'kg', defaultVal: 5 },
      { key: 'v', label: 'Velocity (v)', unit: 'm/s', defaultVal: 12 },
    ],
    compute: (v) => ({
      label: 'Kinetic Energy (KE)',
      value: `${(0.5 * v.m * v.v * v.v).toFixed(2)} J`,
    }),
  },
  {
    id: 'ohms_power',
    subject: 'Physics',
    name: "Ohm's Law & Electrical Power",
    expression: 'I = V / R,  P = V·I',
    description: 'Computes circuit current and power dissipation across a resistor.',
    inputs: [
      { key: 'V', label: 'Voltage (V)', unit: 'V', defaultVal: 12 },
      { key: 'R', label: 'Resistance (R)', unit: 'Ω', defaultVal: 4 },
    ],
    compute: (v) => {
      const r = Math.max(0.001, v.R);
      const current = v.V / r;
      return {
        label: 'Current & Power',
        value: `I = ${current.toFixed(2)} A  |  P = ${(v.V * current).toFixed(2)} W`,
      };
    },
  },
  {
    id: 'quadratic',
    subject: 'Mathematics',
    name: 'Quadratic Equation Roots',
    expression: 'x = (-b ± √(b² - 4ac)) / 2a',
    description: 'Real or complex roots of ax² + bx + c = 0.',
    inputs: [
      { key: 'a', label: 'Coefficient a', unit: '', defaultVal: 1 },
      { key: 'b', label: 'Coefficient b', unit: '', defaultVal: -5 },
      { key: 'c', label: 'Coefficient c', unit: '', defaultVal: 6 },
    ],
    compute: (v) => {
      const a = v.a === 0 ? 1 : v.a;
      const disc = v.b * v.b - 4 * a * v.c;
      if (disc >= 0) {
        const r1 = (-v.b + Math.sqrt(disc)) / (2 * a);
        const r2 = (-v.b - Math.sqrt(disc)) / (2 * a);
        return { label: 'Real Roots (x₁, x₂)', value: `${r1.toFixed(3)}, ${r2.toFixed(3)} (Δ=${disc.toFixed(2)})` };
      }
      const re = (-v.b / (2 * a)).toFixed(3);
      const im = (Math.sqrt(-disc) / (2 * a)).toFixed(3);
      return { label: 'Complex Roots', value: `${re} ± ${im}i (Δ=${disc.toFixed(2)})` };
    },
  },
  {
    id: 'compound_interest',
    subject: 'Mathematics',
    name: 'Compound Growth Formula',
    expression: 'A = P · (1 + r/n)^(n·t)',
    description: 'Models periodic compounding over t years.',
    inputs: [
      { key: 'P', label: 'Principal (P)', unit: '', defaultVal: 1000 },
      { key: 'r', label: 'Annual Rate (%)', unit: '%', defaultVal: 8 },
      { key: 't', label: 'Years (t)', unit: 'yr', defaultVal: 5 },
    ],
    compute: (v) => ({
      label: 'Final Amount (A)',
      value: `${(v.P * Math.pow(1 + v.r / 100, v.t)).toFixed(2)}`,
    }),
  },
  {
    id: 'ideal_gas',
    subject: 'Chemistry',
    name: 'Ideal Gas Law',
    expression: 'P = (n·R·T) / V  (R = 0.08206)',
    description: 'Computes gas pressure in atmospheres from moles, temperature, and volume.',
    inputs: [
      { key: 'n', label: 'Moles (n)', unit: 'mol', defaultVal: 2 },
      { key: 'T', label: 'Temperature (T)', unit: 'K', defaultVal: 298 },
      { key: 'V', label: 'Volume (V)', unit: 'L', defaultVal: 24.5 },
    ],
    compute: (v) => ({
      label: 'Pressure (P)',
      value: `${((v.n * 0.08206 * v.T) / Math.max(0.01, v.V)).toFixed(3)} atm`,
    }),
  },
  {
    id: 'ph_calc',
    subject: 'Chemistry',
    name: 'pH & pOH Relationship',
    expression: 'pH = -log₁₀[H⁺],  pOH = 14 - pH',
    description: 'Converts hydronium concentration exponent (10^-x M) to acidity scale.',
    inputs: [{ key: 'exp', label: 'Exponent x in 10⁻ˣ M', unit: '', defaultVal: 3.5 }],
    compute: (v) => ({
      label: 'pH / pOH',
      value: `pH = ${v.exp.toFixed(2)}  |  pOH = ${(14 - v.exp).toFixed(2)}`,
    }),
  },
  {
    id: 'shannon_entropy',
    subject: 'Computer Science',
    name: 'Binary Information Capacity',
    expression: 'H = -p·log₂(p) - (1-p)·log₂(1-p)',
    description: 'Shannon entropy of a binary event with probability p.',
    inputs: [{ key: 'p', label: 'Probability p (0.01–0.99)', unit: '', defaultVal: 0.5 }],
    compute: (v) => {
      const p = Math.min(0.999, Math.max(0.001, v.p));
      const h = -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p));
      return { label: 'Entropy (H)', value: `${h.toFixed(4)} bits` };
    },
  },
];

const WORKFLOW_CATALOG = [
  { id: 'extract_concepts', label: 'Extract Concepts', desc: 'Pull key terms & relationships' },
  { id: 'deep_research', label: 'Deep Analysis', desc: 'Mechanistic expansion & edge cases' },
  { id: 'formula_sheet', label: 'Formula Sheet', desc: 'Equations, units & micro-examples' },
  { id: 'flashcards', label: 'Active Recall Cards', desc: 'Generate Q/A flashcards' },
  { id: 'quiz', label: 'Self-Test Quiz', desc: '5 MCQs with explanations' },
  { id: 'summary', label: 'Revision Cheat Sheet', desc: '1-page high-yield synthesis' },
];

export function AiIntelligenceV22View({ onNavigate }: { onNavigate: (sec: NavSection) => void }) {
  const { activeUid, profile, decks, cardsByDeck, totalDueFlashcards, saveNote } = useStudy();
  const [tab, setTab] = useState<AiTab>('orchestrator');
  const [store, setStore] = useState<V22WorkspaceState>(() => loadV22Store(activeUid));
  const [capabilities, setCapabilities] = useState<V22CapabilitiesResponse | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<string>('auto');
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

  const loadCapabilities = useCallback(async () => {
    try {
      const data = await v22Get<V22CapabilitiesResponse>('/api/v22/capabilities');
      setCapabilities(data);
    } catch {
      // handled in UI
    }
  }, []);

  useEffect(() => {
    loadCapabilities();
  }, [loadCapabilities]);

  const notify = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 3500);
  };

  // ── 1. Orchestrator state ──
  const [orchPrompt, setOrchPrompt] = useState('');
  const [orchSubject, setOrchSubject] = useState('Physics & Mathematics');
  const [orchMode, setOrchMode] = useState('auto');
  const [orchOut, setOrchOut] = useState<{
    result: {
      detectedIntent: string;
      recommendedAgent: string;
      confidenceNote: string;
      answer: string;
      keyPoints: string[];
      followUpPrompts: string[];
      memoryApplied: boolean;
    };
    meta: V22ApiMeta;
  } | null>(null);

  // ── 2. Memory state ──
  const [newMemCat, setNewMemCat] = useState<LearningMemoryItem['category']>('style');
  const [newMemText, setNewMemText] = useState('');

  // ── 3. Deep Research state ──
  const [resTopic, setResTopic] = useState('');
  const [resDepth, setResDepth] = useState('academic');
  const [resContext, setResContext] = useState('');
  const [resOut, setResOut] = useState<{
    brief: {
      title: string;
      executiveSummary: string;
      researchQuestions: string[];
      hypotheses: string[];
      evidenceFindings: Array<{ heading: string; analysis: string; confidence: string }>;
      counterpoints: string[];
      methodologyNotes: string;
      referencePointers: string[];
      studyTakeaways: string[];
    };
    meta: V22ApiMeta;
  } | null>(null);

  // ── 4. Visual Workflow state ──
  const [wfInput, setWfInput] = useState('');
  const [wfSteps, setWfSteps] = useState<string[]>(['extract_concepts', 'formula_sheet', 'quiz', 'summary']);
  const [wfResults, setWfResults] = useState<
    Array<{ stepId: string; title: string; output: string; latencyMs: number; model: string }>
  >([]);

  // ── 5. Study Coach state ──
  const [coachGoal, setCoachGoal] = useState('Score 90%+ in upcoming midterm exams');
  const [coachMinutes, setCoachMinutes] = useState(75);
  const [coachOut, setCoachOut] = useState<{
    plan: {
      diagnosis: string;
      focusScoreAdvice: string;
      priorityDrills: Array<{ topic: string; technique: string; minutes: number; why: string }>;
      sevenDayPlan: Array<{ day: string; focus: string; tasks: string[]; minutes: number }>;
      dailyHabitTip: string;
    };
    meta: V22ApiMeta;
  } | null>(null);

  // ── 6. AI Doubt Camera state ──
  const [doubtImage, setDoubtImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [doubtQuestion, setDoubtQuestion] = useState('');
  const [doubtSubject, setDoubtSubject] = useState('Mathematics / Physics');
  const [doubtOut, setDoubtOut] = useState<{
    solution: {
      detectedProblem: string;
      subjectArea: string;
      stepByStepSolution: Array<{ step: number; title: string; explanation: string; expression: string }>;
      finalAnswer: string;
      commonMistakeWarning: string;
      conceptTags: string[];
    };
    meta: V22ApiMeta;
  } | null>(null);

  // ── 7. Formula Library state ──
  const [formulaSearch, setFormulaSearch] = useState('');
  const [selectedFormulaId, setSelectedFormulaId] = useState(FORMULA_LIBRARY[0].id);
  const [formulaVals, setFormulaVals] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    FORMULA_LIBRARY.forEach((f) => f.inputs.forEach((i) => (init[`${f.id}:${i.key}`] = i.defaultVal)));
    return init;
  });

  // ── 8. Concept Simulator state ──
  const [simType, setSimType] = useState<'projectile' | 'wave' | 'ohms' | 'kinetics'>('projectile');
  const [simParamA, setSimParamA] = useState(35); // speed / freq1 / voltage / k
  const [simParamB, setSimParamB] = useState(45); // angle / freq2 / resistance / C0
  const simCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (tab !== 'simulator') return;
    const canvas = simCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    // Subtle monochrome grid
    ctx.strokeStyle = '#1C1C1C';
    ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 40; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = '#808080';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(36, 20);
    ctx.lineTo(36, h - 30);
    ctx.lineTo(w - 20, h - 30);
    ctx.stroke();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.beginPath();

    if (simType === 'projectile') {
      const v0 = Math.max(5, simParamA);
      const rad = (Math.min(85, Math.max(5, simParamB)) * Math.PI) / 180;
      const g = 9.81;
      const tFlight = (2 * v0 * Math.sin(rad)) / g;
      const maxRange = Math.max(10, (v0 * v0 * Math.sin(2 * rad)) / g);
      const maxH = Math.max(5, (v0 * v0 * Math.sin(rad) * Math.sin(rad)) / (2 * g));
      const scaleX = (w - 80) / Math.max(maxRange, 100);
      const scaleY = (h - 70) / Math.max(maxH, 40);
      for (let i = 0; i <= 80; i++) {
        const t = (tFlight * i) / 80;
        const x = v0 * Math.cos(rad) * t;
        const y = v0 * Math.sin(rad) * t - 0.5 * g * t * t;
        const px = 36 + x * scaleX;
        const py = h - 30 - y * scaleY;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '12px monospace';
      ctx.fillText(`Range: ${maxRange.toFixed(1)}m | Peak: ${maxH.toFixed(1)}m | Flight: ${tFlight.toFixed(2)}s`, 48, 34);
    } else if (simType === 'wave') {
      const f1 = Math.max(1, simParamA / 10);
      const f2 = Math.max(1, simParamB / 10);
      const midY = (h - 20) / 2;
      for (let x = 0; x <= w - 60; x += 2) {
        const t = (x / (w - 60)) * Math.PI * 4;
        const y = (Math.sin(f1 * t) + Math.sin(f2 * t)) * 45;
        if (x === 0) ctx.moveTo(36 + x, midY - y);
        else ctx.lineTo(36 + x, midY - y);
      }
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '12px monospace';
      ctx.fillText(`Superposition: sin(${f1.toFixed(1)}x) + sin(${f2.toFixed(1)}x) | Beat Δf: ${Math.abs(f1 - f2).toFixed(2)} Hz`, 48, 34);
    } else if (simType === 'ohms') {
      const maxV = Math.max(5, simParamA);
      const r = Math.max(1, simParamB);
      const maxI = maxV / r;
      ctx.moveTo(36, h - 30);
      ctx.lineTo(w - 30, h - 30 - Math.min(h - 70, (maxI / 10) * (h - 70)));
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '12px monospace';
      ctx.fillText(`V = ${maxV}V | R = ${r}Ω | I = ${maxI.toFixed(2)}A | Power = ${(maxV * maxI).toFixed(1)}W`, 48, 34);
    } else {
      const k = Math.max(0.05, simParamA / 40);
      const c0 = Math.max(10, simParamB);
      for (let i = 0; i <= 80; i++) {
        const t = (i / 80) * 10;
        const c = c0 * Math.exp(-k * t);
        const px = 36 + (i / 80) * (w - 60);
        const py = h - 30 - (c / 100) * (h - 70);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '12px monospace';
      ctx.fillText(`C(t) = ${c0}·e^(-${k.toFixed(2)}t) | Half-life t½ = ${(Math.LN2 / k).toFixed(2)}s`, 48, 34);
    }
  }, [tab, simType, simParamA, simParamB]);

  // ── 9. Exam Practice Generator state ──
  const [examSubject, setExamSubject] = useState('Physics');
  const [examTopics, setExamTopics] = useState('Laws of Motion, Work Energy Power, Gravitation');
  const [examMarks, setExamMarks] = useState(40);
  const [examDifficulty, setExamDifficulty] = useState('Balanced');
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});
  const [examOut, setExamOut] = useState<{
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
          type: string;
          marks: number;
          bloomLevel: string;
          options?: string[];
          modelAnswer: string;
          rubric: string;
        }>;
      }>;
    };
    meta: V22ApiMeta;
  } | null>(null);

  // ── 10. Mistake Notebook state ──
  const [mSubject, setMSubject] = useState('Mathematics');
  const [mQuestion, setMQuestion] = useState('');
  const [mWrong, setMWrong] = useState('');
  const [mCorrect, setMCorrect] = useState('');

  // ── 11. Smart Revision Room state ──
  const [revSeconds, setRevSeconds] = useState(25 * 60);
  const [revRunning, setRevRunning] = useState(false);
  const [revIndex, setRevIndex] = useState(0);
  const [revFlipped, setRevFlipped] = useState(false);

  useEffect(() => {
    if (!revRunning) return;
    const id = window.setInterval(() => {
      setRevSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [revRunning]);

  const revisionQueue = useMemo(() => {
    const items: Array<{ id: string; source: string; front: string; back: string }> = [];
    store.mistakes
      .filter((m) => !m.mastered)
      .forEach((m) =>
        items.push({
          id: m.id,
          source: `Mistake · ${m.subject}`,
          front: `${m.question}\n(Previous slip: ${m.myMistake})`,
          back: m.correctConcept,
        }),
      );
    decks.forEach((d) =>
      (cardsByDeck[d.id] || []).slice(0, 6).forEach((c) =>
        items.push({
          id: c.id,
          source: `Deck · ${d.title}`,
          front: c.front,
          back: c.back,
        }),
      ),
    );
    return items;
  }, [store.mistakes, decks, cardsByDeck]);

  // ── 12. Learning Pathways state ──
  const [pathGoal, setPathGoal] = useState('');
  const [pathLevel, setPathLevel] = useState('Intermediate');
  const [pathWeeks, setPathWeeks] = useState(4);

  // ── 13. AI Dictionary state ──
  const [dictTerm, setDictTerm] = useState('');
  const [dictDomain, setDictDomain] = useState('Science & Engineering');
  const [dictLang, setDictLang] = useState('Hindi');
  const [dictOut, setDictOut] = useState<{
    entry: {
      term: string;
      pronunciation: string;
      partOfSpeech: string;
      plainDefinition: string;
      academicDefinition: string;
      etymology: string;
      formulaOrExample: string;
      synonyms: string[];
      relatedTerms: string[];
      secondaryLanguageGloss: string;
    };
    meta: V22ApiMeta;
  } | null>(null);

  // ── Handlers ──
  const runOrchestrator = async () => {
    if (!orchPrompt.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const data = await v22Post<NonNullable<typeof orchOut>>('/api/v22/orchestrate', {
        prompt: orchPrompt,
        subject: orchSubject,
        mode: orchMode,
        provider: selectedProvider,
        memoryEnabled: store.memoryEnabled,
        learningMemory: store.memories,
      });
      setOrchOut(data);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Orchestrator failed');
    } finally {
      setBusy(false);
    }
  };

  const runDeepResearch = async () => {
    if (!resTopic.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const data = await v22Post<NonNullable<typeof resOut>>('/api/v22/research/deep', {
        topic: resTopic,
        depth: resDepth,
        context: resContext,
        provider: selectedProvider,
        memoryEnabled: store.memoryEnabled,
        learningMemory: store.memories,
      });
      setResOut(data);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Deep research failed');
    } finally {
      setBusy(false);
    }
  };

  const runWorkflow = async () => {
    if (!wfInput.trim() || wfSteps.length === 0) return;
    setBusy(true);
    setErrorMsg('');
    setWfResults([]);
    try {
      const data = await v22Post<{ results: typeof wfResults }>('/api/v22/workflow/execute', {
        input: wfInput,
        steps: wfSteps,
        provider: selectedProvider,
      });
      setWfResults(data.results || []);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Workflow failed');
    } finally {
      setBusy(false);
    }
  };

  const runStudyCoach = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const data = await v22Post<NonNullable<typeof coachOut>>('/api/v22/coach/plan', {
        goal: coachGoal,
        dailyMinutes: coachMinutes,
        weakTopics: store.mistakes.filter((m) => !m.mastered).map((m) => m.subject),
        stats: {
          streakDays: profile?.streakDays ?? 0,
          completedHoursToday: profile?.completedHoursToday ?? 0,
          quizzesCompleted: profile?.quizzesCompleted ?? 0,
          dueFlashcards: totalDueFlashcards,
          unmasteredMistakes: store.mistakes.filter((m) => !m.mastered).length,
        },
        provider: selectedProvider,
        memoryEnabled: store.memoryEnabled,
        learningMemory: store.memories,
      });
      setCoachOut(data);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Coach generation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDoubtFile = (file: File | null) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorMsg('Please select a JPEG, PNG, or WebP photo.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setErrorMsg('Photo must be under 6 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDoubtImage({ base64: reader.result, mimeType: file.type, name: file.name });
        setErrorMsg('');
      }
    };
    reader.readAsDataURL(file);
  };

  const runDoubtCamera = async () => {
    if (!doubtImage) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const data = await v22Post<NonNullable<typeof doubtOut>>('/api/v22/doubt-camera/solve', {
        imageBase64: doubtImage.base64,
        mimeType: doubtImage.mimeType,
        question: doubtQuestion,
        subject: doubtSubject,
      });
      setDoubtOut(data);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Doubt Camera analysis failed');
    } finally {
      setBusy(false);
    }
  };

  const runExamGen = async () => {
    if (!examSubject.trim() || !examTopics.trim()) return;
    setBusy(true);
    setErrorMsg('');
    setRevealedAnswers({});
    try {
      const data = await v22Post<NonNullable<typeof examOut>>('/api/v22/exam/generate', {
        subject: examSubject,
        topics: examTopics,
        totalMarks: examMarks,
        difficulty: examDifficulty,
        audience: 'student',
        provider: selectedProvider,
      });
      setExamOut(data);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Exam generation failed');
    } finally {
      setBusy(false);
    }
  };

  const runPathwayGen = async () => {
    if (!pathGoal.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const data = await v22Post<{
        pathway: {
          title: string;
          overview: string;
          prerequisites: string[];
          milestones: Array<{
            id: string;
            week: number;
            title: string;
            objectives: string[];
            estimatedHours: number;
            checkpointProject: string;
          }>;
        };
      }>('/api/v22/pathway/generate', {
        goal: pathGoal,
        currentLevel: pathLevel,
        weeks: pathWeeks,
        provider: selectedProvider,
      });
      updateStore((prev) => ({
        ...prev,
        pathways: [
          {
            id: makeV22Id('path'),
            ...data.pathway,
            milestones: (data.pathway.milestones || []).map((m, idx) => ({
              ...m,
              id: m.id || `m_${idx}`,
              completed: false,
            })),
            createdAt: new Date().toISOString(),
          },
          ...prev.pathways,
        ],
      }));
      setPathGoal('');
      notify('Learning pathway generated and saved.');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Pathway generation failed');
    } finally {
      setBusy(false);
    }
  };

  const runDictionary = async () => {
    if (!dictTerm.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const data = await v22Post<NonNullable<typeof dictOut>>('/api/v22/dictionary/lookup', {
        term: dictTerm,
        domain: dictDomain,
        language: dictLang,
        provider: selectedProvider,
      });
      setDictOut(data);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Dictionary lookup failed');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: AiTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'orchestrator', label: 'Orchestrator', icon: Cpu },
    { id: 'memory', label: 'Memory', icon: Brain },
    { id: 'research', label: 'Deep Research', icon: Microscope },
    { id: 'workflow', label: 'Workflow Builder', icon: GitBranch },
    { id: 'coach', label: 'Study Coach', icon: GraduationCap },
    { id: 'doubt_camera', label: 'Doubt Camera', icon: Camera },
    { id: 'formulas', label: 'Formula Library', icon: Calculator },
    { id: 'simulator', label: 'Concept Simulator', icon: Activity },
    { id: 'exam', label: 'Exam Practice', icon: FileSpreadsheet },
    { id: 'mistakes', label: 'Mistake Notebook', icon: BookOpenCheck },
    { id: 'revision', label: 'Revision Room', icon: RefreshCw },
    { id: 'pathways', label: 'Pathways', icon: Compass },
    { id: 'dictionary', label: 'AI Dictionary', icon: BookA },
    { id: 'focus', label: 'Focus Mode', icon: ShieldCheck },
  ];

  const filteredFormulas = FORMULA_LIBRARY.filter(
    (f) =>
      f.name.toLowerCase().includes(formulaSearch.toLowerCase()) ||
      f.subject.toLowerCase().includes(formulaSearch.toLowerCase()) ||
      f.expression.toLowerCase().includes(formulaSearch.toLowerCase()),
  );
  const activeFormula = FORMULA_LIBRARY.find((f) => f.id === selectedFormulaId) || FORMULA_LIBRARY[0];
  const formulaComputeInput: Record<string, number> = {};
  activeFormula.inputs.forEach((i) => {
    formulaComputeInput[i.key] = formulaVals[`${activeFormula.id}:${i.key}`] ?? i.defaultVal;
  });
  const formulaResult = activeFormula.compute(formulaComputeInput);

  return (
    <div className="space-y-6 pb-12 text-[#FFFFFF]">
      {/* Header */}
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
            <Sparkles className="w-3.5 h-3.5 text-[#FFFFFF]" />
            SCARVEX EDU AI · VERSION 2.2 · AI INTELLIGENCE SUITE (14 MODULES)
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#FFFFFF] mt-1">
            AI Intelligence Studio
          </h1>
          <p className="text-xs text-[#D0D0D0] mt-1">
            Capability-verified multi-AI routing, user-controlled memory, deep research, visual workflows, vision doubt solving, simulations, and exam mastery.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-[#A1A1AA] flex items-center gap-2">
            Provider:
            <select
              value={selectedProvider}
              onChange={(e) => setSelectedProvider(e.target.value)}
              className="rounded-lg border border-[#292929] bg-[#181818] px-2.5 py-1.5 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
            >
              <option value="auto">Auto (Optimal)</option>
              <option value="gemini_primary">Gemini 4 Hydrogen</option>
              <option value="gemini_fast">Gemini 3.5 Flash Lite</option>
              <option value="openai">OpenAI (If Configured)</option>
              <option value="openrouter">OpenRouter (If Configured)</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => updateStore((p) => ({ ...p, memoryEnabled: !p.memoryEnabled }))}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              store.memoryEnabled
                ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                : 'border-[#292929] bg-[#181818] text-[#D0D0D0]'
            }`}
          >
            Memory: {store.memoryEnabled ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Navigation strip */}
      <div
        role="tablist"
        aria-label="AI Intelligence modules"
        className="flex gap-1.5 overflow-x-auto pb-1 border-b border-[#292929]"
      >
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
        <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF]">
          <strong>Notice:</strong> {errorMsg}
        </div>
      )}
      {toastMsg && (
        <div className="rounded-xl border border-[#292929] bg-[#222222] px-4 py-2.5 text-xs text-[#FFFFFF]">
          {toastMsg}
        </div>
      )}

      {/* TAB 1: CENTRAL AI ORCHESTRATOR */}
      {tab === 'orchestrator' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <h2 className="text-base font-semibold">Central AI Orchestrator</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                value={orchSubject}
                onChange={(e) => setOrchSubject(e.target.value)}
                placeholder="Subject / Domain"
                className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
              <select
                value={orchMode}
                onChange={(e) => setOrchMode(e.target.value)}
                className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              >
                <option value="auto">Auto Intent Routing</option>
                <option value="stem">Deep STEM Derivation</option>
                <option value="fast">Rapid Concept Lookup</option>
                <option value="creative">Analogy & Creative Teaching</option>
              </select>
            </div>
            <textarea
              value={orchPrompt}
              onChange={(e) => setOrchPrompt(e.target.value)}
              rows={4}
              placeholder="Ask any complex academic question — the orchestrator verifies provider capability, applies your enabled Learning Memory, and routes to the best agent..."
              className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
            />
            <button
              type="button"
              disabled={busy || !orchPrompt.trim()}
              onClick={runOrchestrator}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cpu className="w-4 h-4" />}
              Run Orchestrator
            </button>

            {orchOut && (
              <div className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#D0D0D0] border-b border-[#292929] pb-2">
                  <span>AGENT: {orchOut.result.recommendedAgent}</span>
                  <span>
                    {orchOut.meta.model} · {orchOut.meta.latencyMs}ms · Memory:{' '}
                    {orchOut.result.memoryApplied ? 'Applied' : 'Off'}
                  </span>
                </div>
                <p className="text-sm text-[#FFFFFF] whitespace-pre-wrap leading-relaxed">
                  {orchOut.result.answer}
                </p>
                {orchOut.result.keyPoints?.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Key Takeaways</p>
                    <ul className="list-disc list-inside text-xs text-[#D0D0D0] space-y-1">
                      {orchOut.result.keyPoints.map((kp, idx) => (
                        <li key={idx}>{kp}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {orchOut.result.followUpPrompts?.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2">
                    {orchOut.result.followUpPrompts.map((fp, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setOrchPrompt(fp)}
                        className="text-[11px] px-2.5 py-1 rounded-lg border border-[#292929] bg-[#181818] hover:border-[#FFFFFF] text-[#D0D0D0] cursor-pointer"
                      >
                        {fp}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Capability Verification Panel */}
          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Provider Capability Matrix</h3>
              <button
                type="button"
                onClick={loadCapabilities}
                className="text-xs text-[#D0D0D0] hover:text-[#FFFFFF] cursor-pointer"
              >
                Refresh
              </button>
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Verified server-side before routing. Paid-only models are never invoked silently.
            </p>
            <div className="space-y-2">
              {capabilities?.capabilities.map((cap) => (
                <div
                  key={cap.id}
                  className="rounded-xl border border-[#292929] bg-[#111111] p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#FFFFFF]">{cap.label}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-[#292929] text-[#D0D0D0]">
                      {cap.available ? 'READY' : 'UNAVAILABLE'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A1A1AA]">{cap.reason}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USER-CONTROLLED LEARNING MEMORY */}
      {tab === 'memory' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">User-Controlled Learning Memory</h2>
              <p className="text-xs text-[#D0D0D0]">
                You own every memory item. Toggle individual entries or disable memory globally at any time.
              </p>
            </div>
            <button
              type="button"
              onClick={() => updateStore((p) => ({ ...p, memoryEnabled: !p.memoryEnabled }))}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                store.memoryEnabled
                  ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                  : 'border-[#292929] bg-[#111111] text-[#FFFFFF]'
              }`}
            >
              Global Memory: {store.memoryEnabled ? 'ENABLED' : 'PAUSED'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <select
              value={newMemCat}
              onChange={(e) => setNewMemCat(e.target.value as LearningMemoryItem['category'])}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="style">Learning Style</option>
              <option value="goal">Exam Goal</option>
              <option value="weak_area">Weak Topic</option>
              <option value="subject">Primary Subject</option>
              <option value="constraint">Constraint</option>
            </select>
            <input
              value={newMemText}
              onChange={(e) => setNewMemText(e.target.value)}
              placeholder="e.g., Explain calculus visually before formal epsilon-delta proofs"
              className="sm:col-span-2 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (!newMemText.trim()) return;
                updateStore((p) => ({
                  ...p,
                  memories: [
                    {
                      id: makeV22Id('mem'),
                      category: newMemCat,
                      content: newMemText.trim(),
                      enabled: true,
                      createdAt: new Date().toISOString(),
                    },
                    ...p.memories,
                  ],
                }));
                setNewMemText('');
                notify('Memory rule added.');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Memory
            </button>
          </div>

          <div className="space-y-2">
            {store.memories.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#292929] bg-[#111111] p-3"
              >
                <div className="space-y-0.5">
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-[#292929] text-[#D0D0D0]">
                    {m.category}
                  </span>
                  <p className={`text-xs mt-1 ${m.enabled ? 'text-[#FFFFFF]' : 'text-[#A1A1AA] line-through'}`}>
                    {m.content}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      updateStore((p) => ({
                        ...p,
                        memories: p.memories.map((item) =>
                          item.id === m.id ? { ...item, enabled: !item.enabled } : item,
                        ),
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg border border-[#292929] hover:border-[#FFFFFF] text-[11px] text-[#FFFFFF] cursor-pointer"
                  >
                    {m.enabled ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete memory"
                    onClick={() =>
                      updateStore((p) => ({
                        ...p,
                        memories: p.memories.filter((item) => item.id !== m.id),
                      }))
                    }
                    className="p-1.5 rounded-lg border border-[#292929] hover:border-[#FFFFFF] text-[#D0D0D0] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: DEEP RESEARCH MODE */}
      {tab === 'research' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Deep Research Mode</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              value={resTopic}
              onChange={(e) => setResTopic(e.target.value)}
              placeholder="Research topic (e.g., CRISPR-Cas9 off-target mitigation)"
              className="sm:col-span-2 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
            />
            <select
              value={resDepth}
              onChange={(e) => setResDepth(e.target.value)}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="foundational">Foundational Overview</option>
              <option value="academic">Academic Synthesis</option>
              <option value="seminar">Graduate Seminar Depth</option>
            </select>
          </div>
          <textarea
            value={resContext}
            onChange={(e) => setResContext(e.target.value)}
            rows={2}
            placeholder="Optional source excerpts or specific hypotheses to examine..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || !resTopic.trim()}
              onClick={runDeepResearch}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Microscope className="w-4 h-4" />}
              Run Deep Research
            </button>
            {resOut && (
              <button
                type="button"
                onClick={() => {
                  const content = [
                    resOut.brief.executiveSummary,
                    '',
                    '## Evidence Findings',
                    ...resOut.brief.evidenceFindings.map((f) => `- **${f.heading}** (${f.confidence}): ${f.analysis}`),
                    '',
                    '## Counterpoints',
                    ...resOut.brief.counterpoints.map((c) => `- ${c}`),
                    '',
                    '## Study Takeaways',
                    ...resOut.brief.studyTakeaways.map((t) => `- ${t}`),
                  ].join('\n');
                  void saveNote({
                    title: `Deep Research: ${resOut.brief.title}`,
                    subject: 'Research',
                    folder: 'Deep Research',
                    content,
                    tags: ['deep-research', 'v22'],
                  });
                  notify('Research brief saved to Study Notes.');
                }}
                className="px-4 py-2 rounded-xl border border-[#FFFFFF] bg-[#000000] text-[#FFFFFF] hover:bg-[#222222] text-xs font-medium cursor-pointer"
              >
                Save Brief to Study Notes
              </button>
            )}
          </div>

          {resOut && (
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-5 space-y-4">
              <div>
                <h3 className="text-lg font-bold text-[#FFFFFF]">{resOut.brief.title}</h3>
                <p className="text-xs text-[#D0D0D0] mt-2 leading-relaxed">{resOut.brief.executiveSummary}</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {resOut.brief.evidenceFindings.map((ef, idx) => (
                  <div key={idx} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#FFFFFF]">{ef.heading}</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-[#292929] text-[#D0D0D0]">
                        {ef.confidence}
                      </span>
                    </div>
                    <p className="text-xs text-[#D0D0D0]">{ef.analysis}</p>
                  </div>
                ))}
              </div>
              {resOut.brief.counterpoints.length > 0 && (
                <div>
                  <p className="text-[11px] font-mono uppercase text-[#A1A1AA]">Counterpoints & Limitations</p>
                  <ul className="list-disc list-inside text-xs text-[#D0D0D0] mt-1 space-y-1">
                    {resOut.brief.counterpoints.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}
              {resOut.brief.referencePointers.length > 0 && (
                <div>
                  <p className="text-[11px] font-mono uppercase text-[#A1A1AA]">Reference Pointers</p>
                  <ul className="list-disc list-inside text-xs text-[#D0D0D0] mt-1 space-y-1">
                    {resOut.brief.referencePointers.map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: VISUAL AI WORKFLOW BUILDER */}
      {tab === 'workflow' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <h2 className="text-base font-semibold">Pipeline Nodes</h2>
            <p className="text-xs text-[#A1A1AA]">Click to add nodes (max 6) and reorder the execution graph.</p>
            <div className="grid grid-cols-1 gap-2">
              {WORKFLOW_CATALOG.map((node) => {
                const included = wfSteps.includes(node.id);
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() =>
                      setWfSteps((prev) =>
                        prev.includes(node.id)
                          ? prev.filter((x) => x !== node.id)
                          : prev.length < 6
                            ? [...prev, node.id]
                            : prev,
                      )
                    }
                    className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                      included
                        ? 'border-[#FFFFFF] bg-[#222222]'
                        : 'border-[#292929] bg-[#111111] hover:border-[#52525B]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#FFFFFF]">{node.label}</span>
                      <span className="text-[10px] font-mono text-[#D0D0D0]">
                        {included ? `#${wfSteps.indexOf(node.id) + 1}` : '+ ADD'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">{node.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <h2 className="text-base font-semibold">Visual Execution Graph</h2>
            <div className="flex flex-wrap items-center gap-2">
              {wfSteps.map((stepId, idx) => {
                const spec = WORKFLOW_CATALOG.find((c) => c.id === stepId);
                return (
                  <div
                    key={stepId}
                    className="flex items-center gap-1.5 rounded-xl border border-[#FFFFFF] bg-[#111111] px-3 py-1.5 text-xs"
                  >
                    <span className="font-mono text-[#A1A1AA]">{idx + 1}.</span>
                    <span>{spec?.label || stepId}</span>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => {
                        const copy = [...wfSteps];
                        [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                        setWfSteps(copy);
                      }}
                      className="p-0.5 text-[#D0D0D0] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === wfSteps.length - 1}
                      onClick={() => {
                        const copy = [...wfSteps];
                        [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                        setWfSteps(copy);
                      }}
                      className="p-0.5 text-[#D0D0D0] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            <textarea
              value={wfInput}
              onChange={(e) => setWfInput(e.target.value)}
              rows={3}
              placeholder="Paste a chapter excerpt or enter a study topic to run through all selected pipeline nodes sequentially..."
              className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
            />
            <button
              type="button"
              disabled={busy || !wfInput.trim() || wfSteps.length === 0}
              onClick={runWorkflow}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              Execute {wfSteps.length}-Step Pipeline
            </button>

            {wfResults.length > 0 && (
              <div className="space-y-3">
                {wfResults.map((r, i) => (
                  <div key={r.stepId} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs border-b border-[#292929] pb-1.5">
                      <span className="font-semibold">
                        Step {i + 1}: {r.title}
                      </span>
                      <span className="font-mono text-[11px] text-[#A1A1AA]">
                        {r.model} · {r.latencyMs}ms
                      </span>
                    </div>
                    <pre className="text-xs text-[#D0D0D0] whitespace-pre-wrap font-sans leading-relaxed">
                      {r.output}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: SMART STUDY COACH */}
      {tab === 'coach' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Smart Study Coach</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              value={coachGoal}
              onChange={(e) => setCoachGoal(e.target.value)}
              placeholder="Academic target"
              className="sm:col-span-2 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <label className="flex items-center gap-2 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs">
              <span className="text-[#A1A1AA]">Daily Min:</span>
              <input
                type="number"
                min={15}
                max={360}
                value={coachMinutes}
                onChange={(e) => setCoachMinutes(Number(e.target.value) || 60)}
                className="w-16 bg-transparent text-[#FFFFFF] focus:outline-none"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={runStudyCoach}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GraduationCap className="w-4 h-4" />}
            Generate Personalized 7-Day Coaching Plan
          </button>

          {coachOut && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-1.5">
                <p className="text-xs font-semibold text-[#FFFFFF]">Coach Diagnosis</p>
                <p className="text-xs text-[#D0D0D0]">{coachOut.plan.diagnosis}</p>
                <p className="text-xs text-[#A1A1AA] pt-1">Habit Tip: {coachOut.plan.dailyHabitTip}</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {coachOut.plan.sevenDayPlan.map((d, idx) => (
                  <div key={idx} className="rounded-xl border border-[#292929] bg-[#111111] p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">{d.day}</span>
                      <span className="text-[11px] font-mono text-[#A1A1AA]">{d.minutes}m</span>
                    </div>
                    <p className="text-xs text-[#D0D0D0] font-medium">{d.focus}</p>
                    <ul className="list-disc list-inside text-[11px] text-[#A1A1AA] space-y-1">
                      {d.tasks.map((task, ti) => (
                        <li key={ti}>{task}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: AI DOUBT CAMERA */}
      {tab === 'doubt_camera' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <h2 className="text-base font-semibold">AI Doubt Camera (Multimodal Vision)</h2>
            <p className="text-xs text-[#D0D0D0]">
              Snap a photo on mobile or upload an image of a handwritten/printed problem for step-by-step derivation.
            </p>
            <label className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#808080] bg-[#111111] p-6 cursor-pointer hover:border-[#FFFFFF] transition-colors">
              <Upload className="w-6 h-6 text-[#FFFFFF] mb-2" />
              <span className="text-xs font-medium text-[#FFFFFF]">
                {doubtImage ? doubtImage.name : 'Capture Photo or Upload Image (JPEG/PNG/WebP, max 6MB)'}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => handleDoubtFile(e.target.files?.[0] || null)}
              />
            </label>
            {doubtImage && (
              <img
                src={doubtImage.base64}
                alt="Uploaded academic problem"
                className="w-full max-h-56 object-contain rounded-xl border border-[#292929] bg-[#000000]"
              />
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={doubtSubject}
                onChange={(e) => setDoubtSubject(e.target.value)}
                placeholder="Subject"
                className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <input
                value={doubtQuestion}
                onChange={(e) => setDoubtQuestion(e.target.value)}
                placeholder="Optional note (e.g., solve part b only)"
                className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              />
            </div>
            <button
              type="button"
              disabled={busy || !doubtImage}
              onClick={runDoubtCamera}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
              Solve Photo Step-by-Step
            </button>
          </div>

          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <h3 className="text-sm font-semibold">Vision Derivation Output</h3>
            {!doubtOut ? (
              <p className="text-xs text-[#A1A1AA]">Upload or capture a question image to inspect the derivation here.</p>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-[#292929] bg-[#111111] p-3">
                  <p className="text-[10px] font-mono uppercase text-[#A1A1AA]">Detected Problem</p>
                  <p className="text-xs text-[#FFFFFF] mt-1">{doubtOut.solution.detectedProblem}</p>
                </div>
                <div className="space-y-2">
                  {doubtOut.solution.stepByStepSolution.map((s) => (
                    <div key={s.step} className="rounded-xl border border-[#292929] bg-[#111111] p-3 space-y-1">
                      <p className="text-xs font-semibold text-[#FFFFFF]">
                        Step {s.step}: {s.title}
                      </p>
                      <p className="text-xs text-[#D0D0D0]">{s.explanation}</p>
                      {s.expression && (
                        <p className="text-xs font-mono bg-[#181818] border border-[#292929] rounded px-2 py-1 text-[#FFFFFF]">
                          {s.expression}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-[#FFFFFF] bg-[#000000] p-3">
                  <p className="text-[10px] font-mono uppercase text-[#A1A1AA]">Final Answer</p>
                  <p className="text-sm font-bold text-[#FFFFFF] mt-0.5">{doubtOut.solution.finalAnswer}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    updateStore((p) => ({
                      ...p,
                      mistakes: [
                        {
                          id: makeV22Id('mis'),
                          subject: doubtOut.solution.subjectArea || doubtSubject,
                          question: doubtOut.solution.detectedProblem,
                          myMistake: doubtOut.solution.commonMistakeWarning || 'Needed AI Doubt Camera walkthrough',
                          correctConcept: doubtOut.solution.finalAnswer,
                          mastered: false,
                          createdAt: new Date().toISOString(),
                        },
                        ...p.mistakes,
                      ],
                    }));
                    notify('Saved to Mistake Notebook.');
                  }}
                  className="px-3.5 py-2 rounded-xl border border-[#FFFFFF] bg-[#111111] hover:bg-[#222222] text-xs font-medium cursor-pointer"
                >
                  Save to Mistake Notebook
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: FORMULA LIBRARY */}
      {tab === 'formulas' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-4 space-y-3">
            <input
              value={formulaSearch}
              onChange={(e) => setFormulaSearch(e.target.value)}
              placeholder="Search formulas (Physics, Math, Chem, CS)..."
              className="w-full rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {filteredFormulas.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFormulaId(f.id)}
                  className={`w-full text-left rounded-xl border p-3 cursor-pointer ${
                    activeFormula.id === f.id
                      ? 'border-[#FFFFFF] bg-[#222222]'
                      : 'border-[#292929] bg-[#111111] hover:border-[#52525B]'
                  }`}
                >
                  <p className="text-[10px] font-mono uppercase text-[#A1A1AA]">{f.subject}</p>
                  <p className="text-xs font-semibold text-[#FFFFFF]">{f.name}</p>
                  <p className="text-xs font-mono text-[#D0D0D0] mt-1">{f.expression}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <span className="text-[11px] font-mono uppercase text-[#A1A1AA]">{activeFormula.subject}</span>
              <h2 className="text-lg font-bold">{activeFormula.name}</h2>
              <p className="text-xs text-[#D0D0D0] mt-1">{activeFormula.description}</p>
            </div>
            <div className="rounded-xl border border-[#FFFFFF] bg-[#000000] p-4 font-mono text-base text-center">
              {activeFormula.expression}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {activeFormula.inputs.map((inp) => (
                <label key={inp.key} className="rounded-xl border border-[#292929] bg-[#111111] p-3 space-y-1">
                  <span className="text-[11px] text-[#A1A1AA] block">
                    {inp.label} {inp.unit ? `(${inp.unit})` : ''}
                  </span>
                  <input
                    type="number"
                    step="any"
                    value={formulaVals[`${activeFormula.id}:${inp.key}`] ?? inp.defaultVal}
                    onChange={(e) =>
                      setFormulaVals((prev) => ({
                        ...prev,
                        [`${activeFormula.id}:${inp.key}`]: Number(e.target.value),
                      }))
                    }
                    className="w-full bg-transparent text-sm font-mono text-[#FFFFFF] focus:outline-none"
                  />
                </label>
              ))}
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-4 flex items-center justify-between">
              <span className="text-xs text-[#A1A1AA]">{formulaResult.label}</span>
              <span className="text-base font-mono font-bold text-[#FFFFFF]">{formulaResult.value}</span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: CONCEPT SIMULATOR */}
      {tab === 'simulator' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Interactive Monochrome Concept Simulator</h2>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['projectile', 'Projectile Motion'],
                  ['wave', 'Wave Interference'],
                  ['ohms', "Ohm's Law I-V"],
                  ['kinetics', 'Reaction Kinetics'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSimType(id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                    simType === id
                      ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                      : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <canvas
            ref={simCanvasRef}
            width={760}
            height={300}
            className="w-full h-auto rounded-xl border border-[#292929] bg-[#000000]"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3 space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[#A1A1AA]">
                  {simType === 'projectile'
                    ? 'Launch Velocity (m/s)'
                    : simType === 'wave'
                      ? 'Frequency 1 (×0.1 Hz)'
                      : simType === 'ohms'
                        ? 'Supply Voltage (V)'
                        : 'Rate Constant k (×0.025)'}
                </span>
                <span className="font-mono text-[#FFFFFF]">{simParamA}</span>
              </div>
              <input
                type="range"
                min={5}
                max={90}
                value={simParamA}
                onChange={(e) => setSimParamA(Number(e.target.value))}
                className="w-full accent-white"
              />
            </label>
            <label className="rounded-xl border border-[#292929] bg-[#111111] p-3 space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[#A1A1AA]">
                  {simType === 'projectile'
                    ? 'Launch Angle (deg)'
                    : simType === 'wave'
                      ? 'Frequency 2 (×0.1 Hz)'
                      : simType === 'ohms'
                        ? 'Resistance (Ω)'
                        : 'Initial Concentration C₀'}
                </span>
                <span className="font-mono text-[#FFFFFF]">{simParamB}</span>
              </div>
              <input
                type="range"
                min={5}
                max={90}
                value={simParamB}
                onChange={(e) => setSimParamB(Number(e.target.value))}
                className="w-full accent-white"
              />
            </label>
          </div>
        </div>
      )}

      {/* TAB 9: EXAM PRACTICE GENERATOR */}
      {tab === 'exam' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Exam Practice Generator</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              value={examSubject}
              onChange={(e) => setExamSubject(e.target.value)}
              placeholder="Subject"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={examTopics}
              onChange={(e) => setExamTopics(e.target.value)}
              placeholder="Topics / Chapters"
              className="sm:col-span-2 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <div className="flex gap-2">
              <input
                type="number"
                min={10}
                max={200}
                value={examMarks}
                onChange={(e) => setExamMarks(Number(e.target.value) || 40)}
                className="w-20 rounded-xl border border-[#292929] bg-[#111111] px-2.5 py-2 text-xs text-[#FFFFFF]"
              />
              <select
                value={examDifficulty}
                onChange={(e) => setExamDifficulty(e.target.value)}
                className="flex-1 rounded-xl border border-[#292929] bg-[#111111] px-2 py-2 text-xs text-[#FFFFFF]"
              >
                <option value="Foundational">Foundational</option>
                <option value="Balanced">Balanced</option>
                <option value="Challenging">Challenging</option>
              </select>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={runExamGen}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
            Generate Practice Paper
          </button>

          {examOut && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#292929] bg-[#111111] p-4 flex flex-wrap justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold">{examOut.paper.paperTitle}</h3>
                  <p className="text-xs text-[#A1A1AA]">
                    {examOut.paper.subject} · {examOut.paper.totalMarks} Marks · {examOut.paper.durationMinutes} Minutes
                  </p>
                </div>
              </div>
              {examOut.paper.sections.map((sec, si) => (
                <div key={si} className="space-y-2.5">
                  <h4 className="text-xs font-mono uppercase tracking-wider text-[#D0D0D0] border-b border-[#292929] pb-1">
                    {sec.sectionName} ({sec.sectionMarks} Marks)
                  </h4>
                  {sec.questions.map((q) => (
                    <div key={q.id} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-medium text-[#FFFFFF]">
                          <strong className="font-mono mr-1.5">{q.id}.</strong>
                          {q.question}
                        </p>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-[#292929] shrink-0">
                          {q.marks}m · {q.bloomLevel}
                        </span>
                      </div>
                      {q.options && q.options.length > 0 && (
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#D0D0D0]">
                          {q.options.map((o, oi) => (
                            <li key={oi} className="rounded border border-[#292929] bg-[#181818] px-2.5 py-1.5">
                              {o}
                            </li>
                          ))}
                        </ul>
                      )}
                      <button
                        type="button"
                        onClick={() => setRevealedAnswers((p) => ({ ...p, [q.id]: !p[q.id] }))}
                        className="text-[11px] underline text-[#D0D0D0] hover:text-[#FFFFFF] cursor-pointer"
                      >
                        {revealedAnswers[q.id] ? 'Hide Model Answer & Rubric' : 'Reveal Model Answer & Rubric'}
                      </button>
                      {revealedAnswers[q.id] && (
                        <div className="rounded-lg border border-[#292929] bg-[#181818] p-3 text-xs space-y-1">
                          <p className="text-[#FFFFFF]">
                            <strong>Answer:</strong> {q.modelAnswer}
                          </p>
                          <p className="text-[#A1A1AA]">
                            <strong>Rubric:</strong> {q.rubric}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 10: MISTAKE NOTEBOOK */}
      {tab === 'mistakes' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Mistake Notebook</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              value={mSubject}
              onChange={(e) => setMSubject(e.target.value)}
              placeholder="Subject"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={mQuestion}
              onChange={(e) => setMQuestion(e.target.value)}
              placeholder="Question / Problem"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={mWrong}
              onChange={(e) => setMWrong(e.target.value)}
              placeholder="What mistake did I make?"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={mCorrect}
              onChange={(e) => setMCorrect(e.target.value)}
              placeholder="Correct concept / fix"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!mQuestion.trim() || !mCorrect.trim()) return;
              updateStore((p) => ({
                ...p,
                mistakes: [
                  {
                    id: makeV22Id('mis'),
                    subject: mSubject.trim() || 'General',
                    question: mQuestion.trim(),
                    myMistake: mWrong.trim() || 'Concept gap',
                    correctConcept: mCorrect.trim(),
                    mastered: false,
                    createdAt: new Date().toISOString(),
                  },
                  ...p.mistakes,
                ],
              }));
              setMQuestion('');
              setMWrong('');
              setMCorrect('');
              notify('Logged to Mistake Notebook.');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Log Mistake
          </button>

          <div className="space-y-2">
            {store.mistakes.length === 0 && (
              <p className="text-xs text-[#A1A1AA]">No logged mistakes yet. Log quiz slips or Doubt Camera findings here.</p>
            )}
            {store.mistakes.map((m) => (
              <div key={m.id} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase text-[#A1A1AA]">{m.subject}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateStore((p) => ({
                          ...p,
                          mistakes: p.mistakes.map((x) => (x.id === m.id ? { ...x, mastered: !x.mastered } : x)),
                        }))
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                        m.mastered
                          ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                          : 'border-[#292929] text-[#D0D0D0]'
                      }`}
                    >
                      {m.mastered ? 'Mastered' : 'Mark Mastered'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateStore((p) => ({ ...p, mistakes: p.mistakes.filter((x) => x.id !== m.id) }))
                      }
                      className="p-1 rounded border border-[#292929] text-[#A1A1AA] hover:text-[#FFFFFF] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs font-semibold text-[#FFFFFF]">{m.question}</p>
                <p className="text-xs text-[#A1A1AA]">Slip: {m.myMistake}</p>
                <p className="text-xs text-[#D0D0D0]">Correct: {m.correctConcept}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 11: SMART REVISION ROOM */}
      {tab === 'revision' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4 text-center">
            <h2 className="text-sm font-semibold">Revision Sprint Timer</h2>
            <p className="font-mono text-4xl font-bold tracking-wider">
              {String(Math.floor(revSeconds / 60)).padStart(2, '0')}:
              {String(revSeconds % 60).padStart(2, '0')}
            </p>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setRevRunning((r) => !r)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
              >
                {revRunning ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {revRunning ? 'Pause' : 'Start Sprint'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRevRunning(false);
                  setRevSeconds(25 * 60);
                }}
                className="px-3 py-2 rounded-xl border border-[#292929] text-xs text-[#D0D0D0] hover:border-[#FFFFFF] cursor-pointer"
              >
                Reset
              </button>
            </div>
            <p className="text-[11px] text-[#A1A1AA]">
              Queue combines {store.mistakes.filter((m) => !m.mastered).length} unmastered mistakes +{' '}
              {totalDueFlashcards} due flashcards.
            </p>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Active Recall Queue ({revisionQueue.length} items)</h3>
              {revisionQueue.length > 0 && (
                <span className="text-xs font-mono text-[#A1A1AA]">
                  {(revIndex % revisionQueue.length) + 1} / {revisionQueue.length}
                </span>
              )}
            </div>
            {revisionQueue.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">
                Add flashcards or Mistake Notebook items to populate your Smart Revision Room.
              </p>
            ) : (
              (() => {
                const current = revisionQueue[revIndex % revisionQueue.length];
                return (
                  <div className="space-y-3">
                    <div
                      onClick={() => setRevFlipped((f) => !f)}
                      className="min-h-[180px] rounded-2xl border border-[#FFFFFF] bg-[#111111] p-6 flex flex-col justify-between cursor-pointer"
                    >
                      <span className="text-[10px] font-mono uppercase text-[#A1A1AA]">{current.source}</span>
                      <p className="text-sm text-[#FFFFFF] whitespace-pre-wrap my-4">
                        {revFlipped ? current.back : current.front}
                      </p>
                      <span className="text-[11px] text-[#A1A1AA]">
                        {revFlipped ? 'Showing Answer — click to flip' : 'Click card to reveal answer'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRevFlipped(false);
                          setRevIndex((i) => i + 1);
                        }}
                        className="px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
                      >
                        Next Card
                      </button>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* TAB 12: LEARNING PATHWAYS */}
      {tab === 'pathways' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Adaptive Learning Pathways</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              value={pathGoal}
              onChange={(e) => setPathGoal(e.target.value)}
              placeholder="Goal (e.g., Master Linear Algebra for ML)"
              className="sm:col-span-2 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={pathLevel}
              onChange={(e) => setPathLevel(e.target.value)}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
            <input
              type="number"
              min={1}
              max={24}
              value={pathWeeks}
              onChange={(e) => setPathWeeks(Number(e.target.value) || 4)}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              aria-label="Duration in weeks"
            />
          </div>
          <button
            type="button"
            disabled={busy || !pathGoal.trim()}
            onClick={runPathwayGen}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Compass className="w-4 h-4" />}
            Build Milestone Pathway
          </button>

          <div className="space-y-4">
            {store.pathways.map((pw) => {
              const done = pw.milestones.filter((m) => m.completed).length;
              return (
                <div key={pw.id} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold">{pw.title}</h3>
                      <p className="text-xs text-[#A1A1AA]">{pw.overview}</p>
                    </div>
                    <span className="text-xs font-mono text-[#D0D0D0]">
                      {done}/{pw.milestones.length} done
                    </span>
                  </div>
                  <div className="space-y-2">
                    {pw.milestones.map((ms) => (
                      <button
                        key={ms.id}
                        type="button"
                        onClick={() =>
                          updateStore((p) => ({
                            ...p,
                            pathways: p.pathways.map((item) =>
                              item.id === pw.id
                                ? {
                                    ...item,
                                    milestones: item.milestones.map((x) =>
                                      x.id === ms.id ? { ...x, completed: !x.completed } : x,
                                    ),
                                  }
                                : item,
                            ),
                          }))
                        }
                        className="w-full text-left rounded-xl border border-[#292929] bg-[#181818] p-3 flex items-start gap-3 cursor-pointer hover:border-[#FFFFFF]"
                      >
                        <CheckCircle2
                          className={`w-4 h-4 mt-0.5 shrink-0 ${ms.completed ? 'text-[#FFFFFF]' : 'text-[#303030]'}`}
                        />
                        <div className="space-y-0.5">
                          <p className={`text-xs font-semibold ${ms.completed ? 'line-through text-[#A1A1AA]' : 'text-[#FFFFFF]'}`}>
                            Week {ms.week}: {ms.title} ({ms.estimatedHours}h)
                          </p>
                          <p className="text-[11px] text-[#D0D0D0]">Checkpoint: {ms.checkpointProject}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 13: AI ACADEMIC DICTIONARY */}
      {tab === 'dictionary' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Academic Dictionary</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              value={dictTerm}
              onChange={(e) => setDictTerm(e.target.value)}
              placeholder="Term (e.g., Eigenvalue, Homeostasis, Epistemology)"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={dictDomain}
              onChange={(e) => setDictDomain(e.target.value)}
              placeholder="Academic Domain"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={dictLang}
              onChange={(e) => setDictLang(e.target.value)}
              placeholder="Secondary Language Gloss"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            disabled={busy || !dictTerm.trim()}
            onClick={runDictionary}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookA className="w-4 h-4" />}
            Define Term
          </button>

          {dictOut && (
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-5 space-y-3">
              <div className="flex flex-wrap items-baseline gap-2 border-b border-[#292929] pb-2">
                <h3 className="text-lg font-bold">{dictOut.entry.term}</h3>
                <span className="text-xs font-mono text-[#A1A1AA]">{dictOut.entry.pronunciation}</span>
                <span className="text-[11px] px-2 py-0.5 rounded border border-[#292929] text-[#D0D0D0]">
                  {dictOut.entry.partOfSpeech}
                </span>
              </div>
              <p className="text-sm text-[#FFFFFF]">{dictOut.entry.plainDefinition}</p>
              <p className="text-xs text-[#D0D0D0]">
                <strong>Academic Definition:</strong> {dictOut.entry.academicDefinition}
              </p>
              <p className="text-xs text-[#D0D0D0]">
                <strong>Formula / Example:</strong> {dictOut.entry.formulaOrExample}
              </p>
              <p className="text-xs text-[#A1A1AA]">
                <strong>Etymology:</strong> {dictOut.entry.etymology} · <strong>{dictLang}:</strong>{' '}
                {dictOut.entry.secondaryLanguageGloss}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 14: FOCUS MODE */}
      {tab === 'focus' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-6 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-6 h-6 text-[#FFFFFF] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold">Deep Focus & Distraction Lock</h2>
              <p className="text-xs text-[#D0D0D0] mt-1">
                Launch SCARVEX’s full-screen monochrome Focus Mode & App Lock workspace with session tracking, streak credit, and ambient silence.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-3.5">
              <p className="text-[11px] text-[#A1A1AA] uppercase">Studied Today</p>
              <p className="text-lg font-mono font-bold mt-1">{(profile?.completedHoursToday ?? 0).toFixed(1)} hrs</p>
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-3.5">
              <p className="text-[11px] text-[#A1A1AA] uppercase">Current Streak</p>
              <p className="text-lg font-mono font-bold mt-1">{profile?.streakDays ?? 0} days</p>
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-3.5">
              <p className="text-[11px] text-[#A1A1AA] uppercase">Due Flashcards</p>
              <p className="text-lg font-mono font-bold mt-1">{totalDueFlashcards}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('focus')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Open Full Focus & App Lock Mode
          </button>
        </div>
      )}
    </div>
  );
}
