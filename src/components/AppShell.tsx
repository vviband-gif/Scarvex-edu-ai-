import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardCheck,
  GraduationCap,
  Home,
  Keyboard,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  Mic,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  School,
  Search,
  Settings,
  Sparkles,
  Star,
  Sun,
  Trophy,
  User,
  WifiOff,
  Wind,
  X,
  Bot,
} from 'lucide-react';
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { useStudy } from '../context/StudyContext';
import {
  ALT_NUMBER_NAV,
  GO_CHORD_NAV,
  isEditableTarget,
} from '../lib/keyboardShortcuts';
import {
  FEATURE_HUB_MODULES,
} from '../lib/moduleRegistry';
import { loadUserSongs } from '../lib/musicStore';
import {
  ALL_NAV_ITEMS,
  type NavCategoryId,
  type NavIconComponent,
  filterVisibleCategories,
  findCategoryForSection,
  findNavItem,
  loadExpandedCategories,
  matchesNavQuery,
  normalizeNavSection,
  saveExpandedCategories,
} from '../lib/navigationConfig';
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
import { CategoryNavAccordion } from './navigation/CategoryNavAccordion';
import { ProfilePictureModal } from './ProfilePictureModal';
import { PWAInstallButton } from './PWAInstallButton';
import { SidebarMasterProgressWidget } from './SidebarMasterProgressWidget';
import { UserAvatar } from './UserAvatar';

export const SCARVEX_LOGO_URL = '/logo.png';

interface NavItem {
  id: NavSection;
  label: string;
  group: NavCategoryId;
  icon: NavIconComponent;
}

/** Backwards-compatible canonical flat list derived from the 14-category navigationConfig. */
export const NAV_ITEMS: NavItem[] = ALL_NAV_ITEMS.map((item) => ({
  id: item.id,
  label: item.label,
  group: item.categoryId,
  icon: item.icon,
}));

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
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<NavCategoryId[]>(() =>
    loadExpandedCategories(activeSection),
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [favoriteModules, setFavoriteModules] = useState<NavSection[]>([]);
  const [recentModules, setRecentModules] = useState<NavSection[]>([]);
  const [quickOpen, setQuickOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [viewportFullscreen, setViewportFullscreen] = useState(false);

  useEffect(() => {
    const syncInitial = () => {
      setViewportFullscreen(document.body.dataset.scarvexViewportFullscreen === 'true');
    };
    const onFsEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ active?: boolean }>).detail;
      setViewportFullscreen(Boolean(detail?.active));
    };
    syncInitial();
    window.addEventListener('scarvex:viewport-fullscreen', onFsEvent);
    return () => window.removeEventListener('scarvex:viewport-fullscreen', onFsEvent);
  }, []);
  const [quickQuery, setQuickQuery] = useState('');
  const [quickActiveIdx, setQuickActiveIdx] = useState(0);
  const [goChordActive, setGoChordActive] = useState(false);
  const goChordActiveRef = useRef(false);
  const goChordTimerRef = useRef<number | null>(null);
  const sectionHistoryRef = useRef<NavSection[]>([activeSection]);
  const sectionHistoryIdxRef = useRef(0);
  const skipHistoryPushRef = useRef(false);
  const [historyState, setHistoryState] = useState<{
    canBack: boolean;
    canForward: boolean;
    prevSection: NavSection | null;
    nextSection: NavSection | null;
  }>({
    canBack: false,
    canForward: false,
    prevSection: null,
    nextSection: null,
  });
  const [searchCategory, setSearchCategory] = useState<
    'all' | 'tools' | 'notes' | 'pdfs' | 'decks' | 'quizzes' | 'songs'
  >('all');
  const [notifOpen, setNotifOpen] = useState(false);
  const notifMenuRef = useRef<HTMLDivElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const sectionScrollMapRef = useRef<Record<string, number>>({});
  const prevSectionRef = useRef<NavSection>(activeSection);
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

  const syncHistoryState = () => {
    const history = sectionHistoryRef.current;
    const idx = sectionHistoryIdxRef.current;
    setHistoryState({
      canBack: idx > 0,
      canForward: idx < history.length - 1,
      prevSection: idx > 0 ? history[idx - 1] : null,
      nextSection: idx < history.length - 1 ? history[idx + 1] : null,
    });
  };

  // Auto-expand the active route's category so navigation context stays clear
  useEffect(() => {
    const activeCatId = findCategoryForSection(activeSection).id;
    setExpandedCategories((prev) => {
      if (prev.includes(activeCatId)) return prev;
      const next = [...prev, activeCatId];
      saveExpandedCategories(next);
      return next;
    });
  }, [activeSection]);

  // Preserve per-section scroll position when switching views/tabs or navigating Back/Forward
  useEffect(() => {
    const scroller = mainScrollRef.current;
    const previous = prevSectionRef.current;
    if (scroller && previous !== activeSection) {
      sectionScrollMapRef.current[previous] = scroller.scrollTop;
      const savedTop = sectionScrollMapRef.current[activeSection] ?? 0;
      prevSectionRef.current = activeSection;
      requestAnimationFrame(() => {
        if (mainScrollRef.current) {
          mainScrollRef.current.scrollTop = savedTop;
        }
      });
    }
    if (skipHistoryPushRef.current) {
      skipHistoryPushRef.current = false;
      syncHistoryState();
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
    syncHistoryState();
  }, [activeSection]);

  // Intercept mobile back / swipe-back gesture to close open drawers or modals before changing views
  useEffect(() => {
    const onBackRequest = (e: Event) => {
      if (quickOpen) {
        e.preventDefault();
        setQuickOpen(false);
      } else if (shortcutsOpen) {
        e.preventDefault();
        setShortcutsOpen(false);
      } else if (avatarModalOpen) {
        e.preventDefault();
        setAvatarModalOpen(false);
      } else if (notifOpen) {
        e.preventDefault();
        setNotifOpen(false);
      } else if (drawerOpen) {
        e.preventDefault();
        setDrawerOpen(false);
      }
    };
    window.addEventListener('scarvex:back-request', onBackRequest);
    return () => window.removeEventListener('scarvex:back-request', onBackRequest);
  }, [quickOpen, shortcutsOpen, avatarModalOpen, notifOpen, drawerOpen]);

  const navigateBack = () => {
    setDrawerOpen(false);
    if (sectionHistoryIdxRef.current > 0) {
      sectionHistoryIdxRef.current -= 1;
      skipHistoryPushRef.current = true;
      onNavigate(sectionHistoryRef.current[sectionHistoryIdxRef.current]);
      return;
    }
    if (activeSection !== 'dashboard') {
      onNavigate('dashboard');
    }
  };

  const navigateForward = () => {
    if (sectionHistoryIdxRef.current < sectionHistoryRef.current.length - 1) {
      sectionHistoryIdxRef.current += 1;
      skipHistoryPushRef.current = true;
      setDrawerOpen(false);
      onNavigate(sectionHistoryRef.current[sectionHistoryIdxRef.current]);
    }
  };

  const toggleCategory = (categoryId: NavCategoryId) => {
    setExpandedCategories((prev) => {
      const next = prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId];
      saveExpandedCategories(next);
      return next;
    });
  };

  const collapseAllCategories = () => {
    setExpandedCategories([]);
    saveExpandedCategories([]);
  };

  const expandAllCategories = () => {
    const allIds = visibleCategories.map((c) => c.id);
    setExpandedCategories(allIds);
    saveExpandedCategories(allIds);
  };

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

  const activeItem = useMemo(() => findNavItem(activeSection), [activeSection]);
  const activeCategory = useMemo(() => findCategoryForSection(activeSection), [activeSection]);

  // Keep browser tab title synced with the active study tool
  useEffect(() => {
    document.title = `${activeItem.label} · SCARVEX EDU AI`;
  }, [activeItem.label]);

  const visibleCategories = useMemo(
    () => filterVisibleCategories(isVerifiedAdmin),
    [isVerifiedAdmin],
  );

  const expandedCategorySet = useMemo(
    () => new Set<NavCategoryId>(expandedCategories),
    [expandedCategories],
  );

  const visibleNavItems = useMemo(
    () =>
      visibleCategories.flatMap((category) =>
        category.items.map((item) => ({
          id: item.id,
          label: item.label,
          group: item.categoryId,
          icon: item.icon,
          categoryLabel: category.label,
          keywords: item.keywords,
        })),
      ),
    [visibleCategories],
  );

  const filteredQuickItems = useMemo(() => {
    const q = quickQuery.trim();
    if (!q) return visibleNavItems;
    return visibleCategories.flatMap((category) =>
      category.items
        .filter((item) => matchesNavQuery(item, category, q))
        .map((item) => ({
          id: item.id,
          label: item.label,
          group: item.categoryId,
          icon: item.icon,
          categoryLabel: category.label,
          keywords: item.keywords,
        })),
    );
  }, [quickQuery, visibleCategories, visibleNavItems]);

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

  const [drawerQuery, setDrawerQuery] = useState('');

  const isFullScreenChat = activeSection === 'assistant';

  const isMobileLockedView =
    viewport === 'mobile' && (activeSection === 'assistant' || activeSection === 'quizzes');

  const isMoreSectionActive =
    !['dashboard', 'assistant', 'quizzes', 'settings'].includes(activeSection) || drawerOpen;

  const hasAnyExpanded = expandedCategories.length > 0;

  return (
    <div
      className={`w-full max-w-full h-dvh overflow-hidden bg-transparent text-[var(--text-primary)] flex transition-colors duration-200 ${
        viewport === 'mobile' ? 'flex-col' : 'flex-row'
      }`}
    >
      {/* DESKTOP EXPANDABLE SIDEBAR (260px / 68px collapsed) */}
      {viewport === 'desktop' && (
        <motion.aside
          initial={false}
          animate={{ width: sidebarCollapsed ? 68 : 260 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className={`shrink-0 h-full scarvex-sidebar-glass flex flex-col overflow-hidden ${
            viewportFullscreen ? 'hidden' : ''
          }`}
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

          {/* Sidebar Search & Collapse-All Toolbar */}
          {!sidebarCollapsed && (
            <div className="px-2.5 pt-2.5 pb-2 border-b border-[var(--border)] space-y-2 shrink-0">
              <div className="flex items-center gap-1.5 px-2.5 h-8 rounded-[6px] bg-[var(--card)] border border-[var(--border)] focus-within:border-[var(--accent)] transition-colors">
                <Search className="w-3.5 h-3.5 text-[var(--text-dim)] shrink-0" strokeWidth={1.6} />
                <input
                  value={sidebarQuery}
                  onChange={(e) => setSidebarQuery(e.target.value)}
                  placeholder="Search categories & tools..."
                  aria-label="Search navigation categories and tools"
                  className="flex-1 min-w-0 bg-transparent text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none"
                />
                {sidebarQuery && (
                  <button
                    type="button"
                    aria-label="Clear navigation search"
                    onClick={() => setSidebarQuery('')}
                    className="text-[var(--text-dim)] hover:text-[var(--text)] shrink-0"
                  >
                    <X className="w-3 h-3" strokeWidth={1.75} />
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between px-0.5 text-[11px] text-[var(--text-dim)]">
                <span className="font-mono uppercase tracking-[0.06em]">
                  {visibleCategories.length} Categories
                </span>
                <button
                  type="button"
                  onClick={hasAnyExpanded ? collapseAllCategories : expandAllCategories}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
                >
                  {hasAnyExpanded ? (
                    <>
                      <ChevronsDownUp className="w-3 h-3" strokeWidth={1.6} />
                      Collapse all
                    </>
                  ) : (
                    <>
                      <ChevronsUpDown className="w-3 h-3" strokeWidth={1.6} />
                      Expand all
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          <nav
            aria-label="Primary Sidebar Navigation"
            className="flex-1 overflow-y-auto px-2 py-2.5"
          >
            {sidebarCollapsed ? (
              <div className="space-y-1 flex flex-col items-center">
                {visibleCategories.map((category) => {
                  const CategoryIcon = category.icon;
                  const normalizedActive = normalizeNavSection(activeSection);
                  const active = category.items.some((i) => i.id === normalizedActive);
                  return (
                    <button
                      key={category.id}
                      type="button"
                      title={category.label}
                      aria-label={category.label}
                      onClick={() => {
                        if (category.items.length === 1) {
                          onNavigate(category.items[0].id);
                        } else {
                          setSidebarCollapsed(false);
                          setExpandedCategories((prev) => {
                            const next = prev.includes(category.id) ? prev : [...prev, category.id];
                            saveExpandedCategories(next);
                            return next;
                          });
                        }
                      }}
                      className={`relative w-10 h-9 rounded-[6px] flex items-center justify-center transition-colors duration-150 ${
                        active
                          ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)]'
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[var(--accent)]"
                        />
                      )}
                      <CategoryIcon className="w-4 h-4 shrink-0" strokeWidth={1.6} />
                    </button>
                  );
                })}
              </div>
            ) : (
              <CategoryNavAccordion
                categories={visibleCategories}
                expandedIds={expandedCategorySet}
                activeSection={activeSection}
                query={sidebarQuery}
                onToggleCategory={toggleCategory}
                onNavigate={onNavigate}
                dueFlashcardsCount={totalDueFlashcards}
                variant="sidebar"
              />
            )}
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
        <aside
          className={`w-[76px] shrink-0 h-full scarvex-sidebar-glass flex flex-col items-center py-2.5 gap-1.5 overflow-hidden ${
            viewportFullscreen ? 'hidden' : ''
          }`}
        >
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

          <nav aria-label="Tablet Category Navigation" className="flex-1 flex flex-col items-center gap-1 overflow-y-auto no-scrollbar w-full px-1.5">
            {visibleCategories.map((category) => {
              const Icon = category.icon;
              const normalizedActive = normalizeNavSection(activeSection);
              const active = category.items.some((i) => i.id === normalizedActive);
              return (
                <button
                  key={category.id}
                  type="button"
                  title={category.label}
                  aria-label={category.label}
                  onClick={() => {
                    if (category.items.length === 1) {
                      onNavigate(category.items[0].id);
                    } else {
                      setExpandedCategories((prev) => {
                        const next = prev.includes(category.id) ? prev : [...prev, category.id];
                        saveExpandedCategories(next);
                        return next;
                      });
                      setDrawerOpen(true);
                    }
                  }}
                  className={`relative w-14 h-10 rounded-[6px] flex flex-col items-center justify-center gap-0.5 transition-colors shrink-0 ${
                    active
                      ? 'text-[var(--accent)] bg-[var(--accent-subtle)] font-medium'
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
                  <span className="relative z-10 text-[9px] leading-none truncate max-w-[52px]">
                    {category.shortLabel}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              title="All Categories & Tools"
              onClick={() => setDrawerOpen(true)}
              className="w-14 h-10 rounded-[6px] flex flex-col items-center justify-center gap-0.5 text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] transition-colors shrink-0 mt-1 border-t border-[var(--border)] pt-1"
            >
              <LayoutGrid className="w-4 h-4" strokeWidth={1.5} />
              <span className="text-[9px] leading-none">All</span>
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
          } ${viewportFullscreen ? 'hidden' : ''}`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {viewport === 'mobile' && (
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setDrawerOpen(true)}
                className="w-8 h-8 rounded-[6px] bg-[var(--card)] hover:bg-[var(--card-hover)] border border-[var(--border)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] shrink-0 transition-colors"
              >
                <Menu className="w-4 h-4" strokeWidth={1.6} />
              </button>
            )}

            {/* Back / Forward History Navigation */}
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                disabled={!historyState.canBack && activeSection === 'dashboard'}
                onClick={navigateBack}
                aria-label="Go back"
                title={
                  historyState.prevSection
                    ? `Back to ${findNavItem(historyState.prevSection).label} (Alt+←)`
                    : activeSection !== 'dashboard'
                      ? 'Back to Home'
                      : 'Back (Alt+←)'
                }
                className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
              {viewport !== 'mobile' && (
                <button
                  type="button"
                  disabled={!historyState.canForward}
                  onClick={navigateForward}
                  aria-label="Go forward"
                  title={
                    historyState.nextSection
                      ? `Forward to ${findNavItem(historyState.nextSection).label} (Alt+→)`
                      : 'Forward (Alt+→)'
                  }
                  className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
                >
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>

            {viewport === 'mobile' ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] font-medium text-[var(--text-dim)] truncate hidden xs:inline">
                  {activeCategory.shortLabel}
                </span>
                <span className="text-[var(--border-strong)] hidden xs:inline" aria-hidden="true">
                  /
                </span>
                <span className="text-xs font-semibold text-[var(--text)] truncate">
                  {activeItem.shortLabel || activeItem.label}
                </span>
              </div>
            ) : (
              <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13px] min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (viewport === 'desktop') {
                      setSidebarCollapsed(false);
                      setExpandedCategories((prev) => {
                        const next = prev.includes(activeCategory.id)
                          ? prev
                          : [...prev, activeCategory.id];
                        saveExpandedCategories(next);
                        return next;
                      });
                    } else {
                      setExpandedCategories((prev) => {
                        const next = prev.includes(activeCategory.id)
                          ? prev
                          : [...prev, activeCategory.id];
                        saveExpandedCategories(next);
                        return next;
                      });
                      setDrawerOpen(true);
                    }
                  }}
                  className="text-[var(--text-muted)] hover:text-[var(--text)] transition-colors whitespace-nowrap"
                >
                  {activeCategory.label}
                </button>
                <span className="text-[var(--border-strong)]" aria-hidden="true">
                  /
                </span>
                <h1 className="font-display text-[13px] font-semibold text-[var(--text)] truncate">
                  {activeItem.label}
                </h1>
              </nav>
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

        {/* Active Study Mode Focus Banner */}
        {!viewportFullscreen && studyMode?.active && (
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
            viewportFullscreen
              ? 'overflow-visible p-0 flex flex-col'
              : isFullScreenChat
                ? 'overflow-hidden p-0 flex flex-col'
                : viewport === 'mobile'
                  ? isMobileLockedView
                    ? 'overflow-hidden px-3 pt-2.5 pb-2 flex flex-col'
                    : 'overflow-y-auto overscroll-y-contain px-3 pt-3 pb-5'
                  : viewport === 'tablet'
                    ? 'overflow-y-auto overscroll-y-contain px-5 py-5 pb-24'
                    : 'overflow-y-auto overscroll-y-contain px-8 2xl:px-10 py-6 pb-24'
          }`}
        >
          {!viewportFullscreen && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 opacity-35 scarvex-ambient-grid -z-10"
            />
          )}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeSection}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className={`w-full min-w-0 ${
                viewportFullscreen
                  ? 'h-full min-h-0 flex flex-col flex-1'
                  : isFullScreenChat
                    ? 'h-full min-h-0 flex flex-col flex-1'
                    : `max-w-[1440px] 2xl:max-w-[1580px] mx-auto ${
                        isMobileLockedView ? 'h-full min-h-0 flex flex-col flex-1' : ''
                      }`
              }`}
            >
              {children}
              {!viewportFullscreen && viewport !== 'mobile' && activeSection !== 'settings' && activeSection !== 'dashboard' && activeSection !== 'assistant' && (
                <AppFooterAttribution />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* MOBILE FLOATING CLAY-GLASS DOCK (<768px) — Home | Quiz | [AI TUTOR] | More | Profile */}
        {viewport === 'mobile' && (
          <nav
            aria-label="Mobile Navigation"
            className={`shrink-0 z-40 px-2.5 pt-1 pb-2 pb-safe bg-transparent overflow-visible ${
              viewportFullscreen ? 'hidden' : ''
            }`}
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
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src={SCARVEX_LOGO_URL}
                    alt="SCARVEX"
                    className="w-7 h-7 rounded-[6px] object-cover border border-[var(--border)]"
                  />
                  <div>
                    <h2 className="font-display text-sm font-semibold text-[var(--text)] leading-tight">
                      Navigation
                    </h2>
                    <p className="text-[11px] text-[var(--text-dim)]">
                      {visibleCategories.length} categories · {visibleNavItems.length} modules
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close navigation drawer"
                  onClick={() => setDrawerOpen(false)}
                  className="w-10 h-10 rounded-[6px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mb-3 space-y-2">
                <div className="flex items-center gap-2 px-3 h-10 rounded-[8px] bg-[var(--bg)] border border-[var(--border)] focus-within:border-[var(--accent)] transition-colors">
                  <Search className="w-3.5 h-3.5 text-[var(--text-dim)] shrink-0" />
                  <input
                    value={drawerQuery}
                    onChange={(e) => setDrawerQuery(e.target.value)}
                    placeholder="Search categories, tools & features..."
                    aria-label="Search navigation categories and tools"
                    className="flex-1 bg-transparent text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none"
                  />
                  {drawerQuery && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setDrawerQuery('')}
                      className="text-[var(--text-dim)] hover:text-[var(--text)]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between px-0.5">
                  <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-dim)]">
                    Categories
                  </span>
                  <button
                    type="button"
                    onClick={hasAnyExpanded ? collapseAllCategories : expandAllCategories}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
                  >
                    {hasAnyExpanded ? (
                      <>
                        <ChevronsDownUp className="w-3.5 h-3.5" strokeWidth={1.6} />
                        Collapse all
                      </>
                    ) : (
                      <>
                        <ChevronsUpDown className="w-3.5 h-3.5" strokeWidth={1.6} />
                        Expand all
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Pinned Favorites & Recently Viewed (only when not searching) */}
              {!drawerQuery.trim() && (favoriteModules.length > 0 || recentModules.length > 1) && (
                <div className="mb-3 space-y-2.5 pb-3 border-b border-[var(--border)]">
                  {favoriteModules.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)]">
                        Pinned Favorites
                      </p>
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
                              className="px-2.5 py-1 rounded-[6px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent)] text-[11px] font-medium inline-flex items-center gap-1"
                            >
                              <Star className="w-3 h-3 fill-current" />
                              {meta.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {recentModules.length > 1 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)]">
                        Recently Visited
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {recentModules.slice(0, 4).map((id) => {
                          const nav = findNavItem(id);
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => {
                                onNavigate(id);
                                setDrawerOpen(false);
                              }}
                              className="px-2.5 py-1 rounded-[6px] bg-[var(--card)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]"
                            >
                              {nav.shortLabel || nav.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Unified Collapsible 14-Category Accordion */}
              <div className="space-y-3">
                <CategoryNavAccordion
                  categories={visibleCategories}
                  expandedIds={expandedCategorySet}
                  activeSection={activeSection}
                  query={drawerQuery}
                  onToggleCategory={toggleCategory}
                  onNavigate={(section) => {
                    onNavigate(section);
                    setDrawerOpen(false);
                    setDrawerQuery('');
                  }}
                  dueFlashcardsCount={totalDueFlashcards}
                  variant="drawer"
                />

                {/* Pin current module helper */}
                {FEATURE_HUB_MODULES.some((m) => m.id === activeSection) && (
                  <button
                    type="button"
                    onClick={() =>
                      setFavoriteModules(
                        toggleFavoriteModule(activeUid, activeSection) as NavSection[],
                      )
                    }
                    className="w-full min-h-[40px] px-3 rounded-[8px] border border-[var(--border)] bg-[var(--card)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] flex items-center justify-center gap-2 transition-colors"
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        favoriteModules.includes(activeSection) ? 'fill-[var(--accent)] text-[var(--accent)]' : ''
                      }`}
                    />
                    {favoriteModules.includes(activeSection)
                      ? `Unpin ${activeItem.shortLabel || activeItem.label}`
                      : `Pin ${activeItem.shortLabel || activeItem.label} to Favorites`}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    exitSession();
                  }}
                  className="w-full min-h-[44px] rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  {isGuest ? 'Exit Guest & Sign In' : 'Sign Out'}
                </button>

                <div className="pt-2 border-t border-[var(--border)]">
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
                        className={`w-full h-10 px-3 rounded-[6px] text-sm flex items-center justify-between gap-3 transition-colors border ${
                          isHighlighted
                            ? 'bg-[var(--card-hover)] border-[var(--accent-border)] text-[var(--text)]'
                            : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--text)]'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Icon className={`w-4 h-4 shrink-0 ${isHighlighted ? 'text-[var(--accent)]' : 'text-[var(--text-dim)]'}`} />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[10px] text-[var(--text-dim)] hidden sm:inline">
                            {item.categoryLabel}
                          </span>
                          {isHighlighted && (
                            <span className="font-mono text-[10px] text-[var(--text-muted)]">↵</span>
                          )}
                        </span>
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
