import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  Atom,
  Award,
  BadgeCheck,
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  Bot,
  Brain,
  Calendar,
  CalendarClock,
  Check,
  ClipboardCheck,
  Code2,
  Compass,
  Eye,
  FileCheck2,
  FileText,
  Film,
  FlaskConical,
  FolderKanban,
  Gamepad2,
  GraduationCap,
  Headphones,
  HelpCircle,
  Home,
  Keyboard,
  Languages,
  Layers,
  LayoutGrid,
  Lock,
  LogOut,
  Mic,
  Moon,
  Music,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  RefreshCw,
  Scale,
  School,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Sun,
  TrendingUp,
  Trophy,
  User,
  Users,
  Video,
  Wifi,
  WifiOff,
  Wind,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { useStudy } from '../context/StudyContext';
import {
  ALT_NUMBER_NAV,
  GO_CHORD_NAV,
  isEditableTarget,
} from '../lib/keyboardShortcuts';
import {
  FEATURE_HUB_CATEGORIES,
  FEATURE_HUB_MODULES,
  type FeatureHubCategory,
} from '../lib/moduleRegistry';
import { loadUserSongs } from '../lib/musicStore';
import {
  readFavoriteModules,
  readRecentModules,
  recordRecentModuleVisit,
  toggleFavoriteModule,
} from '../lib/progressTracker';
import type { StudySongRecord } from '../types/music';
import { NavSection, ViewportMode } from '../types/study';
import { AppFooterAttribution, SidebarSocialLinks } from './BrandAttribution';
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';
import { ProfilePictureModal } from './ProfilePictureModal';
import { PWAInstallButton } from './PWAInstallButton';
import { SidebarMasterProgressWidget } from './SidebarMasterProgressWidget';
import { UserAvatar } from './UserAvatar';

export const SCARVEX_LOGO_URL = '/logo.png';

type NavPillar = 'overview' | 'learn' | 'practice' | 'grow' | 'connect';

interface NavItem {
  id: NavSection;
  label: string;
  group: NavPillar;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export const NAV_ITEMS: NavItem[] = [
  // OVERVIEW
  { id: 'dashboard', label: 'Dashboard', group: 'overview', icon: Home },

  // LEARN — AI Brain, Voice Tutor, PDF Lab, Study Lab, 3D Virtual Labs
  { id: 'ai_brain', label: 'AI Brain & Agents', group: 'learn', icon: Brain },
  { id: 'assistant', label: 'Voice & AI Tutor', group: 'learn', icon: Bot },
  { id: 'pdf', label: 'PDF Lab', group: 'learn', icon: FileText },
  { id: 'study_tools_v21', label: 'Study Lab', group: 'learn', icon: FlaskConical },
  { id: 'lab3d', label: '3D Virtual Labs', group: 'learn', icon: Atom },
  { id: 'ar_lab', label: 'AR Lab', group: 'learn', icon: Compass },
  { id: 'vr_lab', label: 'VR Experience Lab', group: 'learn', icon: Eye },
  { id: 'study', label: 'Study Hub', group: 'learn', icon: BookOpen },
  { id: 'notes', label: 'Study Notes', group: 'learn', icon: NotebookPen },
  { id: 'notebooks', label: 'AI Notebooks', group: 'learn', icon: BookMarked },
  { id: 'v50_brain', label: 'SCARVEX Brain', group: 'learn', icon: Brain },
  { id: 'v50_knowledge', label: 'Knowledge Hub', group: 'learn', icon: BookOpen },
  { id: 'v40_ai', label: 'AI Command', group: 'learn', icon: Brain },
  { id: 'v40_edu', label: 'Curriculum Engine', group: 'learn', icon: BookOpen },
  { id: 'v40_robotics', label: 'Robotics & Circuits', group: 'learn', icon: Bot },
  { id: 'v30_ai', label: 'AI Agents & Debate', group: 'learn', icon: Brain },
  { id: 'v30_labs', label: 'Virtual Labs', group: 'learn', icon: FlaskConical },
  { id: 'v30_student', label: 'Student Mentor', group: 'learn', icon: GraduationCap },
  { id: 'v22_ai', label: 'AI Studio', group: 'learn', icon: Sparkles },
  { id: 'podcast_studio', label: 'Podcast Studio', group: 'learn', icon: Headphones },
  { id: 'story_video_studio', label: 'Story & Video', group: 'learn', icon: Film },
  { id: 'music_studio', label: 'Music Studio', group: 'learn', icon: Music },
  { id: 'homework', label: 'Homework Helper', group: 'learn', icon: HelpCircle },
  { id: 'galaxy', label: 'Knowledge Galaxy', group: 'learn', icon: Compass },
  { id: 'study_twin', label: 'AI Study Twin', group: 'learn', icon: Sparkles },

  // PRACTICE — Flashcard Studio, Quiz Engine, Paper Correction, Coding Playground
  { id: 'flashcards', label: 'Flashcard Studio', group: 'practice', icon: Layers },
  { id: 'quizzes', label: 'Quiz Engine', group: 'practice', icon: ClipboardCheck },
  { id: 'paper_correction', label: 'Paper Correction', group: 'practice', icon: FileCheck2 },
  { id: 'coding', label: 'Coding Playground', group: 'practice', icon: Code2 },
  { id: 'whiteboard', label: 'Whiteboard Studio', group: 'practice', icon: PenTool },
  { id: 'language', label: 'Language Coach', group: 'practice', icon: Languages },
  { id: 'games', label: 'Brain Games', group: 'practice', icon: Gamepad2 },
  { id: 'v50_engineering', label: 'Engineering Lab', group: 'practice', icon: Bot },
  { id: 'v50_creative', label: 'Creative Suite', group: 'practice', icon: Sparkles },
  { id: 'v40_creative', label: 'Media Studio', group: 'practice', icon: Sparkles },
  { id: 'v30_creative', label: 'Production Studio', group: 'practice', icon: Sparkles },
  { id: 'v22_creative', label: 'Creative Studio', group: 'practice', icon: LayoutGrid },
  { id: 'projects', label: 'Projects Studio', group: 'practice', icon: FolderKanban },

  // GROW — Study Planner, 84-Day Heatmap, Badges, Leaderboard, Master Certificate
  { id: 'planner', label: 'Study Planner', group: 'grow', icon: Calendar },
  { id: 'progress', label: '84-Day Heatmap', group: 'grow', icon: TrendingUp },
  { id: 'achievements', label: 'Badges', group: 'grow', icon: Award },
  { id: 'leaderboard', label: 'Leaderboard', group: 'grow', icon: Trophy },
  { id: 'certificates', label: 'Master Certificate', group: 'grow', icon: BadgeCheck },
  { id: 'progress_hub', label: 'Unified Progress', group: 'grow', icon: BarChart3 },
  { id: 'productivity_v21', label: 'Productivity Suite', group: 'grow', icon: CalendarClock },
  { id: 'focus', label: 'Focus & App Lock', group: 'grow', icon: ShieldCheck },
  { id: 'study_locker', label: 'Study Mode & Locker', group: 'grow', icon: Lock },
  { id: 'nap_alarm', label: 'Alarms & Schedule', group: 'grow', icon: AlarmClock },
  { id: 'mood_reset', label: 'Mood Reset', group: 'grow', icon: Wind },
  { id: 'career', label: 'Career & Passport', group: 'grow', icon: Award },
  { id: 'v50_products', label: 'Career & Ecosystem', group: 'grow', icon: Compass },

  // CONNECT — Live WebRTC Classrooms, Shared Notes, Forums
  { id: 'connect', label: 'Live Classrooms', group: 'connect', icon: Video },
  { id: 'v50_connect', label: 'Study Connect', group: 'connect', icon: Users },
  { id: 'classroom', label: 'Classroom Portal', group: 'connect', icon: School },
  { id: 'v30_classroom', label: 'Collaborative Class', group: 'connect', icon: Users },
  { id: 'v22_classroom', label: 'Classroom Pro', group: 'connect', icon: School },
  { id: 'v40_ecosystem', label: 'Platform Ecosystem', group: 'connect', icon: Compass },
  { id: 'v50_cloud', label: 'Cloud Sync', group: 'connect', icon: ShieldCheck },
  { id: 'v30_system', label: 'System Management', group: 'connect', icon: ShieldCheck },
  { id: 'v22_infra', label: 'System & Ops', group: 'connect', icon: ClipboardCheck },
  { id: 'offline_hub', label: 'Offline Study Hub', group: 'connect', icon: WifiOff },
  { id: 'marketplace', label: 'Study Marketplace', group: 'connect', icon: ShoppingBag },
  { id: 'legal', label: 'Legal & Privacy', group: 'connect', icon: Scale },
  { id: 'admin', label: 'Admin Control Center', group: 'connect', icon: ShieldAlert },
  { id: 'settings', label: 'Profile & Settings', group: 'connect', icon: Settings },
];

interface AppShellProps {
  viewport: ViewportMode;
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onLaunchVoiceTutor: () => void;
  onQuickAskAi?: (prompt: string) => void;
  children: React.ReactNode;
}

export function AppShell({
  viewport,
  activeSection,
  onNavigate,
  onLaunchVoiceTutor,
  onQuickAskAi,
  children,
}: AppShellProps) {
  const {
    user,
    activeUid,
    profile,
    avatarUrl,
    accountRole,
    isGuest,
    offlineMode,
    isNetworkOnline,
    pendingSyncCount,
    isSyncingCloud,
    toggleOfflineMode,
    syncNow,
    syncNotice,
    clearSyncNotice,
    totalDueFlashcards,
    notes,
    pdfs,
    decks,
    quizzes,
    events,
    homeworkTasks,
    notifications,
    markNotificationRead,
    exitSession,
    studyMode,
    stopStudyMode,
    theme,
    setTheme,
  } = useStudy();

  const isVerifiedAdmin = Boolean(
    user && !isGuest && user.emailVerified && user.email?.toLowerCase() === 'vviband@gmail.com',
  );

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('scarvex_reduced_motion_v1') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
    try {
      localStorage.setItem('scarvex_reduced_motion_v1', reducedMotion ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, [reducedMotion]);
  const [hoveredDesktopNav, setHoveredDesktopNav] = useState<NavSection | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [hubCategory, setHubCategory] = useState<'All' | FeatureHubCategory>('All');
  const [favoriteModules, setFavoriteModules] = useState<NavSection[]>([]);
  const [recentModules, setRecentModules] = useState<NavSection[]>([]);
  const [quickOpen, setQuickOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [quickActiveIdx, setQuickActiveIdx] = useState(0);
  const [goChordActive, setGoChordActive] = useState(false);
  const goChordActiveRef = useRef(false);
  const goChordTimerRef = useRef<number | null>(null);
  const sectionHistoryRef = useRef<NavSection[]>([activeSection]);
  const sectionHistoryIdxRef = useRef(0);
  const skipHistoryPushRef = useRef(false);
  const [searchCategory, setSearchCategory] = useState<
    'all' | 'tools' | 'notes' | 'pdfs' | 'decks' | 'quizzes' | 'songs'
  >('all');
  const [notifOpen, setNotifOpen] = useState(false);
  const notifMenuRef = useRef<HTMLDivElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const sheetDragControls = useDragControls();

  useEffect(() => {
    setFavoriteModules(readFavoriteModules(activeUid) as NavSection[]);
    setRecentModules(readRecentModules(activeUid).map((r) => r.sectionId as NavSection));
  }, [activeUid]);

  useEffect(() => {
    setRecentModules(
      recordRecentModuleVisit(activeUid, activeSection).map((r) => r.sectionId as NavSection),
    );
  }, [activeUid, activeSection]);

  useEffect(() => {
    if (!notifOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifOpen && notifMenuRef.current && !notifMenuRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  // Reset desktop/tablet/mobile scroll position cleanly and track section history for Alt+← / Alt+→
  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
    if (skipHistoryPushRef.current) {
      skipHistoryPushRef.current = false;
      return;
    }
    const history = sectionHistoryRef.current;
    const idx = sectionHistoryIdxRef.current;
    if (history[idx] !== activeSection) {
      const nextHistory = history.slice(0, idx + 1);
      nextHistory.push(activeSection);
      if (nextHistory.length > 40) nextHistory.shift();
      sectionHistoryRef.current = nextHistory;
      sectionHistoryIdxRef.current = nextHistory.length - 1;
    }
  }, [activeSection]);

  // Broadcast global modal state so contextual study/quiz shortcuts pause while a modal is open
  useEffect(() => {
    document.body.dataset.scarvexModalOpen = quickOpen || shortcutsOpen ? 'true' : '';
    return () => {
      delete document.body.dataset.scarvexModalOpen;
    };
  }, [quickOpen, shortcutsOpen]);

  useEffect(() => {
    setQuickActiveIdx(0);
  }, [quickQuery, searchCategory, quickOpen]);

  // Global keyboard shortcuts: ?, Ctrl/Cmd+K, Ctrl/Cmd+/, Ctrl/Cmd+\, Ctrl/Cmd+J, Alt+←/→, Alt+1..9, G-chords, Esc
  useEffect(() => {
    const clearGoChord = () => {
      goChordActiveRef.current = false;
      setGoChordActive(false);
      if (goChordTimerRef.current !== null) {
        window.clearTimeout(goChordTimerRef.current);
        goChordTimerRef.current = null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const isTyping = isEditableTarget(e.target);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        clearGoChord();
        setShortcutsOpen(false);
        setQuickOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        clearGoChord();
        setQuickOpen(false);
        setShortcutsOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setSidebarCollapsed((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        clearGoChord();
        onLaunchVoiceTutor();
        return;
      }
      if (e.key === 'Escape') {
        clearGoChord();
        setShortcutsOpen(false);
        setQuickOpen(false);
        setDrawerOpen(false);
        setNotifOpen(false);
        return;
      }

      if (isTyping) return;

      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        clearGoChord();
        setQuickOpen(false);
        setShortcutsOpen((v) => !v);
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === 'ArrowLeft') {
          if (sectionHistoryIdxRef.current > 0) {
            e.preventDefault();
            sectionHistoryIdxRef.current -= 1;
            skipHistoryPushRef.current = true;
            setDrawerOpen(false);
            onNavigate(sectionHistoryRef.current[sectionHistoryIdxRef.current]);
          }
          return;
        }
        if (e.key === 'ArrowRight') {
          if (sectionHistoryIdxRef.current < sectionHistoryRef.current.length - 1) {
            e.preventDefault();
            sectionHistoryIdxRef.current += 1;
            skipHistoryPushRef.current = true;
            setDrawerOpen(false);
            onNavigate(sectionHistoryRef.current[sectionHistoryIdxRef.current]);
          }
          return;
        }
        const altEntry = ALT_NUMBER_NAV[e.key];
        if (altEntry) {
          e.preventDefault();
          clearGoChord();
          setDrawerOpen(false);
          onNavigate(altEntry.section);
        }
        return;
      }

      if (!e.altKey && !e.ctrlKey && !e.metaKey && !quickOpen && !shortcutsOpen) {
        const lower = e.key.toLowerCase();
        if (goChordActiveRef.current) {
          const targetEntry = GO_CHORD_NAV[lower];
          clearGoChord();
          if (targetEntry) {
            e.preventDefault();
            setDrawerOpen(false);
            onNavigate(targetEntry.section);
          }
          return;
        }
        if (lower === 'g' && !e.shiftKey) {
          e.preventDefault();
          goChordActiveRef.current = true;
          setGoChordActive(true);
          if (goChordTimerRef.current !== null) {
            window.clearTimeout(goChordTimerRef.current);
          }
          goChordTimerRef.current = window.setTimeout(() => {
            goChordActiveRef.current = false;
            setGoChordActive(false);
            goChordTimerRef.current = null;
          }, 1600);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (goChordTimerRef.current !== null) {
        window.clearTimeout(goChordTimerRef.current);
      }
    };
  }, [onLaunchVoiceTutor, onNavigate, quickOpen, shortcutsOpen]);

  const activeItem = useMemo(() => {
    const normalized = activeSection === 'gamification' ? 'achievements' : activeSection;
    return NAV_ITEMS.find((n) => n.id === normalized) ?? NAV_ITEMS[0];
  }, [activeSection]);

  // Keep browser tab title synced with the active study tool
  useEffect(() => {
    document.title = `${activeItem.label} · SCARVEX EDU AI`;
  }, [activeItem.label]);

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => item.id !== 'admin' || isVerifiedAdmin),
    [isVerifiedAdmin],
  );

  const filteredQuickItems = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return visibleNavItems;
    return visibleNavItems.filter((item) => item.label.toLowerCase().includes(q));
  }, [quickQuery, visibleNavItems]);

  const [savedSongs, setSavedSongs] = useState<StudySongRecord[]>([]);

  useEffect(() => {
    if (!quickOpen) return;
    let cancelled = false;
    loadUserSongs(user && !isGuest ? activeUid : null)
      .then((songs) => {
        if (!cancelled) setSavedSongs(songs);
      })
      .catch(() => {
        if (!cancelled) setSavedSongs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [quickOpen, user, isGuest, activeUid]);

  const unifiedSearchResults = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      id: string;
      kind: 'notes' | 'pdfs' | 'decks' | 'quizzes' | 'songs';
      badge: string;
      title: string;
      subtitle: string;
      section: NavSection;
    }> = [];

    if (searchCategory === 'all' || searchCategory === 'notes') {
      notes.forEach((n) => {
        if (
          n.title.toLowerCase().includes(q) ||
          n.subject.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q)
        ) {
          results.push({
            id: `note_${n.id}`,
            kind: 'notes',
            badge: 'Note',
            title: n.title,
            subtitle: `${n.subject} · ${n.content.slice(0, 60)}`,
            section: 'notes',
          });
        }
      });
    }

    if (searchCategory === 'all' || searchCategory === 'pdfs') {
      pdfs.forEach((p) => {
        if (p.title.toLowerCase().includes(q) || p.fileName.toLowerCase().includes(q)) {
          results.push({
            id: `pdf_${p.id}`,
            kind: 'pdfs',
            badge: 'PDF',
            title: p.title,
            subtitle: `${p.pageCount} pages · ${p.fileName}`,
            section: 'pdf',
          });
        }
      });
    }

    if (searchCategory === 'all' || searchCategory === 'decks') {
      decks.forEach((d) => {
        if (
          d.title.toLowerCase().includes(q) ||
          d.subject.toLowerCase().includes(q) ||
          d.description.toLowerCase().includes(q)
        ) {
          results.push({
            id: `deck_${d.id}`,
            kind: 'decks',
            badge: 'Deck',
            title: d.title,
            subtitle: `${d.subject} · ${d.cardCount} cards`,
            section: 'flashcards',
          });
        }
      });
    }

    if (searchCategory === 'all' || searchCategory === 'quizzes') {
      quizzes.forEach((qz) => {
        if (qz.title.toLowerCase().includes(q) || qz.difficulty.toLowerCase().includes(q)) {
          results.push({
            id: `quiz_${qz.id}`,
            kind: 'quizzes',
            badge: 'Quiz',
            title: qz.title,
            subtitle: `${qz.difficulty} · ${qz.totalQuestions} questions`,
            section: 'quizzes',
          });
        }
      });
    }

    if (searchCategory === 'all' || searchCategory === 'songs') {
      savedSongs.forEach((s) => {
        if (
          s.title.toLowerCase().includes(q) ||
          s.topic.toLowerCase().includes(q) ||
          s.subject.toLowerCase().includes(q)
        ) {
          results.push({
            id: `song_${s.id}`,
            kind: 'songs',
            badge: 'Song',
            title: s.title,
            subtitle: `${s.subject} · ${s.genre} · ${s.language}`,
            section: 'music_studio',
          });
        }
      });
    }

    return results.slice(0, 18);
  }, [quickQuery, searchCategory, notes, pdfs, decks, quizzes, savedSongs]);

  const unreadNotifCount = useMemo(() => {
    const unreadAchievements = notifications.filter((n) => !n.read).length;
    const pendingHomework = homeworkTasks.filter((h) => !h.done).length;
    return unreadAchievements + (pendingHomework > 0 ? 1 : 0);
  }, [notifications, homeworkTasks]);

  const overviewItems = visibleNavItems.filter((n) => n.group === 'overview');
  const learnItems = visibleNavItems.filter((n) => n.group === 'learn');
  const practiceItems = visibleNavItems.filter((n) => n.group === 'practice');
  const growItems = visibleNavItems.filter((n) => n.group === 'grow');
  const connectItems = visibleNavItems.filter((n) => n.group === 'connect');
  const coreItems = useMemo(
    () => [
      ...overviewItems,
      ...learnItems.slice(0, 6),
      ...practiceItems.slice(0, 4),
      ...growItems.slice(0, 5),
      ...connectItems.slice(0, 1),
    ],
    [overviewItems, learnItems, practiceItems, growItems, connectItems],
  );

  const [drawerQuery, setDrawerQuery] = useState('');

  const isMobileLockedView =
    viewport === 'mobile' && (activeSection === 'assistant' || activeSection === 'quizzes');

  const isMoreSectionActive =
    !['dashboard', 'assistant', 'quizzes', 'settings'].includes(activeSection) || drawerOpen;

  const isStudyGroupActive = [
    'study',
    'pdf',
    'notes',
    'flashcards',
    'quizzes',
    'paper_correction',
    'coding',
  ].includes(activeSection);

  const filteredDrawerGroups = useMemo(() => {
    const q = drawerQuery.trim().toLowerCase();
    const groups = [
      { title: 'Overview', items: overviewItems },
      { title: 'LEARN', items: learnItems },
      { title: 'PRACTICE', items: practiceItems },
      { title: 'GROW', items: growItems },
      { title: 'CONNECT', items: connectItems },
    ];
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter((i) => i.label.toLowerCase().includes(q)),
      }))
      .filter((g) => g.items.length > 0);
  }, [drawerQuery, overviewItems, learnItems, practiceItems, growItems, connectItems]);

  return (
    <div
      className={`w-full max-w-full h-dvh overflow-hidden bg-transparent text-[var(--text-primary)] flex transition-colors duration-200 ${
        viewport === 'mobile' ? 'flex-col' : 'flex-row'
      }`}
    >
      {/* DESKTOP SIDEBAR (240px frosted glass rail) */}
      {viewport === 'desktop' && (
        <motion.aside
          initial={false}
          animate={{ width: sidebarCollapsed ? 68 : 240 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="shrink-0 h-full scarvex-sidebar-glass flex flex-col overflow-hidden"
        >
          <div className="h-[52px] px-3 border-b border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="flex items-center gap-2.5 min-w-0 text-left group"
              >
                <img
                  src={SCARVEX_LOGO_URL}
                  alt="SCARVEX EDU AI"
                  className="w-7 h-7 rounded-[6px] object-cover border border-[var(--border)] shrink-0"
                />
                <div className="min-w-0 leading-none">
                  <span className="block font-display text-[13px] font-semibold tracking-[-0.02em] text-[var(--text)] whitespace-nowrap truncate">
                    SCARVEX EDU AI
                  </span>
                  <span className="block font-mono text-[9px] tracking-[0.1em] text-[var(--text-dim)] mt-0.5 whitespace-nowrap">
                    LEARN · PRACTICE · GROW
                  </span>
                </div>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              title={sidebarCollapsed ? 'Expand sidebar (Ctrl+\\)' : 'Collapse sidebar (Ctrl+\\)'}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] border border-transparent hover:border-[var(--border)] transition-colors mx-auto shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" strokeWidth={1.5} />
              ) : (
                <PanelLeftClose className="w-4 h-4" strokeWidth={1.5} />
              )}
            </button>
          </div>

          <nav
            onMouseLeave={() => setHoveredDesktopNav(null)}
            className="flex-1 overflow-y-auto px-2 py-3 space-y-4"
          >
            {[
              { title: '', items: overviewItems },
              { title: 'LEARN', items: learnItems },
              { title: 'PRACTICE', items: practiceItems },
              { title: 'GROW', items: growItems },
              { title: 'CONNECT', items: connectItems },
            ].map((section, sIdx) => (
              <div key={section.title || `overview-${sIdx}`} className="space-y-0.5">
                {!sidebarCollapsed && section.title && (
                  <p className="px-2.5 pb-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-dim)]">
                    {section.title}
                  </p>
                )}
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    activeSection === item.id ||
                    (item.id === 'achievements' && activeSection === 'gamification');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={sidebarCollapsed ? item.label : undefined}
                      onMouseEnter={() => setHoveredDesktopNav(item.id)}
                      onFocus={() => setHoveredDesktopNav(item.id)}
                      onClick={() => onNavigate(item.id)}
                      className={`relative w-full h-[34px] px-2.5 rounded-[6px] text-[13px] flex items-center gap-2.5 transition-colors duration-150 whitespace-nowrap ${
                        active
                          ? 'bg-[var(--card-hover)] text-[var(--text)] font-medium'
                          : hoveredDesktopNav === item.id
                            ? 'bg-[var(--card)] text-[var(--text)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card)]'
                      } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[var(--accent)]"
                        />
                      )}
                      <Icon
                        className={`w-4 h-4 shrink-0 ${active ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
                        strokeWidth={1.5}
                      />
                      {!sidebarCollapsed && (
                        <span className="truncate">{item.label}</span>
                      )}
                      {!sidebarCollapsed && item.id === 'flashcards' && totalDueFlashcards > 0 && (
                        <span className="ml-auto font-mono text-[11px] tabular-nums text-[var(--text-dim)]">
                          {totalDueFlashcards}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Master Certificate Progress Widget */}
          <SidebarMasterProgressWidget
            collapsed={sidebarCollapsed}
            activeSection={activeSection}
            onNavigate={onNavigate}
          />

          {/* Official Brand & Creator Links above Profile section */}
          <SidebarSocialLinks collapsed={sidebarCollapsed} />

          <div
            className={`p-2.5 border-t border-[var(--border-hairline)] flex items-center gap-2 shrink-0 ${
              sidebarCollapsed ? 'flex-col' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => setAvatarModalOpen(true)}
              title="Change profile picture"
              aria-label="Change profile picture"
              className="rounded-full shrink-0 hover:ring-2 hover:ring-[#FFFFFF] transition-all"
            >
              <UserAvatar
                src={avatarUrl}
                name={profile?.displayName}
                size="sm"
                shape="circle"
              />
            </button>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="flex-1 min-w-0 px-1 text-left scarvex-panel-blur-in group"
              >
                <p className="text-xs font-medium text-[var(--text-primary)] group-hover:underline truncate">
                  {profile?.displayName || 'Scholar'}
                </p>
                <p className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                  {profile?.xp ?? 0} XP · {profile?.streakDays ?? 1}d streak
                </p>
              </button>
            )}
            <button
              type="button"
              title="Sign Out"
              onClick={() => exitSession()}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </motion.aside>
      )}

      {/* TABLET COMPACT NAVIGATION RAIL (768px - 1199px) */}
      {viewport === 'tablet' && (
        <aside className="w-[76px] shrink-0 h-full scarvex-sidebar-glass flex flex-col items-center py-2.5 gap-1.5 overflow-hidden">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            title="SCARVEX EDU AI"
            className="w-10 h-10 rounded-xl overflow-hidden border border-[var(--glass-border)] shadow-[var(--clay-btn-sec-shadow)] mb-0.5 shrink-0"
          >
            <img
              src={SCARVEX_LOGO_URL}
              alt="SCARVEX EDU AI"
              className="w-full h-full object-cover"
            />
          </button>

          <nav className="flex-1 flex flex-col items-center gap-1 overflow-y-auto no-scrollbar w-full px-2">
            {coreItems.map((item) => {
              const Icon = item.icon;
              const active =
                activeSection === item.id ||
                (item.id === 'study' && isStudyGroupActive) ||
                (item.id === 'achievements' && activeSection === 'gamification');
              const shortLabel =
                item.id === 'v50_brain'
                  ? 'Brain'
                  : item.id === 'v50_knowledge'
                    ? 'Knowledge'
                    : item.id === 'v50_engineering'
                      ? 'Engineer'
                      : item.id === 'v50_creative'
                        ? 'Creative'
                        : item.id === 'v50_connect'
                          ? 'StudyNet'
                          : item.id === 'v50_cloud'
                            ? 'Cloud'
                            : item.id === 'v50_products'
                              ? 'Career'
                              : item.id === 'v40_ai'
                  ? 'Command'
                  : item.id === 'v40_edu'
                    ? 'Curriculum'
                    : item.id === 'v40_robotics'
                      ? 'Robotics'
                      : item.id === 'v40_creative'
                        ? 'Media'
                        : item.id === 'v40_ecosystem'
                          ? 'Ecosystem'
                          : item.id === 'ai_brain'
                  ? 'AI Brain'
                  : item.id === 'study_tools_v21'
                    ? 'Study Lab'
                    : item.id === 'productivity_v21'
                      ? 'Planner+'
                      : item.id === 'connect'
                        ? 'Connect'
                        : item.id === 'notebooks'
                          ? 'Notes AI'
                          : item.id === 'leaderboard'
                            ? 'Ranks'
                            : item.id === 'achievements'
                              ? 'Badges'
                              : item.id === 'certificates'
                                ? 'Certs'
                                : item.label.split(' ')[0];
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.93 }}
                  title={item.label}
                  onClick={() => onNavigate(item.id)}
                  className={`relative w-12 h-10 rounded-[6px] flex flex-col items-center justify-center gap-0.5 transition-colors shrink-0 ${
                    active
                      ? 'text-[var(--text)] bg-[var(--card-hover)] font-medium'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)]'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-[var(--accent)]"
                    />
                  )}
                  <Icon className="relative z-10 w-4 h-4" strokeWidth={1.5} />
                  <span className="relative z-10 text-[9px] leading-none truncate max-w-[46px]">
                    {shortLabel}
                  </span>
                </motion.button>
              );
            })}
            <button
              type="button"
              title="All Tools & Ecosystem"
              onClick={() => setDrawerOpen(true)}
              className="w-12 h-10 rounded-[6px] flex flex-col items-center justify-center gap-0.5 text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] transition-colors shrink-0"
            >
              <LayoutGrid className="w-4 h-4" strokeWidth={1.5} />
              <span className="text-[9px] leading-none">More</span>
            </button>
          </nav>

          {/* Floating Master Certificate Progress Ring on Tablet Rail */}
          <SidebarMasterProgressWidget
            collapsed={true}
            activeSection={activeSection}
            onNavigate={onNavigate}
          />

          {/* Official Brand & Creator Links above Tablet Profile button */}
          <SidebarSocialLinks collapsed={true} />

          <button
            type="button"
            title="Profile & Settings"
            onClick={() => onNavigate('settings')}
            className={`relative w-10 h-10 rounded-[6px] flex items-center justify-center transition-colors shrink-0 ${
              activeSection === 'settings'
                ? 'bg-[var(--card-hover)] text-[var(--text)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)]'
            }`}
          >
            {activeSection === 'settings' && (
              <span
                aria-hidden="true"
                className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-[var(--accent)]"
              />
            )}
            {avatarUrl ? (
              <UserAvatar
                src={avatarUrl}
                name={profile?.displayName}
                size="xs"
                shape="circle"
                className={activeSection === 'settings' ? 'border-[var(--accent)]' : ''}
              />
            ) : (
              <Settings className="w-4 h-4" strokeWidth={1.5} />
            )}
          </button>
        </aside>
      )}

      {/* MAIN CONTENT VIEWPORT */}
      <div className="flex-1 min-w-0 h-full min-h-0 flex flex-col overflow-hidden">
        {/* TOP HEADER BAR (52px sticky — Breadcrumb | ⌘K | XP | Light/Dark Toggle) */}
        <header
          className={`shrink-0 z-30 h-[52px] scarvex-header-glass flex items-center justify-between gap-3 ${
            viewport === 'mobile' ? 'px-3 pt-safe' : 'px-6'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {viewport === 'mobile' ? (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="flex items-center gap-2 shrink-0"
                >
                  <img
                    src={SCARVEX_LOGO_URL}
                    alt="SCARVEX"
                    className="w-6 h-6 rounded-[6px] object-cover border border-[var(--border)]"
                  />
                  <span className="font-display text-[13px] font-semibold tracking-[-0.02em] text-[var(--text)] whitespace-nowrap">
                    SCARVEX
                  </span>
                </button>
                <span className="text-[var(--border-strong)]" aria-hidden="true">
                  /
                </span>
                <span className="text-xs font-medium text-[var(--text-muted)] truncate">
                  {activeItem.label}
                </span>
              </>
            ) : (
              <div className="flex items-center gap-2 text-[13px] min-w-0">
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="text-[var(--text-muted)] hover:text-[var(--text)] transition-colors whitespace-nowrap"
                >
                  {activeItem.group === 'overview'
                    ? 'Home'
                    : activeItem.group.toUpperCase()}
                </button>
                <span className="text-[var(--border-strong)]" aria-hidden="true">
                  /
                </span>
                <h1 className="font-display text-[13px] font-semibold text-[var(--text)] truncate">
                  {activeItem.label}
                </h1>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Desktop ⌘K Command Palette Trigger */}
            <button
              type="button"
              onClick={() => {
                setShortcutsOpen(false);
                setQuickOpen(true);
              }}
              aria-label="Global search and command palette"
              title="Command Palette (Ctrl+K)"
              className="h-8 px-2.5 rounded-[6px] bg-[var(--card)] hover:bg-[var(--card-hover)] border border-[var(--border)] hover:border-[var(--border-strong)] text-xs text-[var(--text-muted)] hover:text-[var(--text)] inline-flex items-center gap-2 transition-colors"
            >
              <Search className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
              <span className="hidden md:inline whitespace-nowrap">Search</span>
              <kbd className="hidden md:inline font-mono text-[10px] text-[var(--text-dim)] px-1 py-0.5 rounded-[4px] bg-[var(--surface)] border border-[var(--border)] leading-none">
                ⌘K
              </kbd>
            </button>

            {/* Mono XP Counter */}
            <button
              type="button"
              onClick={() => onNavigate('progress')}
              title="View progress and XP breakdown"
              className="hidden sm:inline-flex h-8 px-2.5 rounded-[6px] bg-[var(--card)] hover:bg-[var(--card-hover)] border border-[var(--border)] hover:border-[var(--border-strong)] items-center font-mono text-[11px] font-medium text-[var(--text)] tabular-nums whitespace-nowrap transition-colors"
            >
              {(profile?.xp ?? 0).toLocaleString()} XP
            </button>

            {/* Light (Blue/White) / Dark (Purple/Black) Toggle */}
            <button
              type="button"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              aria-label={theme === 'light' ? 'Switch to Dark purple mode' : 'Switch to Light blue mode'}
              title={theme === 'light' ? 'Dark mode (Purple)' : 'Light mode (Blue)'}
              className="w-8 h-8 rounded-[6px] bg-[var(--card)] hover:bg-[var(--card-hover)] border border-[var(--border)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
            >
              {theme === 'light' ? (
                <Moon className="w-3.5 h-3.5" strokeWidth={1.5} />
              ) : (
                <Sun className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
            </button>

            {/* Accessibility Reduced Motion Toggle */}
            <button
              type="button"
              onClick={() => setReducedMotion((r) => !r)}
              aria-pressed={reducedMotion}
              aria-label={reducedMotion ? 'Enable standard animations' : 'Enable reduced motion'}
              title={reducedMotion ? 'Reduced motion ON — tap to restore animations' : 'Reduce motion for accessibility & battery'}
              className={`hidden sm:flex w-8 h-8 rounded-[6px] border items-center justify-center transition-colors ${
                reducedMotion
                  ? 'bg-[var(--accent-subtle)] border-[var(--accent)] text-[var(--accent)]'
                  : 'bg-[var(--card)] hover:bg-[var(--card-hover)] border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <Wind className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>

            <button
              type="button"
              onClick={() => void toggleOfflineMode(!offlineMode)}
              aria-pressed={offlineMode}
              title={
                offlineMode
                  ? 'Offline Mode active — click to reconnect and sync IndexedDB queue to cloud'
                  : !isNetworkOnline
                    ? 'Device is offline — changes are queued in IndexedDB and will auto-sync on reconnect'
                    : 'Online — click to switch to Global Offline Mode (IndexedDB study mode)'
              }
              className={`h-8 px-2 rounded-[6px] border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                offlineMode || !isNetworkOnline
                  ? 'bg-[var(--card-hover)] border-[var(--border-strong)] text-[var(--text)]'
                  : 'bg-[var(--card)] hover:bg-[var(--card-hover)] border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {isSyncingCloud ? (
                <RefreshCw className="w-3.5 h-3.5 text-[var(--accent)] animate-spin shrink-0" strokeWidth={1.5} />
              ) : offlineMode || !isNetworkOnline ? (
                <WifiOff className="w-3.5 h-3.5 text-[var(--text)] shrink-0" strokeWidth={1.5} />
              ) : (
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" aria-hidden="true" />
              )}
              <span className="hidden lg:inline text-[11px]">
                {isSyncingCloud ? 'Syncing' : offlineMode || !isNetworkOnline ? 'Offline' : 'Online'}
              </span>
              {pendingSyncCount > 0 && (
                <span className="font-mono text-[10px] tabular-nums px-1 py-0.5 rounded-[4px] bg-[var(--accent)] text-white leading-none">
                  {pendingSyncCount}
                </span>
              )}
            </button>

            {pendingSyncCount > 0 && !offlineMode && isNetworkOnline && !isSyncingCloud && (
              <button
                type="button"
                onClick={() => void syncNow()}
                title={`Sync ${pendingSyncCount} queued offline changes to cloud now`}
                className="h-8 px-2.5 rounded-[6px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                <span className="hidden md:inline">Sync</span>
              </button>
            )}

            <PWAInstallButton variant="topbar" />

            {viewport === 'mobile' && (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onLaunchVoiceTutor();
                }}
                aria-label="Open Live Voice Tutor"
                title="Live Voice Tutor"
                className="w-8 h-8 rounded-[6px] bg-[var(--card)] hover:bg-[var(--card-hover)] border border-[var(--border)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
              >
                <Mic className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setQuickOpen(false);
                setShortcutsOpen((v) => !v);
              }}
              aria-label="Keyboard shortcuts guide"
              aria-expanded={shortcutsOpen}
              title="Keyboard Shortcuts (?)"
              className={`hidden sm:flex w-8 h-8 rounded-[6px] border items-center justify-center transition-colors ${
                shortcutsOpen
                  ? 'bg-[var(--card-hover)] border-[var(--accent)] text-[var(--text)]'
                  : 'bg-[var(--card)] hover:bg-[var(--card-hover)] border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>

            {/* Notifications Bell */}
            <div ref={notifMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                aria-expanded={notifOpen}
                title="Notifications & Study Reminders"
                className={`relative w-8 h-8 rounded-[6px] border flex items-center justify-center transition-colors ${
                  notifOpen
                    ? 'bg-[var(--card-hover)] border-[var(--border-strong)] text-[var(--text)]'
                    : 'bg-[var(--card)] hover:bg-[var(--card-hover)] border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Bell className="w-3.5 h-3.5" strokeWidth={1.5} />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--accent)] text-white font-mono text-[9px] font-semibold flex items-center justify-center tabular-nums leading-none">
                    {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.94, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -6 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 mt-2 w-80 max-w-[90vw] scarvex-clay-glass p-3 space-y-2.5 z-50 origin-top-right"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
                      <span className="text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5">
                        <Bell className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.5} />
                        Notifications
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onNavigate('settings');
                        }}
                        className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
                      >
                        Preferences
                      </button>
                    </div>

                    <div className="max-h-72 overflow-y-auto space-y-1.5">
                      {notifications.slice(0, 6).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            void markNotificationRead(n.id);
                            setNotifOpen(false);
                            onNavigate(n.type === 'certificate_unlocked' ? 'certificates' : 'achievements');
                          }}
                          className={`w-full p-2.5 rounded-[6px] border text-left transition-colors hover:bg-[var(--card-hover)] ${
                            n.read
                              ? 'bg-[var(--surface)] border-[var(--border)] opacity-75'
                              : 'bg-[var(--card)] border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-medium text-[var(--text)] truncate">
                              {n.title}
                            </p>
                            {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />}
                          </div>
                          <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 mt-0.5">
                            {n.message}
                          </p>
                        </button>
                      ))}

                      {homeworkTasks.filter((h) => !h.done).slice(0, 3).map((hw) => (
                        <button
                          key={hw.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            onNavigate('planner');
                          }}
                          className="w-full p-2.5 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] text-left transition-colors"
                        >
                          <p className="studio-eyebrow">Pending Homework</p>
                          <p className="text-xs font-medium text-[var(--text)] truncate mt-0.5">
                            {hw.title}
                          </p>
                          <p className="text-[10px] text-[var(--text-dim)] font-mono">
                            {hw.subject} · Due {hw.dueDate}
                          </p>
                        </button>
                      ))}

                      {events.filter((ev) => !ev.completed).slice(0, 2).map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            onNavigate('planner');
                          }}
                          className="w-full p-2.5 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] text-left transition-colors"
                        >
                          <p className="studio-eyebrow">Upcoming Block</p>
                          <p className="text-xs font-medium text-[var(--text)] truncate mt-0.5">
                            {ev.title}
                          </p>
                          <p className="text-[10px] text-[var(--text-dim)] font-mono">
                            {ev.date} · {ev.startTime} ({ev.durationMin}m)
                          </p>
                        </button>
                      ))}

                      {notifications.length === 0 &&
                        homeworkTasks.filter((h) => !h.done).length === 0 &&
                        events.filter((ev) => !ev.completed).length === 0 && (
                          <p className="text-xs text-[var(--text-dim)] text-center py-5">
                            No pending reminders.
                          </p>
                        )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {viewport !== 'mobile' && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('leaderboard')}
                  title="Open Global Leaderboard"
                  className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] tabular-nums whitespace-nowrap inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trophy className="w-3.5 h-3.5 text-[var(--text-primary)]" />
                  {profile?.xp ?? 0} XP
                </button>
                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => onNavigate('settings')}
                  title={accountRole === 'teacher' ? 'Teacher Portal · Profile & Settings' : 'Student Portal · Profile & Settings'}
                  className="min-h-[36px] px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition-colors"
                >
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                    {accountRole === 'teacher' ? (
                      <School className="w-3 h-3 text-[var(--text-primary)]" />
                    ) : (
                      <GraduationCap className="w-3 h-3 text-[var(--text-primary)]" />
                    )}
                    {accountRole === 'teacher' ? 'Teacher' : 'Student'}
                  </span>
                  <span className="w-px h-3.5 bg-[var(--border-hairline)]" aria-hidden="true" />
                  <span>{profile?.displayName?.split(' ')[0] || 'Profile'}</span>
                </motion.button>
              </>
            )}
          </div>
        </header>

        {/* Guest Mode Local-Only Banner (compact single line on mobile) */}
        {isGuest && (
          <div className="shrink-0 px-3 sm:px-6 py-1.5 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 text-[11px] sm:text-xs">
            <span className="text-[var(--text-secondary)] truncate">
              {accountRole === 'teacher' ? 'Teacher Guest Mode' : 'Student Guest Mode'} — saved locally. Sign up to sync.
            </span>
            <button
              type="button"
              onClick={() => exitSession()}
              className="px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-md bg-[var(--text-primary)] text-[var(--bg-canvas)] hover:opacity-90 font-semibold whitespace-nowrap shrink-0 transition-opacity"
            >
              Sign Up
            </button>
          </div>
        )}

        {syncNotice && (
          <div className="shrink-0 px-3 sm:px-6 py-1.5 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
            <span className="truncate">{syncNotice}</span>
            <button
              type="button"
              onClick={clearSyncNotice}
              className="text-[#D0D0D0] hover:underline whitespace-nowrap font-medium"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Active Study Mode Focus Banner */}
        {studyMode?.active && (
          <div className="shrink-0 px-3 sm:px-6 py-2 bg-[#FFFFFF] text-[#000000] border-b border-[#292929] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span className="font-bold uppercase tracking-wider shrink-0">Study Mode:</span>
              <span className="font-semibold truncate">
                {studyMode.subject} — {studyMode.goal}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('study_locker')}
                className="px-2.5 py-1 rounded-md bg-[#000000] text-[#FFFFFF] text-[11px] font-semibold"
              >
                Open Checklist
              </button>
              <button
                type="button"
                onClick={() => void stopStudyMode(false)}
                className="px-2.5 py-1 rounded-md border border-[#000000] text-[#000000] text-[11px] font-semibold hover:bg-[#E4E4E7]"
              >
                Emergency Exit
              </button>
            </div>
          </div>
        )}

        {/* Active View Content with Reliable Full-Height Scrolling & Subtle Ambient Canvas */}
        <main
          ref={mainScrollRef}
          className={`relative flex-1 min-w-0 min-h-0 bg-transparent ${
            viewport === 'mobile'
              ? isMobileLockedView
                ? 'overflow-hidden px-3 pt-2.5 pb-2 flex flex-col'
                : 'overflow-y-auto overscroll-y-contain px-3 pt-3 pb-5'
              : viewport === 'tablet'
                ? 'overflow-y-auto overscroll-y-contain px-5 py-5 pb-24'
                : 'overflow-y-auto overscroll-y-contain px-8 2xl:px-10 py-6 pb-24'
          }`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 opacity-35 scarvex-ambient-grid z-0"
          />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className={`relative z-10 max-w-[1440px] 2xl:max-w-[1580px] mx-auto w-full min-w-0 ${
                isMobileLockedView ? 'h-full min-h-0 flex flex-col flex-1' : ''
              }`}
            >
              {children}
              {viewport !== 'mobile' && activeSection !== 'settings' && activeSection !== 'dashboard' && (
                <AppFooterAttribution />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* MOBILE FLOATING CLAY-GLASS DOCK (<768px) — Home | Quiz | [AI TUTOR] | More | Profile */}
        {viewport === 'mobile' && (
          <nav
            aria-label="Mobile Navigation"
            className="shrink-0 z-40 px-2.5 pt-1 pb-2 pb-safe bg-transparent overflow-visible"
          >
            <div className="scarvex-dock-glass rounded-[22px] grid grid-cols-5 items-center h-[64px] px-1.5 relative overflow-visible">
              {/* 1. Home */}
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onNavigate('dashboard');
                }}
                aria-current={activeSection === 'dashboard' && !drawerOpen ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-all active:scale-95 touch-manipulation ${
                  activeSection === 'dashboard' && !drawerOpen
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-muted)] active:text-[var(--text)]'
                }`}
              >
                {activeSection === 'dashboard' && !drawerOpen && (
                  <motion.span
                    layoutId="mobile-dock-indicator"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-x-1 inset-y-1.5 rounded-2xl scarvex-pill-active"
                  />
                )}
                <Home className="w-[19px] h-[19px] relative z-10" />
                <span className="relative z-10 text-[10px] font-semibold tracking-tight leading-none">
                  Home
                </span>
              </button>

              {/* 2. Quiz */}
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onNavigate('quizzes');
                }}
                aria-current={activeSection === 'quizzes' && !drawerOpen ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-all active:scale-95 touch-manipulation ${
                  activeSection === 'quizzes' && !drawerOpen
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-muted)] active:text-[var(--text)]'
                }`}
              >
                {activeSection === 'quizzes' && !drawerOpen && (
                  <motion.span
                    layoutId="mobile-dock-indicator"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-x-1 inset-y-1.5 rounded-2xl scarvex-pill-active"
                  />
                )}
                <ClipboardCheck className="w-[19px] h-[19px] relative z-10" />
                <span className="relative z-10 text-[10px] font-semibold tracking-tight leading-none">
                  Quiz
                </span>
              </button>

              {/* 3. AI TUTOR — Raised Electric-Blue Clay Orb Centerpiece */}
              <button
                type="button"
                aria-label="Open AI Tutor"
                aria-current={activeSection === 'assistant' && !drawerOpen ? 'page' : undefined}
                onClick={() => {
                  setDrawerOpen(false);
                  onNavigate('assistant');
                }}
                className="relative z-30 -mt-5 flex flex-col items-center justify-center gap-1 min-h-[64px] w-full rounded-2xl touch-manipulation active:scale-95 transition-transform cursor-pointer select-none"
              >
                <span className="relative flex items-center justify-center">
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute rounded-full transition-all ${
                      activeSection === 'assistant' && !drawerOpen
                        ? '-inset-[4px] border-2 border-[var(--accent)] opacity-90'
                        : '-inset-[3px] scarvex-orb-ring opacity-70'
                    }`}
                  />
                  <span
                    className={`relative w-[50px] h-[50px] rounded-full flex items-center justify-center border-2 border-white/40 bg-[var(--accent)] text-white shadow-[var(--clay-btn-shadow)] transition-transform ${
                      activeSection === 'assistant' && !drawerOpen ? 'scale-105' : ''
                    }`}
                  >
                    <Bot className="w-[22px] h-[22px]" />
                  </span>
                </span>
                <span
                  className={`text-[10px] font-semibold tracking-tight leading-none whitespace-nowrap ${
                    activeSection === 'assistant' && !drawerOpen
                      ? 'text-[var(--accent)]'
                      : 'text-[var(--text)]'
                  }`}
                >
                  AI Tutor
                </span>
              </button>

              {/* 4. More (All Study Tools, Notebooks, Flashcards, Games, etc.) */}
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                aria-expanded={drawerOpen}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-all active:scale-95 touch-manipulation ${
                  isMoreSectionActive
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-muted)] active:text-[var(--text)]'
                }`}
              >
                {isMoreSectionActive && (
                  <motion.span
                    layoutId="mobile-dock-indicator"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-x-1 inset-y-1.5 rounded-2xl scarvex-pill-active"
                  />
                )}
                <span className="relative z-10">
                  <LayoutGrid
                    className={`w-[19px] h-[19px] transition-transform duration-200 ${
                      drawerOpen ? 'rotate-45 text-[var(--accent)]' : ''
                    }`}
                  />
                  {totalDueFlashcards > 0 && !drawerOpen && (
                    <span className="absolute -top-1.5 -right-2 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[var(--accent)] text-white font-mono text-[8px] font-bold flex items-center justify-center tabular-nums leading-none">
                      {totalDueFlashcards > 99 ? '99' : totalDueFlashcards}
                    </span>
                  )}
                </span>
                <span className="relative z-10 text-[10px] font-semibold tracking-tight leading-none">
                  More
                </span>
              </button>

              {/* 5. Profile */}
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onNavigate('settings');
                }}
                aria-current={activeSection === 'settings' && !drawerOpen ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-all active:scale-95 touch-manipulation ${
                  activeSection === 'settings' && !drawerOpen
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-muted)] active:text-[var(--text)]'
                }`}
              >
                {activeSection === 'settings' && !drawerOpen && (
                  <motion.span
                    layoutId="mobile-dock-indicator"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-x-1 inset-y-1.5 rounded-2xl scarvex-pill-active"
                  />
                )}
                {avatarUrl ? (
                  <span className="relative z-10 flex items-center justify-center">
                    <UserAvatar
                      src={avatarUrl}
                      name={profile?.displayName}
                      size="2xs"
                      shape="circle"
                      className={
                        activeSection === 'settings' && !drawerOpen
                          ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                          : 'border-[var(--border-strong)]'
                      }
                    />
                  </span>
                ) : (
                  <User className="w-[19px] h-[19px] relative z-10" />
                )}
                <span className="relative z-10 text-[10px] font-semibold tracking-tight leading-none">
                  Profile
                </span>
              </button>
            </div>
          </nav>
        )}
      </div>

      {/* FLOATING VOICE TUTOR BUTTON (Desktop & Tablet only; Mobile uses raised center AI Tutor button) */}
      {viewport !== 'mobile' && activeSection !== 'assistant' && (
        <button
          type="button"
          onClick={onLaunchVoiceTutor}
          aria-label="Start Voice Tutor"
          className="fixed z-40 right-6 bottom-6 h-10 px-4 rounded-[6px] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] border border-[var(--border-strong)] hover:border-[var(--accent)] flex items-center justify-center gap-2 text-xs font-medium transition-colors duration-150"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" aria-hidden="true" />
          <Mic className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
          <span className="whitespace-nowrap">Voice Tutor</span>
        </button>
      )}

      {/* ALL MODULES DRAWER / BOTTOM SHEET (Mobile & Tablet) */}
      <AnimatePresence>
        {drawerOpen && (
          <div className="fixed inset-0 z-50 flex items-end md:items-center md:justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setDrawerOpen(false)}
              className="absolute inset-0 bg-black/75"
            />
            <motion.div
              initial={
                viewport === 'mobile'
                  ? { y: '100%', opacity: 0.85, filter: 'blur(4px)' }
                  : { x: '100%', opacity: 0.85, filter: 'blur(4px)' }
              }
              animate={
                viewport === 'mobile'
                  ? { y: 0, opacity: 1, filter: 'blur(0px)' }
                  : { x: 0, opacity: 1, filter: 'blur(0px)' }
              }
              exit={
                viewport === 'mobile'
                  ? { y: '100%', opacity: 0.6, filter: 'blur(4px)' }
                  : { x: '100%', opacity: 0.6, filter: 'blur(4px)' }
              }
              transition={{ type: 'spring', stiffness: 320, damping: 30, mass: 0.9 }}
              drag={viewport === 'mobile' ? 'y' : false}
              dragControls={sheetDragControls}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.04, bottom: 0.36 }}
              onDragEnd={(_, info) => {
                if (viewport === 'mobile' && (info.offset.y > 90 || info.velocity.y > 520)) {
                  setDrawerOpen(false);
                }
              }}
              className={`relative z-10 bg-[var(--bg-surface)] border-[var(--border-hairline)] overflow-y-auto ${
                viewport === 'mobile'
                  ? 'w-full max-h-[82dvh] rounded-t-3xl border-t px-5 pt-3 pb-8'
                  : 'w-[350px] h-dvh border-l p-5'
              }`}
            >
              {viewport === 'mobile' && (
                <div
                  onPointerDown={(e) => sheetDragControls.start(e)}
                  className="py-2 -mt-2 mb-2 touch-none cursor-grab active:cursor-grabbing"
                >
                  <div className="w-10 h-1 bg-[var(--border-strong)] rounded-full mx-auto" />
                </div>
              )}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <img
                    src={SCARVEX_LOGO_URL}
                    alt="SCARVEX"
                    className="w-7 h-7 rounded-lg object-cover border border-[#292929]"
                  />
                  <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    All SCARVEX Tools
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mb-3">
                <div className="flex items-center gap-2 px-3 h-10 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <input
                    value={drawerQuery}
                    onChange={(e) => setDrawerQuery(e.target.value)}
                    placeholder="Filter tools (Quiz, PDF Lab, Focus, Coding...)"
                    className="flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                  {drawerQuery && (
                    <button
                      type="button"
                      onClick={() => setDrawerQuery('')}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Reorganized Feature Hub: Recently Added Spotlight, Favorites, Recently Viewed & Categories */}
              {!drawerQuery.trim() && (
                <div className="mb-4 space-y-3">
                  {/* Recently Added Spotlight */}
                  <div className="rounded-2xl bg-[#111111] border border-[#292929] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#FFFFFF]">
                        Recently Added Modules
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#FFFFFF] text-[#000000] text-[9px] font-mono font-bold">
                        NEW
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {FEATURE_HUB_MODULES.filter((m) => m.isNew).map((mod) => {
                        const isFav = favoriteModules.includes(mod.id);
                        return (
                          <div
                            key={mod.id}
                            className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#181818] border border-[#292929] hover:border-[#FFFFFF]"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onNavigate(mod.id);
                                setDrawerOpen(false);
                              }}
                              className="flex-1 text-left min-w-0"
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-[#FFFFFF] truncate">
                                  {mod.label}
                                </span>
                                <span className="text-[9px] font-mono text-[#A1A1AA]">
                                  {mod.releasedAt}
                                </span>
                              </div>
                              <p className="text-[10px] text-[#A1A1AA] line-clamp-1">
                                {mod.description}
                              </p>
                            </button>
                            <button
                              type="button"
                              aria-label="Pin favorite"
                              onClick={() =>
                                setFavoriteModules(
                                  toggleFavoriteModule(activeUid, mod.id) as NavSection[],
                                )
                              }
                              className="p-1.5 text-[#A1A1AA] hover:text-[#FFFFFF]"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${isFav ? 'fill-[#FFFFFF] text-[#FFFFFF]' : ''}`}
                              />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Pinned Favorites */}
                  {favoriteModules.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-mono uppercase text-[#A1A1AA]">Favorites</p>
                      <div className="flex flex-wrap gap-1.5">
                        {favoriteModules.map((id) => {
                          const meta = FEATURE_HUB_MODULES.find((m) => m.id === id);
                          if (!meta) return null;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => {
                                onNavigate(id);
                                setDrawerOpen(false);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#FFFFFF] text-[#000000] text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Star className="w-3 h-3 fill-[#000000]" />
                              {meta.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Recently Viewed */}
                  {recentModules.length > 1 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-mono uppercase text-[#A1A1AA]">Recently Viewed</p>
                      <div className="flex flex-wrap gap-1.5">
                        {recentModules.slice(0, 5).map((id) => {
                          const nav = NAV_ITEMS.find((n) => n.id === id);
                          if (!nav) return null;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => {
                                onNavigate(id);
                                setDrawerOpen(false);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] text-[11px] text-[#E4E4E7]"
                            >
                              {nav.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Category Filter Pills */}
                  <div className="flex gap-1 overflow-x-auto pb-1">
                    {FEATURE_HUB_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setHubCategory(cat)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap border ${
                          hubCategory === cat
                            ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-semibold'
                            : 'bg-[#181818] text-[#A1A1AA] border-[#292929]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Categorized Module Cards */}
                  {hubCategory !== 'All' && (
                    <div className="space-y-1.5">
                      {FEATURE_HUB_MODULES.filter((m) => {
                        if (studyMode?.active && studyMode.hideDistractingModules && m.distracting) {
                          return false;
                        }
                        return m.category === hubCategory;
                      }).map((mod) => (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => {
                            onNavigate(mod.id);
                            setDrawerOpen(false);
                          }}
                          className="w-full text-left p-2.5 rounded-xl bg-[#181818] border border-[#292929] hover:border-[#FFFFFF]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#FFFFFF]">{mod.label}</span>
                            {mod.status && (
                              <span className="text-[9px] font-mono uppercase text-[#A1A1AA]">
                                {mod.status}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#A1A1AA] mt-0.5">{mod.description}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-4">
                {filteredDrawerGroups.map((group) => (
                  <div key={group.title} className="space-y-2">
                    <p className="text-xs text-[var(--text-muted)] font-medium">{group.title}</p>
                    <div className="grid grid-cols-2 gap-2">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeSection === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              onNavigate(item.id);
                              setDrawerOpen(false);
                              setDrawerQuery('');
                            }}
                            className={`min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center gap-2.5 text-xs font-medium transition-colors ${
                              active
                                ? 'bg-[#FFFFFF] border-[#808080] text-[#000000]'
                                : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#52525B]'
                            }`}
                          >
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                active ? 'text-white' : 'text-[#D0D0D0]'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    exitSession();
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  {isGuest ? 'Exit Guest & Sign In' : 'Sign Out'}
                </button>

                <div className="pt-2 border-t border-[var(--border-hairline)]">
                  <AppFooterAttribution compact />
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* GLOBAL QUICK JUMP & INSTANT ASK AI PALETTE (Cmd/Ctrl+K) */}
      <AnimatePresence>
        {quickOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setQuickOpen(false)}
              className="absolute inset-0 bg-black/75"
            />
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-full max-w-lg rounded-[10px] bg-[var(--card)] border border-[var(--border-strong)] overflow-hidden"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = quickQuery.trim();
                  const selectableTools =
                    searchCategory === 'all' || searchCategory === 'tools'
                      ? filteredQuickItems
                      : [];
                  const highlighted = selectableTools[quickActiveIdx];
                  if (highlighted && (!trimmed || selectableTools.length > 0)) {
                    onNavigate(highlighted.id);
                    setQuickOpen(false);
                    setQuickQuery('');
                    return;
                  }
                  if (!trimmed) return;
                  if (onQuickAskAi) {
                    onQuickAskAi(trimmed);
                  }
                  setQuickOpen(false);
                  setQuickQuery('');
                }}
                className="flex items-center gap-3 px-4 h-12 border-b border-[var(--border-hairline)]"
              >
                <Search className="w-4 h-4 text-[#D0D0D0]" />
                <input
                  autoFocus
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  onKeyDown={(e) => {
                    const selectableTools =
                      searchCategory === 'all' || searchCategory === 'tools'
                        ? filteredQuickItems
                        : [];
                    if (e.key === 'ArrowDown' && selectableTools.length > 0) {
                      e.preventDefault();
                      setQuickActiveIdx((i) => (i + 1) % selectableTools.length);
                    } else if (e.key === 'ArrowUp' && selectableTools.length > 0) {
                      e.preventDefault();
                      setQuickActiveIdx(
                        (i) => (i - 1 + selectableTools.length) % selectableTools.length,
                      );
                    }
                  }}
                  placeholder="Search tools, notes, PDFs, flashcards, quizzes, songs or ask AI..."
                  className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setQuickOpen(false)}
                  className="text-xs font-mono text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  ESC
                </button>
              </form>

              {/* Unified Search Category Filter Strip */}
              <div className="px-3 py-2 border-b border-[var(--border-hairline)] flex items-center gap-1 overflow-x-auto">
                {(
                  [
                    ['all', 'All'],
                    ['tools', 'Tools'],
                    ['notes', 'Notes'],
                    ['pdfs', 'PDFs'],
                    ['decks', 'Decks'],
                    ['quizzes', 'Quizzes'],
                    ['songs', 'Songs'],
                  ] as const
                ).map(([cat, label]) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSearchCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                      searchCategory === cat
                        ? 'bg-[#FFFFFF] text-[#000000]'
                        : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="max-h-[360px] overflow-y-auto p-2 space-y-1">
                {quickQuery.trim() && onQuickAskAi && (
                  <button
                    type="button"
                    onClick={() => {
                      onQuickAskAi(quickQuery.trim());
                      setQuickOpen(false);
                      setQuickQuery('');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-sm text-[var(--text-primary)] flex items-center gap-3 transition-colors text-left"
                  >
                    <Sparkles className="w-4 h-4 text-[#D0D0D0] shrink-0" />
                    <span className="truncate">
                      Ask AI Tutor: <strong className="font-semibold">“{quickQuery.trim()}”</strong>
                    </span>
                  </button>
                )}

                {unifiedSearchResults.length > 0 && (
                  <div className="pt-1 pb-1.5 space-y-1">
                    <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Your Study Library ({unifiedSearchResults.length})
                    </p>
                    {unifiedSearchResults.map((hit) => (
                      <button
                        key={hit.id}
                        type="button"
                        onClick={() => {
                          onNavigate(hit.section);
                          setQuickOpen(false);
                          setQuickQuery('');
                        }}
                        className="w-full px-3 py-2 rounded-lg text-left hover:bg-[var(--bg-elevated)] flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {hit.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            {hit.subtitle}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-[#222222] text-[#FFFFFF] text-[10px] font-mono shrink-0">
                          {hit.badge}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {(searchCategory === 'all' || searchCategory === 'tools') &&
                  filteredQuickItems.map((item, idx) => {
                    const Icon = item.icon;
                    const isHighlighted = idx === quickActiveIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setQuickActiveIdx(idx)}
                        onClick={() => {
                          onNavigate(item.id);
                          setQuickOpen(false);
                          setQuickQuery('');
                        }}
                        className={`w-full h-10 px-3 rounded-lg text-sm flex items-center justify-between gap-3 transition-colors border ${
                          isHighlighted
                            ? 'bg-[#222222] border-[#808080] text-[#FFFFFF]'
                            : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Icon className="w-4 h-4 text-[#D0D0D0] shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {isHighlighted && (
                          <span className="font-mono text-[10px] text-[#A1A1AA] shrink-0">↵</span>
                        )}
                      </button>
                    );
                  })}
              </div>
              <div className="px-4 py-2 border-t border-[#292929] bg-[#111111] flex items-center justify-between text-[11px] text-[#71717A] font-mono">
                <span>↑/↓ Select · ↵ Open</span>
                <span>Press ? for all shortcuts</span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Keyboard Shortcuts Reference Modal (?) */}
      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <ProfilePictureModal
        open={avatarModalOpen}
        onClose={() => setAvatarModalOpen(false)}
      />

      {/* Subtle Monochrome Go-To Chord Toast */}
      <AnimatePresence>
        {goChordActive && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.14 }}
            className="fixed bottom-4 left-4 z-50 px-3.5 py-2 rounded-xl bg-[#181818] border border-[#52525B] text-[#FFFFFF] shadow-2xl flex items-center gap-2.5 text-xs font-mono"
            role="status"
            aria-live="polite"
          >
            <span className="px-1.5 py-0.5 rounded bg-[#FFFFFF] text-[#000000] font-semibold text-[11px]">
              G
            </span>
            <span className="text-[#A1A1AA]">
              H Home · F Flashcards · Q Quizzes · N Notes · A Tutor · B Brain · S Settings
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
