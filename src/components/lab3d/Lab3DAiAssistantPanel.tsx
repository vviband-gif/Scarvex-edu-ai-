import React, { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, Send, Sparkles, Trash2 } from 'lucide-react';
import { askLabAssistantApi } from '../../lib/lab3dStore';
import type {
  LabAiChatMessage,
  LabExperimentDefinition,
  LabTelemetryMetric,
} from '../../types/lab3d';

interface Lab3DAiAssistantPanelProps {
  experiment: LabExperimentDefinition;
  params: Record<string, number>;
  metrics: LabTelemetryMetric[];
  circuitCode?: string;
  studentClass?: string;
}

const QUICK_ACTIONS: Array<{ id: string; label: string }> = [
  { id: 'explain', label: 'Simple Explanation' },
  { id: 'guide', label: 'Step-by-Step Guide' },
  { id: 'formula', label: 'Show Formulas' },
  { id: 'hypothesis', label: 'Build Hypothesis' },
  { id: 'interpret', label: 'Interpret Results' },
  { id: 'mistakes', label: 'Check Mistakes' },
  { id: 'quiz', label: 'Post-Lab Quiz' },
  { id: 'viva', label: 'Viva Questions' },
];

export function Lab3DAiAssistantPanel({
  experiment,
  params,
  metrics,
  circuitCode,
  studentClass,
}: Lab3DAiAssistantPanelProps) {
  const [messages, setMessages] = useState<LabAiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  // Reset welcome context gently when switching experiments
  useEffect(() => {
    setMessages([
      {
        id: `welcome_${experiment.id}`,
        role: 'assistant',
        content: `I'm your **SCARVEX AI Lab Assistant** for **${experiment.title}**. Adjust any 3D variable and ask me to explain the physics, derive formulas, verify your hypothesis, or prepare viva questions from your live measurements.`,
        timestampMs: Date.now(),
      },
    ]);
    setError(null);
  }, [experiment.id, experiment.title]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, loading]);

  const sendQuery = async (action: string, customQuestion?: string) => {
    const promptText =
      customQuestion?.trim() ||
      QUICK_ACTIONS.find((a) => a.id === action)?.label ||
      'Explain current experiment';

    const userMsg: LabAiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: promptText,
      timestampMs: Date.now(),
    };

    const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const { reply } = await askLabAssistantApi({
        experimentId: experiment.id,
        experimentTitle: experiment.title,
        subject: experiment.subject,
        formula: experiment.formula,
        theorySummary: experiment.theory,
        params,
        telemetry: metrics,
        action,
        question: customQuestion?.trim(),
        studentClass,
        history,
        circuitCode,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: reply || 'No explanation returned. Please try again.',
          timestampMs: Date.now(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Lab Assistant.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    void sendQuery('chat', input);
  };

  return (
    <div className="flex flex-col rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden h-[560px]">
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 bg-[var(--bg-elevated)]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#222222] border border-[#292929] flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 text-[#FFFFFF]" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
              SCARVEX AI Lab Assistant
            </p>
            <p className="text-[10px] font-mono text-[var(--text-muted)] truncate">
              Grounded in live telemetry ({metrics.length} sensors)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            setMessages([
              {
                id: `reset_${Date.now()}`,
                role: 'assistant',
                content: `Conversation cleared. Ready to analyze **${experiment.title}** with your current parameters.`,
                timestampMs: Date.now(),
              },
            ])
          }
          title="Clear chat"
          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Scientific Actions */}
      <div className="px-2.5 py-2 border-b border-[var(--border-hairline)] flex flex-wrap gap-1.5 bg-[var(--bg-surface)]">
        {QUICK_ACTIONS.map((act) => (
          <button
            key={act.id}
            type="button"
            disabled={loading}
            onClick={() => void sendQuery(act.id)}
            className="px-2 py-1 rounded-md text-[10px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[#FFFFFF] hover:text-[var(--text-primary)] transition-colors disabled:opacity-50"
          >
            {act.label}
          </button>
        ))}
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[92%] rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-[#FFFFFF] text-[#000000]'
                  : 'bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)]'
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] px-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
            <span>Analyzing live measurements & formulas...</span>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-[#181818] border border-[#292929] px-2.5 py-2 text-xs text-[#FFFFFF]">
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your 3D observation or formula..."
          className="flex-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-2.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="p-2 rounded-lg bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50 transition-colors"
          title="Ask SCARVEX AI Lab Assistant"
        >
          {loading ? <Sparkles className="w-4 h-4 animate-pulse" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </div>
  );
}
