import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  RotateCcw,
  Sparkles,
  Volume1,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { runEcosystemAi } from '../lib/aiClient';
import { shuffleQuestionOptions } from '../lib/shuffle';
import { ViewportMode } from '../types/study';

type LangCode = 'es' | 'fr' | 'de' | 'ja' | 'zh' | 'it' | 'ko';
type Tier = 'Beginner' | 'Intermediate' | 'Advanced';

interface LanguageLessonItem {
  phrase: string;
  romanization?: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  note: string;
}

interface LanguageSpec {
  code: LangCode;
  name: string;
  locale: string;
  rightFeedback: string;
  wrongFeedback: string;
  tiers: Record<Tier, LanguageLessonItem[]>;
}

const LANGUAGES: LanguageSpec[] = [
  {
    code: 'es',
    name: 'Spanish',
    locale: 'es-ES',
    rightFeedback: '¡Excelente! Respuesta correcta.',
    wrongFeedback: 'No exactamente. Escucha la frase otra vez.',
    tiers: {
      Beginner: [
        {
          phrase: '¿Dónde está la biblioteca universitaria?',
          prompt: 'What does this phrase ask?',
          options: [
            'Where is the university library?',
            'When does the university open?',
            'Who works at the bookstore?',
            'How far is the train station?',
          ],
          correctIndex: 0,
          note: '"Dónde está" asks for location; "biblioteca" means library.',
        },
        {
          phrase: 'Necesito repasar mis apuntes antes del examen.',
          prompt: 'Choose the accurate translation:',
          options: [
            'I need to review my notes before the exam.',
            'I forgot to print my essay after class.',
            'I prefer studying physics in the morning.',
            'We finished the group project yesterday.',
          ],
          correctIndex: 0,
          note: '"Repasar" means to review; "apuntes" are study notes.',
        },
        {
          phrase: 'Mucho gusto en conocerte hoy.',
          prompt: 'What is the meaning of this greeting?',
          options: [
            'Nice to meet you today.',
            'See you tomorrow morning.',
            'Thank you for your help.',
            'Good luck on your presentation.',
          ],
          correctIndex: 0,
          note: '"Mucho gusto" is a polite way to say pleased to meet you.',
        },
      ],
      Intermediate: [
        {
          phrase: 'Aunque el problema parecía complejo, logramos resolverlo.',
          prompt: 'Select the best translation:',
          options: [
            'Although the problem seemed complex, we managed to solve it.',
            'Because the exam was simple, everyone finished early.',
            'Unless we analyze the data, the experiment will fail.',
            'Before the lecture ended, we asked three questions.',
          ],
          correctIndex: 0,
          note: '"Aunque" introduces a concession ("although"); "lograr" means to manage/achieve.',
        },
        {
          phrase: 'Es fundamental que comprendas la teoría antes de practicar.',
          prompt: 'Identify the grammatical mood and meaning:',
          options: [
            'Subjunctive: It is essential that you understand the theory before practicing.',
            'Future tense: You will memorize the chapter tomorrow night.',
            'Past perfect: You had already completed the laboratory report.',
            'Imperative: Close the textbook and listen carefully.',
          ],
          correctIndex: 0,
          note: '"Es fundamental que" triggers the present subjunctive ("comprendas").',
        },
      ],
      Advanced: [
        {
          phrase: 'Si hubiéramos verificado la hipótesis, habríamos evitado el sesgo.',
          prompt: 'Translate this contrary-to-fact conditional:',
          options: [
            'If we had verified the hypothesis, we would have avoided the bias.',
            'If we verify the data now, we will publish the findings.',
            'Whenever scientists test assumptions, new models emerge.',
            'Even if the sample grows, variance remains constant.',
          ],
          correctIndex: 0,
          note: 'Pluperfect subjunctive ("hubiéramos verificado") + conditional perfect ("habríamos evitado").',
        },
      ],
    },
  },
  {
    code: 'fr',
    name: 'French',
    locale: 'fr-FR',
    rightFeedback: 'Très bien ! Bonne réponse.',
    wrongFeedback: 'Pas tout à fait. Réessayez avec attention.',
    tiers: {
      Beginner: [
        {
          phrase: 'Je voudrais un café et un croissant, s’il vous plaît.',
          prompt: 'What is the speaker requesting?',
          options: [
            'I would like a coffee and a croissant, please.',
            'Where can I buy a train ticket, please?',
            'Do you have a quiet table near the window?',
            'Could you repeat that sentence slowly?',
          ],
          correctIndex: 0,
          note: '"Je voudrais" is the polite conditional form of "vouloir".',
        },
        {
          phrase: 'Nous étudions les mathématiques chaque soir.',
          prompt: 'Choose the right meaning:',
          options: [
            'We study mathematics every evening.',
            'They teach history every Monday.',
            'I enjoy reading literature on weekends.',
            'She writes code every afternoon.',
          ],
          correctIndex: 0,
          note: '"Chaque soir" translates to "every evening".',
        },
      ],
      Intermediate: [
        {
          phrase: 'Il faut que nous préparions notre exposé ensemble.',
          prompt: 'Translate this sentence accurately:',
          options: [
            'We must prepare our presentation together.',
            'We already submitted our final report.',
            'They cancelled the seminar until Friday.',
            'She prefers working independently in silence.',
          ],
          correctIndex: 0,
          note: '"Il faut que" requires the subjunctive ("préparions").',
        },
      ],
      Advanced: [
        {
          phrase: 'Bien que cette démarche soit rigoureuse, elle demeure perfectible.',
          prompt: 'Select the precise nuance:',
          options: [
            'Although this approach is rigorous, it remains open to improvement.',
            'Because the method is outdated, it should be discarded immediately.',
            'While the evidence is scarce, the conclusion is indisputable.',
            'Whenever constraints tighten, precision tends to decline.',
          ],
          correctIndex: 0,
          note: '"Bien que" takes subjunctive ("soit"); "demeurer perfectible" means remains improvable.',
        },
      ],
    },
  },
  {
    code: 'de',
    name: 'German',
    locale: 'de-DE',
    rightFeedback: 'Ausgezeichnet! Das ist richtig.',
    wrongFeedback: 'Leider nicht richtig. Hör noch einmal zu.',
    tiers: {
      Beginner: [
        {
          phrase: 'Ich lerne heute neue Vokabeln für den Kurs.',
          prompt: 'What is the speaker doing today?',
          options: [
            'I am learning new vocabulary for the course today.',
            'I am visiting the science museum this afternoon.',
            'I am cooking dinner for my classmates.',
            'I am booking a flight to Berlin.',
          ],
          correctIndex: 0,
          note: 'German follows V2 word order: verb ("lerne") stays in the second position.',
        },
        {
          phrase: 'Können Sie das bitte langsamer wiederholen?',
          prompt: 'What does this polite request mean?',
          options: [
            'Could you please repeat that more slowly?',
            'Could you write your email address down?',
            'Where does the next lecture take place?',
            'How long does the exam last?',
          ],
          correctIndex: 0,
          note: '"Langsamer" is the comparative of "langsam" (slow).',
        },
      ],
      Intermediate: [
        {
          phrase: 'Obwohl die Aufgabe schwierig war, habe ich sie gelöst.',
          prompt: 'Select the matching English sentence:',
          options: [
            'Although the task was difficult, I solved it.',
            'Because the textbook was missing, I borrowed one.',
            'Before the bell rang, we checked our equations.',
            'Unless you practice daily, fluency fades.',
          ],
          correctIndex: 0,
          note: 'Subordinating conjunction "obwohl" sends the conjugated verb ("war") to the end.',
        },
      ],
      Advanced: [
        {
          phrase: 'Die vorgelegte Analyse wirft entscheidende methodische Fragen auf.',
          prompt: 'Choose the exact academic translation:',
          options: [
            'The presented analysis raises decisive methodological questions.',
            'The earlier experiment confirmed every initial assumption.',
            'The committee approved the revised budget proposal.',
            'This framework eliminates all statistical uncertainty.',
          ],
          correctIndex: 0,
          note: 'Separable verb "aufwerfen" (to raise/pose a question) splits to the clause end.',
        },
      ],
    },
  },
  {
    code: 'ja',
    name: 'Japanese',
    locale: 'ja-JP',
    rightFeedback: '素晴らしい！正解です。',
    wrongFeedback: '惜しいです。もう一度聞いてみましょう。',
    tiers: {
      Beginner: [
        {
          phrase: '毎日図書館で日本語を勉強します。',
          romanization: 'Mainichi toshokan de nihongo o benkyou shimasu.',
          prompt: 'What does this sentence mean?',
          options: [
            'I study Japanese at the library every day.',
            'I drink green tea at the café every morning.',
            'I take the train to Tokyo on weekends.',
            'I read science magazines before sleeping.',
          ],
          correctIndex: 0,
          note: 'Particle "で" marks the location of an action ("toshokan de").',
        },
        {
          phrase: 'もう一度ゆっくり話してください。',
          romanization: 'Mou ichido yukkuri hanashite kudasai.',
          prompt: 'Identify the meaning of this request:',
          options: [
            'Please speak slowly one more time.',
            'Please open the textbook to page ten.',
            'Please tell me where the station is.',
            'Please wait five minutes outside.',
          ],
          correctIndex: 0,
          note: '"〜てください" is the polite request form.',
        },
      ],
      Intermediate: [
        {
          phrase: '試験に合格するために、毎日復習しています。',
          romanization: 'Shiken ni goukaku suru tame ni, mainichi fukushuu shite imasu.',
          prompt: 'Translate this goal-oriented sentence:',
          options: [
            'I review every day in order to pass the exam.',
            'After passing the interview, I celebrated with friends.',
            'Because the lecture was cancelled, I studied at home.',
            'Before starting the thesis, I gathered references.',
          ],
          correctIndex: 0,
          note: '"〜ために" expresses purpose ("in order to").',
        },
      ],
      Advanced: [
        {
          phrase: '仮説の妥当性を検証する上で、客観的な指標が不可欠である。',
          romanization: 'Kasetsu no datousei o kenshou suru ue de, kyakukanteki na shihyou ga fukaketsu de aru.',
          prompt: 'Select the accurate formal translation:',
          options: [
            'Objective metrics are indispensable when verifying the validity of a hypothesis.',
            'Subjective surveys often reveal unexpected cultural nuances.',
            'Experimental results should be summarized before peer review.',
            'Historical archives provide context for modern policy debates.',
          ],
          correctIndex: 0,
          note: '"〜上で" means "in the course of / when doing"; "不可欠" means indispensable.',
        },
      ],
    },
  },
  {
    code: 'zh',
    name: 'Mandarin',
    locale: 'zh-CN',
    rightFeedback: '太棒了！回答正确。',
    wrongFeedback: '不太对，再听一遍发音。',
    tiers: {
      Beginner: [
        {
          phrase: '我每天晚上复习今天的笔记。',
          romanization: 'Wǒ měitiān wǎnshang fùxí jīntiān de bǐjì.',
          prompt: 'What does this sentence express?',
          options: [
            'Every evening I review today’s notes.',
            'Every morning I walk to the university campus.',
            'I am writing an email to my advisor.',
            'We will visit the library tomorrow.',
          ],
          correctIndex: 0,
          note: '"复习" (fùxí) means to review; "笔记" (bǐjì) means notes.',
        },
        {
          phrase: '请问，去地铁站怎么走？',
          romanization: 'Qǐngwèn, qù dìtiě zhàn zěnme zǒu?',
          prompt: 'What is the speaker asking?',
          options: [
            'Excuse me, how do I get to the subway station?',
            'Excuse me, what time does the museum close?',
            'How much does this textbook cost?',
            'Could you recommend a quiet café?',
          ],
          correctIndex: 0,
          note: '"怎么走" literally asks "how to walk/go" when asking directions.',
        },
      ],
      Intermediate: [
        {
          phrase: '只要坚持练习，你的发音就会越来越自然。',
          romanization: 'Zhǐyào jiānchí liànxí, nǐ de fāyīn jiù huì yuèláiyuè zìrán.',
          prompt: 'Choose the accurate translation:',
          options: [
            'As long as you keep practicing, your pronunciation will become increasingly natural.',
            'Although grammar seems strict, vocabulary matters more.',
            'Once the semester ends, we will travel abroad.',
            'Even without flashcards, memorization is effortless.',
          ],
          correctIndex: 0,
          note: '"只要...就..." means "as long as... then..."; "越来越" means "more and more".',
        },
      ],
      Advanced: [
        {
          phrase: '在评估复杂系统时，必须兼顾效率与可解释性。',
          romanization: 'Zài pínggū fùzá xìtǒng shí, bìxū jiāngù xiàolǜ yǔ kějiěshìxìng.',
          prompt: 'Select the precise technical translation:',
          options: [
            'When evaluating complex systems, one must balance efficiency and interpretability.',
            'Before deploying software updates, engineers run automated regression tests.',
            'Modern algorithms rely heavily on clean training datasets.',
            'Theoretical proofs rarely capture real-world latency constraints.',
          ],
          correctIndex: 0,
          note: '"兼顾" means to give balanced consideration to both aspects.',
        },
      ],
    },
  },
  {
    code: 'it',
    name: 'Italian',
    locale: 'it-IT',
    rightFeedback: 'Perfetto! Risposta esatta.',
    wrongFeedback: 'Non è corretto. Ascolta ancora la pronuncia.',
    tiers: {
      Beginner: [
        {
          phrase: 'Vorrei imparare a parlare italiano con sicurezza.',
          prompt: 'What is the speaker’s goal?',
          options: [
            'I would like to learn to speak Italian with confidence.',
            'I am traveling to Rome next summer.',
            'I enjoy cooking traditional pasta on Sundays.',
            'Could you recommend an Italian novel?',
          ],
          correctIndex: 0,
          note: '"Con sicurezza" translates to "with confidence / assurance".',
        },
      ],
      Intermediate: [
        {
          phrase: 'Prima di consegnare il saggio, rileggiamo ogni paragrafo.',
          prompt: 'Choose the matching English meaning:',
          options: [
            'Before submitting the essay, let us reread every paragraph.',
            'After finishing the exam, we discussed the questions.',
            'While reading the chapter, take concise margin notes.',
            'Since the library is full, let us study online.',
          ],
          correctIndex: 0,
          note: '"Consegnare" means to hand in / submit; "rileggiamo" is the "we" form.',
        },
      ],
      Advanced: [
        {
          phrase: 'Qualora emergessero nuove prove, dovremmo riconsiderare la tesi.',
          prompt: 'Identify the exact conditional meaning:',
          options: [
            'Should new evidence emerge, we would have to reconsider the thesis.',
            'Because the archives were digitized, research accelerated.',
            'Even though the debate continued, consensus was reached.',
            'As soon as the lecture begins, silence falls in the hall.',
          ],
          correctIndex: 0,
          note: '"Qualora" introduces a formal hypothetical with imperfect subjunctive.',
        },
      ],
    },
  },
  {
    code: 'ko',
    name: 'Korean',
    locale: 'ko-KR',
    rightFeedback: '정확해요! 아주 잘했어요.',
    wrongFeedback: '아쉬워요. 발음을 다시 들어보세요.',
    tiers: {
      Beginner: [
        {
          phrase: '오늘 도서관에서 한국어를 공부할 거예요.',
          romanization: 'Oneul doseogwan-eseo hangugeo-reul gongbuhal geoyeyo.',
          prompt: 'What is the speaker planning to do?',
          options: [
            'I am going to study Korean at the library today.',
            'I met my friend at the subway station yesterday.',
            'I drink iced coffee before morning classes.',
            'I like listening to music while walking.',
          ],
          correctIndex: 0,
          note: '"-(으)ㄹ 거예요" expresses a future plan or intention.',
        },
      ],
      Intermediate: [
        {
          phrase: '매일 조금씩 연습하면 실력이 꾸준히 늘어요.',
          romanization: 'Maeil jogeumssik yeonseuphamyeon sillyeogi kkujunhi neureoyo.',
          prompt: 'Select the accurate translation:',
          options: [
            'If you practice a little every day, your skills steadily improve.',
            'Because the grammar is unfamiliar, take frequent breaks.',
            'Before taking the test, review your flashcard deck.',
            'After class ends, we review pronunciation together.',
          ],
          correctIndex: 0,
          note: '"-(으)면" means "if"; "꾸준히" means steadily/consistently.',
        },
      ],
      Advanced: [
        {
          phrase: '데이터의 편향을 최소화하기 위해 교차 검증을 적용했다.',
          romanization: 'Deiteoui pyeonhyang-eul choesohwahagi wihae gyocha geomjeung-eul jeokyonghaetda.',
          prompt: 'Translate this academic statement:',
          options: [
            'We applied cross-validation in order to minimize data bias.',
            'The research team collected survey responses across three regions.',
            'Statistical models require larger sample sizes for stability.',
            'Qualitative interviews complement quantitative benchmarks.',
          ],
          correctIndex: 0,
          note: '"-기 위해" means "in order to"; "교차 검증" is cross-validation.',
        },
      ],
    },
  },
];

interface LanguageCoachViewProps {
  viewport: ViewportMode;
}

export function LanguageCoachView({ viewport }: LanguageCoachViewProps) {
  const { offlineMode, awardXp, saveEcosystemRecord } = useStudy();
  const [langCode, setLangCode] = useState<LangCode>('es');
  const [tier, setTier] = useState<Tier>('Beginner');
  const [muted, setMuted] = useState(false);

  const [lessonIdx, setLessonIdx] = useState(0);
  const [activeItem, setActiveItem] = useState<LanguageLessonItem | null>(null);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [attemptSeed, setAttemptSeed] = useState(0);

  // AI Custom Drill
  const [drillPrompt, setDrillPrompt] = useState('');
  const [drillOutput, setDrillOutput] = useState('');
  const [drillLoading, setDrillLoading] = useState(false);

  const langSpec = useMemo(
    () => LANGUAGES.find((l) => l.code === langCode) ?? LANGUAGES[0],
    [langCode],
  );

  const tierLessons = langSpec.tiers[tier];

  const speak = useCallback(
    (text: string, locale: string, rate = 1.0) => {
      if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = locale;
      u.rate = rate;
      window.speechSynthesis.speak(u);
    },
    [muted],
  );

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Freshly shuffle options on every lesson change, tier/language switch, or retry
  useEffect(() => {
    const raw = tierLessons[lessonIdx % tierLessons.length];
    if (!raw) return;
    const shuffled = shuffleQuestionOptions(raw);
    setActiveItem(shuffled);
    setSelectedOpt(null);
    // Auto-speak phrase when shown
    speak(shuffled.phrase, langSpec.locale, 1.0);
  }, [langCode, tier, lessonIdx, attemptSeed, tierLessons, langSpec.locale, speak]);

  const handleChoose = async (idx: number) => {
    if (selectedOpt !== null || !activeItem) return;
    setSelectedOpt(idx);
    const correct = idx === activeItem.correctIndex;
    if (correct) {
      setScore((s) => s + 1);
      speak(langSpec.rightFeedback, langSpec.locale, 1.0);
      await awardXp(20, { lessonCompleted: true });
      await saveEcosystemRecord({
        category: 'language',
        title: `${langSpec.name} · ${tier}`,
        summary: `Mastered: ${activeItem.phrase}`,
        status: 'completed',
        score: 100,
      });
    } else {
      speak(langSpec.wrongFeedback, langSpec.locale, 0.95);
    }
  };

  const handleNext = () => {
    if (lessonIdx + 1 < tierLessons.length) {
      setLessonIdx((i) => i + 1);
    } else {
      setLessonIdx(0);
      setAttemptSeed((s) => s + 1);
    }
  };

  const handleGenerateDrill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drillPrompt.trim()) return;
    setDrillLoading(true);
    try {
      const res = await runEcosystemAi({
        tool: 'language_drill',
        input: drillPrompt,
        context: `Target Language: ${langSpec.name} (${langSpec.locale}), Proficiency Tier: ${tier}`,
        offlineMode,
      });
      setDrillOutput(res.output);
    } catch (err) {
      setDrillOutput(err instanceof Error ? err.message : 'Unable to generate custom drill.');
    } finally {
      setDrillLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Language Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            AI Language Coach
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Native Web Speech TTS pronunciation · Auto-speak · Randomized options every attempt
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!muted && 'speechSynthesis' in window) window.speechSynthesis.cancel();
            setMuted((m) => !m);
          }}
          className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          {muted ? <VolumeX className="w-4 h-4 text-[var(--text-muted)]" /> : <Volume2 className="w-4 h-4 text-[#D0D0D0]" />}
          {muted ? 'Audio Muted' : 'Audio On'}
        </button>
      </div>

      {/* 7 Languages Selector */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            onClick={() => {
              setLangCode(l.code);
              setLessonIdx(0);
              setAttemptSeed((s) => s + 1);
            }}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs border whitespace-nowrap transition-colors ${
              langCode === l.code
                ? 'bg-[#FFFFFF] text-[#000000] border-[#808080] font-medium'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
            }`}
          >
            {l.name}
          </button>
        ))}
      </div>

      {/* Proficiency Tiers */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
          {(['Beginner', 'Intermediate', 'Advanced'] as Tier[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTier(t);
                setLessonIdx(0);
                setAttemptSeed((s) => s + 1);
              }}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs transition-colors ${
                tier === t
                  ? 'bg-[#181818] text-[#FFFFFF] font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
          Locale {langSpec.locale} · Session Correct: {score}
        </p>
      </div>

      {/* Active Interactive Audio Lesson Card */}
      <div className={`grid gap-5 ${viewport === 'desktop' ? 'grid-cols-12' : 'grid-cols-1'}`}>
        {activeItem && (
          <section
            className={`p-5 sm:p-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-5 ${
              viewport === 'desktop' ? 'col-span-7' : ''
            }`}
          >
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>
                {langSpec.name} · {tier} · Phrase {(lessonIdx % tierLessons.length) + 1} of{' '}
                {tierLessons.length}
              </span>
              <button
                type="button"
                onClick={() => setAttemptSeed((s) => s + 1)}
                className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reshuffle
              </button>
            </div>

            <div className="p-5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-3">
              <p className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] leading-snug">
                {activeItem.phrase}
              </p>
              {activeItem.romanization && (
                <p className="font-mono text-xs text-[var(--text-secondary)]">
                  {activeItem.romanization}
                </p>
              )}

              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => speak(activeItem.phrase, langSpec.locale, 1.0)}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Replay Normal (1.0x)
                </button>
                <button
                  type="button"
                  onClick={() => speak(activeItem.phrase, langSpec.locale, 0.65)}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <Volume1 className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  Slow (0.65x)
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">{activeItem.prompt}</p>
              {activeItem.options.map((opt, idx) => {
                const isChosen = selectedOpt === idx;
                const isCorrect = idx === activeItem.correctIndex;
                let cls =
                  'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#52525B]';
                if (selectedOpt !== null) {
                  if (isCorrect)
                    cls =
                      'bg-[#181818] border-[#808080] text-[var(--text-primary)] font-medium';
                  else if (isChosen)
                    cls =
                      'bg-[#181818] border-[#808080] text-[var(--text-muted)] line-through';
                  else
                    cls =
                      'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)] opacity-60';
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={selectedOpt !== null}
                    onClick={() => handleChoose(idx)}
                    className={`w-full min-h-[48px] px-4 py-3 rounded-xl border text-left text-sm transition-colors flex items-center justify-between gap-3 ${cls}`}
                  >
                    <span>{opt}</span>
                    {selectedOpt !== null && isCorrect && (
                      <CheckCircle2 className="w-4 h-4 text-[#D0D0D0] shrink-0" />
                    )}
                    {selectedOpt !== null && isChosen && !isCorrect && (
                      <XCircle className="w-4 h-4 text-[#D0D0D0] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {selectedOpt !== null && (
              <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[var(--text-primary)]">
                    {selectedOpt === activeItem.correctIndex
                      ? 'Correct — +20 XP'
                      : 'Keep practicing — note the grammar cue below'}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">{activeItem.note}</p>
                </div>
                <button
                  type="button"
                  onClick={handleNext}
                  className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
                >
                  Next Phrase →
                </button>
              </div>
            )}
          </section>
        )}

        {/* AI Custom Dialogue & Pronunciation Coach */}
        <section
          className={`p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col gap-4 ${
            viewport === 'desktop' ? 'col-span-5' : ''
          }`}
        >
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              AI Conversation Drill ({langSpec.name})
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Generate real-world dialogue scripts & phonetic cues for any scenario.
            </p>
          </div>

          <form onSubmit={handleGenerateDrill} className="space-y-3">
            <input
              value={drillPrompt}
              onChange={(e) => setDrillPrompt(e.target.value)}
              placeholder={`e.g. Ordering dinner or presenting research in ${langSpec.name}...`}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <button
              type="submit"
              disabled={drillLoading || !drillPrompt.trim()}
              className="w-full min-h-[44px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-xs font-medium text-[#000000] inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {drillLoading ? 'Generating Drill...' : 'Generate AI Dialogue Drill'}
            </button>
          </form>

          {drillOutput && (
            <div className="flex-1 p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap overflow-y-auto max-h-[320px]">
              {drillOutput}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
