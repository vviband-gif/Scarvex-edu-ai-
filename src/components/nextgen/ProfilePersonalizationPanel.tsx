import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  HelpCircle,
  Loader2,
  MessageSquareWarning,
  Plus,
  Save,
  Shield,
  Tag,
  UserCheck,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { submitProblemReport } from '../../lib/nextGenClient';

const HELP_ITEMS = [
  {
    q: 'How does Scanned PDF Vision OCR work?',
    a: 'Open PDF Lab, select any PDF, and click "Deep OCR Analysis". Pages without selectable text are rendered to images and processed with Gemini Vision OCR. Any blurry or blank pages are flagged honestly rather than guessed.',
  },
  {
    q: 'Why does Website Locker require a companion browser extension?',
    a: 'Web browsers sandbox websites so one tab cannot block or control another tab. SCARVEX generates a personalized Manifest V3 Chrome/Edge/Brave extension with your blocklist, educational allowlist, and optional PIN lock.',
  },
  {
    q: 'Do I need a VR headset to use the AI VR Experience Lab?',
    a: 'No. If a WebXR VR headset is connected, you can enter immersive VR mode. Otherwise, all 10 environments run smoothly in interactive 3D with mouse, touch, keyboard, and optional camera hand-gesture controls.',
  },
  {
    q: 'Can teachers override AI Paper Correction marks?',
    a: 'Yes. Every evaluation report includes a "Teacher Manual Override" toggle so educators can edit marks per question, add review notes, automatically recalculate totals and grades, and approve final marks.',
  },
];

export function ProfilePersonalizationPanel() {
  const { profile, updateExtendedProfile } = useStudy();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [academicLevel, setAcademicLevel] = useState(profile?.academicLevel || '');
  const [institutionName, setInstitutionName] = useState(profile?.institutionName || '');
  const [subjects, setSubjects] = useState<string[]>(profile?.subjects || []);
  const [subjectDraft, setSubjectDraft] = useState('');
  const [leaderboardOptIn, setLeaderboardOptIn] = useState(profile?.privacyLeaderboardOptIn === true);
  const [highContrast, setHighContrast] = useState(Boolean(profile?.highContrastMode));
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  // Help & Report a Problem
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [issueCategory, setIssueCategory] = useState('Bug / Technical Issue');
  const [issueModule, setIssueModule] = useState('General Platform');
  const [issueDesc, setIssueDesc] = useState('');
  const [issueConsent, setIssueConsent] = useState(false);
  const [submittingIssue, setSubmittingIssue] = useState(false);
  const [issueReceipt, setIssueReceipt] = useState<string | null>(null);
  const [issueError, setIssueError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || '');
    setUsername(profile.username || '');
    setBio(profile.bio || '');
    setAcademicLevel(profile.academicLevel || '');
    setInstitutionName(profile.institutionName || '');
    setSubjects(profile.subjects || []);
    setLeaderboardOptIn(profile.privacyLeaderboardOptIn === true);
    setHighContrast(Boolean(profile.highContrastMode));
  }, [profile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    try {
      await updateExtendedProfile({
        displayName,
        username,
        bio,
        academicLevel,
        institutionName,
        subjects,
        privacyLeaderboardOptIn: leaderboardOptIn,
        highContrastMode: highContrast,
      });
      setSaveMsg('Profile personalization saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleReportIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setIssueError(null);
    setIssueReceipt(null);
    if (issueDesc.trim().length < 8) {
      setIssueError('Please describe the problem in at least 8 characters.');
      return;
    }
    if (!issueConsent) {
      setIssueError('Please agree to the Privacy Policy and Terms & Conditions before submitting.');
      return;
    }
    setSubmittingIssue(true);
    try {
      const res = await submitProblemReport({
        category: issueCategory,
        moduleName: issueModule,
        description: issueDesc.trim(),
      });
      setIssueReceipt(`${res.message} (Ticket ${res.ticketId})`);
      setIssueDesc('');
      setIssueConsent(false);
    } catch (err) {
      setIssueError(err instanceof Error ? err.message : 'Unable to submit report right now.');
    } finally {
      setSubmittingIssue(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Personalization Form */}
      <form
        onSubmit={handleSaveProfile}
        className="p-5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-4"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-sm font-bold text-[#FFFFFF] flex items-center gap-2">
            <UserCheck className="w-4 h-4" />
            Student Identity, Privacy &amp; Accessibility
          </h3>
          {saveMsg && (
            <span className="text-xs text-[#E4E4E7] inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> {saveMsg}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs text-[#A1A1AA]">
            Full Name
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={100}
              className="mt-1 w-full rounded-xl bg-[#111111] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </label>
          <label className="text-xs text-[#A1A1AA]">
            Username (@handle)
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. arya_physics"
              maxLength={40}
              className="mt-1 w-full rounded-xl bg-[#111111] border border-[#292929] px-3 py-2 text-xs font-mono text-[#FFFFFF]"
            />
          </label>
          <label className="text-xs text-[#A1A1AA]">
            Academic Level / Grade
            <input
              type="text"
              value={academicLevel}
              onChange={(e) => setAcademicLevel(e.target.value)}
              placeholder="e.g. Grade 12 / B.Tech Year 2 / NEET Prep"
              maxLength={60}
              className="mt-1 w-full rounded-xl bg-[#111111] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </label>
          <label className="text-xs text-[#A1A1AA]">
            School / College / Institution
            <input
              type="text"
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              placeholder="Optional school or college name"
              maxLength={120}
              className="mt-1 w-full rounded-xl bg-[#111111] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </label>
        </div>

        <label className="block text-xs text-[#A1A1AA]">
          Bio / Learning Focus
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={280}
            placeholder="Share your study goals, target exams, or favorite STEM topics..."
            className="mt-1 w-full rounded-xl bg-[#111111] border border-[#292929] p-2.5 text-xs text-[#FFFFFF]"
          />
        </label>

        {/* Subjects Tags Editor */}
        <div className="space-y-2">
          <p className="text-xs text-[#A1A1AA] flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5" /> Subjects ({subjects.length}/15)
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={subjectDraft}
              onChange={(e) => setSubjectDraft(e.target.value)}
              placeholder="Add subject (e.g. Physics, Organic Chemistry, Calculus)"
              className="flex-1 rounded-xl bg-[#111111] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              onClick={() => {
                const clean = subjectDraft.trim().slice(0, 40);
                if (!clean || subjects.length >= 15) return;
                setSubjects((prev) => Array.from(new Set([...prev, clean])));
                setSubjectDraft('');
              }}
              className="px-3 py-2 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          {subjects.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {subjects.map((s) => (
                <span
                  key={s}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF]"
                >
                  {s}
                  <button
                    type="button"
                    onClick={() => setSubjects((prev) => prev.filter((x) => x !== s))}
                    className="text-[#71717A] hover:text-[#FFFFFF]"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Privacy & High-Contrast Accessibility Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#292929]">
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#111111] border border-[#292929] cursor-pointer">
            <input
              type="checkbox"
              checked={leaderboardOptIn}
              onChange={(e) => setLeaderboardOptIn(e.target.checked)}
              className="mt-0.5"
            />
            <div>
              <p className="text-xs font-semibold text-[#FFFFFF] flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" /> Public Leaderboard Opt-In
              </p>
              <p className="text-[11px] text-[#A1A1AA]">
                Uncheck to keep your XP and streak private from global leaderboard sync.
              </p>
            </div>
          </label>
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#111111] border border-[#292929] cursor-pointer">
            <input
              type="checkbox"
              checked={highContrast}
              onChange={(e) => setHighContrast(e.target.checked)}
              className="mt-0.5"
            />
            <div>
              <p className="text-xs font-semibold text-[#FFFFFF] flex items-center gap-1">
                <Eye className="w-3.5 h-3.5" /> High-Contrast Black &amp; White Mode
              </p>
              <p className="text-[11px] text-[#A1A1AA]">
                Enhances border contrast and secondary text legibility strictly in monochrome.
              </p>
            </div>
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7] disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          {saving ? 'Saving Profile...' : 'Save Personalization'}
        </button>
      </form>

      {/* Help Center & Report a Problem */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-3">
          <h3 className="text-sm font-bold text-[#FFFFFF] flex items-center gap-2">
            <HelpCircle className="w-4 h-4" /> Help Center
          </h3>
          <div className="space-y-2">
            {HELP_ITEMS.map((item, idx) => (
              <div key={idx} className="rounded-xl bg-[#111111] border border-[#292929] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#FFFFFF] flex justify-between gap-2"
                >
                  <span>{item.q}</span>
                  <span className="font-mono text-[#A1A1AA]">{openFaq === idx ? '−' : '+'}</span>
                </button>
                {openFaq === idx && (
                  <p className="px-3.5 pb-3 text-xs text-[#A1A1AA] leading-relaxed border-t border-[#292929] pt-2">
                    {item.a}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleReportIssue}
          className="p-5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-3"
        >
          <h3 className="text-sm font-bold text-[#FFFFFF] flex items-center gap-2">
            <MessageSquareWarning className="w-4 h-4" /> Report a Problem
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={issueCategory}
              onChange={(e) => setIssueCategory(e.target.value)}
              className="rounded-xl bg-[#111111] border border-[#292929] px-2.5 py-2 text-xs text-[#FFFFFF]"
            >
              <option>Bug / Technical Issue</option>
              <option>AI Accuracy Feedback</option>
              <option>PDF / OCR Issue</option>
              <option>3D / VR Lab Issue</option>
              <option>Feature Request</option>
            </select>
            <input
              type="text"
              value={issueModule}
              onChange={(e) => setIssueModule(e.target.value)}
              placeholder="Affected module"
              className="rounded-xl bg-[#111111] border border-[#292929] px-2.5 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <textarea
            rows={3}
            value={issueDesc}
            onChange={(e) => setIssueDesc(e.target.value)}
            placeholder="Describe what happened and how to reproduce it..."
            className="w-full rounded-xl bg-[#111111] border border-[#292929] p-2.5 text-xs text-[#FFFFFF]"
          />
          <label className="flex items-start gap-2 text-[11px] text-[#D0D0D0] cursor-pointer">
            <input
              type="checkbox"
              checked={issueConsent}
              onChange={(e) => setIssueConsent(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#FFFFFF]"
            />
            <span className="leading-snug">
              I agree to the{' '}
              <a href="/privacy-policy" className="text-[#FFFFFF] underline hover:opacity-80">
                Privacy Policy
              </a>{' '}
              and{' '}
              <a href="/terms" className="text-[#FFFFFF] underline hover:opacity-80">
                Terms &amp; Conditions
              </a>
              , and consent to SCARVEX LABS contacting me regarding my account or inquiry.
            </span>
          </label>
          <button
            type="submit"
            disabled={submittingIssue}
            className="px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {submittingIssue ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            Submit Problem Report
          </button>
          {issueError && <p className="text-xs text-[#FFFFFF]">{issueError}</p>}
          {issueReceipt && <p className="text-xs text-[#E4E4E7]">{issueReceipt}</p>}
        </form>
      </div>
    </div>
  );
}
