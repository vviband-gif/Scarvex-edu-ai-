import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bell,
  Briefcase,
  Building2,
  Check,
  Code2,
  Database,
  Download,
  FolderGit2,
  Loader2,
  Play,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Store,
  Trash2,
  Users,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v40Get, v40Post, type V40ApiMeta } from '../../lib/v40Client';
import {
  loadV40Store,
  makeV40Id,
  saveV40Store,
  type V40StoreState,
} from '../../lib/v40Store';

type EcosystemTab =
  | 'portfolio'
  | 'collab'
  | 'certificates'
  | 'internship'
  | 'passport'
  | 'knowledge_db'
  | 'marketplace'
  | 'school'
  | 'notifications'
  | 'dev_api';

const TABS: Array<{ id: EcosystemTab; num: number; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'portfolio', num: 41, label: 'Portfolio Builder', icon: FolderGit2 },
  { id: 'collab', num: 42, label: 'Collaboration Hub', icon: Users },
  { id: 'certificates', num: 43, label: 'Certificate Verify', icon: ShieldCheck },
  { id: 'internship', num: 44, label: 'Internship Prep', icon: Briefcase },
  { id: 'passport', num: 45, label: 'Skill Passport', icon: Award },
  { id: 'knowledge_db', num: 46, label: 'Knowledge Database', icon: Database },
  { id: 'marketplace', num: 47, label: 'Resource Marketplace', icon: Store },
  { id: 'school', num: 48, label: 'School Integration', icon: Building2 },
  { id: 'notifications', num: 49, label: 'Smart Notifications', icon: Bell },
  { id: 'dev_api', num: 50, label: 'Developer API Portal', icon: Code2 },
];

const SAFE_TESTER_ENDPOINTS = [
  '/api/health',
  '/api/v40/capabilities',
  '/api/v40/history',
  '/api/v40/dev/openapi',
  '/api/v30/sys/performance',
] as const;

function downloadFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function PlatformEcosystemV40View() {
  const {
    profile,
    user,
    activeUid,
    accountRole,
    notes,
    decks,
    quizzes,
    pdfs,
    totalDueFlashcards,
  } = useStudy();

  const [activeTab, setActiveTab] = useState<EcosystemTab>('portfolio');
  const [store, setStore] = useState<V40StoreState>(() => loadV40Store(activeUid));

  useEffect(() => {
    setStore(loadV40Store(activeUid));
  }, [activeUid]);

  const updateStore = (updater: (prev: V40StoreState) => V40StoreState) => {
    setStore((prev) => {
      const next = updater(prev);
      saveV40Store(activeUid, next);
      return next;
    });
  };

  // ── #41 Student Portfolio Builder ──
  const [projTitle, setProjTitle] = useState('');
  const [projDomain, setProjDomain] = useState('STEM & Software');
  const [projImpact, setProjImpact] = useState('');
  const [projSkills, setProjSkills] = useState('');

  const addPortfolioProject = () => {
    if (!projTitle.trim()) return;
    updateStore((prev) => ({
      ...prev,
      portfolioProjects: [
        {
          id: makeV40Id('pp'),
          title: projTitle.trim(),
          domain: projDomain.trim() || 'Academic Research',
          impact: projImpact.trim() || 'Completed independent engineering prototype.',
          skills: projSkills
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        },
        ...prev.portfolioProjects,
      ],
    }));
    setProjTitle('');
    setProjImpact('');
    setProjSkills('');
  };

  const exportPortfolioMarkdown = () => {
    const name = profile?.displayName || 'SCARVEX Scholar';
    const md = [
      `# ${name}`,
      `> ${store.portfolioHeadline}`,
      '',
      store.portfolioBio,
      '',
      '## Verified Workspace Activity',
      `- Notes Authored: ${notes.length}`,
      `- Quizzes Completed: ${profile?.quizzesCompleted ?? quizzes.length}`,
      `- Study Streak: ${profile?.streakDays ?? 0} days`,
      `- Total XP: ${profile?.xp ?? 0}`,
      '',
      '## Featured Projects',
      ...store.portfolioProjects.map(
        (p) => `### ${p.title} (${p.domain})\n${p.impact}\n- Skills: ${p.skills.join(', ')}\n`,
      ),
    ].join('\n');
    downloadFile('scarvex_student_portfolio.md', md, 'text/markdown;charset=utf-8');
  };

  // ── #42 Collaboration Workspace ──
  const [collabChannel, setCollabChannel] = useState('Capstone Robotics');
  const [collabText, setCollabText] = useState('');
  const channels = ['All', 'Capstone Robotics', 'Exam Prep', 'Research Group'];

  const postCollabMessage = () => {
    if (!collabText.trim()) return;
    const targetChannel = collabChannel === 'All' ? 'Capstone Robotics' : collabChannel;
    updateStore((prev) => ({
      ...prev,
      collabMessages: [
        {
          id: makeV40Id('cm'),
          author: profile?.displayName || 'Scholar',
          channel: targetChannel,
          text: collabText.trim(),
          createdAt: new Date().toISOString(),
        },
        ...prev.collabMessages,
      ],
    }));
    setCollabText('');
  };

  const visibleCollab = useMemo(
    () =>
      collabChannel === 'All'
        ? store.collabMessages
        : store.collabMessages.filter((m) => m.channel === collabChannel),
    [collabChannel, store.collabMessages],
  );

  // ── #43 Certificate Verification (Real Backend) ──
  const [certIdInput, setCertIdInput] = useState('');
  const [certLoading, setCertLoading] = useState(false);
  const [certResult, setCertResult] = useState<{
    found: boolean;
    verified: boolean;
    error?: string;
    certificate?: {
      certificateId: string;
      studentName: string;
      title: string;
      achievement: string;
      totalBadgesEarned: number;
      totalBadgesAvailable: number;
      completionPercent: number;
      issuedDateFormatted: string;
      status: string;
    };
  } | null>(null);

  const verifyCertificate = async () => {
    const clean = certIdInput.trim().toUpperCase();
    if (!clean) return;
    setCertLoading(true);
    setCertResult(null);
    try {
      const resp = await fetch(`/api/certificates/verify/${encodeURIComponent(clean)}`, {
        method: 'GET',
        cache: 'no-store',
      });
      const data = await resp.json().catch(() => ({ found: false, verified: false, error: 'Verification error.' }));
      setCertResult(data);
    } catch {
      setCertResult({ found: false, verified: false, error: 'Unable to reach certificate verification server.' });
    } finally {
      setCertLoading(false);
    }
  };

  // ── #44 Internship Preparation ──
  const [internRole, setInternRole] = useState('Embedded Robotics & Firmware Engineering Intern');
  const [internResume, setInternResume] = useState(
    'Built an ultrasonic obstacle-avoiding rover with Arduino Uno, PID motor control loops, and C++ telemetry logging. Strong foundations in calculus, circuits, and Python data analysis.',
  );
  const [internLoading, setInternLoading] = useState(false);
  const [internError, setInternError] = useState('');
  const [internOut, setInternOut] = useState<{
    prep: {
      fitScorePct: number;
      resumeUpgrades: string[];
      technicalQuestions: Array<{ question: string; strongAnswerOutline: string }>;
      portfolioPitch: string;
      thirtyDayPrepPlan: string[];
    };
    meta: V40ApiMeta;
  } | null>(null);

  const runInternshipPrep = async () => {
    setInternLoading(true);
    setInternError('');
    try {
      const res = await v40Post<NonNullable<typeof internOut>>('/api/v40/ecosystem/internship-prep', {
        targetRole: internRole,
        resumeSummary: internResume,
      });
      setInternOut(res);
    } catch (e) {
      setInternError(e instanceof Error ? e.message : 'Internship preparation failed.');
    } finally {
      setInternLoading(false);
    }
  };

  // ── #45 Student Skill Passport (Real Metrics + SHA-256 Digest) ──
  const passportPayload = useMemo(() => {
    const completedChapters = store.syllabusChapters.filter((c) => c.completed).length;
    const totalChapters = Math.max(1, store.syllabusChapters.length);
    const quizAvg =
      quizzes.length > 0
        ? Math.round(
            quizzes.reduce((acc, q) => acc + (q.totalQuestions > 0 ? (q.score / q.totalQuestions) * 100 : 0), 0) /
              quizzes.length,
          )
        : 0;
    return {
      holder: profile?.displayName || 'SCARVEX Scholar',
      accountRole,
      generatedAt: new Date().toISOString().slice(0, 10),
      metrics: {
        notesAuthored: notes.length,
        flashcardDecks: decks.length,
        quizzesLogged: quizzes.length,
        averageQuizPct: quizAvg,
        syllabusCompletionPct: Math.round((completedChapters / totalChapters) * 100),
        portfolioProjects: store.portfolioProjects.length,
        xpTotal: profile?.xp ?? 0,
        streakDays: profile?.streakDays ?? 0,
      },
      verifiedSkills: Array.from(
        new Set(store.portfolioProjects.flatMap((p) => p.skills).concat(notes.map((n) => n.subject).filter(Boolean))),
      ).slice(0, 16),
    };
  }, [profile, accountRole, notes, decks, quizzes, store.syllabusChapters, store.portfolioProjects]);

  const [passportHash, setPassportHash] = useState('computing...');

  useEffect(() => {
    let active = true;
    const computeHash = async () => {
      try {
        const bytes = new TextEncoder().encode(JSON.stringify(passportPayload));
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        const hex = Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
        if (active) setPassportHash(hex);
      } catch {
        if (active) setPassportHash('unavailable_in_context');
      }
    };
    void computeHash();
    return () => {
      active = false;
    };
  }, [passportPayload]);

  // ── #46 Personal Knowledge Database ──
  const [kbQuery, setKbQuery] = useState('');
  const [kbTitle, setKbTitle] = useState('');
  const [kbTag, setKbTag] = useState('STEM');
  const [kbSummary, setKbSummary] = useState('');

  const unifiedKbResults = useMemo(() => {
    const q = kbQuery.trim().toLowerCase();
    const items: Array<{ id: string; source: string; title: string; tag: string; detail: string; removable?: boolean }> = [
      ...store.knowledgeDb.map((k) => ({
        id: k.id,
        source: 'KB Entry',
        title: k.title,
        tag: k.tag,
        detail: k.summary,
        removable: true,
      })),
      ...notes.map((n) => ({
        id: `note_${n.id}`,
        source: 'Study Note',
        title: n.title,
        tag: n.subject || 'Notes',
        detail: (n.content || '').slice(0, 180),
      })),
      ...decks.map((d) => ({
        id: `deck_${d.id}`,
        source: 'Flashcard Deck',
        title: d.title,
        tag: d.subject || 'Cards',
        detail: d.description || 'Active study deck',
      })),
      ...pdfs.map((p) => ({
        id: `pdf_${p.id}`,
        source: 'PDF Library',
        title: p.title,
        tag: p.fileName || 'PDF',
        detail: `${p.pageCount || 1} pages`,
      })),
    ];
    if (!q) return items;
    return items.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.tag.toLowerCase().includes(q) ||
        i.detail.toLowerCase().includes(q) ||
        i.source.toLowerCase().includes(q),
    );
  }, [kbQuery, store.knowledgeDb, notes, decks, pdfs]);

  const addKbEntry = () => {
    if (!kbTitle.trim() || !kbSummary.trim()) return;
    updateStore((prev) => ({
      ...prev,
      knowledgeDb: [
        {
          id: makeV40Id('kb'),
          title: kbTitle.trim(),
          tag: kbTag.trim() || 'General',
          summary: kbSummary.trim(),
          createdAt: new Date().toISOString().slice(0, 10),
        },
        ...prev.knowledgeDb,
      ],
    }));
    setKbTitle('');
    setKbSummary('');
  };

  // ── #47 Learning Resource Marketplace ──
  const [mktSearch, setMktSearch] = useState('');
  const [mktTitle, setMktTitle] = useState('');
  const [mktCategory, setMktCategory] = useState('Physics');
  const [mktSummary, setMktSummary] = useState('');

  const publishMarketItem = () => {
    if (!mktTitle.trim()) return;
    updateStore((prev) => ({
      ...prev,
      marketplaceItems: [
        {
          id: makeV40Id('mk4'),
          title: mktTitle.trim(),
          category: mktCategory.trim() || 'General',
          author: profile?.displayName || 'Community Scholar',
          downloads: 1,
          summary: mktSummary.trim() || 'Open monochrome study resource pack.',
        },
        ...prev.marketplaceItems,
      ],
    }));
    setMktTitle('');
    setMktSummary('');
  };

  const downloadMarketPack = (id: string) => {
    const item = store.marketplaceItems.find((m) => m.id === id);
    if (!item) return;
    updateStore((prev) => ({
      ...prev,
      marketplaceItems: prev.marketplaceItems.map((m) => (m.id === id ? { ...m, downloads: m.downloads + 1 } : m)),
    }));
    downloadFile(
      `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.txt`,
      `SCARVEX LEARNING RESOURCE PACK\nTitle: ${item.title}\nCategory: ${item.category}\nAuthor: ${item.author}\n\nSummary:\n${item.summary}\n`,
    );
  };

  // ── #48 School Management Integration (RBAC Admin-Gated) ──
  const [schoolLoading, setSchoolLoading] = useState(false);
  const [schoolError, setSchoolError] = useState('');
  const [schoolStatus, setSchoolStatus] = useState<{
    verifiedAdmin: string;
    checkedAt: string;
    connectors: Array<{ id: string; name: string; status: string; detail: string }>;
  } | null>(null);

  const checkSchoolConnectors = async () => {
    setSchoolLoading(true);
    setSchoolError('');
    try {
      const data = await v40Get<NonNullable<typeof schoolStatus>>('/api/v40/ecosystem/school-status');
      setSchoolStatus(data);
    } catch (e) {
      setSchoolError(e instanceof Error ? e.message : 'Admin verification required.');
    } finally {
      setSchoolLoading(false);
    }
  };

  const downloadOneRosterCsv = () => {
    const csv = [
      'sourcedId,status,dateLastModified,role,username,givenName,familyName,email,grades',
      `STU-001,active,${new Date().toISOString()},student,scholar01,${(profile?.displayName || 'Alex').split(' ')[0]},Scholar,${user?.email || 'student@school.edu'},11`,
    ].join('\n');
    downloadFile('scarvex_oneroster_1_2_template.csv', csv, 'text/csv;charset=utf-8');
  };

  // ── #49 Smart Notification Center ──
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');

  const addNotification = () => {
    if (!notifTitle.trim()) return;
    updateStore((prev) => ({
      ...prev,
      notifications: [
        {
          id: makeV40Id('nt'),
          title: notifTitle.trim(),
          body: notifBody.trim() || 'Scheduled study reminder.',
          category: 'Reminder',
          read: false,
          createdAt: new Date().toISOString(),
        },
        ...prev.notifications,
      ],
    }));
    setNotifTitle('');
    setNotifBody('');
  };

  // ── #50 Developer API Portal ──
  const [openApiDoc, setOpenApiDoc] = useState<{
    openapi: string;
    info: { title: string; version: string; authScheme: string };
    endpoints: Array<{ method: string; path: string; auth: string; summary: string }>;
  } | null>(null);
  const [selectedEndpoint, setSelectedEndpoint] = useState<(typeof SAFE_TESTER_ENDPOINTS)[number]>('/api/v40/capabilities');
  const [testerOutput, setTesterOutput] = useState('');
  const [testerLoading, setTesterLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== 'dev_api' || openApiDoc) return;
    v40Get<NonNullable<typeof openApiDoc>>('/api/v40/dev/openapi')
      .then((doc) => setOpenApiDoc(doc))
      .catch(() => {});
  }, [activeTab, openApiDoc]);

  const runSafeApiProbe = async () => {
    setTesterLoading(true);
    try {
      const data = await v40Get<unknown>(selectedEndpoint);
      setTesterOutput(JSON.stringify(data, null, 2));
    } catch (e) {
      setTesterOutput(JSON.stringify({ error: e instanceof Error ? e.message : 'Probe failed' }, null, 2));
    } finally {
      setTesterLoading(false);
    }
  };

  const unreadCount = store.notifications.filter((n) => !n.read).length + (totalDueFlashcards > 0 ? 1 : 0);

  return (
    <div className="space-y-6 text-white">
      <div className="rounded-xl border border-[#292929] bg-[#111111] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#A1A1AA]">
              SCARVEX EDU AI · PLATFORM ECOSYSTEM
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
              Platform Ecosystem & Developer Portal
            </h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Student portfolios, team collaboration, real certificate verification, internship prep, SHA-256 Skill Passport, KB, marketplace, school RBAC, and OpenAPI portal.
            </p>
          </div>
          <span className="rounded border border-[#292929] bg-[#181818] px-3 py-1.5 font-mono text-xs text-[#D0D0D0]">
            Unread Alerts: {unreadCount}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-white bg-white text-black'
                    : 'border-[#292929] bg-[#181818] text-[#D0D0D0] hover:border-[#52525B] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="font-mono text-[10px] opacity-70">#{t.num}</span>
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* #41 Student Portfolio Builder */}
      {activeTab === 'portfolio' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-4">
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Academic Identity & Profile</h2>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={exportPortfolioMarkdown}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black"
                  >
                    <Download className="h-3.5 w-3.5" /> Export .md
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        'scarvex_student_portfolio.json',
                        JSON.stringify(
                          {
                            name: profile?.displayName || 'Scholar',
                            headline: store.portfolioHeadline,
                            bio: store.portfolioBio,
                            projects: store.portfolioProjects,
                          },
                          null,
                          2,
                        ),
                        'application/json',
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white bg-black px-3 py-1.5 text-xs text-white"
                  >
                    <Download className="h-3.5 w-3.5" /> JSON
                  </button>
                </div>
              </div>
              <input
                value={store.portfolioHeadline}
                onChange={(e) => updateStore((p) => ({ ...p, portfolioHeadline: e.target.value }))}
                className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-white focus:border-white focus:outline-none"
              />
              <textarea
                value={store.portfolioBio}
                onChange={(e) => updateStore((p) => ({ ...p, portfolioBio: e.target.value }))}
                rows={2}
                className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-xs text-[#D0D0D0] focus:border-white focus:outline-none"
              />
            </div>

            <div className="space-y-3">
              {store.portfolioProjects.map((p) => (
                <div key={p.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-white">{p.title}</h3>
                      <p className="font-mono text-[11px] text-[#A1A1AA]">{p.domain}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateStore((prev) => ({
                          ...prev,
                          portfolioProjects: prev.portfolioProjects.filter((x) => x.id !== p.id),
                        }))
                      }
                      className="text-[#A1A1AA] hover:text-white"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="text-xs text-[#D0D0D0]">{p.impact}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {p.skills.map((s, i) => (
                      <span key={i} className="rounded border border-[#292929] bg-[#111111] px-2 py-0.5 font-mono text-[10px] text-white">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Add Featured Project</h2>
            <input
              value={projTitle}
              onChange={(e) => setProjTitle(e.target.value)}
              placeholder="Project title"
              className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white"
            />
            <input
              value={projDomain}
              onChange={(e) => setProjDomain(e.target.value)}
              placeholder="Domain (e.g., Robotics, Machine Learning)"
              className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white"
            />
            <textarea
              value={projImpact}
              onChange={(e) => setProjImpact(e.target.value)}
              rows={3}
              placeholder="Quantifiable impact or outcome"
              className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-xs text-white"
            />
            <input
              value={projSkills}
              onChange={(e) => setProjSkills(e.target.value)}
              placeholder="Skills (comma-separated)"
              className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white"
            />
            <button
              type="button"
              onClick={addPortfolioProject}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-white py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7]"
            >
              <Plus className="h-3.5 w-3.5" /> Add to Portfolio
            </button>
          </div>
        </div>
      )}

      {/* #42 Collaboration Workspace */}
      {activeTab === 'collab' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            {channels.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setCollabChannel(ch)}
                className={`rounded-lg border px-3 py-1.5 text-xs ${
                  collabChannel === ch ? 'border-white bg-white text-black font-semibold' : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'
                }`}
              >
                # {ch}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={collabText}
              onChange={(e) => setCollabText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && postCollabMessage()}
              placeholder={`Post milestone update to ${collabChannel === 'All' ? 'Capstone Robotics' : collabChannel}...`}
              className="flex-1 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-white focus:border-white focus:outline-none"
            />
            <button
              type="button"
              onClick={postCollabMessage}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black"
            >
              <Send className="h-3.5 w-3.5" /> Post
            </button>
          </div>
          <div className="space-y-2.5">
            {visibleCollab.map((msg) => (
              <div key={msg.id} className="rounded-xl border border-[#292929] bg-[#111111] p-3.5 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-white">{msg.author}</span>
                    <span className="rounded border border-[#292929] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA]">
                      #{msg.channel}
                    </span>
                    <span className="font-mono text-[10px] text-[#A1A1AA]">{msg.createdAt.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                  <p className="mt-1 text-sm text-[#D0D0D0]">{msg.text}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateStore((prev) => ({
                      ...prev,
                      collabMessages: prev.collabMessages.filter((m) => m.id !== msg.id),
                    }))
                  }
                  className="text-[#A1A1AA] hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #43 Certificate Verification */}
      {activeTab === 'certificates' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Authentic SCARVEX Master Certificate Verification</h2>
            <p className="text-xs text-[#A1A1AA]">
              Queries the live backend Firestore verification ledger (<span className="font-mono">GET /api/certificates/verify/:id</span>). Format: <span className="font-mono">SCX-YYYY-XXXXX</span>.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={certIdInput}
              onChange={(e) => setCertIdInput(e.target.value)}
              placeholder="Enter Certificate ID (e.g., SCX-2026-A7K9P2)"
              className="flex-1 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 font-mono text-sm uppercase text-white focus:border-white focus:outline-none"
            />
            <button
              type="button"
              onClick={verifyCertificate}
              disabled={certLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {certLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Verify Certificate
            </button>
          </div>
          {certResult && (
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-2">
              {certResult.found && certResult.certificate ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold uppercase text-white">
                      {certResult.verified ? 'VERIFIED VALID CREDENTIAL' : `STATUS: ${certResult.certificate.status.toUpperCase()}`}
                    </span>
                    <span className="font-mono text-xs text-[#A1A1AA]">{certResult.certificate.certificateId}</span>
                  </div>
                  <h3 className="text-base font-bold text-white">{certResult.certificate.studentName}</h3>
                  <p className="text-xs text-[#D0D0D0]">{certResult.certificate.title} — {certResult.certificate.achievement}</p>
                  <p className="font-mono text-xs text-[#A1A1AA]">
                    Badges: {certResult.certificate.totalBadgesEarned}/{certResult.certificate.totalBadgesAvailable} ({certResult.certificate.completionPercent}%) · Issued: {certResult.certificate.issuedDateFormatted || 'Recorded'}
                  </p>
                </>
              ) : (
                <div className="text-xs text-[#D0D0D0]">
                  <p className="font-mono font-bold text-white">NOT VERIFIED</p>
                  <p className="mt-1">{certResult.error || 'No matching certificate record was found in the ledger.'}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* #44 Internship Preparation */}
      {activeTab === 'internship' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">AI Engineering & Research Internship Coach</h2>
            <button
              type="button"
              onClick={runInternshipPrep}
              disabled={internLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {internLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Briefcase className="h-4 w-4" />}
              Generate Prep Kit
            </button>
          </div>
          <input
            value={internRole}
            onChange={(e) => setInternRole(e.target.value)}
            placeholder="Target internship role"
            className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-white"
          />
          <textarea
            value={internResume}
            onChange={(e) => setInternResume(e.target.value)}
            rows={3}
            placeholder="Paste resume summary or key projects"
            className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-sm text-white"
          />
          {internError && <p className="text-xs text-[#D0D0D0]">{internError}</p>}
          {internOut && (
            <div className="space-y-4 rounded-xl border border-[#292929] bg-[#111111] p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-[#A1A1AA]">ROLE READINESS SCORE</span>
                <span className="font-mono text-lg font-bold text-white">{internOut.prep.fitScorePct}%</span>
              </div>
              <div className="rounded-lg border border-[#292929] bg-[#181818] p-3 text-xs text-[#D0D0D0]">
                <p className="font-mono uppercase text-[#A1A1AA]">30-Second Portfolio Pitch</p>
                <p className="mt-1 text-white">{internOut.prep.portfolioPitch}</p>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                <div className="rounded-lg border border-[#292929] bg-[#181818] p-3">
                  <p className="font-mono uppercase text-[#A1A1AA]">Resume Upgrades</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#D0D0D0]">
                    {internOut.prep.resumeUpgrades.map((u, i) => <li key={i}>{u}</li>)}
                  </ul>
                </div>
                <div className="rounded-lg border border-[#292929] bg-[#181818] p-3">
                  <p className="font-mono uppercase text-[#A1A1AA]">30-Day Execution Plan</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#D0D0D0]">
                    {internOut.prep.thirtyDayPrepPlan.map((u, i) => <li key={i}>{u}</li>)}
                  </ul>
                </div>
              </div>
              <div className="space-y-2">
                <p className="font-mono text-xs uppercase text-[#A1A1AA]">Technical Interview Drills</p>
                {internOut.prep.technicalQuestions.map((tq, i) => (
                  <div key={i} className="rounded-lg border border-[#292929] bg-[#181818] p-3 text-xs">
                    <p className="font-semibold text-white">Q{i + 1}: {tq.question}</p>
                    <p className="mt-1 text-[#D0D0D0]">{tq.strongAnswerOutline}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #45 Student Skill Passport */}
      {activeTab === 'passport' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">{passportPayload.holder} — Skill Passport</h2>
              <p className="text-xs text-[#A1A1AA]">Derived exclusively from live SCARVEX study records with client-side SHA-256 integrity digest.</p>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadFile(
                  'scarvex_skill_passport.json',
                  JSON.stringify({ ...passportPayload, sha256Digest: passportHash }, null, 2),
                  'application/json',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black"
            >
              <Download className="h-3.5 w-3.5" /> Export Passport JSON
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs">
            <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
              <p className="text-[#A1A1AA]">NOTES</p>
              <p className="mt-1 text-xl font-bold text-white">{passportPayload.metrics.notesAuthored}</p>
            </div>
            <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
              <p className="text-[#A1A1AA]">QUIZ AVG</p>
              <p className="mt-1 text-xl font-bold text-white">{passportPayload.metrics.averageQuizPct}%</p>
            </div>
            <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
              <p className="text-[#A1A1AA]">SYLLABUS</p>
              <p className="mt-1 text-xl font-bold text-white">{passportPayload.metrics.syllabusCompletionPct}%</p>
            </div>
            <div className="rounded-lg border border-[#292929] bg-[#111111] p-3">
              <p className="text-[#A1A1AA]">TOTAL XP</p>
              <p className="mt-1 text-xl font-bold text-white">{passportPayload.metrics.xpTotal}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {passportPayload.verifiedSkills.map((sk) => (
              <span key={sk} className="rounded border border-white bg-black px-2.5 py-1 font-mono text-xs text-white">
                {sk}
              </span>
            ))}
          </div>
          <div className="rounded-lg border border-[#292929] bg-[#000000] p-3 font-mono text-[11px] text-[#A1A1AA] break-all">
            SHA-256 PASSPORT DIGEST: <span className="text-white">{passportHash}</span>
          </div>
        </div>
      )}

      {/* #46 Personal Knowledge Database */}
      {activeTab === 'knowledge_db' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Unified Personal Knowledge Index ({unifiedKbResults.length} items)</h2>
              <div className="relative w-72">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#A1A1AA]" />
                <input
                  value={kbQuery}
                  onChange={(e) => setKbQuery(e.target.value)}
                  placeholder="Search notes, decks, PDFs, KB..."
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] pl-8 pr-3 py-1.5 text-xs text-white focus:border-white focus:outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
              <input value={kbTitle} onChange={(e) => setKbTitle(e.target.value)} placeholder="New concept title" className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white" />
              <input value={kbTag} onChange={(e) => setKbTag(e.target.value)} placeholder="Tag (e.g., Physics)" className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white" />
              <input value={kbSummary} onChange={(e) => setKbSummary(e.target.value)} placeholder="Concise atomic explanation" className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white" />
              <button type="button" onClick={addKbEntry} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black">
                <Plus className="h-3.5 w-3.5" /> Add Record
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {unifiedKbResults.slice(0, 30).map((item) => (
              <div key={item.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase text-[#A1A1AA]">{item.source} · {item.tag}</span>
                  {item.removable && (
                    <button
                      type="button"
                      onClick={() =>
                        updateStore((prev) => ({
                          ...prev,
                          knowledgeDb: prev.knowledgeDb.filter((k) => k.id !== item.id),
                        }))
                      }
                      className="text-[#A1A1AA] hover:text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                <p className="text-xs text-[#D0D0D0]">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #47 Learning Resource Marketplace */}
      {activeTab === 'marketplace' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Publish & Discover Open Study Packs</h2>
              <input
                value={mktSearch}
                onChange={(e) => setMktSearch(e.target.value)}
                placeholder="Filter marketplace..."
                className="w-60 rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-white"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
              <input value={mktTitle} onChange={(e) => setMktTitle(e.target.value)} placeholder="Pack title" className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white" />
              <input value={mktCategory} onChange={(e) => setMktCategory(e.target.value)} placeholder="Category" className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white" />
              <input value={mktSummary} onChange={(e) => setMktSummary(e.target.value)} placeholder="What is included?" className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white" />
              <button type="button" onClick={publishMarketItem} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black">
                <Plus className="h-3.5 w-3.5" /> Publish Pack
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {store.marketplaceItems
              .filter(
                (m) =>
                  !mktSearch.trim() ||
                  m.title.toLowerCase().includes(mktSearch.toLowerCase()) ||
                  m.category.toLowerCase().includes(mktSearch.toLowerCase()),
              )
              .map((item) => (
                <div key={item.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10px] text-[#A1A1AA]">
                      <span>{item.category}</span>
                      <span>{item.downloads} downloads</span>
                    </div>
                    <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                    <p className="text-xs text-[#A1A1AA]">By {item.author}</p>
                    <p className="text-xs text-[#D0D0D0]">{item.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadMarketPack(item.id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white bg-black py-1.5 text-xs text-white hover:bg-[#222222]"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Pack
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* #48 School Management Integration */}
      {activeTab === 'school' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">School SIS / LMS Management Connectors (Admin RBAC)</h2>
              <p className="text-xs text-[#A1A1AA]">
                Institutional connector status is protected by server-side administrator authentication. External school OAuth sync is not simulated without real credentials.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={downloadOneRosterCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white bg-black px-3 py-1.5 text-xs text-white"
              >
                <Download className="h-3.5 w-3.5" /> OneRoster 1.2 CSV Template
              </button>
              <button
                type="button"
                onClick={checkSchoolConnectors}
                disabled={schoolLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-black disabled:opacity-50"
              >
                {schoolLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Building2 className="h-3.5 w-3.5" />}
                Query Admin Connector Status
              </button>
            </div>
          </div>

          {schoolError && (
            <div className="rounded-lg border border-[#292929] bg-[#111111] p-3 text-xs text-[#D0D0D0]">
              <span className="font-mono uppercase text-white">RBAC Enforcement: </span>
              {schoolError}
            </div>
          )}

          {schoolStatus && (
            <div className="space-y-2.5">
              <p className="font-mono text-xs text-[#A1A1AA]">
                Verified Admin: {schoolStatus.verifiedAdmin} · Checked: {schoolStatus.checkedAt}
              </p>
              {schoolStatus.connectors.map((c) => (
                <div key={c.id} className="rounded-xl border border-[#292929] bg-[#111111] p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">{c.name}</p>
                    <p className="text-xs text-[#A1A1AA]">{c.detail}</p>
                  </div>
                  <span className="rounded border border-[#292929] bg-[#181818] px-2.5 py-1 font-mono text-[11px] text-white">
                    {c.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* #49 Smart Notification Center */}
      {activeTab === 'notifications' && (
        <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Smart Study Alerts & Reminders</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  updateStore((prev) => ({
                    ...prev,
                    notifications: prev.notifications.map((n) => ({ ...n, read: true })),
                  }))
                }
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-[#D0D0D0] hover:border-white hover:text-white"
              >
                Mark All Read
              </button>
              <button
                type="button"
                onClick={() =>
                  updateStore((prev) => ({
                    ...prev,
                    notifications: prev.notifications.filter((n) => !n.read),
                  }))
                }
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-[#D0D0D0] hover:border-white hover:text-white"
              >
                Clear Read
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            <input value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} placeholder="Reminder title" className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white" />
            <input value={notifBody} onChange={(e) => setNotifBody(e.target.value)} placeholder="Details" className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-white" />
            <button type="button" onClick={addNotification} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black">
              <Plus className="h-3.5 w-3.5" /> Add Alert
            </button>
          </div>

          <div className="space-y-2.5">
            {totalDueFlashcards > 0 && (
              <div className="rounded-xl border border-white bg-[#111111] p-3.5">
                <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">LIVE SPACED REPETITION ALERT</p>
                <p className="text-sm font-semibold text-white">{totalDueFlashcards} flashcards are due for review now.</p>
              </div>
            )}
            {store.notifications.map((n) => (
              <div
                key={n.id}
                className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 ${
                  n.read ? 'border-[#292929] bg-[#111111] opacity-70' : 'border-white bg-[#111111]'
                }`}
              >
                <div>
                  <span className="font-mono text-[10px] uppercase text-[#A1A1AA]">{n.category}</span>
                  <h3 className="text-sm font-semibold text-white">{n.title}</h3>
                  <p className="text-xs text-[#D0D0D0]">{n.body}</p>
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() =>
                      updateStore((prev) => ({
                        ...prev,
                        notifications: prev.notifications.map((x) => (x.id === n.id ? { ...x, read: true } : x)),
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded border border-[#292929] px-2 py-1 text-[11px] text-[#D0D0D0] hover:border-white hover:text-white"
                  >
                    <Check className="h-3 w-3" /> Read
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #50 Developer API Portal */}
      {activeTab === 'dev_api' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">OpenAPI 3.1.0 Endpoint Reference</h2>
              <span className="font-mono text-xs text-[#A1A1AA]">{openApiDoc?.info.version || '4.0.0'}</span>
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Auth: <span className="font-mono text-[#D0D0D0]">{openApiDoc?.info.authScheme || 'Firebase Bearer ID Token'}</span>
            </p>
            <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
              {(openApiDoc?.endpoints || []).map((ep, idx) => (
                <div key={idx} className="rounded-lg border border-[#292929] bg-[#111111] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2 font-mono">
                    <span className="font-bold text-white">{ep.method} {ep.path}</span>
                    <span className="text-[10px] text-[#A1A1AA]">{ep.auth}</span>
                  </div>
                  <p className="mt-1 text-[#D0D0D0]">{ep.summary}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Safe Live GET Endpoint Explorer</h2>
            <div className="flex gap-2">
              <select
                value={selectedEndpoint}
                onChange={(e) => setSelectedEndpoint(e.target.value as (typeof SAFE_TESTER_ENDPOINTS)[number])}
                className="flex-1 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 font-mono text-xs text-white"
              >
                {SAFE_TESTER_ENDPOINTS.map((ep) => (
                  <option key={ep} value={ep}>{ep}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={runSafeApiProbe}
                disabled={testerLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {testerLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                Send GET
              </button>
            </div>
            <pre className="h-[320px] overflow-auto rounded-lg border border-[#292929] bg-[#000000] p-3 font-mono text-[11px] text-[#D0D0D0]">
              {testerOutput || '// Click "Send GET" to inspect live JSON output from an allowlisted SCARVEX endpoint.'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
