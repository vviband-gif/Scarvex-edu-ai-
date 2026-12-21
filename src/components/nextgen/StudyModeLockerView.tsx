import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  Plus,
  Shield,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { generateWebsiteLockerExtension } from '../../lib/nextGenClient';

const LOCKER_PREFS_KEY = 'scarvex_website_locker_prefs_v1';

interface LockerPrefs {
  blockedDomains: string[];
  allowedDomains: string[];
  dailyLimitMinutes: number;
  breakMinutes: number;
  studyScheduleLabel: string;
}

const DEFAULT_PREFS: LockerPrefs = {
  blockedDomains: [
    'instagram.com',
    'tiktok.com',
    'x.com',
    'twitter.com',
    'reddit.com',
    'facebook.com',
    'netflix.com',
    'twitch.tv',
  ],
  allowedDomains: [
    'google.com',
    'scholar.google.com',
    'wikipedia.org',
    'khanacademy.org',
    'mit.edu',
    'ncert.nic.in',
  ],
  dailyLimitMinutes: 120,
  breakMinutes: 5,
  studyScheduleLabel: 'Weekdays 18:00 – 21:00',
};

export function StudyModeLockerView() {
  const { studyMode, startStudyMode, toggleStudyModeTask, stopStudyMode } = useStudy();

  // In-App Study Mode Setup
  const [subject, setSubject] = useState('Physics');
  const [goal, setGoal] = useState('Complete chapter derivations and 15 practice problems');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [taskDraft, setTaskDraft] = useState('');
  const [tasks, setTasks] = useState<string[]>([
    'Review key formulas',
    'Solve 10 conceptual questions',
    'Summarize weak points',
  ]);
  const [muteNotifications, setMuteNotifications] = useState(true);
  const [hideDistractingModules, setHideDistractingModules] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());

  // Companion Website Locker Extension Builder
  const [prefs, setPrefs] = useState<LockerPrefs>(() => {
    try {
      const raw = localStorage.getItem(LOCKER_PREFS_KEY);
      return raw ? { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<LockerPrefs>) } : DEFAULT_PREFS;
    } catch {
      return DEFAULT_PREFS;
    }
  });
  const [newBlocked, setNewBlocked] = useState('');
  const [newAllowed, setNewAllowed] = useState('');
  const [pin, setPin] = useState('');
  const [generatingExt, setGeneratingExt] = useState(false);
  const [extFiles, setExtFiles] = useState<Array<{ filename: string; content: string; mimeType: string }>>([]);
  const [extNotice, setExtNotice] = useState<string | null>(null);
  const [extError, setExtError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(LOCKER_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs]);

  useEffect(() => {
    if (!studyMode?.active) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [studyMode?.active]);

  const elapsedSec = studyMode?.active ? Math.max(0, Math.floor((nowMs - studyMode.startedAtMs) / 1000)) : 0;
  const remainingSec = studyMode?.active
    ? Math.max(0, studyMode.plannedMinutes * 60 - elapsedSec)
    : durationMinutes * 60;

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleBuildExtension = async () => {
    setGeneratingExt(true);
    setExtError(null);
    setExtNotice(null);
    try {
      const res = await generateWebsiteLockerExtension({
        blockedDomains: prefs.blockedDomains,
        allowedDomains: prefs.allowedDomains,
        pin: pin.trim() || undefined,
        dailyLimitMinutes: prefs.dailyLimitMinutes,
        breakMinutes: prefs.breakMinutes,
        studyScheduleLabel: prefs.studyScheduleLabel,
      });
      setExtFiles(res.files);
      setExtNotice(
        `Generated ${res.files.length} Manifest V3 extension files. Download all files into one folder and load via chrome://extensions.`,
      );
    } catch (err) {
      setExtError(err instanceof Error ? err.message : 'Failed to build extension package.');
    } finally {
      setGeneratingExt(false);
    }
  };

  const downloadFile = (file: { filename: string; content: string; mimeType: string }) => {
    const blob = new Blob([file.content], { type: file.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#FFFFFF] flex items-center gap-2">
            <Shield className="w-5 h-5" />
            Study Mode &amp; Website Locker
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Run distraction-free in-app Study Mode sessions and generate your personalized Manifest V3 browser extension for external website blocking.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] text-[11px] font-mono text-[#FFFFFF]">
          {studyMode?.active ? 'STUDY MODE ACTIVE' : 'STANDBY'}
        </span>
      </div>

      {/* SECTION 1: IN-APP STUDY MODE */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-base font-bold text-[#FFFFFF] flex items-center gap-2">
            <Lock className="w-4 h-4" />
            In-App Distraction-Free Study Mode
          </h2>
          {studyMode?.active && (
            <span className="font-mono text-lg font-bold text-[#FFFFFF] tabular-nums">
              {formatClock(remainingSec)} remaining
            </span>
          )}
        </div>

        {studyMode?.active ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#181818] border border-[#52525B] p-4 space-y-1">
              <p className="text-xs font-mono uppercase text-[#A1A1AA]">{studyMode.subject}</p>
              <p className="text-sm font-bold text-[#FFFFFF]">{studyMode.goal}</p>
              <p className="text-[11px] text-[#A1A1AA]">
                Elapsed: {formatClock(elapsedSec)} · Notifications {studyMode.muteNotifications ? 'Muted' : 'Active'} ·
                Distracting Modules {studyMode.hideDistractingModules ? 'Hidden' : 'Visible'}
              </p>
            </div>

            {studyMode.tasks.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-mono uppercase text-[#A1A1AA]">Session Goal Checklist</p>
                {studyMode.tasks.map((t) => (
                  <label
                    key={t.id}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#181818] border border-[#292929] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={t.done}
                      onChange={() => toggleStudyModeTask(t.id)}
                    />
                    <span className={`text-xs ${t.done ? 'line-through text-[#71717A]' : 'text-[#FFFFFF]'}`}>
                      {t.title}
                    </span>
                  </label>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void stopStudyMode(true)}
                className="px-4 py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7]"
              >
                <CheckCircle2 className="w-4 h-4" /> Complete &amp; Log Study Session
              </button>
              <button
                type="button"
                onClick={() => void stopStudyMode(false)}
                className="px-4 py-2.5 rounded-xl bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] text-xs text-[#E4E4E7] inline-flex items-center gap-1.5"
              >
                <Unlock className="w-4 h-4" /> Emergency Exit
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="text-xs text-[#A1A1AA]">
                Subject
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="mt-1 w-full rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
                />
              </label>
              <label className="text-xs text-[#A1A1AA] md:col-span-2">
                Session Study Goal
                <input
                  type="text"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  className="mt-1 w-full rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#A1A1AA] inline-flex items-center gap-1 mr-1">
                <Clock className="w-3.5 h-3.5" /> Duration:
              </span>
              {[25, 45, 60, 90, 120].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDurationMinutes(m)}
                  className={`px-3 py-1 rounded-lg text-xs font-mono border ${
                    durationMinutes === m
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                      : 'bg-[#181818] text-[#A1A1AA] border-[#292929]'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>

            {/* Session checklist builder */}
            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={taskDraft}
                  onChange={(e) => setTaskDraft(e.target.value)}
                  placeholder="Add a task for this study session..."
                  className="flex-1 rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!taskDraft.trim()) return;
                    setTasks((prev) => [...prev, taskDraft.trim()]);
                    setTaskDraft('');
                  }}
                  className="px-3 py-2 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tasks.map((t, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#E4E4E7]"
                  >
                    {t}
                    <button
                      type="button"
                      onClick={() => setTasks((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-[#71717A] hover:text-[#FFFFFF]"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-[#E4E4E7]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={muteNotifications}
                  onChange={(e) => setMuteNotifications(e.target.checked)}
                />
                Mute in-app notifications during study
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideDistractingModules}
                  onChange={(e) => setHideDistractingModules(e.target.checked)}
                />
                Hide distracting non-study modules (Games / Social)
              </label>
            </div>

            <button
              type="button"
              onClick={() =>
                startStudyMode({
                  subject,
                  goal,
                  durationMinutes,
                  tasks,
                  muteNotifications,
                  hideDistractingModules,
                })
              }
              className="px-5 py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center gap-2 hover:bg-[#E4E4E7]"
            >
              <Lock className="w-4 h-4" /> Start In-App Study Mode ({durationMinutes}m)
            </button>
          </div>
        )}
      </div>

      {/* SECTION 2: WEBSITE LOCKER COMPANION BROWSER EXTENSION STUDIO */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-4">
        <div className="rounded-xl bg-[#181818] border border-[#52525B] p-3.5 flex items-start gap-2.5 text-xs text-[#E4E4E7]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#FFFFFF]" />
          <div>
            <strong className="text-[#FFFFFF]">Browser Security Transparency:</strong> A standard web page cannot block or control other browser tabs or external websites. To enforce real browser-level website locking during Study Mode, configure your rules below and install the generated <strong>SCARVEX Manifest V3 Companion Extension</strong> in Chrome, Edge, or Brave.
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Blocked Websites List */}
          <div className="rounded-xl bg-[#181818] border border-[#292929] p-4 space-y-3">
            <h3 className="text-xs font-mono uppercase text-[#FFFFFF]">Blocked Distracting Domains ({prefs.blockedDomains.length})</h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newBlocked}
                onChange={(e) => setNewBlocked(e.target.value)}
                placeholder="e.g. youtube.com or twitch.tv"
                className="flex-1 rounded-lg bg-[#000000] border border-[#292929] px-2.5 py-1.5 text-xs text-[#FFFFFF]"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = newBlocked.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
                  if (!clean) return;
                  setPrefs((p) => ({
                    ...p,
                    blockedDomains: Array.from(new Set([...p.blockedDomains, clean])),
                  }));
                  setNewBlocked('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold"
              >
                Block
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {prefs.blockedDomains.map((dom) => (
                <span
                  key={dom}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#111111] border border-[#292929] text-[11px] font-mono text-[#E4E4E7]"
                >
                  {dom}
                  <button
                    type="button"
                    onClick={() =>
                      setPrefs((p) => ({
                        ...p,
                        blockedDomains: p.blockedDomains.filter((d) => d !== dom),
                      }))
                    }
                    className="text-[#71717A] hover:text-[#FFFFFF]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Approved Educational Allowlist */}
          <div className="rounded-xl bg-[#181818] border border-[#292929] p-4 space-y-3">
            <h3 className="text-xs font-mono uppercase text-[#FFFFFF]">Approved Educational Allowlist ({prefs.allowedDomains.length})</h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newAllowed}
                onChange={(e) => setNewAllowed(e.target.value)}
                placeholder="e.g. coursera.org or docs.python.org"
                className="flex-1 rounded-lg bg-[#000000] border border-[#292929] px-2.5 py-1.5 text-xs text-[#FFFFFF]"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = newAllowed.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
                  if (!clean) return;
                  setPrefs((p) => ({
                    ...p,
                    allowedDomains: Array.from(new Set([...p.allowedDomains, clean])),
                  }));
                  setNewAllowed('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold"
              >
                Allow
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {prefs.allowedDomains.map((dom) => (
                <span
                  key={dom}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#111111] border border-[#292929] text-[11px] font-mono text-[#E4E4E7]"
                >
                  {dom}
                  <button
                    type="button"
                    onClick={() =>
                      setPrefs((p) => ({
                        ...p,
                        allowedDomains: p.allowedDomains.filter((d) => d !== dom),
                      }))
                    }
                    className="text-[#71717A] hover:text-[#FFFFFF]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Schedule, Break & Optional PIN Lock */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-xs text-[#A1A1AA]">
            Study Schedule Label
            <input
              type="text"
              value={prefs.studyScheduleLabel}
              onChange={(e) => setPrefs((p) => ({ ...p, studyScheduleLabel: e.target.value }))}
              className="mt-1 w-full rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </label>
          <label className="text-xs text-[#A1A1AA]">
            Scheduled Break Duration (min)
            <input
              type="number"
              min={1}
              max={60}
              value={prefs.breakMinutes}
              onChange={(e) => setPrefs((p) => ({ ...p, breakMinutes: Number(e.target.value) || 5 }))}
              className="mt-1 w-full rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs font-mono text-[#FFFFFF]"
            />
          </label>
          <label className="text-xs text-[#A1A1AA]">
            Optional Unlock PIN (SHA-256 hashed)
            <input
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Leave blank for no PIN"
              className="mt-1 w-full rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </label>
        </div>

        <button
          type="button"
          disabled={generatingExt}
          onClick={() => void handleBuildExtension()}
          className="px-4 py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center gap-2 hover:bg-[#E4E4E7] disabled:opacity-50"
        >
          <ShieldCheck className="w-4 h-4" />
          {generatingExt ? 'Generating Extension Package...' : 'Generate Manifest V3 Website Locker Extension'}
        </button>

        {extError && <p className="text-xs text-[#FFFFFF]">{extError}</p>}
        {extNotice && <p className="text-xs text-[#E4E4E7]">{extNotice}</p>}

        {extFiles.length > 0 && (
          <div className="rounded-xl bg-[#181818] border border-[#292929] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#FFFFFF]">Ready-to-Load Chrome / Edge / Brave Extension Files</p>
              <button
                type="button"
                onClick={() => extFiles.forEach((f) => downloadFile(f))}
                className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> Download All ({extFiles.length} Files)
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {extFiles.map((f) => (
                <button
                  key={f.filename}
                  type="button"
                  onClick={() => downloadFile(f)}
                  className="px-3 py-2 rounded-lg bg-[#111111] border border-[#292929] hover:border-[#FFFFFF] text-xs font-mono text-[#FFFFFF] flex items-center justify-between"
                >
                  <span className="truncate">{f.filename}</span>
                  <Download className="w-3.5 h-3.5 shrink-0" />
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#A1A1AA]">
              Install: Put all 6 files in a folder named <code>scarvex-website-locker</code>, open{' '}
              <code>chrome://extensions</code>, enable Developer Mode, and click <strong>Load unpacked</strong>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default StudyModeLockerView;
