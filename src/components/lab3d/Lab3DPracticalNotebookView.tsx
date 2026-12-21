import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  FileCode2,
  FileText,
  Loader2,
  NotebookPen,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { LAB_SUBJECT_MAP } from '../../lib/lab3dCatalog';
import {
  deleteLabReport,
  draftLabReportApi,
  makeLabId,
  saveLabReport,
} from '../../lib/lab3dStore';
import { sanitizeImageDataUrl } from '../../lib/safeUrl';
import type {
  LabExperimentDefinition,
  LabPracticalReport,
  LabTelemetryMetric,
} from '../../types/lab3d';

interface Lab3DPracticalNotebookViewProps {
  uid: string | null;
  reports: LabPracticalReport[];
  activeExperiment: LabExperimentDefinition;
  activeParams: Record<string, number>;
  activeMetrics: LabTelemetryMetric[];
  latestScreenshot?: string | null;
  onReportsChange: (next: LabPracticalReport[]) => void;
  onCaptureNewScreenshot: () => string | null;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildReportMarkdown(r: LabPracticalReport): string {
  const varsPretty = (() => {
    try {
      const obj = JSON.parse(r.variablesJson || '{}') as Record<string, unknown>;
      return Object.entries(obj)
        .map(([k, v]) => `- **${k}**: ${String(v)}`)
        .join('\n');
    } catch {
      return r.variablesJson || '';
    }
  })();

  const proc = (r.procedure || []).map((s, i) => `${i + 1}. ${s}`).join('\n');
  const obs = (r.observations || []).map((o) => `- ${o}`).join('\n');
  const viva = (r.vivaNotes || [])
    .map((v, i) => `**Q${i + 1}: ${v.question}**\nA: ${v.answer}`)
    .join('\n\n');

  return `# ${r.experimentName}

**Platform:** SCARVEX 3D LAB — Practical Laboratory Notebook  
**Subject:** ${LAB_SUBJECT_MAP[r.subject]?.name || r.subject}  
**Date:** ${r.dateIso}

## 1. Objective / Aim
${r.objective}

## 2. Scientific Theory & Governing Formula
${r.theory}

> **Formula:** \`${r.formula}\`

## 3. Experimental Variables & Apparatus Settings
${varsPretty}

## 4. Procedure
${proc}

## 5. Observations & Live Measurements
${obs}

## 6. Calculations & Data Analysis
${r.calculations}

## 7. Result
${r.result}

## 8. Conclusion
${r.conclusion}

## 9. Viva Voce Q&A
${viva}
`;
}

function buildReportHtml(r: LabPracticalReport): string {
  const varsRows = (() => {
    try {
      const obj = JSON.parse(r.variablesJson || '{}') as Record<string, unknown>;
      return Object.entries(obj)
        .map(
          ([k, v]) =>
            `<tr><td style="padding:6px 10px;border:1px solid #D0D0D0;font-weight:600">${escapeHtml(k)}</td><td style="padding:6px 10px;border:1px solid #D0D0D0;font-family:monospace">${escapeHtml(String(v))}</td></tr>`,
        )
        .join('');
    } catch {
      return '';
    }
  })();

  const isSafeRasterDataUrl =
    typeof r.screenshotDataUrl === 'string' &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(r.screenshotDataUrl.trim());
  const safeImg = isSafeRasterDataUrl
    ? `<div style="margin:14px 0;text-align:center"><img src="${escapeHtml(r.screenshotDataUrl!.trim())}" alt="3D Lab Snapshot" style="max-width:100%;max-height:320px;border-radius:10px;border:1px solid #D0D0D0" /><p style="font-size:11px;color:#808080;margin-top:4px">Figure 1: Captured 3D Simulation State</p></div>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(r.experimentName)} — SCARVEX 3D LAB Practical Report</title>
<style>
  body { font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #141414; max-width: 820px; margin: 28px auto; padding: 0 24px 48px; line-height: 1.55; }
  .header { border-bottom: 3px solid #808080; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
  .brand { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #808080; font-weight: 700; }
  h1 { margin: 4px 0 0; font-size: 22px; color: #141414; }
  .meta { font-size: 12px; color: #303030; text-align: right; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: #808080; border-bottom: 1px solid #D0D0D0; padding-bottom: 4px; margin-top: 20px; }
  .formula { background: #FFFFFF; border-left: 4px solid #808080; padding: 10px 14px; font-family: monospace; font-size: 13px; border-radius: 6px; margin: 10px 0; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 13px; }
  ol, ul { padding-left: 20px; }
  li { margin: 4px 0; }
  pre { background: #FFFFFF; border: 1px solid #D0D0D0; border-radius: 6px; padding: 10px 12px; white-space: pre-wrap; font-family: monospace; font-size: 12px; }
  .viva { background: #FFFFFF; border: 1px solid #D0D0D0; border-radius: 8px; padding: 10px 12px; margin-bottom: 8px; }
  @media print { body { margin: 0; padding: 12px; } }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">SCARVEX EDU AI · 3D PRACTICAL LABORATORY NOTEBOOK</div>
      <h1>${escapeHtml(r.experimentName)}</h1>
    </div>
    <div class="meta">
      <div><strong>Subject:</strong> ${escapeHtml(LAB_SUBJECT_MAP[r.subject]?.name || r.subject)}</div>
      <div><strong>Date:</strong> ${escapeHtml(r.dateIso)}</div>
    </div>
  </div>
  ${safeImg}
  <h2>1. Objective / Aim</h2>
  <p>${escapeHtml(r.objective)}</p>
  <h2>2. Scientific Theory & Formula</h2>
  <p>${escapeHtml(r.theory)}</p>
  <div class="formula">${escapeHtml(r.formula)}</div>
  <h2>3. Variables & Apparatus Parameters</h2>
  <table><tbody>${varsRows}</tbody></table>
  <h2>4. Procedure</h2>
  <ol>${(r.procedure || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
  <h2>5. Observations & Measurements</h2>
  <ul>${(r.observations || []).map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul>
  <h2>6. Calculations</h2>
  <pre>${escapeHtml(r.calculations)}</pre>
  <h2>7. Result</h2>
  <p><strong>${escapeHtml(r.result)}</strong></p>
  <h2>8. Conclusion</h2>
  <p>${escapeHtml(r.conclusion)}</p>
  <h2>9. Viva Voce Review</h2>
  ${(r.vivaNotes || [])
    .map(
      (v, i) =>
        `<div class="viva"><strong>Q${i + 1}: ${escapeHtml(v.question)}</strong><div style="margin-top:4px;color:#303030">A: ${escapeHtml(v.answer)}</div></div>`,
    )
    .join('')}
</body>
</html>`;
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function printHtmlToPdf(html: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1500);
  }, 250);
}

export function Lab3DPracticalNotebookView({
  uid,
  reports,
  activeExperiment,
  activeParams,
  activeMetrics,
  latestScreenshot,
  onReportsChange,
  onCaptureNewScreenshot,
}: Lab3DPracticalNotebookViewProps) {
  const createDraftFromActive = (): LabPracticalReport => {
    const now = Date.now();
    const obs = activeMetrics.map((m) => `${m.label}: ${m.value}${m.unit ? ` ${m.unit}` : ''}`);
    return {
      id: makeLabId('labrep'),
      ownerId: uid || 'guest',
      experimentId: activeExperiment.id,
      experimentName: activeExperiment.title,
      subject: activeExperiment.subject,
      dateIso: new Date().toISOString().slice(0, 10),
      objective: activeExperiment.objective,
      theory: activeExperiment.theory,
      formula: activeExperiment.formula,
      variablesJson: JSON.stringify(activeParams, null, 2),
      procedure: [...activeExperiment.procedure],
      observations: obs.length > 0 ? obs : [...activeExperiment.expectedObservations],
      calculations: `Using ${activeExperiment.formula} with current parameters:\n${Object.entries(activeParams)
        .map(([k, v]) => `  ${k} = ${v}`)
        .join('\n')}`,
      result: obs.slice(0, 3).join(' · ') || 'Simulation verified against governing equation.',
      conclusion: `Experimental 3D measurements closely match the theoretical prediction for ${activeExperiment.title}.`,
      vivaNotes: activeExperiment.vivaQuestions.map((v) => ({ ...v })),
      screenshotDataUrl: latestScreenshot || undefined,
      createdAtMs: now,
      updatedAtMs: now,
    };
  };

  const [draft, setDraft] = useState<LabPracticalReport>(() =>
    reports.length > 0 ? reports[0] : createDraftFromActive(),
  );
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [aiDrafting, setAiDrafting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const subjectMeta = useMemo(() => LAB_SUBJECT_MAP[draft.subject], [draft.subject]);

  const handleNewFromActive = () => {
    setDraft(createDraftFromActive());
    setStatusError(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusError(null);
    try {
      const saved = await saveLabReport(uid, draft);
      setDraft(saved);
      const next = [saved, ...reports.filter((r) => r.id !== saved.id)];
      onReportsChange(next);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2200);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not save report.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteLabReport(uid, id);
      const next = reports.filter((r) => r.id !== id);
      onReportsChange(next);
      if (draft.id === id) {
        setDraft(next.length > 0 ? next[0] : createDraftFromActive());
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not delete report.');
    }
  };

  const handleAiAutoDraft = async () => {
    setAiDrafting(true);
    setStatusError(null);
    try {
      const res = await draftLabReportApi({
        experimentName: draft.experimentName,
        subject: draft.subject,
        objective: draft.objective,
        formula: draft.formula,
        params: activeParams,
        telemetry: activeMetrics,
        studentNotes: draft.result,
      });
      setDraft((prev) => ({
        ...prev,
        theory: res.theory || prev.theory,
        procedure: Array.isArray(res.procedure) && res.procedure.length > 0 ? res.procedure : prev.procedure,
        observations:
          Array.isArray(res.observations) && res.observations.length > 0
            ? res.observations
            : prev.observations,
        calculations: res.calculations || prev.calculations,
        result: res.result || prev.result,
        conclusion: res.conclusion || prev.conclusion,
        vivaNotes:
          Array.isArray(res.vivaNotes) && res.vivaNotes.length > 0 ? res.vivaNotes : prev.vivaNotes,
      }));
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'AI drafting failed.');
    } finally {
      setAiDrafting(false);
    }
  };

  const handleAttachSnapshot = () => {
    const snap = onCaptureNewScreenshot() || latestScreenshot || null;
    if (snap) {
      setDraft((prev) => ({ ...prev, screenshotDataUrl: snap }));
    } else {
      setStatusError('Open the Active 3D Lab viewport first to capture a live 3D screenshot.');
    }
  };

  const safeFileSlug = draft.experimentName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'lab-report';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Saved Reports Sidebar */}
      <div className="lg:col-span-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3 h-fit">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <NotebookPen className="w-4 h-4 text-[#D0D0D0]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Practical Notebook ({reports.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={handleNewFromActive}
            className="px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-medium inline-flex items-center gap-1 hover:bg-[#E4E4E7]"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Auto-synced with your SCARVEX account. Create lab records directly from any 3D simulation.
        </p>

        <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
          {reports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-4 text-center text-xs text-[var(--text-muted)]">
              No saved practical reports yet. Edit the draft on the right and click{' '}
              <strong className="text-[var(--text-primary)]">Save Report</strong>.
            </div>
          ) : (
            reports.map((rep) => {
              const selected = rep.id === draft.id;
              const subj = LAB_SUBJECT_MAP[rep.subject];
              return (
                <div
                  key={rep.id}
                  onClick={() => setDraft(rep)}
                  className={`cursor-pointer rounded-xl border p-3 transition-colors ${
                    selected
                      ? 'border-[#FFFFFF] bg-[#181818]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--text-muted)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {rep.experimentName}
                      </p>
                      <p className="text-[10px] font-mono text-[var(--text-muted)] mt-0.5">
                        {subj?.shortName || rep.subject} · {rep.dateIso}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDelete(rep.id);
                      }}
                      className="p-1 text-[var(--text-muted)] hover:text-[#FFFFFF]"
                      title="Delete report"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Report Editor & Export Workbench */}
      <div className="lg:col-span-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 sm:p-5 space-y-4">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
          <div>
            <span className="text-[10px] uppercase tracking-wider font-mono text-[#FFFFFF]">
              {subjectMeta?.name || draft.subject}
            </span>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Lab Practical Record Sheet
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={aiDrafting}
              onClick={() => void handleAiAutoDraft()}
              className="px-2.5 py-1.5 rounded-lg bg-[#181818] border border-[#292929] text-[#FFFFFF] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#222222] disabled:opacity-50"
            >
              {aiDrafting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              AI Auto-Draft
            </button>

            <button
              type="button"
              onClick={handleAttachSnapshot}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
            >
              <Camera className="w-3.5 h-3.5" />
              Attach 3D Shot
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {savedToast ? (
                <Check className="w-3.5 h-3.5" />
              ) : saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {savedToast ? 'Saved!' : 'Save Report'}
            </button>
          </div>
        </div>

        {/* Export Row */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[var(--text-muted)] mr-1">Export Report:</span>
          <button
            type="button"
            onClick={() => printHtmlToPdf(buildReportHtml(draft))}
            className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] hover:border-[#FFFFFF] inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5 text-[#D0D0D0]" />
            Styled PDF / Print
          </button>
          <button
            type="button"
            onClick={() =>
              downloadBlob(buildReportMarkdown(draft), `${safeFileSlug}.md`, 'text/markdown;charset=utf-8')
            }
            className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] hover:border-[#FFFFFF] inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-[#D0D0D0]" />
            Markdown (.md)
          </button>
          <button
            type="button"
            onClick={() =>
              downloadBlob(buildReportHtml(draft), `${safeFileSlug}.html`, 'text/html;charset=utf-8')
            }
            className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] hover:border-[#FFFFFF] inline-flex items-center gap-1.5"
          >
            <FileCode2 className="w-3.5 h-3.5 text-[#D0D0D0]" />
            HTML (.html)
          </button>
          {sanitizeImageDataUrl(draft.screenshotDataUrl) && (
            <a
              href={sanitizeImageDataUrl(draft.screenshotDataUrl)}
              download={`${safeFileSlug}-3d.png`}
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] hover:border-[#FFFFFF] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
              3D Snapshot PNG
            </a>
          )}
        </div>

        {statusError && (
          <div className="rounded-lg bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]">
            {statusError}
          </div>
        )}

        {/* Attached 3D Snapshot */}
        {sanitizeImageDataUrl(draft.screenshotDataUrl) && (
          <div className="rounded-xl overflow-hidden border border-[var(--border-hairline)] bg-[#111111]">
            <img
              src={sanitizeImageDataUrl(draft.screenshotDataUrl)}
              alt="3D Experiment Screenshot"
              className="w-full max-h-56 object-contain"
            />
          </div>
        )}

        {/* Core Metadata Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              Experiment Name
            </label>
            <input
              type="text"
              value={draft.experimentName}
              onChange={(e) => setDraft({ ...draft, experimentName: e.target.value })}
              className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              Date
            </label>
            <input
              type="date"
              value={draft.dateIso}
              onChange={(e) => setDraft({ ...draft, dateIso: e.target.value })}
              className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              Objective / Aim
            </label>
            <textarea
              rows={2}
              value={draft.objective}
              onChange={(e) => setDraft({ ...draft, objective: e.target.value })}
              className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              Governing Formula
            </label>
            <input
              type="text"
              value={draft.formula}
              onChange={(e) => setDraft({ ...draft, formula: e.target.value })}
              className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-3 py-2 font-mono text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
            Scientific Theory
          </label>
          <textarea
            rows={3}
            value={draft.theory}
            onChange={(e) => setDraft({ ...draft, theory: e.target.value })}
            className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              Procedure (one step per line)
            </label>
            <textarea
              rows={4}
              value={(draft.procedure || []).join('\n')}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  procedure: e.target.value.split('\n').filter((l) => l.trim().length > 0),
                })
              }
              className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              Observations & Measurements (one per line)
            </label>
            <textarea
              rows={4}
              value={(draft.observations || []).join('\n')}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  observations: e.target.value.split('\n').filter((l) => l.trim().length > 0),
                })
              }
              className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
            Calculations & Verification
          </label>
          <textarea
            rows={3}
            value={draft.calculations}
            onChange={(e) => setDraft({ ...draft, calculations: e.target.value })}
            className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              Result
            </label>
            <textarea
              rows={2}
              value={draft.result}
              onChange={(e) => setDraft({ ...draft, result: e.target.value })}
              className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              Conclusion
            </label>
            <textarea
              rows={2}
              value={draft.conclusion}
              onChange={(e) => setDraft({ ...draft, conclusion: e.target.value })}
              className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
