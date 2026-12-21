import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Flame,
  Target,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { readVerifiedProgressEvents } from '../../lib/progressTracker';
import type { ProgressEventCategory } from '../../types/study';

const CATEGORY_LABELS: Record<ProgressEventCategory, string> = {
  quiz: 'Quizzes',
  flashcards: 'Flashcards',
  pdf: 'PDF Analysis',
  ai_tutor: 'AI Tutor',
  lab3d: '3D Lab',
  vr_lab: 'VR Lab',
  paper_correction: 'Paper Correction',
  podcast: 'AI Podcasts',
  story_video: 'Story & Video',
  study_mode: 'Study Mode',
  focus: 'Focus Timer',
  assignment: 'Assignments',
};

export function UnifiedProgressView() {
  const { activeUid, profile, quizzes, decks, homeworkTasks, streakHistory } = useStudy();
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');

  const events = useMemo(() => readVerifiedProgressEvents(activeUid), [activeUid]);

  const cutoffMs = useMemo(() => {
    const now = Date.now();
    if (period === 'daily') return now - 86_400_000;
    if (period === 'weekly') return now - 7 * 86_400_000;
    return now - 30 * 86_400_000;
  }, [period]);

  const periodEvents = useMemo(
    () => events.filter((e) => e.timestampMs >= cutoffMs),
    [events, cutoffMs],
  );

  const summary = useMemo(() => {
    const totalSeconds = periodEvents.reduce((s, e) => s + (e.durationSeconds || 0), 0);
    const completedCount = periodEvents.filter((e) => e.completed).length;

    const accuracySamples: number[] = [];
    periodEvents.forEach((e) => {
      if (typeof e.accuracy === 'number') accuracySamples.push(e.accuracy);
    });
    quizzes.forEach((q) => {
      if (q.completed && typeof q.score === 'number') accuracySamples.push(q.score);
    });
    const avgAccuracy =
      accuracySamples.length > 0
        ? Math.round(accuracySamples.reduce((a, b) => a + b, 0) / accuracySamples.length)
        : null;

    const pendingAssignments = homeworkTasks.filter((t) => !t.done).length;
    const completedAssignments = homeworkTasks.filter((t) => t.done).length;

    return {
      totalMinutes: Math.round(totalSeconds / 60),
      completedCount,
      avgAccuracy,
      pendingAssignments,
      completedAssignments,
      totalQuizzesDone: quizzes.filter((q) => q.completed).length,
      totalDecks: decks.length,
    };
  }, [periodEvents, quizzes, homeworkTasks, decks.length]);

  const subjectBreakdown = useMemo(() => {
    const map = new Map<string, { count: number; minutes: number; accSum: number; accCount: number }>();
    periodEvents.forEach((e) => {
      const subj = e.subject || 'General';
      const cur = map.get(subj) || { count: 0, minutes: 0, accSum: 0, accCount: 0 };
      cur.count += 1;
      cur.minutes += Math.round((e.durationSeconds || 0) / 60);
      if (typeof e.accuracy === 'number') {
        cur.accSum += e.accuracy;
        cur.accCount += 1;
      }
      map.set(subj, cur);
    });
    quizzes
      .filter((q) => q.completed)
      .forEach((q) => {
        const subj = q.title || 'Quizzes';
        const cur = map.get(subj) || { count: 0, minutes: 0, accSum: 0, accCount: 0 };
        cur.count += 1;
        cur.accSum += q.score;
        cur.accCount += 1;
        map.set(subj, cur);
      });
    return Array.from(map.entries())
      .map(([subject, stats]) => ({
        subject,
        count: stats.count,
        minutes: stats.minutes,
        avgAccuracy: stats.accCount > 0 ? Math.round(stats.accSum / stats.accCount) : null,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [periodEvents, quizzes]);

  // Last 7 days real activity trend for monochrome SVG bar chart
  const dailyTrend = useMemo(() => {
    const days: Array<{ key: string; label: string; count: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { weekday: 'short' });
      const evCount = events.filter((e) => new Date(e.timestampMs).toISOString().slice(0, 10) === key).length;
      const streakCount = streakHistory[key]?.activitiesCount || 0;
      days.push({ key, label, count: Math.max(evCount, streakCount) });
    }
    return days;
  }, [events, streakHistory]);

  const maxTrend = Math.max(1, ...dailyTrend.map((d) => d.count));

  const handleDownloadReport = (format: 'json' | 'csv' | 'html') => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      const payload = {
        student: profile?.displayName || 'Student',
        period,
        generatedAt: new Date().toISOString(),
        summary,
        subjectBreakdown,
        verifiedEvents: periodEvents,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scarvex_progress_${period}_${dateStamp}.json`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    if (format === 'csv') {
      const header = 'Timestamp,Category,Subject,Title,DurationSec,Accuracy,Completed\n';
      const rows = periodEvents
        .map(
          (e) =>
            `"${new Date(e.timestampMs).toISOString()}","${e.category}","${(e.subject || '').replace(/"/g, '""')}","${e.title.replace(/"/g, '""')}",${e.durationSeconds || 0},${e.accuracy ?? ''},${e.completed}`,
        )
        .join('\n');
      const blob = new Blob([header + rows], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scarvex_progress_${period}_${dateStamp}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    // Printable Monochrome HTML Progress Report (can be printed directly to PDF)
    const escHtml = (value: unknown) =>
      String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>SCARVEX Progress Report</title>
<style>body{font-family:system-ui,sans-serif;background:#fff;color:#000;padding:32px;max-width:800px;margin:0 auto}
h1,h2{border-bottom:1px solid #000;padding-bottom:6px}table{width:100%;border-collapse:collapse;margin-top:12px}
th,td{border:1px solid #333;padding:8px;text-align:left;font-size:13px}</style></head>
<body>
<h1>SCARVEX EDU AI — Verified Student Progress Report</h1>
<p><strong>Student:</strong> ${escHtml(profile?.displayName || 'Student')} &nbsp;|&nbsp; <strong>Period:</strong> ${escHtml(period.toUpperCase())} &nbsp;|&nbsp; <strong>Date:</strong> ${escHtml(dateStamp)}</p>
<p><strong>Verified Actions Completed:</strong> ${summary.completedCount} &nbsp;|&nbsp; <strong>Recorded Study Time:</strong> ${summary.totalMinutes} min &nbsp;|&nbsp; <strong>Average Accuracy:</strong> ${summary.avgAccuracy !== null ? `${summary.avgAccuracy}%` : 'No graded items yet'} &nbsp;|&nbsp; <strong>Streak:</strong> ${profile?.streakDays || 0} days</p>
<h2>Verified Activity Ledger</h2>
<table><thead><tr><th>Date</th><th>Module</th><th>Title</th><th>Accuracy</th></tr></thead><tbody>
${periodEvents
  .slice(0, 60)
  .map(
    (e) =>
      `<tr><td>${escHtml(new Date(e.timestampMs).toLocaleDateString())}</td><td>${escHtml(CATEGORY_LABELS[e.category])}</td><td>${escHtml(e.title)}</td><td>${typeof e.accuracy === 'number' ? `${e.accuracy}%` : '—'}</td></tr>`,
  )
  .join('')}
</tbody></table>
<p style="margin-top:24px;font-size:11px;color:#555;">Generated strictly from verified completed actions inside SCARVEX EDU AI. Opening pages without completion is never counted.</p>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scarvex_progress_report_${dateStamp}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 pb-10">
      {/* Header */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#FFFFFF] flex items-center gap-2">
            <BarChart3 className="w-5 h-5" />
            Unified Student Progress Engine
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Real, verified metrics across quizzes, flashcards, PDFs, 3D/VR labs, Paper Correction, Podcasts, Story/Video, and Study Mode. Opening a page is never counted as completion.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-[#181818] border border-[#292929] p-1">
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize ${
                  period === p ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => handleDownloadReport('html')}
            className="px-3 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7]"
          >
            <Download className="w-3.5 h-3.5" /> Printable Report
          </button>
          <button
            type="button"
            onClick={() => handleDownloadReport('csv')}
            className="px-3 py-2 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] hover:border-[#FFFFFF]"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() => handleDownloadReport('json')}
            className="px-3 py-2 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] hover:border-[#FFFFFF]"
          >
            JSON
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Verified Completions',
            value: String(summary.completedCount),
            sub: `${summary.totalQuizzesDone} quizzes · ${summary.completedAssignments} tasks`,
            icon: CheckCircle2,
          },
          {
            label: 'Verified Accuracy',
            value: summary.avgAccuracy !== null ? `${summary.avgAccuracy}%` : '—',
            sub: summary.avgAccuracy !== null ? 'From real graded items' : 'Complete a quiz or lab viva',
            icon: Target,
          },
          {
            label: 'Logged Study Time',
            value: `${summary.totalMinutes} min`,
            sub: `In selected ${period} window`,
            icon: Clock,
          },
          {
            label: 'Active Streak & XP',
            value: `${profile?.streakDays || 0}d · ${profile?.xp || 0} XP`,
            sub: `Pending tasks: ${summary.pendingAssignments}`,
            icon: Flame,
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="rounded-2xl bg-[#111111] border border-[#292929] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-[#A1A1AA]">
                <span className="text-[11px] font-mono uppercase">{kpi.label}</span>
                <Icon className="w-4 h-4 text-[#FFFFFF]" />
              </div>
              <p className="text-2xl font-bold font-mono text-[#FFFFFF]">{kpi.value}</p>
              <p className="text-[11px] text-[#71717A]">{kpi.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Monochrome 7-Day Activity Chart + Subject Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#FFFFFF] flex items-center gap-2">
              <Activity className="w-4 h-4" />
              7-Day Verified Activity Trend
            </h2>
            <span className="text-[11px] font-mono text-[#A1A1AA]">Real logged events/day</span>
          </div>
          <svg viewBox="0 0 420 150" className="w-full h-40">
            {dailyTrend.map((d, i) => {
              const barH = Math.round((d.count / maxTrend) * 96);
              const x = 18 + i * 58;
              const y = 114 - barH;
              return (
                <g key={d.key}>
                  <rect x={x} y={18} width={34} height={96} rx={6} fill="#181818" stroke="#292929" />
                  {barH > 0 && <rect x={x} y={y} width={34} height={barH} rx={6} fill="#FFFFFF" />}
                  <text x={x + 17} y={136} textAnchor="middle" fill="#A1A1AA" fontSize="11" fontFamily="monospace">
                    {d.label}
                  </text>
                  <text x={x + 17} y={Math.max(14, y - 5)} textAnchor="middle" fill="#FFFFFF" fontSize="10" fontFamily="monospace">
                    {d.count}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="lg:col-span-6 rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#FFFFFF] flex items-center gap-2">
            <Award className="w-4 h-4" />
            Subject-Wise Performance
          </h2>
          {subjectBreakdown.length === 0 ? (
            <p className="text-xs text-[#A1A1AA] py-8 text-center">
              No completed subject records yet in this window. Finish a quiz, 3D/VR lab, or Study Mode session to see real analytics.
            </p>
          ) : (
            <div className="space-y-2.5">
              {subjectBreakdown.map((item) => (
                <div key={item.subject} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#FFFFFF] font-medium truncate">{item.subject}</span>
                    <span className="font-mono text-[#A1A1AA]">
                      {item.count} completed{item.avgAccuracy !== null ? ` · ${item.avgAccuracy}% acc` : ''}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#181818] overflow-hidden border border-[#292929]">
                    <div
                      className="h-full bg-[#FFFFFF]"
                      style={{ width: `${item.avgAccuracy !== null ? item.avgAccuracy : Math.min(100, item.count * 20)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Verified Activity History Ledger */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#FFFFFF] flex items-center gap-2">
            <FileText className="w-4 h-4" />
            Verified Student Activity History ({periodEvents.length})
          </h2>
          <span className="text-[11px] font-mono text-[#71717A]">Most recent first</span>
        </div>

        {periodEvents.length === 0 ? (
          <div className="rounded-xl bg-[#181818] border border-[#292929] p-6 text-center text-xs text-[#A1A1AA]">
            Your verified progress ledger is empty for this timeframe. Complete any real activity (quiz, 3D/VR lab viva, PDF deep analysis, Study Mode session, podcast, or paper review) and it will appear here immediately.
          </div>
        ) : (
          <div className="divide-y divide-[#292929]">
            {periodEvents.slice(0, 30).map((ev) => (
              <div key={ev.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="px-2 py-0.5 rounded bg-[#181818] border border-[#292929] font-mono text-[10px] text-[#E4E4E7] mr-2">
                    {CATEGORY_LABELS[ev.category]}
                  </span>
                  <span className="text-[#FFFFFF] font-medium">{ev.title}</span>
                </div>
                <div className="flex items-center gap-3 font-mono text-[11px] text-[#A1A1AA] shrink-0">
                  {typeof ev.accuracy === 'number' && <span>{ev.accuracy}%</span>}
                  {ev.durationSeconds ? <span>{Math.max(1, Math.round(ev.durationSeconds / 60))}m</span> : null}
                  <span>{new Date(ev.timestampMs).toLocaleDateString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default UnifiedProgressView;
