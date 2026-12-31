import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  GraduationCap,
  History,
  ImagePlus,
  Languages,
  Layers,
  Mic,
  MicOff,
  NotebookPen,
  Plus,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useStudy } from '../context/StudyContext';
import { useLegal } from '../context/LegalContext';
import { ErrorStateCard } from './PremiumUiPrimitives';
import { RecordedVoiceNote, VoiceTutorStage } from './VoiceTutorStage';
import {
  fileToImageAttachment,
  generateAiFlashcards,
  streamAssistantChat,
} from '../lib/aiClient';
import { savePdfBlob } from '../lib/localCache';
import {
  AssistantMode,
  ChatMessage,
  ImageAttachment,
  ViewportMode,
} from '../types/study';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const MODES: { id: AssistantMode; label: string; short: string; starters: string[] }[] = [
  {
    id: 'tutor',
    label: 'AI Tutor',
    short: 'Tutor',
    starters: [
      'Walk me through eigenvalues using geometric intuition',
      'Quiz me step-by-step on organic reaction mechanisms',
      'Explain recursion vs dynamic programming with an example',
    ],
  },
  {
    id: 'pdf_tutor',
    label: 'PDF Tutor',
    short: 'PDF',
    starters: [
      'Summarize the core thesis with exact page citations',
      'List all key formulas and cite which pages introduce them',
      'What are the 3 most testable concepts in this PDF?',
    ],
  },
  {
    id: 'voice_tutor',
    label: 'Voice Tutor',
    short: 'Voice',
    starters: [
      'Explain quantum superposition in plain spoken language',
      'Run a quick verbal recall drill on cellular respiration',
      'Ask me three rapid-fire conceptual questions on macroeconomics',
    ],
  },
  {
    id: 'interviewer',
    label: 'Interviewer',
    short: 'Interview',
    starters: [
      'Run a software engineering system design mock interview',
      'Interview me for a graduate research fellowship',
      'Practice behavioral leadership questions with rubric feedback',
    ],
  },
  {
    id: 'explainer',
    label: 'Concept Explainer',
    short: 'Explain',
    starters: [
      'Explain Bayes Theorem from first principles with an analogy',
      'Break down Fourier transforms simply first',
      'Explain how CRISPR-Cas9 targets DNA sequences',
    ],
  },
  {
    id: 'exam_prep',
    label: 'Exam Prep',
    short: 'Exam',
    starters: [
      'Give me high-yield traps and exam patterns for Linear Algebra',
      'Create a 14-day exam countdown plan for Chemistry',
      'How should I structure a full-mark analytical answer?',
    ],
  },
  {
    id: 'revision',
    label: 'Revision',
    short: 'Revision',
    starters: [
      'Condense Maxwell Equations into a rapid-recall cheat sheet',
      'Turn World War II turning points into memory anchors',
      'Rapid-fire flash recall on cardiovascular physiology',
    ],
  },
];

const LANGUAGES: { label: string; locale: string }[] = [
  { label: 'English', locale: 'en-US' },
  { label: 'Spanish', locale: 'es-ES' },
  { label: 'French', locale: 'fr-FR' },
  { label: 'German', locale: 'de-DE' },
  { label: 'Japanese', locale: 'ja-JP' },
  { label: 'Mandarin', locale: 'zh-CN' },
  { label: 'Italian', locale: 'it-IT' },
  { label: 'Korean', locale: 'ko-KR' },
  { label: 'Hindi', locale: 'hi-IN' },
];

const CLASS_LEVELS = [
  'Middle School (Grade 6-8)',
  'High School (Grade 9-10)',
  'High School (Grade 11-12)',
  'Undergraduate / College',
  'Postgraduate / Competitive Exam',
];

interface AssistantViewProps {
  viewport: ViewportMode;
  initialMode: AssistantMode;
  initialPdfId?: string;
  initialPrompt?: string;
  onConsumeInitialPrompt?: () => void;
  onJumpToPdfPage?: (pdfId: string, page: number) => void;
}

function renderCleanText(raw: string): React.ReactNode {
  const safe = typeof raw === 'string' ? raw : '';
  const parts = safe.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-black/20 font-mono text-[12px] text-[#D0D0D0]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function AssistantView({
  viewport,
  initialMode,
  initialPdfId = '',
  initialPrompt = '',
  onConsumeInitialPrompt,
  onJumpToPdfPage,
}: AssistantViewProps) {
  const {
    chats,
    pdfs,
    offlineMode,
    studentClass,
    setStudentClass,
    saveChatSession,
    deleteChatSession,
    savePdfDocument,
    saveNote,
    createDeck,
    awardXp,
  } = useStudy();

  const [mode, setMode] = useState<AssistantMode>(initialMode);
  const [speedMode, setSpeedMode] = useState<'lightning' | 'deep'>('lightning');
  const [language, setLanguage] = useState('English');
  const [attachedPdfId, setAttachedPdfId] = useState(initialPdfId);
  const [attachedImage, setAttachedImage] = useState<ImageAttachment | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  const [activeChatId, setActiveChatId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingStarted, setStreamingStarted] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedNoteMsgId, setSavedNoteMsgId] = useState<string | null>(null);
  const [creatingCards, setCreatingCards] = useState(false);
  const [flashcardBanner, setFlashcardBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(viewport === 'desktop');
  const [showMobileControls, setShowMobileControls] = useState(false);

  // Voice Tutor State
  const [voiceModeType, setVoiceModeType] = useState<'ptt' | 'handsfree'>('ptt');
  const [voiceEngine, setVoiceEngine] = useState<'studio_ai' | 'browser'>('studio_ai');
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState('');
  const [bargeInEnabled, setBargeInEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [spokenPreview, setSpokenPreview] = useState('');
  const [lastAiAudioUrl, setLastAiAudioUrl] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [frequencyBands, setFrequencyBands] = useState<number[]>(() => Array(24).fill(0));
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  // Recorded Voice Notes State
  const [isRecordingNote, setIsRecordingNote] = useState(false);
  const [recordingNoteSec, setRecordingNoteSec] = useState(0);
  const [voiceNotes, setVoiceNotes] = useState<RecordedVoiceNote[]>([]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const noteRecorderRef = useRef<MediaRecorder | null>(null);
  const noteChunksRef = useRef<Blob[]>([]);
  const noteTimerRef = useRef<number | null>(null);
  const noteStartMsRef = useRef<number>(0);
  const aiAudioElRef = useRef<HTMLAudioElement | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioMeterTokenRef = useRef(0);
  const speechKeepAliveRef = useRef<number | null>(null);
  const handsFreeRef = useRef(false);
  const manualStopRef = useRef(false);
  const handsFreeRestartTimerRef = useRef<number | null>(null);
  const speechSessionIdRef = useRef(0);
  const bargeInFramesRef = useRef(0);
  const isSpeakingRef = useRef(false);
  isSpeakingRef.current = isSpeaking;
  const startVoiceRecognitionRef = useRef<(continuousHandsFree: boolean) => void>(() => {});
  const interruptAndSpeakRef = useRef<() => void>(() => {});
  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastFailedRef = useRef<{
    promptText: string;
    image: ImageAttachment | null;
    autoSpeak: boolean;
  } | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialPdfId) setAttachedPdfId(initialPdfId);
  }, [initialPdfId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  // Populate browser SpeechSynthesis voices reactively
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length > 0) setAvailableVoices(list);
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  const currentModeObj = useMemo(
    () => MODES.find((m) => m.id === mode) ?? MODES[0],
    [mode],
  );

  const currentLocale = useMemo(
    () => LANGUAGES.find((l) => l.label === language)?.locale ?? 'en-US',
    [language],
  );

  const attachedPdf = useMemo(
    () => pdfs.find((p) => p.id === attachedPdfId) ?? null,
    [pdfs, attachedPdfId],
  );

  // SAFE AUDIO & MIC LIFECYCLE CLEANUP
  const clearHandsFreeTimer = useCallback(() => {
    if (handsFreeRestartTimerRef.current !== null) {
      window.clearTimeout(handsFreeRestartTimerRef.current);
      handsFreeRestartTimerRef.current = null;
    }
  }, []);

  const clearSpeechKeepAlive = useCallback(() => {
    if (speechKeepAliveRef.current !== null) {
      window.clearInterval(speechKeepAliveRef.current);
      speechKeepAliveRef.current = null;
    }
  }, []);

  const stopAudioMeter = useCallback(() => {
    // Increment token immediately so any in-flight getUserMedia() promise is discarded on resolve
    audioMeterTokenRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((t) => t.stop());
      audioStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    bargeInFramesRef.current = 0;
    setAudioLevel(0);
    setFrequencyBands(Array(24).fill(0));
  }, []);

  const stopSpeechOutput = useCallback(() => {
    speechSessionIdRef.current += 1;
    clearSpeechKeepAlive();
    if (aiAudioElRef.current) {
      try {
        aiAudioElRef.current.pause();
        aiAudioElRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      aiAudioElRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setSpokenPreview('');
  }, [clearSpeechKeepAlive]);

  const stopListening = useCallback(() => {
    manualStopRef.current = true;
    handsFreeRef.current = false;
    clearHandsFreeTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
      mediaRecorderRef.current = null;
    }
    stopAudioMeter();
    setIsListening(false);
  }, [stopAudioMeter, clearHandsFreeTimer]);

  // Gracefully release mic & speech when leaving Voice Tutor mode, hiding tab, or unmounting
  useEffect(() => {
    if (mode !== 'voice_tutor') {
      stopListening();
      stopSpeechOutput();
    }
  }, [mode, stopListening, stopSpeechOutput]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopListening();
        stopSpeechOutput();
      }
    };
    const handlePageHide = () => {
      stopListening();
      stopSpeechOutput();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      stopListening();
      stopSpeechOutput();
    };
  }, [stopListening, stopSpeechOutput]);

  const startAudioMeter = useCallback(
    async (opts?: { enableBargeIn?: boolean }) => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        stopAudioMeter();
        const myToken = audioMeterTokenRef.current;

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        // Abort immediately if stopAudioMeter() was called while awaiting mic permission
        if (audioMeterTokenRef.current !== myToken) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        audioStreamRef.current = stream;
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        if (audioMeterTokenRef.current !== myToken) {
          stream.getTracks().forEach((t) => t.stop());
          ctx.close().catch(() => {});
          return;
        }

        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const binCount = 24;
        const step = Math.max(1, Math.floor((data.length * 0.65) / binCount));
        let lastStatePush = 0;

        const tick = (ts: number) => {
          if (audioMeterTokenRef.current !== myToken) return;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          const bands: number[] = new Array(binCount);
          for (let b = 0; b < binCount; b++) {
            let bucket = 0;
            for (let k = 0; k < step; k++) {
              bucket += data[b * step + k] || 0;
            }
            const norm = Math.min(1, (bucket / (step * 255)) * 1.45);
            bands[b] = norm;
            sum += norm;
          }
          const avg = Math.min(1, (sum / binCount) * 1.65);

          // Optional Hands-Free Barge-In: if learner speaks loudly over AI for ~200ms, interrupt immediately
          if (opts?.enableBargeIn && isSpeakingRef.current && handsFreeRef.current) {
            if (avg > 0.28) {
              bargeInFramesRef.current += 1;
              if (bargeInFramesRef.current >= 12) {
                bargeInFramesRef.current = 0;
                interruptAndSpeakRef.current();
                return;
              }
            } else {
              bargeInFramesRef.current = Math.max(0, bargeInFramesRef.current - 1);
            }
          }

          // Throttle React state updates to ~30fps while canvas animates at 60fps smoothly
          if (ts - lastStatePush > 32) {
            lastStatePush = ts;
            setAudioLevel(avg);
            setFrequencyBands(bands);
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Optional visual analyser / barge-in monitor
      }
    },
    [stopAudioMeter],
  );

  const blobToBase64 = useCallback(async (blob: Blob): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        const comma = res.indexOf(',');
        resolve(comma >= 0 ? res.slice(comma + 1) : res);
      };
      reader.onerror = () => reject(new Error('Failed to read audio recording.'));
      reader.readAsDataURL(blob);
    });
  }, []);

  const transcribeAudioBlob = useCallback(
    async (base64Data: string, mimeType: string): Promise<string> => {
      const resp = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64: base64Data, mimeType, language }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json?.error || 'Audio transcription failed.');
      }
      return typeof json?.transcript === 'string' ? json.transcript.trim() : '';
    },
    [language],
  );

  // Browser SpeechSynthesis fallback (sentence-chunked to avoid Chromium 15s cutoff)
  const speakWithBrowserTts = useCallback(
    (cleanText: string, sessionId: number, onDone?: () => void) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onDone?.();
        return;
      }
      window.speechSynthesis.cancel();
      const rawSentences = cleanText.match(/[^.!?।。！？]+[.!?।。！？]*/g) || [cleanText];
      const chunks: string[] = [];
      let buffer = '';
      for (const s of rawSentences) {
        const piece = s.trim();
        if (!piece) continue;
        if (buffer.length + piece.length + 1 <= 220) {
          buffer = buffer ? `${buffer} ${piece}` : piece;
        } else {
          if (buffer) chunks.push(buffer);
          buffer = piece.length > 260 ? piece.slice(0, 260) : piece;
        }
      }
      if (buffer) chunks.push(buffer);

      const voices = availableVoices.length > 0 ? availableVoices : window.speechSynthesis.getVoices();
      const langPrefix = currentLocale.split('-')[0].toLowerCase();
      const chosenVoice =
        (selectedVoiceUri ? voices.find((v) => v.voiceURI === selectedVoiceUri) : null) ||
        voices.find((v) => v.lang.toLowerCase() === currentLocale.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
        null;

      if (bargeInEnabled && handsFreeRef.current && mode === 'voice_tutor') {
        void startAudioMeter({ enableBargeIn: true });
      }

      clearSpeechKeepAlive();
      speechKeepAliveRef.current = window.setInterval(() => {
        if (speechSessionIdRef.current !== sessionId) {
          clearSpeechKeepAlive();
          return;
        }
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      }, 4500);

      let chunkIdx = 0;
      const speakNext = () => {
        if (speechSessionIdRef.current !== sessionId) return;
        if (chunkIdx >= chunks.length) {
          clearSpeechKeepAlive();
          stopAudioMeter();
          setIsSpeaking(false);
          setSpokenPreview('');
          onDone?.();
          return;
        }

        const chunkText = chunks[chunkIdx];
        chunkIdx += 1;
        const utterance = new SpeechSynthesisUtterance(chunkText);
        utterance.lang = chosenVoice?.lang || currentLocale;
        utterance.rate = speechRate;
        if (chosenVoice) utterance.voice = chosenVoice;

        utterance.onstart = () => {
          if (speechSessionIdRef.current !== sessionId) return;
          setIsSpeaking(true);
          setSpokenPreview(chunkText);
        };
        utterance.onend = () => {
          if (speechSessionIdRef.current !== sessionId) return;
          speakNext();
        };
        utterance.onerror = () => {
          if (speechSessionIdRef.current !== sessionId) return;
          clearSpeechKeepAlive();
          stopAudioMeter();
          setIsSpeaking(false);
          setSpokenPreview('');
          onDone?.();
        };

        window.speechSynthesis.speak(utterance);
      };

      speakNext();
    },
    [
      availableVoices,
      currentLocale,
      selectedVoiceUri,
      speechRate,
      bargeInEnabled,
      mode,
      startAudioMeter,
      stopAudioMeter,
      clearSpeechKeepAlive,
    ],
  );

  // Practical Hybrid Voice Output: AI Neural Studio TTS (Gemini WAV + interactive waveform) with instant Browser TTS fallback
  const speakResponse = useCallback(
    (text: string, onDone?: () => void) => {
      if (voiceMuted) {
        onDone?.();
        return;
      }
      speechSessionIdRef.current += 1;
      const sessionId = speechSessionIdRef.current;

      if (aiAudioElRef.current) {
        try {
          aiAudioElRef.current.pause();
        } catch {
          // ignore
        }
        aiAudioElRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }

      const cleanText = text
        .replace(/```[\s\S]*?```/g, ' code block omitted. ')
        .replace(/[*#`_~>|]/g, '')
        .replace(/\[Page\s+\d+\]/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (!cleanText) {
        onDone?.();
        return;
      }

      if (voiceEngine === 'studio_ai' && !offlineMode) {
        setIsSpeaking(true);
        setSpokenPreview(cleanText.slice(0, 180));
        void (async () => {
          try {
            const resp = await fetch('/api/ai/tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: cleanText.slice(0, 1600),
                language,
                voiceName: 'Kore',
              }),
            });
            if (speechSessionIdRef.current !== sessionId) return;
            const json = await resp.json().catch(() => ({}));
            if (!resp.ok || !json?.audioBase64) {
              throw new Error('Neural TTS unavailable');
            }
            const dataUrl = `data:${json.mimeType || 'audio/wav'};base64,${json.audioBase64}`;
            setLastAiAudioUrl(dataUrl);

            const audio = new Audio(dataUrl);
            audio.playbackRate = speechRate;
            aiAudioElRef.current = audio;

            if (bargeInEnabled && handsFreeRef.current && mode === 'voice_tutor') {
              void startAudioMeter({ enableBargeIn: true });
            }

            audio.onended = () => {
              if (speechSessionIdRef.current !== sessionId) return;
              aiAudioElRef.current = null;
              stopAudioMeter();
              setIsSpeaking(false);
              setSpokenPreview('');
              onDone?.();
            };
            audio.onerror = () => {
              if (speechSessionIdRef.current !== sessionId) return;
              aiAudioElRef.current = null;
              speakWithBrowserTts(cleanText, sessionId, onDone);
            };

            await audio.play();
          } catch {
            if (speechSessionIdRef.current !== sessionId) return;
            speakWithBrowserTts(cleanText, sessionId, onDone);
          }
        })();
        return;
      }

      speakWithBrowserTts(cleanText, sessionId, onDone);
    },
    [
      voiceMuted,
      voiceEngine,
      offlineMode,
      language,
      speechRate,
      bargeInEnabled,
      mode,
      startAudioMeter,
      stopAudioMeter,
      speakWithBrowserTts,
    ],
  );

  // Upload Photo or PDF directly inside AI Tutor
  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);

    if (file.type.startsWith('image/')) {
      setUploadingFile(true);
      try {
        const img = await fileToImageAttachment(file);
        setAttachedImage(img);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to attach image.');
      } finally {
        setUploadingFile(false);
      }
      return;
    }

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      setUploadingFile(true);
      try {
        const buffer = await file.arrayBuffer();
        const pdfDoc = await pdfjsLib.getDocument({ data: buffer.slice(0) }).promise;
        const maxPages = Math.min(pdfDoc.numPages, 30);
        const extractedPages: string[] = [];
        for (let p = 1; p <= maxPages; p++) {
          const page = await pdfDoc.getPage(p);
          const content = await page.getTextContent();
          const text = content.items
            .map((it) => ('str' in it ? it.str : ''))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          extractedPages.push(text.slice(0, 1800));
        }
        const pdfId = `pdf_${Date.now().toString(36)}`;
        await savePdfBlob(pdfId, buffer);
        const saved = await savePdfDocument({
          id: pdfId,
          title: file.name.replace(/\.pdf$/i, ''),
          fileName: file.name,
          pageCount: pdfDoc.numPages,
          fileSizeBytes: file.size,
          extractedPages,
        });
        setAttachedPdfId(saved.id);
        if (mode === 'tutor') setMode('pdf_tutor');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to parse PDF file.');
      } finally {
        setUploadingFile(false);
      }
      return;
    }

    setError('Please upload an image (PNG/JPG/WebP) or a PDF file.');
  };

  const handleSendMessage = useCallback(
    async (
      textOverride?: string,
      autoSpeak = false,
      imageOverride?: ImageAttachment | null,
      isRetry = false,
      messagesOverride?: ChatMessage[],
    ) => {
      const promptText = (textOverride ?? input).trim();
      const imageToSend = imageOverride !== undefined ? imageOverride : attachedImage;
      if ((!promptText && !imageToSend) || sending) return;

      const effectivePrompt =
        promptText || 'Analyze this uploaded photo step-by-step and explain the concepts clearly.';
      setError(null);
      setFlashcardBanner(null);
      if (!isRetry) {
        setInput('');
        setAttachedImage(null);
      }
      setLiveTranscript('');

      const baseMsgs = messagesOverride ?? messages;
      let updatedMsgs = baseMsgs;
      if (messagesOverride) {
        setMessages(baseMsgs);
      }
      if (!isRetry) {
        const userMsg: ChatMessage = {
          id: `m_${Date.now()}_u`,
          role: 'user',
          content: effectivePrompt,
          citations: [],
          timestamp: Date.now(),
          imageName: imageToSend?.name,
        };
        updatedMsgs = [...baseMsgs, userMsg];
        setMessages(updatedMsgs);
      }

      lastFailedRef.current = {
        promptText: effectivePrompt,
        image: imageToSend,
        autoSpeak,
      };
      setSending(true);
      setStreamingStarted(false);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const streamId = `m_${Date.now()}_a`;
      let streamedStartedLocal = false;

      try {
        const safePdfPages = Array.isArray(attachedPdf?.extractedPages)
          ? attachedPdf.extractedPages
          : undefined;
        const res = await streamAssistantChat(
          {
            mode,
            language,
            studentClass,
            message: effectivePrompt,
            history: updatedMsgs.slice(-6).map((m) => ({
              role: m.role,
              content: typeof m.content === 'string' ? m.content : '',
            })),
            pdfTitle: attachedPdf?.title,
            pdfPages: safePdfPages,
            image: imageToSend,
            speedMode,
            signal: controller.signal,
            offlineMode,
          },
          (partialText) => {
            if (!streamedStartedLocal) {
              streamedStartedLocal = true;
              setStreamingStarted(true);
            }
            setMessages([
              ...updatedMsgs,
              {
                id: streamId,
                role: 'assistant',
                content: partialText,
                citations: [],
                timestamp: Date.now(),
              },
            ]);
          },
        );

        lastFailedRef.current = null;
        const safeReply = typeof res?.reply === 'string' ? res.reply : '';
        const aiMsg: ChatMessage = {
          id: streamId,
          role: 'assistant',
          content: safeReply,
          citations: Array.isArray(res?.citations) ? res.citations : [],
          timestamp: Date.now(),
        };
        const finalMsgs = [...updatedMsgs, aiMsg];
        setMessages(finalMsgs);

        const existingTitle = activeChatId
          ? chats.find((c) => c.id === activeChatId)?.title
          : undefined;
        const saved = await saveChatSession({
          id: activeChatId,
          title:
            (typeof existingTitle === 'string' && existingTitle.trim()) ||
            (typeof effectivePrompt === 'string' ? effectivePrompt : 'Study Session').slice(0, 60),
          mode,
          language: typeof language === 'string' ? language : 'English',
          attachedPdfId: typeof attachedPdfId === 'string' ? attachedPdfId : '',
          messages: finalMsgs,
        });
        setActiveChatId(saved.id);
        await awardXp(10, {
          aiTutorSession: true,
          actionType: 'ai_tutor_session',
          reason: `AI Tutor session (${mode})`,
        });

        if (autoSpeak || mode === 'voice_tutor') {
          speakResponse(res.reply, () => {
            if (handsFreeRef.current && mode === 'voice_tutor') {
              startVoiceRecognition(true);
            }
          });
        }
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        if (streamedStartedLocal) {
          setMessages(updatedMsgs);
        }
        setError(err instanceof Error ? err.message : 'Unable to reach AI Tutor right now.');
      } finally {
        abortControllerRef.current = null;
        setSending(false);
        setStreamingStarted(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      input,
      attachedImage,
      sending,
      messages,
      mode,
      speedMode,
      language,
      studentClass,
      attachedPdf,
      offlineMode,
      activeChatId,
      chats,
      attachedPdfId,
      saveChatSession,
      awardXp,
      speakResponse,
    ],
  );

  // Auto-send queued Quick-Ask prompt from global search palette
  useEffect(() => {
    if (initialPrompt && initialPrompt.trim() && !sending) {
      const q = initialPrompt.trim();
      onConsumeInitialPrompt?.();
      handleSendMessage(q, false);
    }
  }, [initialPrompt, sending, onConsumeInitialPrompt, handleSendMessage]);

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // clipboard blocked
    }
  };

  const handleRetryLast = () => {
    if (!lastFailedRef.current) return;
    const { promptText, image, autoSpeak } = lastFailedRef.current;
    handleSendMessage(promptText, autoSpeak, image, true);
  };

  // Quick Chips: Explain | Quiz me | Summarize | Make flashcards (100% crash-safe)
  const handleQuickChip = async (chip: 'explain' | 'quiz' | 'summarize' | 'flashcards') => {
    const safeMessages = Array.isArray(messages) ? messages : [];
    const lastContent =
      typeof safeMessages[safeMessages.length - 1]?.content === 'string'
        ? safeMessages[safeMessages.length - 1].content.trim()
        : '';
    const contextTopic =
      input.trim() ||
      (lastContent ? lastContent.slice(0, 140) : '') ||
      (typeof attachedPdf?.title === 'string' ? attachedPdf.title.trim() : '') ||
      'the current study topic';

    if (chip === 'explain') {
      handleSendMessage(
        `Explain step-by-step for ${studentClass}: ${contextTopic}`,
        mode === 'voice_tutor',
      );
      return;
    }
    if (chip === 'quiz') {
      handleSendMessage(
        `Quiz me with 4 progressive multiple-choice questions (A, B, C, D) on: ${contextTopic}. Make sure the correct answers are varied across B, C, D, and A (not all A) and put the answer key at the bottom.`,
        mode === 'voice_tutor',
      );
      return;
    }
    if (chip === 'summarize') {
      handleSendMessage(
        `Give me a concise bullet-point summary with key formulas and takeaways for: ${contextTopic}`,
        mode === 'voice_tutor',
      );
      return;
    }

    // Make flashcards directly from current chat / image / PDF
    setCreatingCards(true);
    setError(null);
    setFlashcardBanner(null);
    try {
      const pdfPages = Array.isArray(attachedPdf?.extractedPages) ? attachedPdf.extractedPages : [];
      const sourceText =
        (pdfPages.length > 0 ? pdfPages.slice(0, 5).join('\n') : '') ||
        safeMessages
          .map((m) => `${m.role}: ${typeof m.content === 'string' ? m.content : ''}`)
          .join('\n')
          .trim() ||
        contextTopic;
      const result = await generateAiFlashcards({
        title: (attachedPdf?.title || contextTopic || 'AI Study Deck').slice(0, 60),
        sourceText,
        count: 6,
        image: attachedImage,
        offlineMode,
      });
      await createDeck({
        title: result.deckTitle || 'AI Tutor Flashcards',
        subject: result.subject || studentClass,
        description: 'Generated directly from AI Tutor session.',
        initialCards: Array.isArray(result.cards) ? result.cards : [],
      });
      setFlashcardBanner(
        `Created deck "${result.deckTitle}" with ${(result.cards ?? []).length} flashcards in Flashcards.`,
      );
      await awardXp(20);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create flashcards.');
    } finally {
      setCreatingCards(false);
    }
  };

  // Universal MediaRecorder -> Gemini 3.5 Transcribe capture (works on EVERY mobile & desktop browser)
  const startUniversalMicCapture = useCallback(async () => {
    setVoiceNotice(null);
    stopSpeechOutput();
    manualStopRef.current = false;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceNotice('Microphone recording is unavailable in this browser. You can still type below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : 'audio/webm';

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) mediaChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        stopAudioMeter();
        setIsListening(false);
        const chunks = mediaChunksRef.current;
        mediaChunksRef.current = [];
        if (chunks.length === 0) return;

        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 400) return;

        setIsTranscribing(true);
        try {
          const base64 = await blobToBase64(blob);
          const transcript = await transcribeAudioBlob(base64, mimeType.split(';')[0]);
          if (transcript) {
            setLiveTranscript(transcript);
            handleSendMessage(transcript, true);
          } else {
            setVoiceNotice('Could not hear speech clearly. Tap Speak and try again.');
          }
        } catch (err) {
          setVoiceNotice(err instanceof Error ? err.message : 'Voice transcription failed.');
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsListening(true);
      void startAudioMeter({ enableBargeIn: false });
    } catch {
      setVoiceNotice('Microphone permission denied. Please allow microphone access in your browser.');
    }
  }, [stopSpeechOutput, stopAudioMeter, startAudioMeter, blobToBase64, transcribeAudioBlob, handleSendMessage]);

  const startVoiceRecognition = useCallback(
    (continuousHandsFree: boolean) => {
      setVoiceNotice(null);
      clearHandsFreeTimer();
      stopSpeechOutput();
      manualStopRef.current = false;

      const SpeechRec =
        (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
          .webkitSpeechRecognition;

      // Fallback immediately to universal MediaRecorder + Gemini Transcribe if browser SpeechRecognition is unavailable
      if (!SpeechRec || (voiceEngine === 'studio_ai' && !continuousHandsFree && !offlineMode)) {
        if (!offlineMode) {
          void startUniversalMicCapture();
          return;
        }
        if (!SpeechRec) {
          setVoiceNotice('Voice recognition requires internet or a browser supporting SpeechRecognition.');
          return;
        }
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }

      handsFreeRef.current = continuousHandsFree;
      const rec = new SpeechRec();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = currentLocale;

      let finalCaptured = '';
      let lastInterim = '';
      let permissionBlocked = false;
      let fallbackTriggered = false;

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript ?? '';
          if (event.results[i].isFinal) {
            finalCaptured += piece + ' ';
          } else {
            interim += piece;
          }
        }
        lastInterim = interim;
        setLiveTranscript((finalCaptured + interim).trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          permissionBlocked = true;
          setVoiceNotice('Microphone access blocked. Allow microphone permission to speak.');
          handsFreeRef.current = false;
        } else if ((ev.error === 'network' || ev.error === 'audio-capture') && !offlineMode) {
          fallbackTriggered = true;
          setVoiceNotice('Switching to SCARVEX Universal Mic capture...');
          void startUniversalMicCapture();
        } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
          setVoiceNotice(`Voice recognition notice: ${ev.error}`);
        }
      };

      rec.onend = () => {
        recognitionRef.current = null;
        if (fallbackTriggered) return;
        stopAudioMeter();
        setIsListening(false);
        const spoken = (finalCaptured.trim() || lastInterim.trim()).trim();
        setLiveTranscript('');

        if (spoken) {
          handleSendMessage(spoken, true);
        } else if (
          !manualStopRef.current &&
          !permissionBlocked &&
          handsFreeRef.current &&
          mode === 'voice_tutor'
        ) {
          handsFreeRestartTimerRef.current = window.setTimeout(() => {
            if (handsFreeRef.current && !manualStopRef.current) {
              startVoiceRecognitionRef.current(true);
            }
          }, 260);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
        setIsListening(true);
        void startAudioMeter({ enableBargeIn: false });
      } catch {
        if (!offlineMode) {
          void startUniversalMicCapture();
        } else {
          setVoiceNotice('Could not start speech recognition.');
        }
      }
    },
    [
      currentLocale,
      voiceEngine,
      offlineMode,
      clearHandsFreeTimer,
      stopSpeechOutput,
      stopAudioMeter,
      startAudioMeter,
      startUniversalMicCapture,
      handleSendMessage,
      mode,
    ],
  );
  startVoiceRecognitionRef.current = startVoiceRecognition;

  const stopRecognitionAndSubmit = useCallback(() => {
    manualStopRef.current = true;
    clearHandsFreeTimer();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
        mediaRecorderRef.current = null;
      } catch {
        stopListening();
      }
      return;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        stopListening();
      }
    } else {
      stopListening();
    }
  }, [clearHandsFreeTimer, stopListening]);

  // Recorded Voice Notes with Interactive Waveform Playback
  const handleToggleRecordVoiceNote = useCallback(async () => {
    if (isRecordingNote) {
      if (noteTimerRef.current !== null) {
        window.clearInterval(noteTimerRef.current);
        noteTimerRef.current = null;
      }
      if (noteRecorderRef.current && noteRecorderRef.current.state !== 'inactive') {
        noteRecorderRef.current.stop();
      }
      setIsRecordingNote(false);
      return;
    }

    stopListening();
    stopSpeechOutput();
    setVoiceNotice(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceNotice('Voice note recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      noteChunksRef.current = [];
      noteStartMsRef.current = Date.now();
      setRecordingNoteSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) noteChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        stopAudioMeter();
        const dur = Math.max(1, Math.round((Date.now() - noteStartMsRef.current) / 1000));
        const blob = new Blob(noteChunksRef.current, { type: mimeType });
        noteChunksRef.current = [];
        if (blob.size < 200) return;

        const audioUrl = URL.createObjectURL(blob);
        const base64Data = await blobToBase64(blob);
        const newNote: RecordedVoiceNote = {
          id: `vn_${Date.now().toString(36)}`,
          title: `Voice Note ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
          audioUrl,
          mimeType: mimeType.split(';')[0],
          base64Data,
          durationSec: dur,
          createdAt: Date.now(),
        };
        setVoiceNotes((prev) => [newNote, ...prev]);
      };

      noteRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecordingNote(true);
      void startAudioMeter({ enableBargeIn: false });
      noteTimerRef.current = window.setInterval(() => {
        setRecordingNoteSec(Math.round((Date.now() - noteStartMsRef.current) / 1000));
      }, 500);
    } catch {
      setVoiceNotice('Microphone access blocked. Allow microphone permission to record voice notes.');
    }
  }, [isRecordingNote, stopListening, stopSpeechOutput, stopAudioMeter, startAudioMeter, blobToBase64]);

  const ensureVoiceNoteTranscribed = useCallback(
    async (noteId: string): Promise<string | null> => {
      const target = voiceNotes.find((n) => n.id === noteId);
      if (!target) return null;
      if (target.transcript) return target.transcript;

      setVoiceNotes((prev) =>
        prev.map((n) => (n.id === noteId ? { ...n, transcribing: true } : n)),
      );
      try {
        const text = await transcribeAudioBlob(target.base64Data, target.mimeType);
        setVoiceNotes((prev) =>
          prev.map((n) =>
            n.id === noteId ? { ...n, transcript: text || '(No speech detected)', transcribing: false } : n,
          ),
        );
        return text;
      } catch (err) {
        setVoiceNotes((prev) =>
          prev.map((n) => (n.id === noteId ? { ...n, transcribing: false } : n)),
        );
        setVoiceNotice(err instanceof Error ? err.message : 'Unable to transcribe voice note.');
        return null;
      }
    },
    [voiceNotes, transcribeAudioBlob],
  );

  const handleAskVoiceNote = useCallback(
    async (noteId: string) => {
      const text = await ensureVoiceNoteTranscribed(noteId);
      if (text) {
        handleSendMessage(text, true);
      }
    },
    [ensureVoiceNoteTranscribed, handleSendMessage],
  );

  const handleSaveVoiceNoteToNotes = useCallback(
    async (noteId: string) => {
      const target = voiceNotes.find((n) => n.id === noteId);
      if (!target) return;
      const text = (await ensureVoiceNoteTranscribed(noteId)) || 'Recorded voice note (audio captured).';
      await saveNote({
        title: target.title,
        subject: studentClass,
        folder: 'Voice Notes',
        content: `## ${target.title}\n\n${text}`,
        tags: ['voice-note', 'ai-tutor'],
      });
      setFlashcardBanner(`Saved "${target.title}" to Notes → Voice Notes.`);
    },
    [voiceNotes, ensureVoiceNoteTranscribed, saveNote, studentClass],
  );

  const handleDeleteVoiceNote = useCallback((noteId: string) => {
    setVoiceNotes((prev) => {
      const found = prev.find((n) => n.id === noteId);
      if (found) URL.revokeObjectURL(found.audioUrl);
      return prev.filter((n) => n.id !== noteId);
    });
  }, []);

  const interruptAndSpeak = useCallback(() => {
    stopSpeechOutput();
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setSending(false);
      setStreamingStarted(false);
    }
    startVoiceRecognition(voiceModeType === 'handsfree');
  }, [stopSpeechOutput, startVoiceRecognition, voiceModeType]);
  interruptAndSpeakRef.current = interruptAndSpeak;

  // Spacebar ergonomics in Voice Tutor mode
  useEffect(() => {
    if (mode !== 'voice_tutor') return;

    const isEditableTarget = (el: EventTarget | null) => {
      const node = el as HTMLElement | null;
      if (!node) return false;
      return (
        node.tagName === 'INPUT' ||
        node.tagName === 'TEXTAREA' ||
        node.tagName === 'SELECT' ||
        node.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();

      if (isSpeaking || sending) {
        interruptAndSpeak();
        return;
      }

      if (isListening) {
        if (voiceModeType === 'ptt') stopRecognitionAndSubmit();
        else stopListening();
      } else {
        startVoiceRecognition(voiceModeType === 'handsfree');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    mode,
    voiceModeType,
    isListening,
    isSpeaking,
    sending,
    interruptAndSpeak,
    startVoiceRecognition,
    stopListening,
    stopRecognitionAndSubmit,
  ]);

  const handleLoadChat = (chatId: string) => {
    const found = chats.find((c) => c.id === chatId);
    if (!found) return;
    setActiveChatId(found.id);
    setMode(found.mode || 'tutor');
    setLanguage(typeof found.language === 'string' ? found.language : 'English');
    setAttachedPdfId(typeof found.attachedPdfId === 'string' ? found.attachedPdfId : '');
    const normalizedMessages: ChatMessage[] = (Array.isArray(found.messages) ? found.messages : []).map(
      (m, idx) => ({
        id: m?.id || `loaded_${idx}`,
        role: m?.role === 'user' ? 'user' : 'assistant',
        content: typeof m?.content === 'string' ? m.content : '',
        citations: Array.isArray(m?.citations) ? m.citations : [],
        timestamp: Number(m?.timestamp) || Date.now(),
      }),
    );
    setMessages(normalizedMessages);
    if (viewport !== 'desktop') setShowHistory(false);
  };

  const handleNewChat = () => {
    setActiveChatId(undefined);
    setMessages([]);
    setAttachedImage(null);
    setError(null);
    setFlashcardBanner(null);
  };

  const handleRegenerateResponse = (assistantMsgId: string) => {
    if (sending) return;
    const idx = messages.findIndex((m) => m.id === assistantMsgId);
    if (idx <= 0) return;
    let userIdx = idx - 1;
    while (userIdx >= 0 && messages[userIdx].role !== 'user') {
      userIdx -= 1;
    }
    if (userIdx < 0) return;
    const prevUser = messages[userIdx];
    const trimmed = messages.slice(0, userIdx + 1);
    void handleSendMessage(prevUser.content, mode === 'voice_tutor', null, true, trimmed);
  };

  const handleSaveMessageToNote = async (msg: ChatMessage) => {
    const firstLine = msg.content
      .split('\n')
      .map((l) => l.replace(/^[#*\-\s]+/, '').trim())
      .find((l) => l.length > 0);
    const title = (firstLine ? firstLine.slice(0, 64) : `${currentModeObj.label} Note`).trim();
    await saveNote({
      title,
      subject: currentModeObj.label,
      folder: 'AI Tutor Notes',
      tags: ['ai-tutor', mode],
      content: msg.content,
    });
    setSavedNoteMsgId(msg.id);
    setFlashcardBanner(`Saved "${title}" to Study Notes → AI Tutor Notes.`);
    window.setTimeout(() => {
      setSavedNoteMsgId((prev) => (prev === msg.id ? null : prev));
    }, 2400);
  };

  const handleExportChatMarkdown = () => {
    if (messages.length === 0) return;
    const header = [
      `# SCARVEX EDU AI — ${currentModeObj.label}`,
      `Level: ${studentClass} | Language: ${language}${attachedPdf ? ` | Document: ${attachedPdf.title}` : ''}`,
      `Exported: ${new Date().toLocaleString()}`,
      '',
      '---',
      '',
    ].join('\n');
    const body = messages
      .map((m) => `### ${m.role === 'user' ? 'Student' : 'SCARVEX AI'}\n\n${m.content}\n`)
      .join('\n---\n\n');
    const blob = new Blob([header + body], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scarvex-ai-${mode}-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const { openLegalModal } = useLegal();

  useEffect(() => {
    const onBackRequest = (e: Event) => {
      if (showHistory) {
        e.preventDefault();
        setShowHistory(false);
      } else if (showMobileControls) {
        e.preventDefault();
        setShowMobileControls(false);
      }
    };
    window.addEventListener('scarvex:back-request', onBackRequest);
    return () => window.removeEventListener('scarvex:back-request', onBackRequest);
  }, [showHistory, showMobileControls]);

  return (
    <div className="relative h-full min-h-0 w-full flex flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {/* Single Sleek Compact Top Bar */}
      <header className="shrink-0 flex items-center gap-2 px-2.5 sm:px-4 h-12 border-b border-[var(--border)] bg-[var(--bg)]">
        {/* Scrollable Mode Tabs */}
        <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`h-8 px-2.5 sm:px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors active:scale-[0.97] ${
                mode === m.id
                  ? 'bg-[var(--text)] text-[var(--bg)] font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface)]'
              }`}
            >
              {viewport === 'mobile' ? m.short : m.label}
            </button>
          ))}
        </div>

        {/* Compact Right Action Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSpeedMode((s) => (s === 'lightning' ? 'deep' : 'lightning'))}
            title={
              speedMode === 'lightning'
                ? 'Lightning Mode (Sub-second responses). Tap for Deep Reasoning.'
                : 'Deep Reasoning Mode. Tap for Lightning Mode.'
            }
            aria-label={speedMode === 'lightning' ? 'Switch to Deep mode' : 'Switch to Lightning mode'}
            className={`h-8 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
              speedMode === 'lightning'
                ? 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)]'
                : 'border-[var(--border)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            {viewport !== 'mobile' && (speedMode === 'lightning' ? 'Fast' : 'Deep')}
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleExportChatMarkdown}
              title="Export conversation as Markdown"
              aria-label="Export conversation as Markdown"
              className="h-8 w-8 rounded-lg border border-[var(--border)] hover:border-[var(--border-strong)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text)] inline-flex items-center justify-center transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowMobileControls((v) => !v)}
            title="Level, language & PDF settings"
            aria-label="Tutor settings"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
              showMobileControls || attachedPdf
                ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                : 'border-[var(--border)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            title="Conversation history"
            aria-label="Conversation history"
            className={`h-8 px-2 rounded-lg border text-[11px] inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
              showHistory
                ? 'bg-[var(--surface)] border-[var(--border-strong)] text-[var(--text)]'
                : 'border-[var(--border)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span className="tabular-nums">{chats.length}</span>
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            title="New chat"
            aria-label="New chat"
            className="h-8 px-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors active:scale-[0.97]"
          >
            <Plus className="w-3.5 h-3.5" />
            {viewport !== 'mobile' && 'New'}
          </button>
        </div>
      </header>

      {/* Collapsible Controls Strip (Level / Language / PDF) — Keeps chat 100% open by default */}
      {showMobileControls && (
        <div className="shrink-0 px-3 sm:px-4 py-2 border-b border-[var(--border)] bg-[var(--surface)] grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]">
            <GraduationCap className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <label className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] whitespace-nowrap">Level</label>
            <select
              value={studentClass}
              onChange={(e) => setStudentClass(e.target.value)}
              className="flex-1 min-w-0 bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none truncate"
            >
              {CLASS_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl} className="bg-[var(--card)] text-[var(--text)]">
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]">
            <Languages className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <label className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] whitespace-nowrap">Lang</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="flex-1 min-w-0 bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l.label} value={l.label} className="bg-[var(--card)] text-[var(--text)]">
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]">
            <FileText className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <label className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] whitespace-nowrap">PDF</label>
            <select
              value={attachedPdfId}
              onChange={(e) => setAttachedPdfId(e.target.value)}
              className="flex-1 min-w-0 bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none truncate"
            >
              <option value="" className="bg-[var(--card)] text-[var(--text)]">
                No PDF attached
              </option>
              {pdfs.map((p) => (
                <option key={p.id} value={p.id} className="bg-[var(--card)] text-[var(--text)]">
                  {p.title} ({p.pageCount}p)
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Main Full-Height Workspace */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {/* Slide-over Backdrop on Mobile/Tablet when History is open */}
        {showHistory && viewport !== 'desktop' && (
          <div
            className="fixed inset-0 z-20 bg-black/50"
            onClick={() => setShowHistory(false)}
            aria-hidden="true"
          />
        )}

        {/* Saved Conversations Drawer / Sidebar */}
        {showHistory && (
          <aside
            className={
              viewport === 'desktop'
                ? 'w-72 shrink-0 h-full border-r border-[var(--border)] bg-[var(--surface)] p-3 flex flex-col gap-2 overflow-y-auto'
                : 'absolute inset-y-0 left-0 z-30 w-72 max-w-[85vw] h-full border-r border-[var(--border)] bg-[var(--surface)] p-3 flex flex-col gap-2 overflow-y-auto shadow-2xl'
            }
          >
            <div className="flex items-center justify-between px-1 pb-1 border-b border-[var(--border)]">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Saved Conversations
              </p>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                aria-label="Close history"
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {chats.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] px-1 py-3">
                No saved threads yet. Ask your first question to build study history.
              </p>
            ) : (
              chats.map((c) => (
                <div
                  key={c.id}
                  className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors ${
                    activeChatId === c.id
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-muted)] hover:bg-[var(--card)] hover:text-[var(--text)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      handleLoadChat(c.id);
                      if (viewport !== 'desktop') setShowHistory(false);
                    }}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="font-medium truncate">{c.title}</p>
                    <p
                      className={`text-[10.5px] font-mono mt-0.5 tabular-nums ${
                        activeChatId === c.id ? 'text-white/80' : 'text-[var(--text-dim)]'
                      }`}
                    >
                      {MODES.find((m) => m.id === c.mode)?.short ?? c.mode} · {(c.messages ?? []).length} msgs
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label="Delete chat"
                    onClick={() => {
                      deleteChatSession(c.id);
                      if (activeChatId === c.id) handleNewChat();
                    }}
                    className="p-1.5 opacity-60 hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </aside>
        )}

        {/* Active Full-Screen Chat / Voice Tutor Stage */}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[var(--bg)]">
          {/* REAL-TIME VOICE TUTOR AUDIO-REACTIVE STAGE */}
          {mode === 'voice_tutor' && (
            <VoiceTutorStage
              language={language}
              locale={currentLocale}
              isListening={isListening}
              isSpeaking={isSpeaking}
              isThinking={sending}
              isTranscribing={isTranscribing}
              voiceModeType={voiceModeType}
              voiceEngine={voiceEngine}
              voiceMuted={voiceMuted}
              speechRate={speechRate}
              selectedVoiceUri={selectedVoiceUri}
              availableVoices={availableVoices}
              audioLevel={audioLevel}
              frequencyBands={frequencyBands}
              liveTranscript={liveTranscript}
              spokenPreview={spokenPreview}
              lastAiAudioUrl={lastAiAudioUrl}
              voiceNotice={voiceNotice}
              bargeInEnabled={bargeInEnabled}
              isRecordingNote={isRecordingNote}
              recordingNoteSec={recordingNoteSec}
              voiceNotes={voiceNotes}
              onChangeVoiceMode={(nextMode) => {
                stopListening();
                setVoiceModeType(nextMode);
              }}
              onChangeVoiceEngine={(nextEngine) => {
                stopSpeechOutput();
                setVoiceEngine(nextEngine);
              }}
              onToggleMute={() => {
                if (!voiceMuted) stopSpeechOutput();
                setVoiceMuted((v) => !v);
              }}
              onChangeSpeechRate={(rate) => setSpeechRate(rate)}
              onChangeVoiceUri={(uri) => setSelectedVoiceUri(uri)}
              onToggleBargeIn={() => setBargeInEnabled((v) => !v)}
              onInterrupt={interruptAndSpeak}
              onToggleRecordVoiceNote={() => {
                void handleToggleRecordVoiceNote();
              }}
              onAskVoiceNote={(id) => {
                void handleAskVoiceNote(id);
              }}
              onSaveVoiceNoteToNotes={(id) => {
                void handleSaveVoiceNoteToNotes(id);
              }}
              onDeleteVoiceNote={handleDeleteVoiceNote}
              onOrbToggle={() => {
                if (isSpeaking || sending) {
                  interruptAndSpeak();
                } else if (isListening) {
                  if (voiceModeType === 'ptt') {
                    stopRecognitionAndSubmit();
                  } else {
                    stopListening();
                  }
                } else {
                  startVoiceRecognition(voiceModeType === 'handsfree');
                }
              }}
            />
          )}

          {/* Chat Message Stream */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-3 sm:px-6 py-4 space-y-4">
            <div className="max-w-3xl mx-auto w-full min-h-full flex flex-col">
              {messages.length === 0 ? (
                <div className="flex-1 flex flex-col justify-center items-center text-center py-6 px-1 space-y-5">
                  <div className="w-11 h-11 rounded-2xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent)]">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text)]">
                      {currentModeObj.label}
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-md mx-auto">
                      Ask anything, upload a photo or PDF, or tap a starter prompt below.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-xl">
                    {currentModeObj.starters.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSendMessage(prompt, mode === 'voice_tutor')}
                        className="px-3.5 py-3 rounded-xl bg-[var(--surface)] hover:bg-[var(--card-hover)] border border-[var(--border)] hover:border-[var(--border-strong)] active:scale-[0.985] text-xs sm:text-[13px] text-[var(--text)] text-left leading-snug transition-all"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {messages.map((msg, idx) => {
                    const isActiveStreamingMsg =
                      sending &&
                      streamingStarted &&
                      msg.role === 'assistant' &&
                      idx === messages.length - 1;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                            msg.role === 'user'
                              ? 'bg-[var(--accent)] text-white rounded-br-md'
                              : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] rounded-bl-md'
                          }`}
                        >
                          {msg.role === 'assistant' && (
                            <div className="flex items-center gap-2 mb-1.5 pb-1 border-b border-[var(--border)]">
                              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                                SCARVEX AI · {currentModeObj.short}
                              </span>
                            </div>
                          )}
                          {msg.imageName && (
                            <div
                              className={`mb-2 inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg ${
                                msg.role === 'user'
                                  ? 'bg-white/15 text-white'
                                  : 'bg-[var(--card)] border border-[var(--border)] text-[var(--text-muted)]'
                              }`}
                            >
                              <ImagePlus className="w-3 h-3" />
                              <span>{msg.imageName}</span>
                            </div>
                          )}
                          <div>
                            {msg.role === 'assistant' ? renderCleanText(msg.content) : msg.content}
                            {isActiveStreamingMsg && (
                              <span aria-hidden="true" className="scarvex-stream-caret" />
                            )}
                          </div>
                          {msg.citations && msg.citations.length > 0 && attachedPdf && (
                            <div className="mt-3 pt-2 border-t border-[var(--border)] flex items-center flex-wrap gap-1.5">
                              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">
                                Sources
                              </span>
                              {msg.citations.map((pg) => (
                                <button
                                  key={pg}
                                  type="button"
                                  onClick={() => onJumpToPdfPage?.(attachedPdf.id, pg)}
                                  className="px-2 py-0.5 rounded-md bg-[var(--card)] border border-[var(--border)] hover:border-[var(--accent)] text-[11px] font-mono text-[var(--text)] transition-colors"
                                >
                                  p.{pg}
                                </button>
                              ))}
                            </div>
                          )}
                          {msg.role === 'assistant' && !isActiveStreamingMsg && (
                            <div className="mt-2.5 pt-2 border-t border-[var(--border)] flex items-center flex-wrap gap-3 text-[11px] text-[var(--text-muted)]">
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(msg.id, msg.content)}
                                className="hover:text-[var(--text)] inline-flex items-center gap-1 transition-colors"
                              >
                                {copiedId === msg.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    Copy
                                  </>
                                )}
                              </button>
                              {!sending && (
                                <button
                                  type="button"
                                  onClick={() => handleRegenerateResponse(msg.id)}
                                  className="hover:text-[var(--text)] inline-flex items-center gap-1 transition-colors"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  Regenerate
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleSaveMessageToNote(msg)}
                                className="hover:text-[var(--text)] inline-flex items-center gap-1 transition-colors"
                              >
                                {savedNoteMsgId === msg.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    Saved
                                  </>
                                ) : (
                                  <>
                                    <NotebookPen className="w-3.5 h-3.5" />
                                    Save Note
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => speakResponse(msg.content)}
                                className="hover:text-[var(--text)] inline-flex items-center gap-1 transition-colors"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                                Voice
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Typing Indicator (only before first streamed token arrives!) */}
              {sending && !streamingStarted && (
                <div className="flex items-start mt-4">
                  <div className="px-4 py-3 rounded-2xl bg-[var(--surface)] border border-[var(--border)] inline-flex items-center gap-2.5">
                    <span className="flex gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-bounce [animation-delay:0ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-bounce [animation-delay:150ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-bounce [animation-delay:300ms]" />
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {speedMode === 'lightning' ? 'Generating response...' : 'Deep reasoning in progress...'}
                    </span>
                  </div>
                </div>
              )}

              {flashcardBanner && (
                <div className="mt-4 p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <span>{flashcardBanner}</span>
                </div>
              )}

              {/* API Error with Retry Button */}
              {error && (
                <div className="mt-4">
                  <ErrorStateCard
                    title="AI response interrupted"
                    message={error}
                    onRetry={lastFailedRef.current ? handleRetryLast : undefined}
                  />
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Grounded Bottom Composer Dock */}
          <div className="shrink-0 px-2.5 sm:px-4 pt-2 pb-2 sm:pb-3 bg-[var(--bg)] border-t border-[var(--border)]">
            <div className="max-w-3xl mx-auto w-full space-y-1.5">
              {/* Quick Chips + Attachment Preview Row */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {[
                  { id: 'explain' as const, label: 'Explain' },
                  { id: 'quiz' as const, label: 'Quiz me' },
                  { id: 'summarize' as const, label: 'Summarize' },
                  { id: 'flashcards' as const, label: creatingCards ? 'Creating...' : 'Flashcards' },
                ].map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    disabled={sending || creatingCards}
                    onClick={() => handleQuickChip(chip.id)}
                    className="h-7 px-2.5 rounded-lg bg-[var(--surface)] hover:bg-[var(--card-hover)] border border-[var(--border)] text-[11px] font-medium text-[var(--text)] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors disabled:opacity-40"
                  >
                    <Sparkles className="w-2.5 h-2.5 text-[var(--accent)]" />
                    {chip.label}
                  </button>
                ))}

                {attachedPdf && (
                  <div className="inline-flex items-center gap-1 px-2 h-7 rounded-lg bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[11px] text-[var(--text)] shrink-0">
                    <FileText className="w-3 h-3 text-[var(--accent)] shrink-0" />
                    <span className="max-w-[110px] truncate font-medium">{attachedPdf.title}</span>
                    <button
                      type="button"
                      aria-label="Detach PDF"
                      onClick={() => setAttachedPdfId('')}
                      className="text-[var(--text-muted)] hover:text-[var(--text)]"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
                {attachedImage && (
                  <div className="inline-flex items-center gap-1.5 pl-1 pr-2 h-7 rounded-lg bg-[var(--surface)] border border-[var(--border)] shrink-0">
                    <img
                      src={attachedImage.previewUrl}
                      alt={attachedImage.name}
                      className="w-5 h-5 rounded object-cover"
                    />
                    <span className="text-[11px] text-[var(--text)] max-w-[100px] truncate">
                      {attachedImage.name}
                    </span>
                    <button
                      type="button"
                      aria-label="Remove attached image"
                      onClick={() => setAttachedImage(null)}
                      className="text-[var(--text-muted)] hover:text-[var(--text)]"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              {/* Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] focus-within:border-[var(--accent)] transition-colors"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleAttachFile}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingFile}
                  onClick={() => fileInputRef.current?.click()}
                  title="Upload photo or PDF"
                  aria-label="Upload photo or PDF"
                  className="h-9 w-9 rounded-xl bg-[var(--card)] hover:bg-[var(--card-hover)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] flex items-center justify-center shrink-0 transition-colors active:scale-[0.96]"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isListening) {
                      stopListening();
                    } else {
                      startVoiceRecognition(false);
                    }
                  }}
                  title="Voice input"
                  aria-label="Voice input"
                  className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors active:scale-[0.96] ${
                    isListening
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                      : 'bg-[var(--card)] hover:bg-[var(--card-hover)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>

                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={
                    uploadingFile
                      ? 'Reading document...'
                      : attachedImage
                        ? 'Ask about this photo...'
                        : attachedPdf
                          ? `Ask about ${attachedPdf.title}...`
                          : `Message ${currentModeObj.label}...`
                  }
                  className="flex-1 min-w-0 h-9 px-2 bg-transparent text-sm text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none"
                />

                {sending ? (
                  <button
                    type="button"
                    onClick={handleStopStreaming}
                    aria-label="Stop generating"
                    className="h-9 w-9 rounded-xl bg-[var(--text)] text-[var(--bg)] flex items-center justify-center transition-all shrink-0 active:scale-[0.96]"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim() && !attachedImage}
                    aria-label="Send message"
                    className="h-9 w-9 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white disabled:opacity-35 flex items-center justify-center transition-all shrink-0 active:scale-[0.96]"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </form>

              {/* Quiet 1-Line Disclaimer Link */}
              <p className="text-center text-[10px] text-[var(--text-dim)] leading-none pt-0.5">
                AI can make mistakes ·{' '}
                <button
                  type="button"
                  onClick={() => openLegalModal('ai_disclaimer')}
                  className="underline hover:text-[var(--text-muted)] transition-colors"
                >
                  AI Usage Policy
                </button>
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
