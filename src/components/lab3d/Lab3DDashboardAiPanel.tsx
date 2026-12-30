import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  Box,
  Download,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { askLabAssistantApi } from '../../lib/lab3dStore';
import {
  SCULTA_TEMPLATES,
  downloadScultaExport,
  evalScultaScript,
  type ScultaEvalResponse,
  type ScultaFormat,
  type ScultaTemplate,
  type ScultaUnit,
} from '../../lib/scultaClient';
import { ScultaGlbViewport } from './ScultaCadView';

interface DashboardAiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={i} className="font-mono text-[11px] px-1 py-0.5 rounded bg-black/25">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

interface Lab3DDashboardAiPanelProps {
  studentClass?: string;
  completedCount: number;
  totalExperiments: number;
  subjectsExplored: string[];
  reportsSaved: number;
  totalSimRuns: number;
  externalGenerated?: {
    label: string;
    description: string;
    code: string;
    unit: ScultaUnit;
    result: ScultaEvalResponse;
  } | null;
  onOpenInScultaCad: (payload: { code: string; unit: ScultaUnit; filename: string }) => void;
}

const DASHBOARD_QUICK_ACTIONS: Array<{ id: string; label: string; prompt: string }> = [
  {
    id: 'guide',
    label: 'Recommend Next Lab',
    prompt: 'Based on my progress in the 3D Lab dashboard, recommend the best next 3D experiment and why.',
  },
  {
    id: 'explain',
    label: '3D Model Prompt Ideas',
    prompt: 'Suggest 3 educational parametric 3D CAD models I can generate right now in Sculta CAD for Physics, Robotics, or Chemistry.',
  },
  {
    id: 'formula',
    label: 'Key Formulas Review',
    prompt: 'Give me a crisp cheat-sheet of the 4 most important formulas across the 3D Lab subjects.',
  },
  {
    id: 'viva',
    label: 'Quick Viva Prep',
    prompt: 'Ask me 3 rapid-fire viva questions covering optics, circuits, and mechanics with short answers.',
  },
];

export function Lab3DDashboardAiPanel({
  studentClass,
  completedCount,
  totalExperiments,
  subjectsExplored,
  reportsSaved,
  totalSimRuns,
  externalGenerated,
  onOpenInScultaCad,
}: Lab3DDashboardAiPanelProps) {
  const [selectedTplId, setSelectedTplId] = useState<string>(SCULTA_TEMPLATES[0].id);
  const [evalResult, setEvalResult] = useState<ScultaEvalResponse | null>(null);
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<ScultaFormat | null>(null);
  const [showExternal, setShowExternal] = useState(false);

  const selectedTpl: ScultaTemplate =
    SCULTA_TEMPLATES.find((t) => t.id === selectedTplId) || SCULTA_TEMPLATES[0];

  const evaluateTemplate = useCallback(async (tpl: ScultaTemplate) => {
    setEvalBusy(true);
    setEvalError(null);
    setShowExternal(false);
    try {
      const res = await evalScultaScript({
        code: tpl.code,
        unit: tpl.unit,
        strict: false,
        view: 'iso',
        mode: 'shaded',
        includeGlb: true,
        includePng: false,
        includeSvg: false,
      });
      setEvalResult(res);
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : 'Unable to evaluate demo model.');
    } finally {
      setEvalBusy(false);
    }
  }, []);

  const didBootRef = useRef(false);
  useEffect(() => {
    if (didBootRef.current) return;
    didBootRef.current = true;
    void evaluateTemplate(SCULTA_TEMPLATES[0]);
  }, [evaluateTemplate]);

  useEffect(() => {
    if (externalGenerated) {
      setShowExternal(true);
      setEvalError(null);
    }
  }, [externalGenerated]);

  const activeCode = showExternal && externalGenerated ? externalGenerated.code : selectedTpl.code;
  const activeUnit = showExternal && externalGenerated ? externalGenerated.unit : selectedTpl.unit;
  const activeLabel = showExternal && externalGenerated ? externalGenerated.label : selectedTpl.label;
  const activeDescription =
    showExternal && externalGenerated ? externalGenerated.description : selectedTpl.description;
  const activeResult = showExternal && externalGenerated ? externalGenerated.result : evalResult;
  const activeFilename =
    showExternal && externalGenerated ? 'scarvex_ai_dashboard_model' : `scarvex_${selectedTpl.id}`;

  const activeParts = Object.values(activeResult?.observation?.parts || {});
  const activeWatertight = activeParts.length > 0 && activeParts.every((p) => p.watertight);
  const activeTris = activeParts.reduce((sum, p) => sum + p.tris, 0);

  const handleExport = async (format: ScultaFormat) => {
    setExporting(format);
    setEvalError(null);
    try {
      await downloadScultaExport({
        code: activeCode,
        unit: activeUnit,
        strict: false,
        format,
        view: 'iso',
        mode: 'shaded',
        filename: activeFilename,
      });
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()}.`);
    } finally {
      setExporting(null);
    }
  };

  // Dashboard AI Assistant State
  const [messages, setMessages] = useState<DashboardAiMessage[]>([
    {
      id: 'dash_welcome',
      role: 'assistant',
      content:
        'Welcome to your **3D Lab Dashboard AI**. Ask me which experiment to run next, brainstorm parametric 3D models for Sculta CAD, or review formulas & viva questions.',
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, chatLoading]);

  const sendDashboardAi = async (action: string, promptText: string) => {
    const clean = promptText.trim();
    if (!clean || chatLoading) return;

    const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', content: clean }]);
    setChatInput('');
    setChatLoading(true);
    setChatError(null);

    try {
      const { reply } = await askLabAssistantApi({
        experimentId: 'lab_dashboard',
        experimentTitle: 'SCARVEX 3D Lab Dashboard (10 Interactive Labs & Sculta CAD)',
        subject: 'multidisciplinary',
        formula: 'Physics · Chemistry · Biology · Robotics · Electronics · Sculta CAD',
        theorySummary: `Student dashboard snapshot: ${completedCount}/${totalExperiments} experiments completed, ${subjectsExplored.length}/10 laboratories explored (${subjectsExplored.join(', ') || 'none yet'}), ${reportsSaved} practical reports saved, ${totalSimRuns} simulation runs. Active demo 3D CAD model: ${activeLabel} (${activeTris} tris, watertight=${activeWatertight}).`,
        params: {
          completedCount,
          totalExperiments,
          subjectsExploredCount: subjectsExplored.length,
          reportsSaved,
          totalSimRuns,
        },
        telemetry: [
          { key: 'completed', label: 'Completed Sims', value: `${completedCount}/${totalExperiments}`, unit: '' },
          { key: 'labs', label: 'Labs Explored', value: `${subjectsExplored.length}/10`, unit: '' },
          { key: 'reports', label: 'Saved Reports', value: String(reportsSaved), unit: '' },
          { key: 'active_tris', label: 'Active 3D Model Tris', value: String(activeTris), unit: 'tris' },
        ],
        action,
        question: clean,
        studentClass,
        history,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: reply || 'No reply returned. Please try again.',
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach 3D Lab Dashboard AI.');
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* LEFT: Re-made Demo 3D Models Showcase (Sculta WASM + Live Three.js) */}
      <div className="xl:col-span-7 rounded-[10px] bg-[var(--card)] border border-[var(--border)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Box className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} />
            <div>
              <h2 className="text-[13px] font-semibold text-[var(--text)] leading-tight">
                Demo 3D Models — Sculta Parametric CAD
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Re-made strictly watertight models verified with <code className="font-mono">sculta-3d v0.6.0</code>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {activeParts.length > 0 && (
              <span className="px-2 py-0.5 rounded-[5px] text-[10.5px] font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                {activeWatertight ? 'Watertight' : 'Check Manifold'}
              </span>
            )}
            {activeTris > 0 && (
              <span className="px-2 py-0.5 rounded-[5px] text-[10.5px] font-mono bg-[var(--surface)] text-[var(--text-muted)] border border-[var(--border)] tabular-nums">
                {activeTris.toLocaleString()} tris
              </span>
            )}
          </div>
        </div>

        {/* Live 3D Model Viewport */}
        <ScultaGlbViewport
          glbBase64={activeResult?.glbBase64}
          heightClass="h-[310px]"
          busy={evalBusy}
        />

        {evalError && (
          <div className="px-3 py-2 rounded-[7px] bg-red-500/10 border border-red-500/30 text-[11px] text-red-400 flex items-center justify-between gap-2">
            <span className="min-w-0 truncate">{evalError}</span>
            <button
              type="button"
              disabled={evalBusy}
              onClick={() => void evaluateTemplate(selectedTpl)}
              className="px-2.5 py-1 rounded-[5px] text-[10.5px] font-medium bg-red-500/20 border border-red-500/40 text-red-200 hover:bg-red-500/30 inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" />
              Retry
            </button>
          </div>
        )}

        {/* Active Model Info + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[var(--text)] truncate">
                {activeLabel}
              </span>
              {showExternal && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
                  AI Generated
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] truncate max-w-[440px]">
              {activeDescription}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <button
              type="button"
              disabled={Boolean(exporting)}
              onClick={() => void handleExport('glb')}
              className="px-2.5 py-1.5 rounded-[7px] text-[11px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] inline-flex items-center gap-1 disabled:opacity-50"
            >
              {exporting === 'glb' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
              GLB
            </button>
            <button
              type="button"
              disabled={Boolean(exporting)}
              onClick={() => void handleExport('step')}
              className="px-2.5 py-1.5 rounded-[7px] text-[11px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] inline-flex items-center gap-1 disabled:opacity-50"
            >
              {exporting === 'step' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
              STEP
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenInScultaCad({
                  code: activeCode,
                  unit: activeUnit,
                  filename: activeFilename,
                })
              }
              className="px-3 py-1.5 rounded-[7px] text-[11px] font-semibold bg-[var(--accent)] text-white hover:opacity-90 inline-flex items-center gap-1"
            >
              Open in Sculta CAD
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* 6 Re-made Demo Model Switcher Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
          {SCULTA_TEMPLATES.map((tpl) => {
            const active = !showExternal && tpl.id === selectedTplId;
            return (
              <button
                key={tpl.id}
                type="button"
                disabled={evalBusy}
                onClick={() => {
                  setSelectedTplId(tpl.id);
                  void evaluateTemplate(tpl);
                }}
                className={`text-left rounded-[8px] border px-2.5 py-2 transition-colors disabled:opacity-60 ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--card-hover)]'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-mono uppercase tracking-[0.04em] text-[var(--text-dim)]">
                    {tpl.subject}
                  </span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                    {tpl.tris}t
                  </span>
                </div>
                <div className="text-[11.5px] font-semibold text-[var(--text)] truncate mt-0.5">
                  {tpl.label}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT: Lab Dashboard AI Assistant */}
      <div className="xl:col-span-5 rounded-[10px] bg-[var(--card)] border border-[var(--border)] flex flex-col overflow-hidden min-h-[470px]">
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2 bg-[var(--surface)]">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-[7px] bg-[var(--card)] border border-[var(--border)] flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[12.5px] font-semibold text-[var(--text)] truncate">
                3D Lab Dashboard AI
              </h3>
              <p className="text-[10.5px] text-[var(--text-muted)] truncate">
                Grounded in your {completedCount}/{totalExperiments} progress &amp; active 3D model
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setMessages([
                {
                  id: `dash_reset_${Date.now()}`,
                  role: 'assistant',
                  content: 'Chat cleared. Ask me to plan your next 3D experiment or design a CAD model.',
                },
              ])
            }
            title="Clear chat"
            className="p-1.5 rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card)]"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="px-3 py-2 border-b border-[var(--border)] flex flex-wrap gap-1.5 bg-[var(--card)]">
          {DASHBOARD_QUICK_ACTIONS.map((act) => (
            <button
              key={act.id}
              type="button"
              disabled={chatLoading}
              onClick={() => void sendDashboardAi(act.id, act.prompt)}
              className="px-2.5 py-1 rounded-[6px] text-[10.5px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors disabled:opacity-50"
            >
              {act.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 max-h-[340px]">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[92%] rounded-[9px] px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]'
                }`}
              >
                {renderInlineMarkdown(msg.content)}
              </div>
            </div>
          ))}
          {chatLoading && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] px-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
              Thinking across 3D Lab &amp; Sculta CAD…
            </div>
          )}
          {chatError && (
            <div className="rounded-[7px] bg-red-500/10 border border-red-500/30 px-2.5 py-2 text-[11px] text-red-400">
              {chatError}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendDashboardAi('chat', chatInput);
          }}
          className="p-2.5 border-t border-[var(--border)] bg-[var(--surface)] flex items-center gap-2"
        >
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Ask Dashboard AI about labs, formulas, or 3D models…"
            className="flex-1 rounded-[7px] bg-[var(--card)] border border-[var(--border)] px-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={chatLoading || !chatInput.trim()}
            className="p-2 rounded-[7px] bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
            title="Send to 3D Lab Dashboard AI"
          >
            {chatLoading ? <Sparkles className="w-4 h-4" /> : <Send className="w-4 h-4" />}
          </button>
        </form>
      </div>
    </div>
  );
}
