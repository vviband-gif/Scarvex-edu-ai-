import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AchievementsView } from './components/AchievementsView';
import { AppShell, SCARVEX_LOGO_URL } from './components/AppShell';
import { ScarvexAuthLoader } from './components/AuthMotionPrimitives';
import { BadgeUnlockModal } from './components/BadgeUnlockModal';
import { SplashCreatorBadge } from './components/BrandAttribution';
import { AssistantView } from './components/AssistantView';
import { BrainGamesView } from './components/BrainGamesView';
import { CertificateUnlockModal } from './components/CertificateUnlockModal';
import { CertificatesView } from './components/CertificatesView';
import { CodingAssistantView } from './components/CodingAssistantView';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { OfflineStatusBar } from './components/OfflineStatusBar';
import { DashboardView } from './components/DashboardView';
import { EcosystemViews } from './components/EcosystemViews';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FlashcardsView } from './components/FlashcardsView';
import { FocusModeView } from './components/FocusModeView';
import { LanguageCoachView } from './components/LanguageCoachView';
import { LeaderboardView } from './components/LeaderboardView';
import { LegalCenterView } from './components/LegalCenterView';
import { LegalDocumentModal } from './components/LegalDocumentModal';
import { MoodResetView } from './components/MoodResetView';
import { NotesView } from './components/NotesView';
import { OnboardingExperience } from './components/OnboardingExperience';
import { PaperCorrectionView } from './components/PaperCorrectionView';
import { PdfWorkspaceView } from './components/PdfWorkspaceView';
import { WorkspaceSkeleton } from './components/PremiumUiPrimitives';
import { PublicCertificateVerifyView } from './components/PublicCertificateVerifyView';
import { QuizEngineView } from './components/QuizEngineView';
import { StreakMilestoneToast } from './components/StreakMilestoneToast';
import { StudyHubView } from './components/StudyHubView';
import { LegalProvider, useLegal } from './context/LegalContext';
import {
  ConsentProvider,
  isGuardianPortalUrl,
  useConsent,
} from './context/ConsentContext';
import { StudyProvider, useStudy } from './context/StudyContext';
import { useViewportMode } from './hooks/useViewportMode';
import { useSeoHead } from './hooks/useSeoHead';
import { PublicSeoPages } from './components/seo/PublicSeoPages';
import {
  isNativeOAuthBridgeUrl,
  NativeOAuthBridgeView,
} from './components/NativeOAuthBridgeView';
import { GuardianPortalView } from './components/consent/GuardianPortalView';
import { initConsentGatedAnalytics, trackSeoPageView } from './lib/analytics';
import { isPublicSeoPath, normalizePathname } from './lib/seoConfig';
import { AssistantMode, NavSection, QuizRecord } from './types/study';
import type { LabSubjectId } from './types/lab3d';
import type { MusicStudioLaunchSeed } from './types/music';

const NotebooksWorkspaceView = lazy(() =>
  import('./components/notebooks/NotebooksWorkspaceView').then((m) => ({
    default: m.NotebooksWorkspaceView,
  })),
);

const MusicStudioView = lazy(() =>
  import('./components/music/MusicStudioView').then((m) => ({
    default: m.MusicStudioView,
  })),
);

const ConnectWorkspaceView = lazy(() =>
  import('./components/connect/ConnectWorkspaceView').then((m) => ({
    default: m.ConnectWorkspaceView,
  })),
);

const Lab3DWorkspaceView = lazy(() =>
  import('./components/lab3d/Lab3DWorkspaceView').then((m) => ({
    default: m.Lab3DWorkspaceView,
  })),
);

const ArLabWorkspaceView = lazy(() =>
  import('./components/ar/ArLabWorkspaceView').then((m) => ({
    default: m.ArLabWorkspaceView,
  })),
);

const VRExperienceLabView = lazy(() =>
  import('./components/nextgen/VRExperienceLabView').then((m) => ({
    default: m.VRExperienceLabView,
  })),
);

const PodcastStudioView = lazy(() =>
  import('./components/nextgen/PodcastStudioView').then((m) => ({
    default: m.PodcastStudioView,
  })),
);

const StoryVideoStudioView = lazy(() =>
  import('./components/nextgen/StoryVideoStudioView').then((m) => ({
    default: m.StoryVideoStudioView,
  })),
);

const UnifiedProgressView = lazy(() =>
  import('./components/nextgen/UnifiedProgressView').then((m) => ({
    default: m.UnifiedProgressView,
  })),
);

const StudyModeLockerView = lazy(() =>
  import('./components/nextgen/StudyModeLockerView').then((m) => ({
    default: m.StudyModeLockerView,
  })),
);

const NapAlarmSchedulerView = lazy(() =>
  import('./components/nextgen/NapAlarmSchedulerView').then((m) => ({
    default: m.NapAlarmSchedulerView,
  })),
);

const WhiteboardStudioView = lazy(() =>
  import('./components/WhiteboardStudioView').then((m) => ({
    default: m.WhiteboardStudioView,
  })),
);

const AdminControlCenterView = lazy(() =>
  import('./components/AdminControlCenterView').then((m) => ({
    default: m.AdminControlCenterView,
  })),
);

const SecurityCommandPanel = lazy(() =>
  import('./components/security-panel/SecurityCommandPanel').then((m) => ({
    default: m.SecurityCommandPanel,
  })),
);

const PaymentReturnScreen = lazy(() =>
  import('./components/payments/PaymentReturnScreen').then((m) => ({
    default: m.PaymentReturnScreen,
  })),
);

function getMatchedHiddenAdminPath(): string | null {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  const meta = document.querySelector('meta[name="sx-cmd-base"]');
  const content = meta?.getAttribute('content')?.trim() || '';
  if (!content || !content.startsWith('/')) return null;
  const current = window.location.pathname.replace(/\/+$/, '') || '/';
  const expected = content.replace(/\/+$/, '') || '/';
  return current === expected ? expected : null;
}

const MessagingGatewayView = lazy(() =>
  import('./components/messaging/MessagingGatewayView').then((m) => ({
    default: m.MessagingGatewayView,
  })),
);

const AiBrainHubView = lazy(() =>
  import('./components/v21/AiBrainHubView').then((m) => ({
    default: m.AiBrainHubView,
  })),
);

const AdvancedStudyToolsView = lazy(() =>
  import('./components/v21/AdvancedStudyToolsView').then((m) => ({
    default: m.AdvancedStudyToolsView,
  })),
);

const ProductivitySuiteView = lazy(() =>
  import('./components/v21/ProductivitySuiteView').then((m) => ({
    default: m.ProductivitySuiteView,
  })),
);

const AiIntelligenceV22View = lazy(() =>
  import('./components/v22/AiIntelligenceV22View').then((m) => ({
    default: m.AiIntelligenceV22View,
  })),
);

const CreativeStudioV22View = lazy(() =>
  import('./components/v22/CreativeStudioV22View').then((m) => ({
    default: m.CreativeStudioV22View,
  })),
);

const ClassroomSuiteV22View = lazy(() =>
  import('./components/v22/ClassroomSuiteV22View').then((m) => ({
    default: m.ClassroomSuiteV22View,
  })),
);

const InfraOpsV22View = lazy(() =>
  import('./components/v22/InfraOpsV22View').then((m) => ({
    default: m.InfraOpsV22View,
  })),
);

const AiIntelligenceV30View = lazy(() =>
  import('./components/v30/AiIntelligenceV30View').then((m) => ({
    default: m.AiIntelligenceV30View,
  })),
);

const VirtualLabsV30View = lazy(() =>
  import('./components/v30/VirtualLabsV30View').then((m) => ({
    default: m.VirtualLabsV30View,
  })),
);

const StudentLearningV30View = lazy(() =>
  import('./components/v30/StudentLearningV30View').then((m) => ({
    default: m.StudentLearningV30View,
  })),
);

const CreativeStudioV30View = lazy(() =>
  import('./components/v30/CreativeStudioV30View').then((m) => ({
    default: m.CreativeStudioV30View,
  })),
);

const ClassroomV30View = lazy(() =>
  import('./components/v30/ClassroomV30View').then((m) => ({
    default: m.ClassroomV30View,
  })),
);

const SystemOpsV30View = lazy(() =>
  import('./components/v30/SystemOpsV30View').then((m) => ({
    default: m.SystemOpsV30View,
  })),
);

const AiIntelligenceV40View = lazy(() =>
  import('./components/v40/AiIntelligenceV40View').then((m) => ({
    default: m.AiIntelligenceV40View,
  })),
);

const EducationV40View = lazy(() =>
  import('./components/v40/EducationV40View').then((m) => ({
    default: m.EducationV40View,
  })),
);

const RoboticsEngineeringV40View = lazy(() =>
  import('./components/v40/RoboticsEngineeringV40View').then((m) => ({
    default: m.RoboticsEngineeringV40View,
  })),
);

const CreativeStudioV40View = lazy(() =>
  import('./components/v40/CreativeStudioV40View').then((m) => ({
    default: m.CreativeStudioV40View,
  })),
);

const PlatformEcosystemV40View = lazy(() =>
  import('./components/v40/PlatformEcosystemV40View').then((m) => ({
    default: m.PlatformEcosystemV40View,
  })),
);

const BrainV50View = lazy(() =>
  import('./components/v50/BrainV50View').then((m) => ({
    default: m.BrainV50View,
  })),
);

const KnowledgeV50View = lazy(() =>
  import('./components/v50/KnowledgeV50View').then((m) => ({
    default: m.KnowledgeV50View,
  })),
);

const EngineeringV50View = lazy(() =>
  import('./components/v50/EngineeringV50View').then((m) => ({
    default: m.EngineeringV50View,
  })),
);

const CreativeV50View = lazy(() =>
  import('./components/v50/CreativeV50View').then((m) => ({
    default: m.CreativeV50View,
  })),
);

const ConnectV50View = lazy(() =>
  import('./components/v50/ConnectV50View').then((m) => ({
    default: m.ConnectV50View,
  })),
);

const CloudV50View = lazy(() =>
  import('./components/v50/CloudV50View').then((m) => ({
    default: m.CloudV50View,
  })),
);

const ProductSystemsV50View = lazy(() =>
  import('./components/v50/ProductSystemsV50View').then((m) => ({
    default: m.ProductSystemsV50View,
  })),
);

const LAST_SECTION_KEY = 'scarvex_last_section_v1';
const VALID_SECTIONS: NavSection[] = [
  'dashboard',
  'v50_brain',
  'v50_knowledge',
  'v50_engineering',
  'v50_creative',
  'v50_connect',
  'v50_cloud',
  'v50_products',
  'v40_ai',
  'v40_edu',
  'v40_robotics',
  'v40_creative',
  'v40_ecosystem',
  'v30_ai',
  'v30_labs',
  'v30_student',
  'v30_creative',
  'v30_classroom',
  'v30_system',
  'v22_ai',
  'v22_creative',
  'v22_classroom',
  'v22_infra',
  'ai_brain',
  'study_tools_v21',
  'productivity_v21',
  'notebooks',
  'music_studio',
  'connect',
  'lab3d',
  'ar_lab',
  'vr_lab',
  'podcast_studio',
  'story_video_studio',
  'study_locker',
  'nap_alarm',
  'progress_hub',
  'study',
  'assistant',
  'pdf',
  'notes',
  'flashcards',
  'quizzes',
  'paper_correction',
  'coding',
  'whiteboard',
  'focus',
  'mood_reset',
  'language',
  'games',
  'homework',
  'planner',
  'progress',
  'leaderboard',
  'achievements',
  'certificates',
  'galaxy',
  'study_twin',
  'projects',
  'career',
  'classroom',
  'gamification',
  'offline_hub',
  'marketplace',
  'legal',
  'admin',
  'messaging_gateway',
  'comm_whatsapp_connect',
  'comm_student_notifications',
  'comm_parent_communication',
  'comm_teacher_communication',
  'comm_class_announcements',
  'comm_ai_assistant',
  'comm_templates',
  'comm_history',
  'comm_settings',
  'settings',
];

function parseVerifyPath(pathname: string): { isVerify: boolean; certificateId: string } {
  const match = pathname.match(/^\/verify(?:\/([^/?#]+))?\/?$/i);
  if (!match) {
    return { isVerify: false, certificateId: '' };
  }
  const rawId = match[1] ? decodeURIComponent(match[1]).trim() : '';
  return { isVerify: true, certificateId: rawId };
}

function readNotebookShareToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('notebookShare') || '').trim();
  } catch {
    return '';
  }
}

function readConnectMeetingParam(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('meeting') || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

function readInitialSection(): NavSection {
  if (readConnectMeetingParam()) return 'connect';
  if (readNotebookShareToken()) return 'notebooks';
  try {
    const stored = localStorage.getItem(LAST_SECTION_KEY) as NavSection | null;
    if (stored && VALID_SECTIONS.includes(stored)) return stored;
  } catch {
    // ignore
  }
  return 'dashboard';
}

function ScarvexWorkspace() {
  const { activeUid, authReady, isGuest, refreshCloudData, trackModuleVisited } = useStudy();
  const { cookiePrefs, isMinorAccount, syncAgeGroupFromServer } = useLegal();
  const { statusData, isVerifiedMinor, consentStatus } = useConsent();
  const { mode: viewport } = useViewportMode();

  // Keep LegalContext age band synced with authoritative server-evaluated DOB eligibility
  useEffect(() => {
    const elig = statusData?.eligibility;
    if (elig && elig.birthYear > 0) {
      syncAgeGroupFromServer(elig.ageBand);
    }
  }, [statusData?.eligibility, syncAgeGroupFromServer]);
  const prefersReducedMotion = useReducedMotion();
  const [currentPathname, setCurrentPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? normalizePathname(window.location.pathname) : '/',
  );

  const [activeSection, setActiveSection] = useState<NavSection>(readInitialSection);
  const [assistantMode, setAssistantMode] = useState<AssistantMode>('tutor');
  const [assistantPdfId, setAssistantPdfId] = useState<string>('');
  const [queuedAiPrompt, setQueuedAiPrompt] = useState<string>('');
  const [activeDeckId, setActiveDeckId] = useState<string>('');
  const [activePdfJump, setActivePdfJump] = useState<{ id: string; page: number } | null>(null);
  const [queuedQuiz, setQueuedQuiz] = useState<QuizRecord | null>(null);
  const [revisitOnboarding, setRevisitOnboarding] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const [showAuthTransition, setShowAuthTransition] = useState(false);
  const wasAuthReadyRef = useRef(false);
  const prevUidRef = useRef<string | null>(null);
  const [notebookShareToken, setNotebookShareToken] = useState<string>(readNotebookShareToken);
  const [connectMeetingId, setConnectMeetingId] = useState<string>(readConnectMeetingParam);
  const [lab3dInitialSubject, setLab3dInitialSubject] = useState<LabSubjectId | null>(null);
  const [musicLaunchSeed, setMusicLaunchSeed] = useState<MusicStudioLaunchSeed | null>(null);
  const [podcastSeed, setPodcastSeed] = useState<{ title: string; text: string } | null>(null);
  const [storyVideoSeed, setStoryVideoSeed] = useState<{ title: string; text: string } | null>(null);
  const [verifyRoute, setVerifyRoute] = useState<{ isVerify: boolean; certificateId: string }>(() =>
    typeof window !== 'undefined'
      ? parseVerifyPath(window.location.pathname)
      : { isVerify: false, certificateId: '' },
  );

  const clearNotebookShareToken = () => {
    setNotebookShareToken('');
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('notebookShare');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // ignore
    }
  };

  const clearConnectMeetingId = () => {
    setConnectMeetingId('');
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('meeting');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // ignore
    }
  };

  const [exitToastVisible, setExitToastVisible] = useState(false);
  const exitGuardRef = useRef<number>(0);
  const historyInitializedRef = useRef(false);
  const activeSectionRef = useRef<NavSection>(activeSection);
  activeSectionRef.current = activeSection;

  const navigateToSection = React.useCallback((sec: NavSection) => {
    setActiveSection((prev) => {
      if (prev === sec) return prev;
      try {
        window.history.pushState(
          { scarvexSection: sec },
          '',
          `${window.location.pathname}${window.location.search}#${sec}`,
        );
      } catch {
        // ignore sandboxed iframe history errors
      }
      return sec;
    });
  }, []);

  // Seed browser history so mobile Back button & edge-swipe gestures step through app views instead of exiting
  useEffect(() => {
    if (!authReady || !activeUid || historyInitializedRef.current) return;
    historyInitializedRef.current = true;
    try {
      const baseUrl = `${window.location.pathname}${window.location.search}`;
      if (activeSectionRef.current !== 'dashboard') {
        window.history.replaceState({ scarvexSection: 'dashboard', scarvexBase: true }, '', `${baseUrl}#dashboard`);
        window.history.pushState(
          { scarvexSection: activeSectionRef.current },
          '',
          `${baseUrl}#${activeSectionRef.current}`,
        );
      } else {
        window.history.replaceState({ scarvexSection: 'dashboard', scarvexBase: true }, '', `${baseUrl}#dashboard`);
      }
    } catch {
      // ignore sandboxed iframe history errors
    }
  }, [authReady, activeUid]);

  // Keep public /verify/:certificateId, SEO routes, and in-app section navigation synced with mobile Back / swipe gestures
  useEffect(() => {
    let toastTimer: number | null = null;
    const handlePopState = (event: PopStateEvent) => {
      const nextPath = normalizePathname(window.location.pathname);
      setCurrentPathname(nextPath);
      setVerifyRoute(parseVerifyPath(nextPath));

      if (nextPath !== '/' && isPublicSeoPath(nextPath)) return;
      if (parseVerifyPath(nextPath).isVerify) return;

      // Give open drawers, modals, or fullscreen labs first chance to consume the back gesture
      const backEvt = new CustomEvent('scarvex:back-request', { cancelable: true });
      const notCancelled = window.dispatchEvent(backEvt);
      if (!notCancelled) {
        try {
          window.history.pushState(
            { scarvexSection: activeSectionRef.current },
            '',
            `${window.location.pathname}${window.location.search}#${activeSectionRef.current}`,
          );
        } catch {
          // ignore
        }
        return;
      }

      const stateSection = (event.state as { scarvexSection?: NavSection } | null)?.scarvexSection;
      if (stateSection && VALID_SECTIONS.includes(stateSection)) {
        exitGuardRef.current = 0;
        setExitToastVisible(false);
        setActiveSection(stateSection);
        return;
      }

      if (activeSectionRef.current !== 'dashboard') {
        exitGuardRef.current = 0;
        setExitToastVisible(false);
        setActiveSection('dashboard');
        try {
          window.history.pushState(
            { scarvexSection: 'dashboard', scarvexBase: true },
            '',
            `${window.location.pathname}${window.location.search}#dashboard`,
          );
        } catch {
          // ignore
        }
        return;
      }

      // Already on Dashboard: require a deliberate second Back press within 2 seconds to exit
      const now = Date.now();
      if (now - exitGuardRef.current < 2000) {
        setExitToastVisible(false);
        return;
      }
      exitGuardRef.current = now;
      setExitToastVisible(true);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => setExitToastVisible(false), 2000);
      try {
        window.history.pushState(
          { scarvexSection: 'dashboard', scarvexGuard: true },
          '',
          `${window.location.pathname}${window.location.search}#dashboard`,
        );
      } catch {
        // ignore
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
    };
  }, []);

  const isPublicContentRoute =
    currentPathname !== '/' && isPublicSeoPath(currentPathname);

  // Sync page-level SEO metadata & JSON-LD (always noindex private/verify/authenticated views)
  useSeoHead(
    currentPathname,
    verifyRoute.isVerify || (Boolean(activeUid) && currentPathname === '/'),
  );

  // Optional consent-gated GA4 initialization (never loads without adult opt-in & real env var)
  useEffect(() => {
    initConsentGatedAnalytics({
      analyticsConsented: Boolean(cookiePrefs.decided && cookiePrefs.analytics),
      isMinorAccount: Boolean(isMinorAccount),
    });
  }, [cookiePrefs.decided, cookiePrefs.analytics, isMinorAccount]);

  useEffect(() => {
    trackSeoPageView(currentPathname);
  }, [currentPathname]);

  const navigatePublicPath = (targetPath: string) => {
    const normalized = normalizePathname(targetPath);
    try {
      window.history.pushState({}, '', normalized);
    } catch {
      // ignore history errors in sandboxed iframes
    }
    setCurrentPathname(normalized);
    setVerifyRoute(parseVerifyPath(normalized));
  };

  const openVerifyCertificate = (certificateId: string) => {
    const cleanId = certificateId.trim().toUpperCase();
    const targetPath = cleanId ? `/verify/${encodeURIComponent(cleanId)}` : '/verify';
    try {
      window.history.pushState({}, '', targetPath);
    } catch {
      // ignore history errors in sandboxed iframes
    }
    setVerifyRoute({ isVerify: true, certificateId: cleanId });
  };

  const returnFromVerify = () => {
    try {
      window.history.pushState({}, '', '/');
    } catch {
      // ignore
    }
    setVerifyRoute({ isVerify: false, certificateId: '' });
  };

  // Persist last opened tool so students resume right where they left off
  useEffect(() => {
    try {
      localStorage.setItem(LAST_SECTION_KEY, activeSection);
    } catch {
      // ignore
    }
  }, [activeSection]);

  // Track major module visits for the Explorer badge
  useEffect(() => {
    if (activeUid) {
      trackModuleVisited(activeSection);
    }
  }, [activeUid, activeSection, trackModuleVisited]);

  // Auto-recover cloud sync when internet returns & keep AI backend warm while active
  useEffect(() => {
    const handleOnline = () => {
      if (activeUid && !isGuest) {
        refreshCloudData().catch(() => {});
      }
    };
    window.addEventListener('online', handleOnline);

    const warmPing = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        fetch('/api/health', { method: 'GET', cache: 'no-store' }).catch(() => {});
      }
    };
    warmPing();
    const keepWarmInterval = window.setInterval(warmPing, 240_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.clearInterval(keepWarmInterval);
    };
  }, [activeUid, isGuest, refreshCloudData]);

  useEffect(() => {
    const timer = window.setTimeout(() => setIntroDone(true), 2000);
    return () => window.clearTimeout(timer);
  }, []);

  // Show brief confirmed-session transition ONLY after Firebase / Guest session genuinely activates
  useEffect(() => {
    if (!authReady) {
      wasAuthReadyRef.current = false;
      prevUidRef.current = activeUid;
      return;
    }

    const becameAuthenticated =
      wasAuthReadyRef.current && prevUidRef.current === null && Boolean(activeUid);

    wasAuthReadyRef.current = true;
    prevUidRef.current = activeUid;

    if (!becameAuthenticated) return;

    setShowAuthTransition(true);
    const duration = prefersReducedMotion ? 160 : 780;
    const timer = window.setTimeout(() => setShowAuthTransition(false), duration);
    return () => window.clearTimeout(timer);
  }, [authReady, activeUid, prefersReducedMotion]);

  const showIntroSplash = !authReady || !introDone;

  const introOverlay = (
    <AnimatePresence>
      {showIntroSplash && (
        <motion.div
          key="scarvex-intro-splash"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03, filter: 'blur(6px)' }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[100] h-dvh w-full bg-[var(--bg-canvas)] flex flex-col items-center justify-center p-6 scarvex-3d-stage"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.88, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
            className="text-center space-y-5"
          >
            <div className="relative w-24 h-24 mx-auto flex items-center justify-center scarvex-float-3d">
              <span aria-hidden="true" className="absolute -inset-2 rounded-full scarvex-gyro-ring-a opacity-85" />
              <span aria-hidden="true" className="absolute -inset-1 rounded-full scarvex-gyro-ring-b opacity-65" />
              <img
                src={SCARVEX_LOGO_URL}
                alt="SCARVEX EDU AI"
                className="relative w-20 h-20 rounded-2xl object-cover border-2 border-[var(--bg-canvas)] shadow-2xl"
              />
            </div>
            <div className="space-y-2">
              <p className="font-display text-lg font-semibold text-[var(--text-primary)] tracking-tight">
                SCARVEX EDU AI
              </p>
              <p className="text-xs text-[var(--text-muted)]">Loading your study workspace...</p>
              <div className="w-28 h-1 mx-auto rounded-full bg-white/10 overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 2, ease: [0.22, 1, 0.36, 1] }}
                  style={{ transformOrigin: '0% 50%' }}
                  className="h-full w-full rounded-full bg-[#FFFFFF]"
                />
              </div>
            </div>
          </motion.div>
          <div className="absolute inset-x-0 bottom-7 px-4 flex justify-center">
            <SplashCreatorBadge />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const launchVoiceTutor = () => {
    setAssistantMode('voice_tutor');
    navigateToSection('assistant');
  };

  const quickAskAi = (prompt: string) => {
    setAssistantMode('tutor');
    setQueuedAiPrompt(prompt);
    navigateToSection('assistant');
  };

  const openDeck = (deckId: string) => {
    setActiveDeckId(deckId);
    navigateToSection('flashcards');
  };

  const launchGeneratedQuiz = (quiz: QuizRecord) => {
    setQueuedQuiz(quiz);
    navigateToSection('quizzes');
  };

  const openPdfTutor = (pdfId: string) => {
    setAssistantPdfId(pdfId);
    setAssistantMode('pdf_tutor');
    navigateToSection('assistant');
  };

  const jumpToPdfPage = (pdfId: string, page: number) => {
    setActivePdfJump({ id: pdfId, page });
    navigateToSection('pdf');
  };

  const openMusicStudio = (seed?: MusicStudioLaunchSeed) => {
    if (seed) setMusicLaunchSeed(seed);
    navigateToSection('music_studio');
  };

  if (isNativeOAuthBridgeUrl()) {
    return <NativeOAuthBridgeView />;
  }

  const matchedAdminBase = getMatchedHiddenAdminPath();
  if (matchedAdminBase) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#0B0D12]" />}>
        <SecurityCommandPanel adminBasePath={matchedAdminBase} />
      </Suspense>
    );
  }

  if (isGuardianPortalUrl()) {
    return (
      <GuardianPortalView
        onReturnToApp={() => {
          window.location.assign('/');
        }}
      />
    );
  }

  const normalizedRoutePath = currentPathname.replace(/\/+$/, '') || '/';
  if (normalizedRoutePath === '/complete' || normalizedRoutePath === '/checkout/complete') {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[var(--bg-canvas)]" />}>
        <PaymentReturnScreen
          onReturnToApp={() => {
            window.location.assign('/');
          }}
        />
      </Suspense>
    );
  }

  if (verifyRoute.isVerify) {
    return (
      <PublicCertificateVerifyView
        initialCertificateId={verifyRoute.certificateId}
        onReturnToApp={returnFromVerify}
      />
    );
  }

  if (isPublicContentRoute) {
    return (
      <PublicSeoPages
        pathname={currentPathname}
        onNavigatePath={navigatePublicPath}
        onOpenApp={() => navigatePublicPath('/')}
      />
    );
  }

  return (
    <>
      <AnimatePresence mode="wait">
        {authReady && !activeUid && (
          <motion.div
            key="scarvex-auth-gate"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.99 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <OnboardingExperience viewport={viewport} initialStep={3} />
          </motion.div>
        )}

        {authReady && activeUid && (
          <motion.div
            key="scarvex-workspace-shell"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
          >
          <AppShell
        viewport={viewport}
        activeSection={activeSection}
        onNavigate={(sec) => {
          if (sec === 'assistant' && assistantMode === 'voice_tutor') {
            setAssistantMode('tutor');
          }
          navigateToSection(sec);
        }}
        onLaunchVoiceTutor={launchVoiceTutor}
        onQuickAskAi={quickAskAi}
      >
        {isVerifiedMinor && consentStatus !== 'APPROVED' && consentStatus !== 'NOT_REQUIRED' && activeSection !== 'legal' && (
          <div className="mb-3 mx-3 sm:mx-0 mt-2.5 sm:mt-0 flex flex-col gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--text)] sm:flex-row sm:items-center sm:justify-between shrink-0">
            <span className="text-[var(--text-muted)]">
              <strong className="text-[var(--text)]">Under-18 Privacy Protection Active:</strong>{' '}
              Zero targeted ads or tracking. Verifiable parent/guardian consent is pending ({consentStatus}).
            </span>
            <button
              type="button"
              onClick={() => navigateToSection('legal')}
              className="shrink-0 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors"
            >
              Complete Guardian Consent
            </button>
          </div>
        )}
        <ErrorBoundary variant="panel" resetKey={activeSection}>
        {activeSection === 'dashboard' && (
          <DashboardView
            viewport={viewport}
            onNavigate={navigateToSection}
            onOpenDeck={openDeck}
            onStartGeneratedQuiz={launchGeneratedQuiz}
            onLaunchVoiceTutor={launchVoiceTutor}
            onOpenLab3D={(subject) => {
              setLab3dInitialSubject(subject ?? null);
              navigateToSection('lab3d');
            }}
          />
        )}

        {activeSection === 'v50_brain' && (
          <Suspense fallback={<WorkspaceSkeleton title="SCARVEX Brain" />}>
            <BrainV50View />
          </Suspense>
        )}

        {activeSection === 'v50_knowledge' && (
          <Suspense fallback={<WorkspaceSkeleton title="Knowledge Hub" />}>
            <KnowledgeV50View />
          </Suspense>
        )}

        {activeSection === 'v50_engineering' && (
          <Suspense fallback={<WorkspaceSkeleton title="Engineering Lab" />}>
            <EngineeringV50View />
          </Suspense>
        )}

        {activeSection === 'v50_creative' && (
          <Suspense fallback={<WorkspaceSkeleton title="Creative Suite" />}>
            <CreativeV50View />
          </Suspense>
        )}

        {activeSection === 'v50_connect' && (
          <Suspense fallback={<WorkspaceSkeleton title="Study Connect" />}>
            <ConnectV50View />
          </Suspense>
        )}

        {activeSection === 'v50_cloud' && (
          <Suspense fallback={<WorkspaceSkeleton title="Cloud Sync" />}>
            <CloudV50View />
          </Suspense>
        )}

        {activeSection === 'v50_products' && (
          <Suspense fallback={<WorkspaceSkeleton title="Career & Ecosystem" />}>
            <ProductSystemsV50View />
          </Suspense>
        )}

        {activeSection === 'v40_ai' && (
          <Suspense fallback={<WorkspaceSkeleton title="AI Command" />}>
            <AiIntelligenceV40View />
          </Suspense>
        )}

        {activeSection === 'v40_edu' && (
          <Suspense fallback={<WorkspaceSkeleton title="Curriculum Engine" />}>
            <EducationV40View />
          </Suspense>
        )}

        {activeSection === 'v40_robotics' && (
          <Suspense fallback={<WorkspaceSkeleton title="Robotics & Circuits" />}>
            <RoboticsEngineeringV40View />
          </Suspense>
        )}

        {activeSection === 'v40_creative' && (
          <Suspense fallback={<WorkspaceSkeleton title="Media Studio" />}>
            <CreativeStudioV40View />
          </Suspense>
        )}

        {activeSection === 'v40_ecosystem' && (
          <Suspense fallback={<WorkspaceSkeleton title="Platform Ecosystem" />}>
            <PlatformEcosystemV40View />
          </Suspense>
        )}

        {activeSection === 'v30_ai' && (
          <Suspense fallback={<WorkspaceSkeleton title="AI Agents & Debate" />}>
            <AiIntelligenceV30View />
          </Suspense>
        )}

        {activeSection === 'v30_labs' && (
          <Suspense fallback={<WorkspaceSkeleton title="Virtual Laboratories" />}>
            <VirtualLabsV30View />
          </Suspense>
        )}

        {activeSection === 'v30_student' && (
          <Suspense fallback={<WorkspaceSkeleton title="Student Mentor Suite" />}>
            <StudentLearningV30View />
          </Suspense>
        )}

        {activeSection === 'v30_creative' && (
          <Suspense fallback={<WorkspaceSkeleton title="Production Studio" />}>
            <CreativeStudioV30View />
          </Suspense>
        )}

        {activeSection === 'v30_classroom' && (
          <Suspense fallback={<WorkspaceSkeleton title="Collaborative Classroom" />}>
            <ClassroomV30View />
          </Suspense>
        )}

        {activeSection === 'v30_system' && (
          <Suspense fallback={<WorkspaceSkeleton title="System Management" />}>
            <SystemOpsV30View />
          </Suspense>
        )}

        {activeSection === 'v22_ai' && (
          <Suspense fallback={<WorkspaceSkeleton title="AI Studio" />}>
            <AiIntelligenceV22View onNavigate={navigateToSection} />
          </Suspense>
        )}

        {activeSection === 'v22_creative' && (
          <Suspense fallback={<WorkspaceSkeleton title="Creative Studio" />}>
            <CreativeStudioV22View onNavigate={navigateToSection} />
          </Suspense>
        )}

        {activeSection === 'v22_classroom' && (
          <Suspense fallback={<WorkspaceSkeleton title="Classroom Pro" />}>
            <ClassroomSuiteV22View onNavigate={navigateToSection} />
          </Suspense>
        )}

        {activeSection === 'v22_infra' && (
          <Suspense fallback={<WorkspaceSkeleton title="System & Ops" />}>
            <InfraOpsV22View onNavigate={navigateToSection} />
          </Suspense>
        )}

        {activeSection === 'ai_brain' && (
          <Suspense fallback={<WorkspaceSkeleton title="SCARVEX AI Brain & Agents" />}>
            <AiBrainHubView
              onNavigate={navigateToSection}
              onQuickAskAi={quickAskAi}
              onOpenMusicStudio={openMusicStudio}
              onOpenDeck={openDeck}
            />
          </Suspense>
        )}

        {activeSection === 'study_tools_v21' && (
          <Suspense fallback={<WorkspaceSkeleton title="Study Lab" />}>
            <AdvancedStudyToolsView
              onNavigate={navigateToSection}
              onOpenMusicStudio={openMusicStudio}
              onOpenDeck={openDeck}
            />
          </Suspense>
        )}

        {activeSection === 'productivity_v21' && (
          <Suspense fallback={<WorkspaceSkeleton title="Productivity Suite" />}>
            <ProductivitySuiteView
              onNavigate={navigateToSection}
              onOpenMusicStudio={openMusicStudio}
            />
          </Suspense>
        )}

        {activeSection === 'notebooks' && (
          <Suspense fallback={<WorkspaceSkeleton title="SCARVEX AI Notebooks" />}>
            <NotebooksWorkspaceView
              viewport={viewport}
              initialShareToken={notebookShareToken || undefined}
              onClearShareToken={clearNotebookShareToken}
            />
          </Suspense>
        )}

        {activeSection === 'music_studio' && (
          <Suspense fallback={<WorkspaceSkeleton title="SCARVEX AI Music Studio" />}>
            <MusicStudioView
              viewport={viewport}
              launchSeed={musicLaunchSeed}
              onConsumeSeed={() => setMusicLaunchSeed(null)}
              onLaunchQuiz={launchGeneratedQuiz}
              onAskAiTutor={quickAskAi}
              onNavigate={navigateToSection}
            />
          </Suspense>
        )}

        {activeSection === 'connect' && (
          <Suspense fallback={<WorkspaceSkeleton title="SCARVEX CONNECT" />}>
            <ConnectWorkspaceView
              initialMeetingId={connectMeetingId || undefined}
              onClearInitialMeetingId={clearConnectMeetingId}
            />
          </Suspense>
        )}

        {activeSection === 'lab3d' && (
          <Suspense fallback={<WorkspaceSkeleton title="SCARVEX 3D Lab" />}>
            <Lab3DWorkspaceView
              initialSubject={lab3dInitialSubject}
              onConsumeInitialSubject={() => setLab3dInitialSubject(null)}
            />
          </Suspense>
        )}

        {activeSection === 'ar_lab' && (
          <Suspense fallback={<WorkspaceSkeleton title="SCARVEX AR Lab" />}>
            <ArLabWorkspaceView />
          </Suspense>
        )}

        {activeSection === 'vr_lab' && (
          <Suspense fallback={<WorkspaceSkeleton title="AI VR Experience Lab" />}>
            <VRExperienceLabView />
          </Suspense>
        )}

        {activeSection === 'podcast_studio' && (
          <Suspense fallback={<WorkspaceSkeleton title="AI Podcast Studio" />}>
            <PodcastStudioView
              initialSeed={podcastSeed}
              onConsumeSeed={() => setPodcastSeed(null)}
            />
          </Suspense>
        )}

        {activeSection === 'story_video_studio' && (
          <Suspense fallback={<WorkspaceSkeleton title="AI Story & Video Studio" />}>
            <StoryVideoStudioView
              initialSeed={storyVideoSeed}
              onConsumeSeed={() => setStoryVideoSeed(null)}
            />
          </Suspense>
        )}

        {activeSection === 'progress_hub' && (
          <Suspense fallback={<WorkspaceSkeleton title="Unified Student Progress" />}>
            <UnifiedProgressView />
          </Suspense>
        )}

        {activeSection === 'study_locker' && (
          <Suspense fallback={<WorkspaceSkeleton title="Study Mode & Website Locker" />}>
            <StudyModeLockerView />
          </Suspense>
        )}

        {activeSection === 'nap_alarm' && (
          <Suspense fallback={<WorkspaceSkeleton title="Nap Time, Alarms & Scheduler" />}>
            <NapAlarmSchedulerView />
          </Suspense>
        )}

        {activeSection === 'study' && (
          <StudyHubView
            viewport={viewport}
            initialDeckId={activeDeckId}
            initialQuiz={queuedQuiz}
            onAskPdfInAssistant={openPdfTutor}
            onStartQuiz={(quiz) => setQueuedQuiz(quiz)}
            onClearInitialQuiz={() => setQueuedQuiz(null)}
          />
        )}

        {activeSection === 'assistant' && (
          <AssistantView
            viewport={viewport}
            initialMode={assistantMode}
            initialPdfId={assistantPdfId}
            initialPrompt={queuedAiPrompt}
            onConsumeInitialPrompt={() => setQueuedAiPrompt('')}
            onJumpToPdfPage={jumpToPdfPage}
          />
        )}

        {activeSection === 'pdf' && (
          <PdfWorkspaceView
            viewport={viewport}
            initialPdfId={activePdfJump?.id}
            initialPage={activePdfJump?.page ?? 1}
            onOpenPdfTutor={openPdfTutor}
            onLaunchQuiz={launchGeneratedQuiz}
            onOpenNotes={() => navigateToSection('notes')}
            onTurnIntoSong={openMusicStudio}
            onOpenPodcast={(seed) => {
              setPodcastSeed(seed);
              navigateToSection('podcast_studio');
            }}
            onOpenStoryVideo={(seed) => {
              setStoryVideoSeed(seed);
              navigateToSection('story_video_studio');
            }}
          />
        )}

        {activeSection === 'notes' && (
          <NotesView
            viewport={viewport}
            onLaunchQuiz={launchGeneratedQuiz}
            onOpenDeck={openDeck}
            onTurnIntoSong={openMusicStudio}
          />
        )}

        {activeSection === 'flashcards' && (
          <FlashcardsView viewport={viewport} initialDeckId={activeDeckId} />
        )}

        {activeSection === 'quizzes' && (
          <QuizEngineView
            viewport={viewport}
            launchQuiz={queuedQuiz}
            onClearLaunchQuiz={() => setQueuedQuiz(null)}
          />
        )}

        {activeSection === 'paper_correction' && <PaperCorrectionView />}

        {activeSection === 'coding' && <CodingAssistantView />}

        {activeSection === 'whiteboard' && (
          <Suspense fallback={<WorkspaceSkeleton title="Whiteboard Studio" />}>
            <WhiteboardStudioView />
          </Suspense>
        )}

        {activeSection === 'focus' && <FocusModeView viewport={viewport} />}

        {activeSection === 'mood_reset' && <MoodResetView />}

        {activeSection === 'language' && <LanguageCoachView viewport={viewport} />}

        {activeSection === 'games' && <BrainGamesView viewport={viewport} />}

        {activeSection === 'leaderboard' && <LeaderboardView onNavigate={navigateToSection} />}

        {(activeSection === 'achievements' || activeSection === 'gamification') && (
          <AchievementsView onNavigate={navigateToSection} />
        )}

        {activeSection === 'certificates' && (
          <CertificatesView
            onNavigate={navigateToSection}
            onOpenVerify={openVerifyCertificate}
          />
        )}

        {activeSection === 'legal' && <LegalCenterView />}

        {activeSection === 'admin' && (
          <Suspense fallback={<WorkspaceSkeleton title="Admin Control Center" />}>
            <AdminControlCenterView />
          </Suspense>
        )}

        {[
          'messaging_gateway',
          'comm_whatsapp_connect',
          'comm_student_notifications',
          'comm_parent_communication',
          'comm_teacher_communication',
          'comm_class_announcements',
          'comm_ai_assistant',
          'comm_templates',
          'comm_history',
          'comm_settings',
        ].includes(activeSection) && (
          <Suspense fallback={<WorkspaceSkeleton title="SCARVEX Communication Hub" />}>
            <MessagingGatewayView initialSection={activeSection} />
          </Suspense>
        )}

        {[
          'homework',
          'planner',
          'progress',
          'galaxy',
          'study_twin',
          'projects',
          'career',
          'classroom',
          'offline_hub',
          'marketplace',
          'settings',
        ].includes(activeSection) && (
          <EcosystemViews
            section={activeSection}
            viewport={viewport}
            onNavigate={navigateToSection}
            onOpenOnboarding={() => setRevisitOnboarding(true)}
          />
        )}
        </ErrorBoundary>
      </AppShell>

          <BadgeUnlockModal onViewCollection={() => navigateToSection('achievements')} />
          <CertificateUnlockModal onNavigate={navigateToSection} />
          <StreakMilestoneToast />

          {revisitOnboarding && (
            <OnboardingExperience
              viewport={viewport}
              initialStep={0}
              isRevisit={true}
              onCloseRevisit={() => setRevisitOnboarding(false)}
            />
          )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Post-confirmation Dashboard Entry Overlay (triggered only after real session confirmation) */}
      <AnimatePresence>
        {showAuthTransition && (
          <motion.div
            key="scarvex-auth-confirmed-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-[95] h-dvh w-full bg-[#000000]/95 flex items-center justify-center p-6"
          >
            <div className="w-full max-w-sm">
              <ScarvexAuthLoader
                label={isGuest ? 'Guest Workspace Ready' : 'Authentication Confirmed'}
                sublabel="Opening your SCARVEX study dashboard..."
                confirmed={true}
                progress={100}
                logoSrc={SCARVEX_LOGO_URL}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <LegalDocumentModal />
      <CookieConsentBanner />
      <OfflineStatusBar />
      <AnimatePresence>
        {exitToastVisible && (
          <motion.div
            key="scarvex-exit-toast"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.16 }}
            role="status"
            aria-live="polite"
            className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[90] rounded-full bg-[#111114]/95 border border-white/15 px-4 py-2 text-xs font-medium text-white shadow-xl pointer-events-none whitespace-nowrap"
          >
            Press back again to exit
          </motion.div>
        )}
      </AnimatePresence>
      {introOverlay}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudyProvider>
        <LegalProvider>
          <ConsentProvider>
            <ScarvexWorkspace />
          </ConsentProvider>
        </LegalProvider>
      </StudyProvider>
    </ErrorBoundary>
  );
}
