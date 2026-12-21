import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  Compass,
  FileImage,
  GraduationCap,
  Layers,
  Loader2,
  Map as MapIcon,
  MessageSquare,
  Mic,
  MicOff,
  Plus,
  RotateCw,
  Save,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v30Post, type V30ApiMeta } from '../../lib/v30Client';
import { loadV30Store, makeV30Id, saveV30Store, type V30StoreState } from '../../lib/v30Store';

type Student30Tab =
  | 'mentor'
  | 'oral'
  | 'cards'
  | 'mastery'
  | 'handwriting'
  | 'gaps'
  | 'roadmap'
  | 'reading'
  | 'language';

type DifficultyLevel = V30StoreState['adaptiveDifficulty'];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function StudentLearningV30View() {
  const { activeUid, saveNote } = useStudy();
  const [tab, setTab] = useState<Student30Tab>('mentor');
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
    window.setTimeout(() => setNotice(''), 3200);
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

  const speakText = (text: string, lang = 'en-US') => {
    if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 0.98;
    window.speechSynthesis.speak(u);
  };

  // ── 21. AI Personal Mentor & 22. Adaptive Learning Difficulty ──
  const [mentorQuestion, setMentorQuestion] = useState('');
  const [mentorOut, setMentorOut] = useState<{
    mentor: {
      calibratedLevel: string;
      mentorResponse: string;
      analogy: string;
      adaptiveCheckQuestion: string;
      recommendedNextDifficulty: DifficultyLevel;
    };
    meta: V30ApiMeta;
  } | null>(null);

  // ── 23. AI Oral Examination ──
  const [oralTopic, setOralTopic] = useState('Thermodynamics — Second Law & Entropy');
  const [oralCurrentQ, setOralCurrentQ] = useState('');
  const [oralAnswer, setOralAnswer] = useState('');
  const [oralListening, setOralListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [oralHistory, setOralHistory] = useState<
    Array<{
      question: string;
      answer: string;
      scoreOutOf10: number;
      clarityFeedback: string;
      conceptualFeedback: string;
      modelIdealPoints: string[];
    }>
  >([]);

  const startVoiceCapture = () => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setErrorMsg('Browser microphone dictation is unavailable here. Type your spoken answer below.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (ev) => {
        const transcript = Array.from({ length: ev.results.length })
          .map((_, idx) => ev.results[idx]?.[0]?.transcript || '')
          .join(' ')
          .trim();
        if (transcript) {
          setOralAnswer((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setOralListening(false);
      rec.onend = () => setOralListening(false);
      recognitionRef.current = rec;
      setOralListening(true);
      rec.start();
    } catch {
      setOralListening(false);
      setErrorMsg('Could not activate microphone. Please type your viva response.');
    }
  };

  const stopVoiceCapture = () => {
    recognitionRef.current?.stop();
    setOralListening(false);
  };

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // ── 24. Automatic Revision Cards ──
  const [revSource, setRevSource] = useState(
    'Mitosis divides somatic cells into two genetically identical diploid daughter cells across prophase, metaphase, anaphase, and telophase. Meiosis produces four genetically diverse haploid gametes via crossing over and independent assortment.',
  );
  const [revDeck, setRevDeck] = useState<{
    deckTitle: string;
    cards: Array<{ front: string; back: string; hint: string; difficulty: string }>;
  } | null>(null);
  const [flippedIdx, setFlippedIdx] = useState<Record<number, boolean>>({});

  // ── 25. Subject Mastery Tracker ──
  const [newSubjectName, setNewSubjectName] = useState('');

  // ── 26. Handwriting Feedback ──
  const [hwPreview, setHwPreview] = useState('');
  const [hwMime, setHwMime] = useState('image/jpeg');
  const [hwResult, setHwResult] = useState<{
    transcription: string;
    legibilityScore: number;
    spacingScore: number;
    structureScore: number;
    strengths: string[];
    improvementDrills: string[];
    examPresentationTip: string;
  } | null>(null);

  const onHandwritingFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorMsg('Upload a JPEG, PNG, or WebP handwriting photograph.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setErrorMsg('Image must be 6 MB or smaller.');
      return;
    }
    setHwMime(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setHwPreview(reader.result);
        setErrorMsg('');
      }
    };
    reader.readAsDataURL(file);
  };

  // ── 27. Learning Gap Detector ──
  const [gapSubject, setGapSubject] = useState('Physics — Mechanics & Waves');
  const [gapNotes, setGapNotes] = useState('Missed projectile horizontal vs vertical decomposition and phase difference sign errors in standing waves.');
  const [gapOut, setGapOut] = useState<{
    overallReadinessPct: number;
    detectedGaps: Array<{
      concept: string;
      severity: string;
      prerequisiteMissing: string;
      remediationExercise: string;
    }>;
    quickWinSummary: string;
  } | null>(null);

  // ── 28. Personalized Learning Roadmap ──
  const [roadGoal, setRoadGoal] = useState('Master Linear Algebra & Multivariable Calculus for Machine Learning');
  const [roadWeeks, setRoadWeeks] = useState(8);
  const [roadOut, setRoadOut] = useState<{
    title: string;
    phases: Array<{
      phase: number;
      weeks: string;
      focus: string;
      deliverables: string[];
      assessmentMetric: string;
    }>;
  } | null>(null);

  // ── 29. AI Reading Assistant ──
  const [readPassage, setReadPassage] = useState('');
  const [readLevel, setReadLevel] = useState('High School');
  const [readOut, setReadOut] = useState<{
    mainThesis: string;
    simplifiedRewrite: string;
    keyVocabulary: Array<{ word: string; meaning: string }>;
    comprehensionQuestions: Array<{ question: string; answer: string }>;
  } | null>(null);
  const [revealAnswers, setRevealAnswers] = useState<Record<number, boolean>>({});

  // ── 30. Language Conversation Practice ──
  const [langTarget, setLangTarget] = useState('Spanish');
  const [langScenario, setLangScenario] = useState('University Science Library');
  const [langInput, setLangInput] = useState('');
  const [langTurns, setLangTurns] = useState<
    Array<{
      user: string;
      replyTargetLanguage: string;
      englishTranslation: string;
      grammarCorrection: string;
      pronunciationTip: string;
      suggestedNextReply: string;
    }>
  >([]);

  const langVoiceMap: Record<string, string> = {
    Spanish: 'es-ES',
    French: 'fr-FR',
    German: 'de-DE',
    Japanese: 'ja-JP',
    Hindi: 'hi-IN',
    Mandarin: 'zh-CN',
  };

  const TABS: Array<{ id: Student30Tab; label: string; badge: string; icon: React.ReactNode }> = [
    { id: 'mentor', label: 'Mentor & Adaptive', badge: '21-22', icon: <GraduationCap className="w-3.5 h-3.5" /> },
    { id: 'oral', label: 'Oral Exam Viva', badge: '23', icon: <Mic className="w-3.5 h-3.5" /> },
    { id: 'cards', label: 'Auto Revision Cards', badge: '24', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'mastery', label: 'Subject Mastery', badge: '25', icon: <Award className="w-3.5 h-3.5" /> },
    { id: 'handwriting', label: 'Handwriting Lab', badge: '26', icon: <FileImage className="w-3.5 h-3.5" /> },
    { id: 'gaps', label: 'Gap Detector', badge: '27', icon: <Search className="w-3.5 h-3.5" /> },
    { id: 'roadmap', label: 'Learning Roadmap', badge: '28', icon: <MapIcon className="w-3.5 h-3.5" /> },
    { id: 'reading', label: 'Reading Assistant', badge: '29', icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'language', label: 'Language Practice', badge: '30', icon: <MessageSquare className="w-3.5 h-3.5" /> },
  ];

  const avgMastery = store.masteryList.length
    ? Math.round(store.masteryList.reduce((s, m) => s + m.masteryPct, 0) / store.masteryList.length)
    : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#111111] border border-[#292929] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#A1A1AA]">
              SCARVEX EDU AI · STUDENT MENTOR SUITE
            </p>
            <h1 className="text-2xl font-bold text-[#FFFFFF] mt-1 tracking-tight">
              Student Learning Intelligence Suite
            </h1>
            <p className="text-sm text-[#D0D0D0] mt-1 max-w-3xl">
              Adaptive personal mentoring, voice-enabled oral examinations, automatic spaced-repetition decks, handwriting vision diagnostics, gap remediation, roadmaps, and language conversation training.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="bg-[#181818] border border-[#292929] px-3 py-2 text-right">
              <div className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">Adaptive Rigor</div>
              <div className="text-xs font-mono text-[#FFFFFF]">{store.adaptiveDifficulty}</div>
            </div>
            <div className="bg-[#181818] border border-[#292929] px-3 py-2 text-right">
              <div className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">Avg Mastery</div>
              <div className="text-xs font-mono text-[#FFFFFF]">{avgMastery}%</div>
            </div>
          </div>
        </div>

        {/* Tab Bar */}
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
        <div className="bg-[#181818] border border-[#FFFFFF] px-4 py-3 text-xs text-[#FFFFFF]">
          {errorMsg}
        </div>
      )}
      {notice && (
        <div className="bg-[#222222] border border-[#808080] px-4 py-2.5 text-xs text-[#FFFFFF]">
          {notice}
        </div>
      )}

      {/* ══ MODULES 21 & 22: AI PERSONAL MENTOR + ADAPTIVE LEARNING DIFFICULTY ══ */}
      {tab === 'mentor' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-[#111111] border border-[#292929] p-5 space-y-4">
            <div className="flex items-center gap-2 text-[#FFFFFF] font-semibold text-sm">
              <Sliders className="w-4 h-4" />
              <span>#22 Adaptive Difficulty Calibration</span>
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Controls vocabulary depth, mathematical proof rigor, and checkpoint challenge level across your mentor sessions.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(['Foundational', 'Intermediate', 'Advanced', 'Olympiad'] as DifficultyLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    updateStore((s) => ({ ...s, adaptiveDifficulty: lvl }));
                    notify(`Adaptive difficulty calibrated to ${lvl}.`);
                  }}
                  className={`px-3 py-2 text-xs font-medium border transition-colors ${
                    store.adaptiveDifficulty === lvl
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                      : 'bg-[#181818] text-[#D0D0D0] border-[#292929] hover:border-[#FFFFFF]'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
            <div className="pt-3 border-t border-[#292929] space-y-2">
              <div className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Live Mastery Context Sent</div>
              {store.masteryList.slice(0, 4).map((m) => (
                <div key={m.id} className="flex items-center justify-between text-xs text-[#D0D0D0]">
                  <span className="truncate pr-2">{m.subject}</span>
                  <span className="font-mono text-[#FFFFFF]">{m.masteryPct}%</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 bg-[#111111] border border-[#292929] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#FFFFFF] font-semibold text-sm">
                <GraduationCap className="w-4 h-4" />
                <span>#21 AI Personal Mentor</span>
              </div>
              <span className="text-[11px] font-mono text-[#A1A1AA]">
                Mode: {store.adaptiveDifficulty}
              </span>
            </div>
            <textarea
              value={mentorQuestion}
              onChange={(e) => setMentorQuestion(e.target.value)}
              rows={4}
              placeholder="Ask your mentor to explain a tough concept, review your study strategy, or walk through a derivation..."
              className="w-full bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none p-3 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const data = await v30Post<{
                      mentor: NonNullable<typeof mentorOut>['mentor'];
                      meta: V30ApiMeta;
                    }>('/api/v30/student/mentor', {
                      question: mentorQuestion,
                      difficulty: store.adaptiveDifficulty,
                      masterySnapshot: store.masteryList.map((m) => ({ subject: m.subject, pct: m.masteryPct })),
                    });
                    setMentorOut(data);
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Ask Personal Mentor
              </button>
              {mentorOut?.mentor.recommendedNextDifficulty &&
                mentorOut.mentor.recommendedNextDifficulty !== store.adaptiveDifficulty && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextLvl = mentorOut.mentor.recommendedNextDifficulty;
                      updateStore((s) => ({ ...s, adaptiveDifficulty: nextLvl }));
                      notify(`Difficulty auto-adjusted to ${nextLvl}.`);
                    }}
                    className="inline-flex items-center gap-2 px-3 py-2 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF] hover:bg-[#222222]"
                  >
                    Apply Recommended Level: {mentorOut.mentor.recommendedNextDifficulty}
                  </button>
                )}
            </div>

            {mentorOut && (
              <div className="space-y-4 pt-4 border-t border-[#292929]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#A1A1AA]">
                  <span>CALIBRATED: {mentorOut.mentor.calibratedLevel}</span>
                  <span>
                    {mentorOut.meta.model} · {mentorOut.meta.latencyMs}ms
                  </span>
                </div>
                <div className="bg-[#181818] border border-[#292929] p-4 text-sm text-[#FFFFFF] whitespace-pre-wrap leading-relaxed">
                  {mentorOut.mentor.mentorResponse}
                </div>
                {mentorOut.mentor.analogy && (
                  <div className="bg-[#181818] border-l-2 border-[#FFFFFF] p-3 text-xs text-[#D0D0D0]">
                    <span className="uppercase font-mono text-[10px] text-[#A1A1AA] block mb-1">Intuition Analogy</span>
                    {mentorOut.mentor.analogy}
                  </div>
                )}
                {mentorOut.mentor.adaptiveCheckQuestion && (
                  <div className="bg-[#222222] border border-[#292929] p-3 text-xs text-[#FFFFFF]">
                    <span className="uppercase font-mono text-[10px] text-[#A1A1AA] block mb-1">
                      Adaptive Mastery Check
                    </span>
                    {mentorOut.mentor.adaptiveCheckQuestion}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ MODULE 23: AI ORAL EXAMINATION ══ */}
      {tab === 'oral' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#FFFFFF]">#23 AI Oral Examination (Viva Simulator)</h2>
              <p className="text-xs text-[#A1A1AA]">
                Speak with your microphone or type your defense. The AI examiner scores conceptual accuracy and probes deeper.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const res = await v30Post<{
                      viva: { nextVivaQuestion: string };
                    }>('/api/v30/student/oral-exam', {
                      topic: oralTopic,
                      questionAsked: '',
                      spokenAnswer: '',
                    });
                    setOralCurrentQ(res.viva.nextVivaQuestion);
                    setOralAnswer('');
                    speakText(res.viva.nextVivaQuestion);
                  })
                }
                className="px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7]"
              >
                {oralCurrentQ ? 'New Viva Question' : 'Start Oral Viva'}
              </button>
            </div>
          </div>

          <input
            type="text"
            value={oralTopic}
            onChange={(e) => setOralTopic(e.target.value)}
            placeholder="Oral exam subject or thesis topic"
            className="w-full bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none px-3 py-2 text-sm text-[#FFFFFF]"
          />

          {oralCurrentQ && (
            <div className="bg-[#181818] border border-[#FFFFFF] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase text-[#A1A1AA]">Examiner Question</span>
                <button
                  type="button"
                  onClick={() => speakText(oralCurrentQ)}
                  className="inline-flex items-center gap-1.5 text-xs text-[#D0D0D0] hover:text-[#FFFFFF]"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Read Aloud
                </button>
              </div>
              <p className="text-sm font-medium text-[#FFFFFF]">{oralCurrentQ}</p>
            </div>
          )}

          <div className="space-y-3">
            <textarea
              value={oralAnswer}
              onChange={(e) => setOralAnswer(e.target.value)}
              rows={4}
              placeholder="Click Record Answer to dictate via microphone, or type your oral response here..."
              className="w-full bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none p-3 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={oralListening ? stopVoiceCapture : startVoiceCapture}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border ${
                  oralListening
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                    : 'bg-[#000000] text-[#FFFFFF] border-[#FFFFFF] hover:bg-[#222222]'
                }`}
              >
                {oralListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {oralListening ? 'Stop Listening' : 'Record Voice Answer'}
              </button>
              <button
                type="button"
                disabled={busy || !oralAnswer.trim()}
                onClick={() =>
                  run(async () => {
                    const asked = oralCurrentQ || `Explain ${oralTopic}`;
                    const res = await v30Post<{
                      viva: {
                        scoreOutOf10: number;
                        clarityFeedback: string;
                        conceptualFeedback: string;
                        modelIdealPoints: string[];
                        nextVivaQuestion: string;
                      };
                    }>('/api/v30/student/oral-exam', {
                      topic: oralTopic,
                      questionAsked: asked,
                      spokenAnswer: oralAnswer,
                    });
                    setOralHistory((prev) => [
                      {
                        question: asked,
                        answer: oralAnswer,
                        scoreOutOf10: res.viva.scoreOutOf10,
                        clarityFeedback: res.viva.clarityFeedback,
                        conceptualFeedback: res.viva.conceptualFeedback,
                        modelIdealPoints: res.viva.modelIdealPoints || [],
                      },
                      ...prev,
                    ]);
                    setOralCurrentQ(res.viva.nextVivaQuestion);
                    setOralAnswer('');
                    if (res.viva.nextVivaQuestion) speakText(res.viva.nextVivaQuestion);
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Submit Viva Response
              </button>
            </div>
          </div>

          {oralHistory.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-[#292929]">
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">Examiner Transcript & Scores</h3>
              {oralHistory.map((item, idx) => (
                <div key={idx} className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#FFFFFF]">Q: {item.question}</span>
                    <span className="text-xs font-mono px-2 py-0.5 bg-[#FFFFFF] text-[#000000] shrink-0">
                      {item.scoreOutOf10} / 10
                    </span>
                  </div>
                  <p className="text-xs text-[#D0D0D0]">Your Answer: {item.answer}</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#292929] text-xs">
                    <div>
                      <span className="text-[10px] font-mono uppercase text-[#A1A1AA]">Clarity</span>
                      <p className="text-[#D0D0D0] mt-0.5">{item.clarityFeedback}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-mono uppercase text-[#A1A1AA]">Conceptual Accuracy</span>
                      <p className="text-[#D0D0D0] mt-0.5">{item.conceptualFeedback}</p>
                    </div>
                  </div>
                  {item.modelIdealPoints.length > 0 && (
                    <ul className="list-disc pl-5 text-xs text-[#A1A1AA] space-y-0.5 pt-1">
                      {item.modelIdealPoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 24: AUTOMATIC REVISION CARDS ══ */}
      {tab === 'cards' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#FFFFFF]">#24 Automatic Revision Cards</h2>
              <p className="text-xs text-[#A1A1AA]">
                Paste lecture notes or textbook excerpts to synthesize interactive click-to-flip spaced-repetition cards.
              </p>
            </div>
            {revDeck && (
              <button
                type="button"
                onClick={() => {
                  const md = revDeck.cards
                    .map((c, i) => `### Card ${i + 1} (${c.difficulty})\n**Q:** ${c.front}\n**A:** ${c.back}\n*Hint:* ${c.hint}`)
                    .join('\n\n');
                  saveNote({
                    title: `Revision Deck — ${revDeck.deckTitle}`,
                    subject: 'Revision Cards',
                    folder: 'Revision Notes',
                    content: md,
                    tags: ['v30', 'revision-cards'],
                  });
                  notify('Revision deck archived into your Study Notes.');
                }}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF] hover:bg-[#222222]"
              >
                <Save className="w-3.5 h-3.5" /> Save Deck to Notes
              </button>
            )}
          </div>

          <textarea
            value={revSource}
            onChange={(e) => setRevSource(e.target.value)}
            rows={4}
            placeholder="Paste study material or topic summary..."
            className="w-full bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none p-3 text-sm text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v30Post<{ deck: NonNullable<typeof revDeck> }>('/api/v30/student/revision-cards', {
                  sourceText: revSource,
                });
                setRevDeck(res.deck);
                setFlippedIdx({});
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Generate Revision Deck
          </button>

          {revDeck && (
            <div className="space-y-3 pt-4 border-t border-[#292929]">
              <h3 className="text-sm font-bold text-[#FFFFFF]">
                {revDeck.deckTitle} ({revDeck.cards.length} cards — click any card to flip)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {revDeck.cards.map((c, idx) => {
                  const flipped = Boolean(flippedIdx[idx]);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setFlippedIdx((p) => ({ ...p, [idx]: !p[idx] }))}
                      className={`text-left p-4 border transition-colors min-h-[150px] flex flex-col justify-between ${
                        flipped
                          ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                          : 'bg-[#181818] text-[#FFFFFF] border-[#292929] hover:border-[#FFFFFF]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono uppercase opacity-75">
                        <span>{flipped ? 'ANSWER' : `CARD ${idx + 1}`}</span>
                        <span>{c.difficulty}</span>
                      </div>
                      <p className="text-sm font-medium my-3 leading-snug">{flipped ? c.back : c.front}</p>
                      <div className="flex items-center justify-between text-[11px] opacity-75">
                        <span className="truncate pr-2">{flipped ? 'Click to flip back' : `Hint: ${c.hint}`}</span>
                        <RotateCw className="w-3 h-3 shrink-0" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 25: SUBJECT MASTERY TRACKER ══ */}
      {tab === 'mastery' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#FFFFFF]">#25 Subject Mastery Tracker</h2>
              <p className="text-xs text-[#A1A1AA]">
                Track subject mastery percentages and logged hours. Synced automatically with your AI Personal Mentor & Gap Detector.
              </p>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="Add new subject..."
                className="bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none px-3 py-1.5 text-xs text-[#FFFFFF]"
              />
              <button
                type="button"
                onClick={() => {
                  const s = newSubjectName.trim();
                  if (!s) return;
                  updateStore((prev) => ({
                    ...prev,
                    masteryList: [
                      ...prev.masteryList,
                      {
                        id: makeV30Id('ms'),
                        subject: s,
                        masteryPct: 50,
                        hoursLogged: 1,
                        lastPracticed: new Date().toISOString().slice(0, 10),
                      },
                    ],
                  }));
                  setNewSubjectName('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </div>

          {/* Grayscale SVG Bar Overview */}
          <div className="bg-[#181818] border border-[#292929] p-4">
            <div className="text-[11px] font-mono uppercase text-[#A1A1AA] mb-3">Monochrome Mastery Distribution</div>
            <svg viewBox="0 0 640 140" className="w-full h-36" role="img" aria-label="Subject mastery chart">
              <line x1="20" y1="115" x2="620" y2="115" stroke="#303030" strokeWidth="1" />
              {store.masteryList.slice(0, 8).map((item, idx) => {
                const count = Math.min(8, store.masteryList.length);
                const slot = 580 / Math.max(1, count);
                const barW = Math.min(48, slot - 16);
                const x = 30 + idx * slot + (slot - barW) / 2;
                const barH = Math.max(4, (item.masteryPct / 100) * 90);
                const y = 115 - barH;
                return (
                  <g key={item.id}>
                    <rect x={x} y={y} width={barW} height={barH} fill={idx % 2 === 0 ? '#FFFFFF' : '#D0D0D0'} />
                    <text x={x + barW / 2} y={y - 5} textAnchor="middle" fill="#FFFFFF" fontSize="10" fontFamily="monospace">
                      {item.masteryPct}%
                    </text>
                    <text x={x + barW / 2} y="130" textAnchor="middle" fill="#808080" fontSize="9">
                      {item.subject.slice(0, 10)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="space-y-3">
            {store.masteryList.map((m) => (
              <div key={m.id} className="bg-[#181818] border border-[#292929] p-4 flex flex-col md:flex-row md:items-center gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#FFFFFF] truncate">{m.subject}</span>
                    <span className="text-xs font-mono text-[#FFFFFF]">{m.masteryPct}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#000000] border border-[#292929] mt-2">
                    <div className="h-full bg-[#FFFFFF]" style={{ width: `${m.masteryPct}%` }} />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={m.masteryPct}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateStore((prev) => ({
                        ...prev,
                        masteryList: prev.masteryList.map((x) =>
                          x.id === m.id ? { ...x, masteryPct: val, lastPracticed: new Date().toISOString().slice(0, 10) } : x,
                        ),
                      }));
                    }}
                    className="w-28 accent-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateStore((prev) => ({
                        ...prev,
                        masteryList: prev.masteryList.map((x) =>
                          x.id === m.id ? { ...x, hoursLogged: x.hoursLogged + 1 } : x,
                        ),
                      }))
                    }
                    className="px-2.5 py-1 text-[11px] font-mono bg-[#000000] text-[#FFFFFF] border border-[#292929] hover:border-[#FFFFFF]"
                  >
                    {m.hoursLogged}h +1h
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${m.subject}`}
                    onClick={() =>
                      updateStore((prev) => ({
                        ...prev,
                        masteryList: prev.masteryList.filter((x) => x.id !== m.id),
                      }))
                    }
                    className="p-1.5 text-[#A1A1AA] hover:text-[#FFFFFF]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ══ MODULE 26: HANDWRITING FEEDBACK ══ */}
      {tab === 'handwriting' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-[#FFFFFF]">#26 Handwriting Feedback & Exam Presentation Lab</h2>
            <p className="text-xs text-[#A1A1AA]">
              Upload a JPEG, PNG, or WebP photo of handwritten notes or exam answers (max 6 MB) for multimodal AI transcription and legibility scoring.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <label className="block bg-[#181818] border border-dashed border-[#808080] hover:border-[#FFFFFF] p-6 text-center cursor-pointer">
                <FileImage className="w-6 h-6 text-[#FFFFFF] mx-auto mb-2" />
                <span className="text-xs text-[#D0D0D0] block">Select Handwriting Photo (JPEG / PNG / WebP)</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onHandwritingFile} className="hidden" />
              </label>
              {hwPreview && (
                <img
                  src={hwPreview}
                  alt="Uploaded handwriting preview"
                  className="w-full max-h-64 object-contain bg-[#000000] border border-[#292929] grayscale"
                />
              )}
              <button
                type="button"
                disabled={busy || !hwPreview}
                onClick={() =>
                  run(async () => {
                    const res = await v30Post<{ feedback: NonNullable<typeof hwResult> }>(
                      '/api/v30/student/handwriting-feedback',
                      { imageBase64: hwPreview, mimeType: hwMime },
                    );
                    setHwResult(res.feedback);
                  })
                }
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000] disabled:opacity-40"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
                Evaluate Handwriting
              </button>
            </div>

            <div className="bg-[#181818] border border-[#292929] p-4 space-y-4">
              {!hwResult ? (
                <p className="text-xs text-[#A1A1AA]">Upload an image and run evaluation to inspect transcription, legibility, spacing, and structure scores.</p>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Legibility', val: hwResult.legibilityScore },
                      { label: 'Spacing', val: hwResult.spacingScore },
                      { label: 'Structure', val: hwResult.structureScore },
                    ].map((s) => (
                      <div key={s.label} className="bg-[#111111] border border-[#292929] p-2.5 text-center">
                        <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">{s.label}</div>
                        <div className="text-lg font-bold font-mono text-[#FFFFFF]">{s.val}%</div>
                      </div>
                    ))}
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase text-[#A1A1AA] mb-1">Transcription</div>
                    <p className="text-xs text-[#FFFFFF] whitespace-pre-wrap bg-[#111111] border border-[#292929] p-3">
                      {hwResult.transcription}
                    </p>
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase text-[#A1A1AA] mb-1">Improvement Drills</div>
                    <ul className="list-disc pl-5 text-xs text-[#D0D0D0] space-y-1">
                      {hwResult.improvementDrills.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  </div>
                  {hwResult.examPresentationTip && (
                    <div className="text-xs text-[#FFFFFF] border-l-2 border-[#FFFFFF] pl-3">
                      {hwResult.examPresentationTip}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══ MODULE 27: LEARNING GAP DETECTOR ══ */}
      {tab === 'gaps' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#27 Learning Gap Detector</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={gapSubject}
              onChange={(e) => setGapSubject(e.target.value)}
              placeholder="Subject"
              className="bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <input
              type="text"
              value={gapNotes}
              onChange={(e) => setGapNotes(e.target.value)}
              placeholder="Recent test mistakes or areas of confusion..."
              className="md:col-span-2 bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none px-3 py-2 text-sm text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const summary = `${gapNotes}\nMastery Snapshot: ${store.masteryList
                  .map((m) => `${m.subject}=${m.masteryPct}%`)
                  .join(', ')}`;
                const res = await v30Post<{ diagnosis: NonNullable<typeof gapOut> }>('/api/v30/student/gap-detector', {
                  subject: gapSubject,
                  quizHistory: summary,
                });
                setGapOut(res.diagnosis);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Detect Foundational Gaps
          </button>

          {gapOut && (
            <div className="space-y-4 pt-4 border-t border-[#292929]">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#181818] border border-[#292929] p-4">
                <div>
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Quick-Win Summary</div>
                  <p className="text-sm text-[#FFFFFF] mt-1">{gapOut.quickWinSummary}</p>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Readiness</div>
                  <div className="text-2xl font-bold font-mono text-[#FFFFFF]">{gapOut.overallReadinessPct}%</div>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {gapOut.detectedGaps.map((g, i) => (
                  <div key={i} className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#FFFFFF]">{g.concept}</span>
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 bg-[#FFFFFF] text-[#000000]">
                        {g.severity}
                      </span>
                    </div>
                    <p className="text-xs text-[#A1A1AA]">Missing Prerequisite: {g.prerequisiteMissing}</p>
                    <p className="text-xs text-[#D0D0D0]">Remediation Drill: {g.remediationExercise}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 28: PERSONALIZED LEARNING ROADMAP ══ */}
      {tab === 'roadmap' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#28 Personalized Learning Roadmap</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              type="text"
              value={roadGoal}
              onChange={(e) => setRoadGoal(e.target.value)}
              placeholder="Academic target goal..."
              className="md:col-span-3 bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <input
              type="number"
              min={1}
              max={52}
              value={roadWeeks}
              onChange={(e) => setRoadWeeks(Number(e.target.value) || 6)}
              className="bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none px-3 py-2 text-sm text-[#FFFFFF] font-mono"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v30Post<{ roadmap: NonNullable<typeof roadOut> }>('/api/v30/student/roadmap', {
                  targetGoal: roadGoal,
                  horizonWeeks: roadWeeks,
                });
                setRoadOut(res.roadmap);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Compass className="w-3.5 h-3.5" />}
            Generate {roadWeeks}-Week Roadmap
          </button>

          {roadOut && (
            <div className="space-y-3 pt-4 border-t border-[#292929]">
              <h3 className="text-sm font-bold text-[#FFFFFF]">{roadOut.title}</h3>
              {roadOut.phases.map((p) => (
                <div key={p.phase} className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#FFFFFF]">
                      Phase {p.phase}: {p.focus}
                    </span>
                    <span className="text-xs font-mono text-[#A1A1AA]">{p.weeks}</span>
                  </div>
                  <ul className="list-disc pl-5 text-xs text-[#D0D0D0] space-y-1">
                    {p.deliverables.map((d, idx) => (
                      <li key={idx}>{d}</li>
                    ))}
                  </ul>
                  <div className="text-[11px] font-mono text-[#A1A1AA] pt-1 border-t border-[#292929]">
                    Assessment Checkpoint: {p.assessmentMetric}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 29: AI READING ASSISTANT ══ */}
      {tab === 'reading' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#FFFFFF]">#29 AI Reading Assistant</h2>
            <select
              value={readLevel}
              onChange={(e) => setReadLevel(e.target.value)}
              className="bg-[#181818] border border-[#292929] px-3 py-1.5 text-xs text-[#FFFFFF]"
            >
              <option>Middle School</option>
              <option>High School</option>
              <option>Undergraduate</option>
              <option>Plain English Executive</option>
            </select>
          </div>
          <textarea
            value={readPassage}
            onChange={(e) => setReadPassage(e.target.value)}
            rows={5}
            placeholder="Paste a dense research paper paragraph, classical text, or textbook excerpt..."
            className="w-full bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none p-3 text-sm text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v30Post<{ reading: NonNullable<typeof readOut> }>('/api/v30/student/reading-assist', {
                  passage: readPassage,
                  readingLevel: readLevel,
                });
                setReadOut(res.reading);
                setRevealAnswers({});
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
            Simplify & Analyze Passage
          </button>

          {readOut && (
            <div className="space-y-4 pt-4 border-t border-[#292929]">
              <div className="bg-[#181818] border-l-2 border-[#FFFFFF] p-4">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Main Thesis</div>
                <p className="text-sm text-[#FFFFFF] mt-1">{readOut.mainThesis}</p>
              </div>
              <div className="bg-[#181818] border border-[#292929] p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono uppercase text-[#A1A1AA]">
                    Simplified Rewrite ({readLevel})
                  </span>
                  <button
                    type="button"
                    onClick={() => speakText(readOut.simplifiedRewrite)}
                    className="inline-flex items-center gap-1 text-xs text-[#D0D0D0] hover:text-[#FFFFFF]"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Listen
                  </button>
                </div>
                <p className="text-sm text-[#D0D0D0] leading-relaxed whitespace-pre-wrap">{readOut.simplifiedRewrite}</p>
              </div>
              {readOut.keyVocabulary.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {readOut.keyVocabulary.map((v, idx) => (
                    <div key={idx} className="bg-[#181818] border border-[#292929] p-3">
                      <div className="text-xs font-bold text-[#FFFFFF]">{v.word}</div>
                      <div className="text-xs text-[#D0D0D0] mt-1">{v.meaning}</div>
                    </div>
                  ))}
                </div>
              )}
              {readOut.comprehensionQuestions.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Comprehension Checks</div>
                  {readOut.comprehensionQuestions.map((q, idx) => (
                    <div key={idx} className="bg-[#181818] border border-[#292929] p-3 space-y-2">
                      <div className="text-xs font-semibold text-[#FFFFFF]">{q.question}</div>
                      {revealAnswers[idx] ? (
                        <p className="text-xs text-[#D0D0D0]">{q.answer}</p>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setRevealAnswers((p) => ({ ...p, [idx]: true }))}
                          className="text-[11px] underline text-[#A1A1AA] hover:text-[#FFFFFF]"
                        >
                          Reveal Answer
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 30: LANGUAGE CONVERSATION PRACTICE ══ */}
      {tab === 'language' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#FFFFFF]">#30 Language Conversation Practice</h2>
            <div className="flex flex-wrap gap-2">
              <select
                value={langTarget}
                onChange={(e) => setLangTarget(e.target.value)}
                className="bg-[#181818] border border-[#292929] px-3 py-1.5 text-xs text-[#FFFFFF]"
              >
                {Object.keys(langVoiceMap).map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              <input
                type="text"
                value={langScenario}
                onChange={(e) => setLangScenario(e.target.value)}
                placeholder="Roleplay scenario"
                className="bg-[#181818] border border-[#292929] px-3 py-1.5 text-xs text-[#FFFFFF]"
              />
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={langInput}
              onChange={(e) => setLangInput(e.target.value)}
              placeholder={`Write a message in ${langTarget} (or English to translate)...`}
              className="flex-1 bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy || !langInput.trim()}
              onClick={() =>
                run(async () => {
                  const msg = langInput.trim();
                  const res = await v30Post<{
                    conversation: {
                      replyTargetLanguage: string;
                      englishTranslation: string;
                      grammarCorrection: string;
                      pronunciationTip: string;
                      suggestedNextReply: string;
                    };
                  }>('/api/v30/student/language-practice', {
                    language: langTarget,
                    scenario: langScenario,
                    userMessage: msg,
                  });
                  setLangTurns((prev) => [{ user: msg, ...res.conversation }, ...prev]);
                  setLangInput('');
                  speakText(res.conversation.replyTargetLanguage, langVoiceMap[langTarget] || 'en-US');
                })
              }
              className="px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000] disabled:opacity-40"
            >
              Send
            </button>
          </div>

          <div className="space-y-3 pt-2">
            {langTurns.map((t, idx) => (
              <div key={idx} className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                <div className="text-xs text-[#A1A1AA]">You: {t.user}</div>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-[#FFFFFF]">{t.replyTargetLanguage}</p>
                  <button
                    type="button"
                    onClick={() => speakText(t.replyTargetLanguage, langVoiceMap[langTarget] || 'en-US')}
                    className="inline-flex items-center gap-1 text-xs text-[#D0D0D0] hover:text-[#FFFFFF] shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Hear
                  </button>
                </div>
                <p className="text-xs text-[#D0D0D0]">Translation: {t.englishTranslation}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-[#292929] text-xs text-[#A1A1AA]">
                  <div>Grammar Coaching: {t.grammarCorrection}</div>
                  <div>Pronunciation: {t.pronunciationTip}</div>
                </div>
                {t.suggestedNextReply && (
                  <button
                    type="button"
                    onClick={() => setLangInput(t.suggestedNextReply)}
                    className="text-[11px] font-mono text-[#FFFFFF] underline"
                  >
                    Try Next Reply: {t.suggestedNextReply}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
