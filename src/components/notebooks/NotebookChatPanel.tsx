import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  BookOpen,
  Check,
  Columns2,
  Copy,
  Download,
  FileCheck,
  Flag,
  GitBranch,
  GraduationCap,
  Languages,
  Layers,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
} from 'lucide-react';
import { exportNotebookContentToPdf } from '../../lib/notebookStore';
import type {
  ChatPersonaId,
  GroundedCitation,
  NotebookChatMessage,
  NotebookSource,
} from '../../types/notebooks';

const CHAT_LANGUAGES = [
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Japanese',
  'Mandarin',
  'Arabic',
  'Korean',
  'Tamil',
  'Telugu',
  'Bengali',
];

const PERSONAS: Array<{ id: ChatPersonaId; label: string }> = [
  { id: 'default', label: 'Research Tutor' },
  { id: 'teacher', label: 'Teacher' },
  { id: 'professor', label: 'Professor' },
  { id: 'researcher', label: 'Researcher' },
  { id: 'beginner', label: 'Beginner' },
  { id: 'expert', label: 'Expert' },
  { id: 'socratic', label: 'Socratic' },
  { id: 'step_by_step', label: 'Step-by-Step' },
  { id: 'debate', label: 'Debate Mode' },
  { id: 'custom', label: 'Custom Persona' },
];

const QUICK_PROMPTS = [
  'Compare the main arguments across all my selected sources',
  'Explain the hardest concept step by step with concrete examples',
  'Find any contradictions or missing information across these sources',
  'Simplify these sources into plain, easy-to-remember language',
];

interface NotebookChatPanelProps {
  sources: NotebookSource[];
  messages: NotebookChatMessage[];
  customInstructions?: string;
  customPersonaName?: string;
  defaultLanguage?: string;
  onSaveMessages: (next: NotebookChatMessage[]) => Promise<void>;
  onOpenCitation: (citation: GroundedCitation) => void;
  onSaveAnswerAsNote: (title: string, content: string) => Promise<void>;
  onConvertToFlashcards?: (text: string) => Promise<void>;
  onConvertToQuiz?: (text: string) => Promise<void>;
  onLogTrustEvent?: (kind: 'chat' | 'report', summary: string, grounded: boolean) => void;
  onAwardXp: () => void;
}

export function NotebookChatPanel({
  sources,
  messages,
  customInstructions,
  customPersonaName,
  defaultLanguage = 'English',
  onSaveMessages,
  onOpenCitation,
  onSaveAnswerAsNote,
  onConvertToFlashcards,
  onConvertToQuiz,
  onLogTrustEvent,
  onAwardXp,
}: NotebookChatPanelProps) {
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState(defaultLanguage);
  const [persona, setPersona] = useState<ChatPersonaId>('default');
  const [compareMode, setCompareMode] = useState(false);
  const [comparePersona, setComparePersona] = useState<ChatPersonaId>('professor');
  const [activeBranch, setActiveBranch] = useState<string>('main');
  const [allowGeneral, setAllowGeneral] = useState(false);
  const [sending, setSending] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const endRef = useRef<HTMLDivElement | null>(null);

  const selectedSources = useMemo(
    () => sources.filter((s) => s.selected && s.status === 'ready'),
    [sources],
  );
  const allSelectedChunks = useMemo(
    () => selectedSources.flatMap((s) => s.chunks || []),
    [selectedSources],
  );

  const branches = useMemo(() => {
    const set = new Set<string>(['main']);
    for (const m of messages) {
      if (m.branchId) set.add(m.branchId);
    }
    return Array.from(set);
  }, [messages]);

  const visibleMessages = useMemo(
    () => messages.filter((m) => (m.branchId || 'main') === activeBranch),
    [messages, activeBranch],
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [visibleMessages.length, sending]);

  const askQuestion = async (overrideText?: string, replaceAssistantId?: string) => {
    const q = (overrideText ?? input).trim();
    if (!q || sending) return;
    if (selectedSources.length === 0) {
      setError('Select at least one ready source in Sources before asking source-grounded questions.');
      return;
    }

    setError(null);
    if (!overrideText) setInput('');

    let working = messages;
    if (!replaceAssistantId) {
      const userMsg: NotebookChatMessage = {
        id: `cm_${Date.now()}_u`,
        role: 'user',
        content: q,
        persona,
        branchId: activeBranch,
        timestamp: Date.now(),
      };
      working = [...messages, userMsg];
      await onSaveMessages(working);
    }

    setSending(true);
    try {
      const branchHistory = working
        .filter((m) => (m.branchId || 'main') === activeBranch && m.id !== replaceAssistantId)
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));

      const resp = await fetch('/api/notebooks/chat-advanced', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          language,
          persona,
          comparePersona: compareMode ? comparePersona : '',
          customInstructions: customInstructions || '',
          allowGeneralKnowledge: allowGeneral,
          chunks: allSelectedChunks,
          history: branchHistory,
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error || 'Unable to generate grounded response.');

      const aiMsg: NotebookChatMessage = {
        id: replaceAssistantId || `cm_${Date.now()}_a`,
        role: 'assistant',
        content: String(json.answer || ''),
        persona,
        branchId: activeBranch,
        alternativeContent: json.alternative?.content || undefined,
        alternativeLabel: json.alternative?.label || undefined,
        groundedInSources: Boolean(json.groundedInSources),
        usedGeneralKnowledge: Boolean(json.usedGeneralKnowledge),
        citations: Array.isArray(json.citations) ? json.citations : [],
        followUpQuestions: Array.isArray(json.followUpQuestions) ? json.followUpQuestions : [],
        contradictions: Array.isArray(json.contradictions) ? json.contradictions : [],
        trustMeta: json.trustMeta,
        timestamp: Date.now(),
      };

      const nextAll = replaceAssistantId
        ? working.map((m) => (m.id === replaceAssistantId ? aiMsg : m))
        : [...working, aiMsg];
      await onSaveMessages(nextAll);
      onLogTrustEvent?.('chat', `Chat (${persona}): ${q.slice(0, 70)}`, Boolean(aiMsg.groundedInSources));
      onAwardXp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chat failed.');
    } finally {
      setSending(false);
    }
  };

  // Voice-based Question Answering (Module 3 #60)
  const toggleVoiceInput = async () => {
    if (voiceRecording && mediaRecRef.current) {
      mediaRecRef.current.stop();
      setVoiceRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      audioChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const raw = typeof reader.result === 'string' ? reader.result : '';
          const b64 = raw.includes(',') ? raw.split(',')[1] : raw;
          if (!b64) return;
          try {
            const resp = await fetch('/api/ai/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioBase64: b64, mimeType: blob.type || 'audio/webm', language }),
            });
            const json = await resp.json().catch(() => ({}));
            if (resp.ok && json.transcript) {
              setInput(String(json.transcript));
              void askQuestion(String(json.transcript));
            }
          } catch {
            setError('Could not transcribe voice question.');
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecRef.current = rec;
      rec.start();
      setVoiceRecording(true);
    } catch {
      setError('Microphone permission is required for voice Q&A.');
    }
  };

  const speakAnswer = (msg: NotebookChatMessage) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(msg.content.replace(/[#*`_]/g, '').slice(0, 1500));
    u.onend = () => setSpeakingId(null);
    setSpeakingId(msg.id);
    window.speechSynthesis.speak(u);
  };

  const branchFromMessage = async (msgIndex: number) => {
    const newBranch = `branch_${branches.length}`;
    const slice = visibleMessages.slice(0, msgIndex + 1).map((m, i) => ({
      ...m,
      id: `${m.id}_${newBranch}_${i}`,
      branchId: newBranch,
    }));
    await onSaveMessages([...messages, ...slice]);
    setActiveBranch(newBranch);
  };

  const setFeedback = async (msgId: string, fb: 'up' | 'down' | 'reported') => {
    const next = messages.map((m) => (m.id === msgId ? { ...m, feedback: fb } : m));
    await onSaveMessages(next);
    if (fb === 'reported') {
      onLogTrustEvent?.('report', `User flagged AI response ${msgId} for accuracy review`, false);
    }
  };

  const exportChat = async (fmt: 'md' | 'pdf') => {
    const text = visibleMessages
      .map((m) => `### ${m.role === 'user' ? 'Student' : `SCARVEX AI (${m.persona || 'default'})`}\n${m.content}`)
      .join('\n\n---\n\n');
    if (fmt === 'pdf') {
      await exportNotebookContentToPdf(`Notebook Chat (${activeBranch})`, `${visibleMessages.length} messages`, text);
      return;
    }
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scarvex-chat-${activeBranch}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  return (
    <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col h-[74vh] min-h-[520px] overflow-hidden">
      {/* Grounding, Persona & Branching Bar */}
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <ShieldCheck className="w-4 h-4 text-[#D0D0D0] shrink-0" />
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Advanced Grounded Chat
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">
            · {selectedSources.length} sources
          </span>
          {branches.length > 1 && (
            <div className="flex items-center gap-1 text-[11px]">
              <GitBranch className="w-3.5 h-3.5 text-[#D0D0D0]" />
              <select
                value={activeBranch}
                onChange={(e) => setActiveBranch(e.target.value)}
                className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-lg px-2 py-0.5 text-[11px] text-[var(--text-primary)]"
              >
                {branches.map((b) => (
                  <option key={b} value={b}>
                    {b === 'main' ? 'Main Thread' : b}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <select
            value={persona}
            onChange={(e) => setPersona(e.target.value as ChatPersonaId)}
            aria-label="AI Persona"
            className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)]"
          >
            {PERSONAS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === 'custom' && customPersonaName ? customPersonaName : p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setCompareMode((v) => !v)}
            className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 ${
              compareMode
                ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            Compare 2
          </button>

          {compareMode && (
            <select
              value={comparePersona}
              onChange={(e) => setComparePersona(e.target.value as ChatPersonaId)}
              aria-label="Second comparison persona"
              className="min-h-[32px] px-2 rounded-lg bg-[var(--bg-surface)] border border-[#292929] text-[11px] text-[#FFFFFF]"
            >
              {PERSONAS.filter((p) => p.id !== persona).map((p) => (
                <option key={p.id} value={p.id}>
                  vs {p.label}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setAllowGeneral((v) => !v)}
            className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-medium ${
              allowGeneral
                ? 'bg-[#181818] border-[#292929] text-[#FFFFFF]'
                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
            }`}
          >
            {allowGeneral ? 'Sources + AI' : 'Strict Sources'}
          </button>

          <div className="flex items-center gap-1 px-2 min-h-[32px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
            <Languages className="w-3.5 h-3.5 text-[#D0D0D0]" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              aria-label="Response language"
              className="bg-transparent text-[11px] text-[var(--text-primary)] focus:outline-none"
            >
              {CHAT_LANGUAGES.map((l) => (
                <option key={l} value={l} className="bg-[var(--bg-surface)]">
                  {l}
                </option>
              ))}
            </select>
          </div>

          {visibleMessages.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => void exportChat('md')}
                title="Export chat Markdown"
                className="min-h-[32px] px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                MD
              </button>
              <button
                type="button"
                onClick={() => void exportChat('pdf')}
                title="Export chat PDF"
                className="min-h-[32px] px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)]"
              >
                PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  void onSaveMessages(messages.filter((m) => (m.branchId || 'main') !== activeBranch))
                }
                title="Clear current chat branch"
                className="min-h-[32px] px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[#FFFFFF]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Chat Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {visibleMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto space-y-4 py-6">
            <div className="w-11 h-11 rounded-2xl bg-[#181818] border border-[#292929] flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-[#D0D0D0]" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Ask anything with verified citations &amp; 10 AI personas
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Switch between Teacher, Professor, Researcher, Socratic, Debate, or Dual-Explanation comparison modes—with voice Q&amp;A, branching, trust audits, and one-click flashcard/quiz conversion.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={selectedSources.length === 0 || sending}
                  onClick={() => void askQuestion(p)}
                  className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[#52525B] text-left text-xs text-[var(--text-primary)] transition-colors disabled:opacity-40"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          visibleMessages.map((m, msgIdx) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[95%] sm:max-w-[86%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-3 ${
                  m.role === 'user'
                    ? 'bg-[#FFFFFF] text-[#000000]'
                    : 'bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)]'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] pb-2 border-b border-[var(--border-hairline)]">
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        m.groundedInSources ? 'text-[#D0D0D0]' : 'text-[#D0D0D0]'
                      }`}
                    >
                      <FileCheck className="w-3.5 h-3.5" />
                      {m.groundedInSources
                        ? m.usedGeneralKnowledge
                          ? 'Source-Grounded + General AI'
                          : 'Verified Source-Grounded'
                        : 'General AI Knowledge'}
                    </span>
                    <div className="flex items-center gap-2 font-mono text-[10px] text-[var(--text-muted)]">
                      <span>{m.persona || 'default'}</span>
                      <span>·</span>
                      <span>{(m.citations || []).length} citations</span>
                      {m.trustMeta && (
                        <>
                          <span>·</span>
                          <span>Coverage {m.trustMeta.coveragePercent}%</span>
                          <span>·</span>
                          <span>Uncertainty: {m.trustMeta.uncertaintyLevel}</span>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Dual-Explanation Side-by-Side Comparison when enabled */}
                {m.alternativeContent ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1">
                      <p className="text-[10px] font-mono uppercase text-[#D0D0D0]">
                        Perspective A · {m.persona || 'Primary'}
                      </p>
                      <div className="whitespace-pre-wrap text-xs leading-relaxed">{m.content}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] space-y-1">
                      <p className="text-[10px] font-mono uppercase text-[#FFFFFF]">
                        Perspective B · {m.alternativeLabel || 'Alternative'}
                      </p>
                      <div className="whitespace-pre-wrap text-xs leading-relaxed">{m.alternativeContent}</div>
                    </div>
                  </div>
                ) : (
                  <div className="whitespace-pre-wrap text-sm">{m.content}</div>
                )}

                {/* Trust Unsupported Warnings (Module 18) */}
                {m.trustMeta?.unsupportedWarnings && m.trustMeta.unsupportedWarnings.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-[#181818] border border-[#292929] space-y-1 text-xs">
                    <p className="font-semibold text-[#FFFFFF] inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Source Coverage Notice
                    </p>
                    {m.trustMeta.unsupportedWarnings.map((w, i) => (
                      <p key={i} className="text-[var(--text-secondary)]">• {w}</p>
                    ))}
                  </div>
                )}

                {m.contradictions && m.contradictions.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-[#181818] border border-[#292929] space-y-1 text-xs">
                    <p className="font-semibold text-[#FFFFFF] inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Contradictions Noted Across Sources
                    </p>
                    {m.contradictions.map((c, i) => (
                      <p key={i} className="text-[var(--text-secondary)]">• {c}</p>
                    ))}
                  </div>
                )}

                {m.citations && m.citations.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {m.citations.map((cit, idx) => (
                        <button
                          key={`${cit.sourceId}_${idx}`}
                          type="button"
                          onClick={() => onOpenCitation(cit)}
                          className="text-left p-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] transition-colors space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#D0D0D0] truncate">
                              [{cit.marker}] {cit.sourceName}
                            </span>
                            <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                              p.{cit.page}
                            </span>
                          </div>
                          {cit.excerpt && (
                            <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 italic">
                              “{cit.excerpt}”
                            </p>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {m.role === 'assistant' && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center gap-2.5 flex-wrap text-[11px] text-[var(--text-muted)]">
                      <button
                        type="button"
                        onClick={() => speakAnswer(m)}
                        className={`hover:text-[#FFFFFF] inline-flex items-center gap-1 ${speakingId === m.id ? 'text-[#D0D0D0]' : ''}`}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        {speakingId === m.id ? 'Stop' : 'Listen'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await onSaveAnswerAsNote(`AI Note (${m.persona || 'chat'})`, m.content);
                          setSavedNoteId(m.id);
                          setTimeout(() => setSavedNoteId((cur) => (cur === m.id ? null : cur)), 2000);
                        }}
                        className="hover:text-[#FFFFFF] inline-flex items-center gap-1"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        {savedNoteId === m.id ? 'Saved' : 'Save Note'}
                      </button>
                      {onConvertToFlashcards && (
                        <button
                          type="button"
                          disabled={convertingId === m.id}
                          onClick={async () => {
                            setConvertingId(m.id);
                            try {
                              await onConvertToFlashcards(m.content);
                            } finally {
                              setConvertingId(null);
                            }
                          }}
                          className="hover:text-[#FFFFFF] inline-flex items-center gap-1"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          → Flashcards
                        </button>
                      )}
                      {onConvertToQuiz && (
                        <button
                          type="button"
                          disabled={convertingId === m.id}
                          onClick={async () => {
                            setConvertingId(m.id);
                            try {
                              await onConvertToQuiz(m.content);
                            } finally {
                              setConvertingId(null);
                            }
                          }}
                          className="hover:text-[#FFFFFF] inline-flex items-center gap-1"
                        >
                          <GraduationCap className="w-3.5 h-3.5" />
                          → Quiz
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const prevUser = [...visibleMessages.slice(0, msgIdx)].reverse().find((x) => x.role === 'user');
                          if (prevUser) void askQuestion(prevUser.content, m.id);
                        }}
                        className="hover:text-[#FFFFFF] inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Regenerate
                      </button>
                      <button
                        type="button"
                        onClick={() => void branchFromMessage(msgIdx)}
                        className="hover:text-[#FFFFFF] inline-flex items-center gap-1"
                      >
                        <GitBranch className="w-3 h-3" />
                        Branch
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(m.content);
                            setCopiedId(m.id);
                            setTimeout(() => setCopiedId((cur) => (cur === m.id ? null : cur)), 1500);
                          } catch {
                            // ignore
                          }
                        }}
                        className="hover:text-[#FFFFFF] inline-flex items-center gap-1"
                      >
                        {copiedId === m.id ? <Check className="w-3 h-3 text-[#D0D0D0]" /> : <Copy className="w-3 h-3" />}
                        {copiedId === m.id ? 'Copied' : 'Copy'}
                      </button>

                      {/* Module 18: Response Feedback & Incorrect Answer Reporting */}
                      <span className="ml-auto flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Helpful response"
                          onClick={() => void setFeedback(m.id, 'up')}
                          className={m.feedback === 'up' ? 'text-[#D0D0D0]' : 'hover:text-[#FFFFFF]'}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Unhelpful response"
                          onClick={() => void setFeedback(m.id, 'down')}
                          className={m.feedback === 'down' ? 'text-[#D0D0D0]' : 'hover:text-[#FFFFFF]'}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Report incorrect answer"
                          onClick={() => void setFeedback(m.id, 'reported')}
                          className={`inline-flex items-center gap-0.5 ${m.feedback === 'reported' ? 'text-[#D0D0D0]' : 'hover:text-[#FFFFFF]'}`}
                        >
                          <Flag className="w-3 h-3" />
                          {m.feedback === 'reported' ? 'Reported' : 'Report'}
                        </button>
                      </span>
                    </div>

                    {m.followUpQuestions && m.followUpQuestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {m.followUpQuestions.map((fq, idx) => (
                          <button
                            key={idx}
                            type="button"
                            disabled={sending}
                            onClick={() => void askQuestion(fq)}
                            className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 text-left"
                          >
                            <Sparkles className="w-3 h-3 text-[#D0D0D0] shrink-0" />
                            {fq}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] px-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#D0D0D0]" />
            <span>
              Generating {compareMode ? 'dual-perspective' : persona} grounded answer &amp; verifying citations...
            </span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
            {error}
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Composer with Voice Q&A Mic */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askQuestion();
        }}
        className="p-3 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex items-center gap-2"
      >
        <button
          type="button"
          onClick={() => void toggleVoiceInput()}
          title="Voice question (speech-to-text)"
          className={`min-h-[42px] w-[42px] rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
            voiceRecording
              ? 'bg-[#222222] border-[#808080] text-[#D0D0D0]'
              : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[#FFFFFF]'
          }`}
        >
          {voiceRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            selectedSources.length > 0
              ? `Ask as ${PERSONAS.find((p) => p.id === persona)?.label || 'Tutor'} across ${selectedSources.length} source${selectedSources.length === 1 ? '' : 's'}...`
              : 'Add & select sources in the Sources tab first...'
          }
          className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
        />
        <button
          type="submit"
          disabled={sending || !input.trim() || selectedSources.length === 0}
          className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
        >
          <Send className="w-4 h-4" />
          Ask
        </button>
      </form>
    </div>
  );
}
