import React, { useCallback, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  SearchCheck,
  XCircle,
} from 'lucide-react';
import { auth } from '../lib/firebase';

interface SeoAuditCheck {
  id: string;
  category: string;
  label: string;
  status: 'PASS' | 'WARNING' | 'ERROR';
  detail: string;
}

interface SeoAuditReport {
  generatedAt: string;
  canonicalOrigin: string;
  score: number;
  summary: {
    pass: number;
    warning: number;
    error: number;
    total: number;
  };
  indexedUrlCount: number;
  checks: SeoAuditCheck[];
}

export function AdminSeoAuditPanel() {
  const [report, setReport] = useState<SeoAuditReport | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runAudit = useCallback(async () => {
    if (!auth.currentUser) return;
    setRunning(true);
    setError(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetch('/api/admin/seo-audit', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `SEO audit failed (${res.status})`);
      }
      const json = (await res.json()) as SeoAuditReport;
      setReport(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run SEO audit.');
    } finally {
      setRunning(false);
    }
  }, []);

  const downloadReport = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scarvex-seo-audit-${report.generatedAt.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
            <SearchCheck className="w-4 h-4 text-[#FFFFFF]" aria-hidden="true" />
            Automated SEO Audit &amp; Search Console Readiness
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Live checks for titles, descriptions, canonical URLs, JSON-LD schema, sitemap.xml, robots.txt, and verification file.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {report && (
            <button
              type="button"
              onClick={downloadReport}
              className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#FFFFFF] text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export JSON
            </button>
          )}
          <button
            type="button"
            disabled={running}
            onClick={() => void runAudit()}
            className="min-h-[36px] px-3.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold hover:bg-[#E4E4E7] disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors"
          >
            {running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {report ? 'Re-run Audit' : 'Run SEO Audit'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[#52525B] text-xs text-[#FFFFFF]">
          {error}
        </div>
      )}

      {report && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Score</p>
              <p className="font-display text-2xl font-bold text-[#FFFFFF] tabular-nums">
                {report.score}%
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Pass</p>
              <p className="font-display text-2xl font-bold text-[#FFFFFF] tabular-nums">
                {report.summary.pass}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Warnings</p>
              <p className="font-display text-2xl font-bold text-[#A1A1AA] tabular-nums">
                {report.summary.warning}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Errors</p>
              <p className="font-display text-2xl font-bold text-[#FFFFFF] tabular-nums">
                {report.summary.error}
              </p>
            </div>
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto">
            {report.checks.map((check) => (
              <div
                key={check.id}
                className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-start gap-2.5"
              >
                {check.status === 'PASS' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#FFFFFF] shrink-0 mt-0.5" aria-hidden="true" />
                ) : check.status === 'WARNING' ? (
                  <AlertTriangle className="w-4 h-4 text-[#A1A1AA] shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <XCircle className="w-4 h-4 text-[#FFFFFF] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#FFFFFF]">{check.label}</p>
                    <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[#E4E4E7]">
                      {check.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A1A1AA] leading-relaxed">{check.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search Console Quick Links & Setup Checklist */}
      <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-3 text-[11px] text-[#A1A1AA]">
        <a
          href="/sitemap.xml"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 hover:text-[#FFFFFF] transition-colors"
        >
          /sitemap.xml <ExternalLink className="w-3 h-3" aria-hidden="true" />
        </a>
        <a
          href="/robots.txt"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 hover:text-[#FFFFFF] transition-colors"
        >
          /robots.txt <ExternalLink className="w-3 h-3" aria-hidden="true" />
        </a>
        <a
          href="/llms.txt"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 hover:text-[#FFFFFF] transition-colors"
        >
          /llms.txt <ExternalLink className="w-3 h-3" aria-hidden="true" />
        </a>
        <a
          href="/google622f7ba27dcfa963.html"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 hover:text-[#FFFFFF] transition-colors"
        >
          /google622f7ba27dcfa963.html <ExternalLink className="w-3 h-3" aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
