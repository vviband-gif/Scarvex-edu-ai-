import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signOut,
  testFirestoreConnection,
} from '../lib/firebase';
import { uploadConnectFile } from '../lib/connectStore';
import {
  clearLocalStudyCacheForUser,
  deletePdfBlob,
  enqueueOfflineSyncOp,
  getLastSyncedAt,
  getOfflineModeFlag,
  listOfflineSyncOps,
  OfflineSyncMutation,
  readAllIdbStudyCacheForUser,
  readLocalCache,
  removeOfflineSyncOp,
  setLastSyncedAt,
  setOfflineModeFlag,
  writeLocalCache,
} from '../lib/localCache';
import {
  computeDeckDueCount,
  computeNextReview,
  ReviewRating,
} from '../lib/spacedRepetition';
import {
  CertificateStylePreferences,
  DEFAULT_CERTIFICATE_STYLE,
  loadCertificateStylePreferences,
  saveCertificateStylePreferences,
} from '../lib/certificateStyles';
import {
  AchievementCertificateRecord,
  AchievementNotification,
  AssistantMode,
  BadgeDefinition,
  BadgeProgressItem,
  AccountRole,
  ChatMessage,
  ChatSession,
  DeckDifficulty,
  EcosystemCategory,
  EcosystemRecord,
  ExamCountdown,
  Flashcard,
  FlashcardDeck,
  HighlightColor,
  HomeworkTask,
  LeaderboardEntry,
  NavSection,
  ObsidianThemeVariant,
  PdfAnnotation,
  PdfDocument,
  PdfStudyPack,
  QuizQuestion,
  QuizRecord,
  StreakDayRecord,
  StudyEvent,
  StudyModeSessionState,
  StudyNote,
  StudyReminder,
  ThemeMode,
  UserBadgeRecord,
  UserProfile,
  XpActionType,
} from '../types/study';
import { recordVerifiedProgressEvent } from '../lib/progressTracker';
import {
  type ClientPhoneStatus,
  fetchPhoneAccountStatus,
} from '../lib/phoneAuthApi';
import {
  BADGE_CATALOG,
  evaluateBadgeProgress,
  EXPLORER_MODULES,
  extractMetricsFromState,
  findNewlyQualifiedBadges,
  getCurrentMonthKey,
  getCurrentWeekKey,
  getLevelInfo,
  getTodayDateKey,
  getYesterdayDateKey,
  STREAK_MILESTONES,
} from '../lib/gamification';

const GUEST_SESSION_KEY = 'scarvex_guest_active_v1';
const PENDING_ACCOUNT_ROLE_KEY = 'scarvex_pending_account_role_v1';
const LAST_PORTAL_ROLE_KEY = 'scarvex_last_portal_role_v1';
const FC_FLIP_MS_KEY = 'scarvex_fc_flip_ms_v1';
const FC_AUTOFLIP_SEC_KEY = 'scarvex_fc_autoflip_sec_v1';
const GUEST_UID = 'guest_local';

export interface PendingAccountRolePayload {
  accountRole: AccountRole;
  institutionName?: string;
  subjectSpecialty?: string;
}

export function savePendingAccountRole(payload: PendingAccountRolePayload): void {
  try {
    const clean: PendingAccountRolePayload = {
      accountRole: payload.accountRole === 'teacher' ? 'teacher' : 'student',
      institutionName: payload.institutionName?.trim().slice(0, 120) || undefined,
      subjectSpecialty: payload.subjectSpecialty?.trim().slice(0, 120) || undefined,
    };
    localStorage.setItem(PENDING_ACCOUNT_ROLE_KEY, JSON.stringify(clean));
    localStorage.setItem(LAST_PORTAL_ROLE_KEY, clean.accountRole);
  } catch {
    // ignore storage errors
  }
}

export function readLastLoginPortalRole(): AccountRole {
  try {
    return localStorage.getItem(LAST_PORTAL_ROLE_KEY) === 'teacher' ? 'teacher' : 'student';
  } catch {
    return 'student';
  }
}

function consumePendingAccountRole(): PendingAccountRolePayload | null {
  try {
    const raw = localStorage.getItem(PENDING_ACCOUNT_ROLE_KEY);
    if (!raw) return null;
    localStorage.removeItem(PENDING_ACCOUNT_ROLE_KEY);
    const parsed = JSON.parse(raw) as Partial<PendingAccountRolePayload>;
    if (parsed.accountRole !== 'student' && parsed.accountRole !== 'teacher') return null;
    return {
      accountRole: parsed.accountRole,
      institutionName:
        typeof parsed.institutionName === 'string'
          ? parsed.institutionName.trim().slice(0, 120)
          : undefined,
      subjectSpecialty:
        typeof parsed.subjectSpecialty === 'string'
          ? parsed.subjectSpecialty.trim().slice(0, 120)
          : undefined,
    };
  } catch {
    return null;
  }
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function defaultExamDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 18);
  return d.toISOString().slice(0, 10);
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const VALID_DIFFICULTIES: DeckDifficulty[] = ['Beginner', 'Intermediate', 'Advanced'];
const VALID_HIGHLIGHT_COLORS: HighlightColor[] = ['purple', 'amber', 'emerald', 'sky'];

function normalizeDifficulty(val: unknown): DeckDifficulty {
  return typeof val === 'string' && (VALID_DIFFICULTIES as string[]).includes(val)
    ? (val as DeckDifficulty)
    : 'Intermediate';
}

function normalizeTags(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of val) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().toLowerCase().replace(/^#+/, '').slice(0, 32);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
      if (out.length >= 10) break;
    }
  }
  return out;
}

function normalizeAnnotations(val: unknown): PdfAnnotation[] {
  if (!Array.isArray(val)) return [];
  return val
    .slice(0, 100)
    .map((item) => {
      const a = item as Partial<PdfAnnotation> | null;
      const color =
        typeof a?.color === 'string' && (VALID_HIGHLIGHT_COLORS as string[]).includes(a.color)
          ? (a.color as HighlightColor)
          : 'purple';
      return {
        id: typeof a?.id === 'string' && a.id.trim() ? a.id.slice(0, 80) : makeId('ann'),
        page: Math.max(1, Math.min(2000, Math.round(Number(a?.page) || 1))),
        highlightedText: (typeof a?.highlightedText === 'string' ? a.highlightedText : '')
          .trim()
          .slice(0, 1200),
        note: (typeof a?.note === 'string' ? a.note : '').trim().slice(0, 1200),
        color,
        createdAt: Number(a?.createdAt) || Date.now(),
      };
    })
    .filter((a) => a.highlightedText.length > 0 || a.note.length > 0);
}

interface StudyContextValue {
  user: User | null;
  isGuest: boolean;
  activeUid: string | null;
  authReady: boolean;
  loadingData: boolean;
  syncNotice: string | null;
  clearSyncNotice: () => void;

  // Theme & Student Preferences
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  obsidianVariant: ObsidianThemeVariant;
  setObsidianVariant: (variant: ObsidianThemeVariant) => void;
  flashcardFlipDurationMs: number;
  setFlashcardFlipDurationMs: (ms: number) => void;
  flashcardAutoFlipSec: number;
  setFlashcardAutoFlipSec: (sec: number) => void;
  studentClass: string;
  setStudentClass: (level: string) => void;
  notificationsEnabled: boolean;
  setNotificationsEnabled: (enabled: boolean) => void;

  // Auth & Guest Lifecycle
  accountRole: AccountRole;
  setAccountRole: (
    role: AccountRole,
    meta?: { institutionName?: string; subjectSpecialty?: string },
  ) => Promise<void>;
  enterGuestMode: (
    role?: AccountRole,
    meta?: { institutionName?: string; subjectSpecialty?: string },
  ) => void;
  exitSession: () => Promise<void>;
  phoneStatus: ClientPhoneStatus;
  refreshPhoneStatus: () => Promise<void>;

  // Core Study Data
  profile: UserProfile | null;
  avatarUrl: string;
  updateProfileAvatar: (nextAvatarUrl: string) => Promise<string>;
  updateExtendedProfile: (
    patch: Partial<
      Pick<
        UserProfile,
        | 'displayName'
        | 'username'
        | 'bio'
        | 'academicLevel'
        | 'institutionName'
        | 'subjectSpecialty'
        | 'subjects'
        | 'privacyLeaderboardOptIn'
        | 'highContrastMode'
        | 'preferredLanguage'
      >
    >,
  ) => Promise<void>;
  studyMode: StudyModeSessionState | null;
  startStudyMode: (opts: {
    subject: string;
    goal: string;
    durationMinutes: number;
    tasks?: string[];
    muteNotifications?: boolean;
    hideDistractingModules?: boolean;
  }) => void;
  toggleStudyModeTask: (taskId: string) => void;
  stopStudyMode: (completed?: boolean) => Promise<void>;
  notes: StudyNote[];
  decks: FlashcardDeck[];
  cardsByDeck: Record<string, Flashcard[]>;
  quizzes: QuizRecord[];
  pdfs: PdfDocument[];
  chats: ChatSession[];
  events: StudyEvent[];
  records: EcosystemRecord[];
  leaderboard: LeaderboardEntry[];
  leaderboardLoading: boolean;
  leaderboardError: string | null;
  leaderboardUsingCache: boolean;
  leaderboardHasMore: boolean;
  refreshLeaderboard: () => Promise<void>;
  loadMoreLeaderboard: () => Promise<void>;
  userBadges: Record<string, UserBadgeRecord>;
  badgeProgress: BadgeProgressItem[];
  streakHistory: Record<string, StreakDayRecord>;
  pendingBadgePopups: BadgeDefinition[];
  dismissBadgePopup: () => void;
  claimStreakMilestone: (days: number) => Promise<boolean>;
  trackModuleVisited: (section: NavSection) => void;

  // Dynamic Master Achievement Certificate & Milestone Notifications
  certificates: AchievementCertificateRecord[];
  masterCertificate: AchievementCertificateRecord | null;
  certificateIssuing: boolean;
  certificateError: string | null;
  certificateProfileIncomplete: boolean;
  pendingCertificateUnlock: AchievementCertificateRecord | null;
  dismissCertificateUnlock: () => void;
  checkAndIssueMasterCertificate: (opts?: { silent?: boolean }) => Promise<AchievementCertificateRecord | null>;
  downloadCertificatePdf: (
    cert: AchievementCertificateRecord,
    styleOverride?: Partial<CertificateStylePreferences>,
  ) => Promise<void>;
  revokeCertificate: (cert: AchievementCertificateRecord) => Promise<boolean>;
  certificateStyle: CertificateStylePreferences;
  updateCertificateStyle: (patch: Partial<CertificateStylePreferences>) => void;
  resetCertificateStyle: () => void;
  notifications: AchievementNotification[];
  markNotificationRead: (id: string) => Promise<void>;
  activeMilestoneToast: { days: number; title: string; xpBonus: number } | null;
  dismissMilestoneToast: () => void;

  offlineMode: boolean;
  isNetworkOnline: boolean;
  pendingSyncCount: number;
  isSyncingCloud: boolean;
  lastSyncedAtMs: number | null;
  syncNow: () => Promise<void>;
  clearLocalCache: () => Promise<void>;
  totalDueFlashcards: number;

  // Exam Countdown, Homework Checklist, Reminders
  examCountdown: ExamCountdown;
  updateExamCountdown: (next: ExamCountdown) => void;
  homeworkTasks: HomeworkTask[];
  addHomeworkTask: (task: Omit<HomeworkTask, 'id'>) => void;
  toggleHomeworkTask: (id: string) => void;
  deleteHomeworkTask: (id: string) => void;
  reminders: StudyReminder[];
  addReminder: (rem: Omit<StudyReminder, 'id'>) => void;
  toggleReminder: (id: string) => void;
  deleteReminder: (id: string) => void;

  // Profile & Goals
  updateDailyGoal: (
    patch: Partial<
      Pick<
        UserProfile,
        | 'goalMode'
        | 'targetHours'
        | 'completedHoursToday'
        | 'targetLessons'
        | 'completedLessonsToday'
        | 'displayName'
        | 'preferredLanguage'
      >
    >,
  ) => Promise<void>;
  toggleOfflineMode: (enabled: boolean) => Promise<void>;
  awardXp: (
    amount: number,
    opts?: {
      lessonCompleted?: boolean;
      gameWon?: boolean;
      quizScore?: number;
      quizCompleted?: boolean;
      pdfSession?: boolean;
      aiTutorSession?: boolean;
      focusMinutes?: number;
      badge?: string;
      actionType?: XpActionType;
      eventKey?: string;
      reason?: string;
    },
  ) => Promise<void>;

  // Notes
  saveNote: (note: Omit<StudyNote, 'id' | 'ownerId'> & { id?: string }) => Promise<StudyNote>;
  deleteNote: (id: string) => Promise<void>;

  // Decks & Flashcards
  createDeck: (input: {
    title: string;
    subject: string;
    description: string;
    difficulty?: DeckDifficulty;
    tags?: string[];
    initialCards?: { front: string; back: string; hint: string }[];
  }) => Promise<FlashcardDeck>;
  updateDeckMetadata: (
    deckId: string,
    patch: Partial<Pick<FlashcardDeck, 'title' | 'subject' | 'description' | 'difficulty' | 'tags'>>,
  ) => Promise<void>;
  deleteDeck: (deckId: string) => Promise<void>;
  loadDeckCards: (deckId: string) => Promise<Flashcard[]>;
  addCardToDeck: (deckId: string, card: { front: string; back: string; hint: string }) => Promise<Flashcard>;
  updateCardInDeck: (
    deckId: string,
    cardId: string,
    patch: { front?: string; back?: string; hint?: string },
  ) => Promise<void>;
  deleteCardFromDeck: (deckId: string, cardId: string) => Promise<void>;
  rateFlashcard: (deckId: string, card: Flashcard, rating: ReviewRating) => Promise<Flashcard | null>;
  lastFlashcardSyncAt: number | null;

  // Quizzes
  saveQuiz: (quiz: Omit<QuizRecord, 'id' | 'ownerId'> & { id?: string }) => Promise<QuizRecord>;
  deleteQuiz: (id: string) => Promise<void>;

  // PDFs
  savePdfDocument: (pdf: Omit<PdfDocument, 'ownerId'>) => Promise<PdfDocument>;
  updatePdfStudyPack: (pdfId: string, studyPack: PdfStudyPack) => Promise<void>;
  updatePdfAnnotations: (pdfId: string, annotations: PdfAnnotation[]) => Promise<void>;
  deletePdfDocument: (pdfId: string) => Promise<void>;

  // Chats
  saveChatSession: (session: {
    id?: string;
    title: string;
    mode: AssistantMode;
    language: string;
    attachedPdfId: string;
    messages: ChatMessage[];
  }) => Promise<ChatSession>;
  deleteChatSession: (chatId: string) => Promise<void>;

  // Planner Events
  saveStudyEvent: (event: Omit<StudyEvent, 'id' | 'ownerId'> & { id?: string }) => Promise<StudyEvent>;
  toggleStudyEvent: (id: string, completed: boolean) => Promise<void>;
  deleteStudyEvent: (id: string) => Promise<void>;

  // Ecosystem Records
  saveEcosystemRecord: (rec: {
    id?: string;
    category: EcosystemCategory;
    title: string;
    summary: string;
    status: string;
    score?: number;
  }) => Promise<EcosystemRecord>;
  deleteEcosystemRecord: (id: string) => Promise<void>;

  // Refresh & Starter Seed
  refreshCloudData: () => Promise<void>;
  seedStarterWorkspace: () => Promise<void>;
}

const StudyContext = createContext<StudyContextValue | null>(null);

export function StudyProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GUEST_SESSION_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Official SCARVEX EDU AI Logo Design System: White Mode (primary) & Black Mode
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('scarvex_theme_mode_v3') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const obsidianVariant: ObsidianThemeVariant = 'pure_obsidian';

  const [flashcardFlipDurationMs, setFlashcardFlipDurationMsState] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem(FC_FLIP_MS_KEY));
      return Number.isFinite(n) && n >= 100 && n <= 1200 ? Math.round(n) : 300;
    } catch {
      return 300;
    }
  });

  const [flashcardAutoFlipSec, setFlashcardAutoFlipSecState] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem(FC_AUTOFLIP_SEC_KEY));
      return Number.isFinite(n) && n >= 0 && n <= 60 ? Math.round(n) : 0;
    } catch {
      return 0;
    }
  });

  const [studentClass, setStudentClassState] = useState<string>('High School (Grade 11-12)');
  const [notificationsEnabled, setNotificationsState] = useState<boolean>(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const [cardsByDeck, setCardsByDeck] = useState<Record<string, Flashcard[]>>({});
  const [lastFlashcardSyncAt, setLastFlashcardSyncAt] = useState<number | null>(null);
  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [pdfs, setPdfs] = useState<PdfDocument[]>([]);
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [events, setEvents] = useState<StudyEvent[]>([]);
  const [records, setRecords] = useState<EcosystemRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [leaderboardUsingCache, setLeaderboardUsingCache] = useState(false);
  const [leaderboardHasMore, setLeaderboardHasMore] = useState(false);
  const leaderboardCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const leaderboardRef = useRef<LeaderboardEntry[]>(leaderboard);
  leaderboardRef.current = leaderboard;

  const [userBadges, setUserBadges] = useState<Record<string, UserBadgeRecord>>({});
  const [streakHistory, setStreakHistory] = useState<Record<string, StreakDayRecord>>({});
  const [pendingBadgePopups, setPendingBadgePopups] = useState<BadgeDefinition[]>([]);
  const [certificates, setCertificates] = useState<AchievementCertificateRecord[]>([]);
  const [certificateIssuing, setCertificateIssuing] = useState(false);
  const [certificateError, setCertificateError] = useState<string | null>(null);
  const [certificateProfileIncomplete, setCertificateProfileIncomplete] = useState(false);
  const [pendingCertificateUnlock, setPendingCertificateUnlock] =
    useState<AchievementCertificateRecord | null>(null);
  const [certificateStyle, setCertificateStyle] = useState<CertificateStylePreferences>(() =>
    loadCertificateStylePreferences(),
  );
  const [notifications, setNotifications] = useState<AchievementNotification[]>([]);
  const [activeMilestoneToast, setActiveMilestoneToast] = useState<{
    days: number;
    title: string;
    xpBonus: number;
  } | null>(null);

  const processedLocalEventsRef = useRef<Set<string>>(new Set());
  const earlyAdopterCheckedRef = useRef<string | null>(null);
  const certAutoCheckKeyRef = useRef<string | null>(null);
  const milestoneToastShownRef = useRef<Set<string>>(new Set());
  const userBadgesRef = useRef<Record<string, UserBadgeRecord>>(userBadges);
  userBadgesRef.current = userBadges;
  const profileRef = useRef<UserProfile | null>(profile);
  profileRef.current = profile;
  const certificatesRef = useRef<AchievementCertificateRecord[]>(certificates);
  certificatesRef.current = certificates;
  const [offlineMode, setOfflineMode] = useState(false);
  const [isNetworkOnline, setIsNetworkOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [lastSyncedAtMs, setLastSyncedAtMs] = useState<number | null>(null);
  const flushingQueueRef = useRef(false);

  const [examCountdown, setExamCountdownState] = useState<ExamCountdown>({
    title: 'Final Board & Midterm Exams',
    date: defaultExamDate(),
  });
  const [homeworkTasks, setHomeworkTasks] = useState<HomeworkTask[]>([]);
  const [reminders, setReminders] = useState<StudyReminder[]>([]);
  const [studyMode, setStudyMode] = useState<StudyModeSessionState | null>(() => {
    try {
      const raw = localStorage.getItem('scarvex_active_study_mode_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StudyModeSessionState;
      return parsed && parsed.active ? parsed : null;
    } catch {
      return null;
    }
  });
  const [phoneStatus, setPhoneStatus] = useState<ClientPhoneStatus>({
    loading: false,
    emailVerified: false,
    phoneVerified: false,
    maskedPhone: '',
    countryIso: '',
    verifiedAtMs: null,
    provider: 'none',
    comingSoon: true,
  });

  const activeUid = user ? user.uid : isGuest ? GUEST_UID : null;
  const hasVerifiedAuthToken = Boolean(user && (user.emailVerified || user.phoneNumber));
  const shouldSyncCloud = Boolean(
    user && !isGuest && !offlineMode && isNetworkOnline && hasVerifiedAuthToken,
  );

  const isOfflineOrTransientError = useCallback((err: unknown): boolean => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
    const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '').toLowerCase()
        : '';
    return (
      code.includes('unavailable') ||
      code.includes('deadline-exceeded') ||
      code.includes('failed-precondition') ||
      msg.includes('offline') ||
      msg.includes('network') ||
      msg.includes('failed to fetch') ||
      msg.includes('unavailable')
    );
  }, []);

  const refreshPendingSyncCount = useCallback(async (uid: string | null) => {
    if (!uid) {
      setPendingSyncCount(0);
      return;
    }
    const ops = await listOfflineSyncOps(uid);
    setPendingSyncCount(ops.length);
  }, []);

  const queueCloudMutation = useCallback(
    async (mutation: Omit<OfflineSyncMutation, 'id' | 'queuedAtMs'>) => {
      if (!user || isGuest) return;
      await enqueueOfflineSyncOp(mutation);
      const ops = await listOfflineSyncOps(user.uid);
      setPendingSyncCount(ops.length);
    },
    [user, isGuest],
  );

  const flushOfflineSyncQueue = useCallback(
    async (targetUser: User, showSuccessToast = true): Promise<number> => {
      if (flushingQueueRef.current) return 0;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
      if (!targetUser.emailVerified && !targetUser.phoneNumber) return 0;

      const ops = await listOfflineSyncOps(targetUser.uid);
      if (ops.length === 0) {
        setPendingSyncCount(0);
        return 0;
      }

      flushingQueueRef.current = true;
      setIsSyncingCloud(true);
      let syncedCount = 0;

      // Ensure parent deck creations run before card writes so Firestore rules pass
      const ordered = [...ops].sort((a, b) => {
        const aDeckCreate = a.entityType === 'deck' && a.op === 'set' ? 0 : a.entityType === 'card' ? 2 : 1;
        const bDeckCreate = b.entityType === 'deck' && b.op === 'set' ? 0 : b.entityType === 'card' ? 2 : 1;
        if (aDeckCreate !== bDeckCreate) return aDeckCreate - bDeckCreate;
        return a.queuedAtMs - b.queuedAtMs;
      });

      try {
        for (const op of ordered) {
          if (typeof navigator !== 'undefined' && !navigator.onLine) break;
          if (!Array.isArray(op.pathSegments) || op.pathSegments.length < 2) {
            await removeOfflineSyncOp(op.id);
            continue;
          }
          const [firstSeg, ...restSegs] = op.pathSegments;
          const docRef = doc(db, firstSeg, ...restSegs);
          try {
            if (op.op === 'delete') {
              await deleteDoc(docRef);
            } else if (op.op === 'set') {
              const data: Record<string, unknown> = { ...(op.payload || {}) };
              if (op.stampCreatedAt) data.createdAt = serverTimestamp();
              if (op.stampUpdatedAt) data.updatedAt = serverTimestamp();
              await setDoc(docRef, data, { merge: false });
            } else {
              const data: Record<string, unknown> = { ...(op.payload || {}) };
              if (op.stampUpdatedAt) data.updatedAt = serverTimestamp();
              try {
                await updateDoc(docRef, data);
              } catch (updErr) {
                const code =
                  typeof updErr === 'object' && updErr !== null && 'code' in updErr
                    ? String((updErr as { code?: unknown }).code || '')
                    : '';
                // If the document was deleted remotely before our offline edit synced, drop stale update
                if (code === 'not-found') {
                  await removeOfflineSyncOp(op.id);
                  continue;
                }
                throw updErr;
              }
            }
            await removeOfflineSyncOp(op.id);
            syncedCount += 1;
          } catch (err) {
            if (isOfflineOrTransientError(err)) {
              break;
            }
            console.warn('Skipped non-retryable offline sync op:', op.id, err);
            await removeOfflineSyncOp(op.id);
          }
        }

        const remaining = await listOfflineSyncOps(targetUser.uid);
        setPendingSyncCount(remaining.length);

        if (syncedCount > 0) {
          const now = Date.now();
          setLastSyncedAt(targetUser.uid, now);
          setLastSyncedAtMs(now);
          if (showSuccessToast) {
            setSyncNotice(
              `Synced ${syncedCount} offline ${syncedCount === 1 ? 'change' : 'changes'} to cloud.`,
            );
          }
        }
        return syncedCount;
      } finally {
        flushingQueueRef.current = false;
        setIsSyncingCloud(false);
      }
    },
    [isOfflineOrTransientError],
  );

  // Official SCARVEX EDU AI Design System: White Mode (Primary) & Black Mode
  const setTheme = useCallback((mode: ThemeMode) => {
    const resolved: 'dark' | 'light' = mode === 'dark' ? 'dark' : 'light';
    setThemeState(resolved);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', resolved === 'dark');
      document.documentElement.style.backgroundColor = resolved === 'dark' ? '#000000' : '#FFFFFF';
      document.documentElement.style.color = resolved === 'dark' ? '#FFFFFF' : '#000000';
      const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (meta) meta.content = resolved === 'dark' ? '#000000' : '#FFFFFF';
    }
    try {
      localStorage.setItem('scarvex_theme_mode_v3', resolved);
    } catch {
      // ignore
    }
  }, []);

  const setObsidianVariant = useCallback((_variant: ObsidianThemeVariant) => {
    if (typeof document !== 'undefined') {
      document.documentElement.removeAttribute('data-obsidian-theme');
    }
  }, []);

  const setFlashcardFlipDurationMs = useCallback((ms: number) => {
    const clamped = Math.min(1200, Math.max(100, Math.round(Number(ms) || 300)));
    setFlashcardFlipDurationMsState(clamped);
    try {
      localStorage.setItem(FC_FLIP_MS_KEY, String(clamped));
    } catch {
      // ignore
    }
  }, []);

  const setFlashcardAutoFlipSec = useCallback((sec: number) => {
    const clamped = Math.min(60, Math.max(0, Math.round(Number(sec) || 0)));
    setFlashcardAutoFlipSecState(clamped);
    try {
      localStorage.setItem(FC_AUTOFLIP_SEC_KEY, String(clamped));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem('scarvex_theme_mode_v3');
    } catch {
      // ignore
    }
    const resolved: 'dark' | 'light' = stored === 'dark' ? 'dark' : 'light';
    setThemeState(resolved);
    document.documentElement.classList.toggle('dark', resolved === 'dark');
    document.documentElement.removeAttribute('data-obsidian-theme');
    document.documentElement.style.backgroundColor = resolved === 'dark' ? '#000000' : '#FFFFFF';
    document.documentElement.style.color = resolved === 'dark' ? '#FFFFFF' : '#000000';
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = resolved === 'dark' ? '#000000' : '#FFFFFF';
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        setIsGuest(false);
        try {
          localStorage.removeItem(GUEST_SESSION_KEY);
        } catch {
          // ignore
        }
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshPhoneStatus = useCallback(async () => {
    if (!user || isGuest) {
      setPhoneStatus({
        loading: false,
        emailVerified: false,
        phoneVerified: false,
        maskedPhone: '',
        countryIso: '',
        verifiedAtMs: null,
        provider: 'none',
        comingSoon: true,
      });
      return;
    }
    setPhoneStatus((prev) => ({ ...prev, loading: true }));
    try {
      const idToken = await user.getIdToken();
      const status = await fetchPhoneAccountStatus(idToken);
      setPhoneStatus({
        ...status,
        emailVerified: Boolean(user.emailVerified || status.emailVerified),
        phoneVerified: Boolean(status.phoneVerified || user.phoneNumber),
        maskedPhone: status.maskedPhone || (user.phoneNumber ? `${user.phoneNumber.slice(0, 3)}••••${user.phoneNumber.slice(-4)}` : ''),
      });
    } catch {
      setPhoneStatus((prev) => ({
        ...prev,
        loading: false,
        emailVerified: Boolean(user.emailVerified),
        phoneVerified: Boolean(user.phoneNumber),
      }));
    }
  }, [user, isGuest]);

  useEffect(() => {
    void refreshPhoneStatus();
  }, [refreshPhoneStatus]);

  const hydrateFromCache = useCallback(
    (
      uid: string,
      fallbackName = 'Scholar',
      roleOverride?: { accountRole: AccountRole; institutionName?: string; subjectSpecialty?: string },
    ) => {
      const cachedProfile = readLocalCache<UserProfile | null>(uid, 'profile', null);
      if (cachedProfile) {
        const mergedProfile: UserProfile = roleOverride
          ? {
              ...cachedProfile,
              accountRole: roleOverride.accountRole,
              institutionName: roleOverride.institutionName ?? cachedProfile.institutionName,
              subjectSpecialty: roleOverride.subjectSpecialty ?? cachedProfile.subjectSpecialty,
              displayName:
                cachedProfile.displayName === 'Guest Scholar' || cachedProfile.displayName === 'Guest Educator'
                  ? fallbackName
                  : cachedProfile.displayName,
            }
          : {
              ...cachedProfile,
              accountRole: cachedProfile.accountRole === 'teacher' ? 'teacher' : 'student',
            };
        setProfile(mergedProfile);
        if (roleOverride) writeLocalCache(uid, 'profile', mergedProfile);
      } else {
        const fresh: UserProfile = {
          userId: uid,
          displayName: fallbackName,
          accountRole: roleOverride?.accountRole ?? readLastLoginPortalRole(),
          institutionName: roleOverride?.institutionName ?? '',
          subjectSpecialty: roleOverride?.subjectSpecialty ?? '',
          goalMode: 'hours',
          targetHours: 2,
          completedHoursToday: 0.5,
          targetLessons: 4,
          completedLessonsToday: 1,
          goalDate: todayIso(),
          xp: 120,
          streakDays: 1,
          gamesWon: 0,
          bestQuizScore: 0,
          badges: ['SCARVEX Initiate'],
          offlineMode: false,
          preferredLanguage: 'English',
        };
        setProfile(fresh);
        writeLocalCache(uid, 'profile', fresh);
      }
    setNotes(readLocalCache<StudyNote[]>(uid, 'notes', []));
    const cachedDecks = readLocalCache<FlashcardDeck[]>(uid, 'decks', []).map((d) => ({
      ...d,
      difficulty: normalizeDifficulty(d.difficulty),
      tags: normalizeTags(d.tags),
    }));
    setDecks(cachedDecks);
    setCardsByDeck(readLocalCache<Record<string, Flashcard[]>>(uid, 'cardsByDeck', {}));
    setQuizzes(readLocalCache<QuizRecord[]>(uid, 'quizzes', []));
    const cachedPdfs = readLocalCache<PdfDocument[]>(uid, 'pdfs', []).map((p) => ({
      ...p,
      annotations: normalizeAnnotations(p.annotations),
    }));
    setPdfs(cachedPdfs);
    setChats(readLocalCache<ChatSession[]>(uid, 'chats', []));
    setEvents(readLocalCache<StudyEvent[]>(uid, 'events', []));
    setRecords(readLocalCache<EcosystemRecord[]>(uid, 'records', []));
    setLeaderboard(readLocalCache<LeaderboardEntry[]>(uid, 'leaderboard', []));
    setUserBadges(readLocalCache<Record<string, UserBadgeRecord>>(uid, 'userBadges', {}));
    setStreakHistory(readLocalCache<Record<string, StreakDayRecord>>(uid, 'streakHistory', {}));
    setCertificates(readLocalCache<AchievementCertificateRecord[]>(uid, 'certificates', []));
    setNotifications(readLocalCache<AchievementNotification[]>(uid, 'notifications', []));
    setOfflineMode(getOfflineModeFlag(uid));
    setStudentClassState(readLocalCache<string>(uid, 'studentClass', 'High School (Grade 11-12)'));
    setNotificationsState(readLocalCache<boolean>(uid, 'notifications', false));
    setExamCountdownState(
      readLocalCache<ExamCountdown>(uid, 'examCountdown', {
        title: 'Final Board & Midterm Exams',
        date: defaultExamDate(),
      }),
    );
    setHomeworkTasks(
      readLocalCache<HomeworkTask[]>(uid, 'homeworkTasks', [
        {
          id: 'hw_starter_1',
          title: 'Complete Chapter 4 Physics numerical problems',
          subject: 'Physics',
          dueDate: todayIso(),
          done: false,
        },
        {
          id: 'hw_starter_2',
          title: 'Review 15 active-recall flashcards',
          subject: 'General',
          dueDate: todayIso(),
          done: false,
        },
      ]),
    );
    setReminders(
      readLocalCache<StudyReminder[]>(uid, 'reminders', [
        { id: 'rem_1', title: 'Evening Active Recall Drill', time: '19:30', enabled: true },
        { id: 'rem_2', title: 'Morning Formula Revision', time: '07:30', enabled: true },
      ]),
    );
    setLastSyncedAtMs(getLastSyncedAt(uid));

    // Async IndexedDB hydration enriches larger datasets that may exceed localStorage quotas
    void readAllIdbStudyCacheForUser(uid).then((idbMap) => {
      if (!idbMap || Object.keys(idbMap).length === 0) return;
      if (idbMap.profile && typeof idbMap.profile === 'object') {
        setProfile((prev) => prev ?? (idbMap.profile as UserProfile));
      }
      if (Array.isArray(idbMap.notes) && (idbMap.notes as StudyNote[]).length > 0) {
        setNotes((prev) => (prev.length > 0 ? prev : (idbMap.notes as StudyNote[])));
      }
      if (Array.isArray(idbMap.decks) && (idbMap.decks as FlashcardDeck[]).length > 0) {
        setDecks((prev) =>
          prev.length > 0
            ? prev
            : (idbMap.decks as FlashcardDeck[]).map((d) => ({
                ...d,
                difficulty: normalizeDifficulty(d.difficulty),
                tags: normalizeTags(d.tags),
              })),
        );
      }
      if (idbMap.cardsByDeck && typeof idbMap.cardsByDeck === 'object') {
        setCardsByDeck((prev) =>
          Object.keys(prev).length > 0 ? prev : (idbMap.cardsByDeck as Record<string, Flashcard[]>),
        );
      }
      if (Array.isArray(idbMap.quizzes) && (idbMap.quizzes as QuizRecord[]).length > 0) {
        setQuizzes((prev) => (prev.length > 0 ? prev : (idbMap.quizzes as QuizRecord[])));
      }
      if (Array.isArray(idbMap.pdfs) && (idbMap.pdfs as PdfDocument[]).length > 0) {
        setPdfs((prev) =>
          prev.length > 0
            ? prev
            : (idbMap.pdfs as PdfDocument[]).map((p) => ({
                ...p,
                annotations: normalizeAnnotations(p.annotations),
              })),
        );
      }
      if (Array.isArray(idbMap.chats) && (idbMap.chats as ChatSession[]).length > 0) {
        setChats((prev) => (prev.length > 0 ? prev : (idbMap.chats as ChatSession[])));
      }
      if (Array.isArray(idbMap.events) && (idbMap.events as StudyEvent[]).length > 0) {
        setEvents((prev) => (prev.length > 0 ? prev : (idbMap.events as StudyEvent[])));
      }
      if (Array.isArray(idbMap.records) && (idbMap.records as EcosystemRecord[]).length > 0) {
        setRecords((prev) => (prev.length > 0 ? prev : (idbMap.records as EcosystemRecord[])));
      }
      if (typeof idbMap.last_synced_at === 'number' && idbMap.last_synced_at > 0) {
        setLastSyncedAtMs((prev) => prev ?? (idbMap.last_synced_at as number));
      }
    });
    void refreshPendingSyncCount(uid);
  }, [refreshPendingSyncCount]);

  const syncLeaderboard = useCallback(
    async (
      prof: UserProfile,
      canSync: boolean,
      badgeMap?: Record<string, UserBadgeRecord>,
    ) => {
      if (!canSync) return;
      if (prof.privacyLeaderboardOptIn !== true) return;
      const bMap = badgeMap ?? userBadgesRef.current;
      const unlockedList = Object.values(bMap).sort((a, b) => b.unlockedAtMs - a.unlockedAtMs);
      const badgeCount = unlockedList.length;
      const latestBadgeId = unlockedList[0]?.badgeId ?? '';
      const level = getLevelInfo(prof.xp).level;
      const weekKey = prof.weekKey || getCurrentWeekKey();
      const monthKey = prof.monthKey || getCurrentMonthKey();

      const safeAvatarUrl =
        typeof prof.avatarUrl === 'string' && !prof.avatarUrl.startsWith('data:')
          ? prof.avatarUrl.trim().slice(0, 512)
          : '';

      try {
        await setDoc(
          doc(db, 'leaderboard', prof.userId),
          {
            userId: prof.userId,
            displayName: prof.displayName.slice(0, 80),
            avatarUrl: safeAvatarUrl,
            xp: Math.max(0, Math.round(prof.xp)),
            weeklyXp: Math.max(0, Math.round(prof.weeklyXp ?? 0)),
            monthlyXp: Math.max(0, Math.round(prof.monthlyXp ?? 0)),
            weekKey,
            monthKey,
            level,
            badgeCount,
            latestBadgeId,
            streakDays: Math.max(0, Math.round(prof.streakDays)),
            gamesWon: Math.max(0, Math.round(prof.gamesWon)),
            bestQuizScore: Math.max(0, Math.min(100, Math.round(prof.bestQuizScore))),
            quizzesCompleted: Math.max(0, Math.round(prof.quizzesCompleted ?? 0)),
            activitiesCompleted: Math.max(0, Math.round(prof.activitiesCompleted ?? 0)),
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      } catch (err) {
        console.warn('Leaderboard sync skipped:', err);
      }
    },
    [],
  );

  const mapLeaderboardDoc = (d: QueryDocumentSnapshot<DocumentData>): LeaderboardEntry => {
    const v = d.data();
    return {
      userId: v.userId || d.id,
      displayName: v.displayName || 'Scholar',
      avatarUrl: typeof v.avatarUrl === 'string' ? v.avatarUrl : '',
      xp: Number(v.xp) || 0,
      weeklyXp: Number(v.weeklyXp) || 0,
      monthlyXp: Number(v.monthlyXp) || 0,
      weekKey: typeof v.weekKey === 'string' ? v.weekKey : undefined,
      monthKey: typeof v.monthKey === 'string' ? v.monthKey : undefined,
      level: Number(v.level) || getLevelInfo(Number(v.xp) || 0).level,
      badgeCount: Number(v.badgeCount) || 0,
      latestBadgeId: typeof v.latestBadgeId === 'string' ? v.latestBadgeId : undefined,
      streakDays: Number(v.streakDays) || 0,
      gamesWon: Number(v.gamesWon) || 0,
      bestQuizScore: Number(v.bestQuizScore) || 0,
      quizzesCompleted: Number(v.quizzesCompleted) || 0,
      activitiesCompleted: Number(v.activitiesCompleted) || 0,
      updatedAtMs: v.updatedAt?.toMillis?.() ?? Date.now(),
    };
  };

  const refreshLeaderboard = useCallback(async () => {
    if (!user || isGuest || offlineMode) {
      setLeaderboardError(null);
      setLeaderboardUsingCache(false);
      setLeaderboardHasMore(false);
      return;
    }
    setLeaderboardLoading(true);
    setLeaderboardError(null);

    const fetchLeaderboardPage = async () =>
      getDocs(query(collection(db, 'leaderboard'), where('xp', '>=', 0), orderBy('xp', 'desc'), limit(50)));

    try {
      let snap;
      try {
        snap = await fetchLeaderboardPage();
      } catch (firstErr) {
        // Automatic single retry after brief backoff for transient network/auth token refresh
        await new Promise((r) => setTimeout(r, 600));
        try {
          snap = await fetchLeaderboardPage();
        } catch {
          // Secondary fallback without orderBy in case composite index is still warming up
          snap = await getDocs(query(collection(db, 'leaderboard'), where('xp', '>=', 0), limit(50)));
          if (!snap) throw firstErr;
        }
      }

      const nextLb = snap.docs.map(mapLeaderboardDoc);
      leaderboardCursorRef.current = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
      setLeaderboardHasMore(snap.docs.length === 50);
      setLeaderboardUsingCache(false);

      // Keep the signed-in user's own leaderboard document up to date if behind live profile
      const curProf = profileRef.current;
      const myDoc = nextLb.find((e) => e.userId === user.uid);
      const myBadgeCount = Object.keys(userBadgesRef.current).length;
      if (
        curProf &&
        (!myDoc ||
          myDoc.xp < curProf.xp ||
          (myDoc.badgeCount ?? 0) < myBadgeCount ||
          myDoc.displayName !== curProf.displayName)
      ) {
        syncLeaderboard(curProf, true, userBadgesRef.current).catch(() => {});
      }

      setLeaderboard(nextLb);
      writeLocalCache(user.uid, 'leaderboard', nextLb);
    } catch (err) {
      console.warn('Leaderboard refresh fallback to verified cache:', err);
      const cached = readLocalCache<LeaderboardEntry[]>(user.uid, 'leaderboard', []);
      const curProf = profileRef.current;
      const existing = leaderboardRef.current.length > 0 ? leaderboardRef.current : cached;

      if (existing.length > 0) {
        setLeaderboard(existing);
        setLeaderboardUsingCache(true);
        setLeaderboardError(null);
      } else if (curProf) {
        const unlockedList = Object.values(userBadgesRef.current).sort((a, b) => b.unlockedAtMs - a.unlockedAtMs);
        const selfEntry: LeaderboardEntry = {
          userId: curProf.userId,
          displayName: curProf.displayName,
          xp: curProf.xp,
          weeklyXp: curProf.weeklyXp ?? 0,
          monthlyXp: curProf.monthlyXp ?? 0,
          weekKey: curProf.weekKey ?? getCurrentWeekKey(),
          monthKey: curProf.monthKey ?? getCurrentMonthKey(),
          level: getLevelInfo(curProf.xp).level,
          badgeCount: unlockedList.length,
          latestBadgeId: unlockedList[0]?.badgeId ?? '',
          streakDays: curProf.streakDays,
          gamesWon: curProf.gamesWon,
          bestQuizScore: curProf.bestQuizScore,
          quizzesCompleted: curProf.quizzesCompleted ?? 0,
          activitiesCompleted: curProf.activitiesCompleted ?? 0,
          updatedAtMs: Date.now(),
        };
        setLeaderboard([selfEntry]);
        setLeaderboardUsingCache(true);
        setLeaderboardError(null);
      } else {
        setLeaderboardUsingCache(false);
        setLeaderboardError('Rankings are syncing. Tap Refresh to reload.');
      }
    } finally {
      setLeaderboardLoading(false);
    }
  }, [user, isGuest, offlineMode, syncLeaderboard]);

  const loadMoreLeaderboard = useCallback(async () => {
    if (!user || isGuest || offlineMode || !leaderboardCursorRef.current || leaderboardLoading) return;
    setLeaderboardLoading(true);
    setLeaderboardError(null);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'leaderboard'),
          where('xp', '>=', 0),
          orderBy('xp', 'desc'),
          startAfter(leaderboardCursorRef.current),
          limit(50),
        ),
      );
      const moreEntries = snap.docs.map(mapLeaderboardDoc);
      leaderboardCursorRef.current = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
      setLeaderboardHasMore(snap.docs.length === 50);
      setLeaderboard((prev) => {
        const merged = new Map<string, LeaderboardEntry>();
        prev.forEach((e) => merged.set(e.userId, e));
        moreEntries.forEach((e) => merged.set(e.userId, e));
        const next = Array.from(merged.values());
        writeLocalCache(user.uid, 'leaderboard', next);
        return next;
      });
    } catch (err) {
      console.warn('Load more leaderboard failed:', err);
      setLeaderboardError('Could not load more learners.');
    } finally {
      setLeaderboardLoading(false);
    }
  }, [user, isGuest, offlineMode, leaderboardLoading]);

  const loadAllFromCloud = useCallback(
    async (currentUser: User, forceOfflineCheck?: boolean) => {
      const uid = currentUser.uid;
      const isOff = forceOfflineCheck ?? getOfflineModeFlag(uid);
      const fallbackName =
        currentUser.displayName || currentUser.email?.split('@')[0] || 'Scholar';
      hydrateFromCache(uid, fallbackName);

      if (isOff || (typeof navigator !== 'undefined' && !navigator.onLine)) return;

      const canWriteCloud = Boolean(currentUser.emailVerified || currentUser.phoneNumber);

      // Replay any pending offline mutations before pulling fresh cloud state (only when token is verified)
      if (canWriteCloud) {
        await flushOfflineSyncQueue(currentUser, true);
      }

      setLoadingData(true);
      setIsSyncingCloud(true);
      try {
        const userRef = doc(db, 'users', uid);
        let userSnap;
        try {
          userSnap = await getDoc(userRef);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        }

        const currentWeek = getCurrentWeekKey();
        const currentMonth = getCurrentMonthKey();

        const pendingRole = consumePendingAccountRole();
        let loadedProfile: UserProfile;
        if (!userSnap.exists()) {
          const initialRole: AccountRole = 'student';
          loadedProfile = {
            userId: uid,
            displayName: fallbackName.slice(0, 100),
            avatarUrl: (currentUser.photoURL || '').slice(0, 512),
            accountRole: initialRole,
            institutionName: pendingRole?.institutionName || '',
            subjectSpecialty: pendingRole?.subjectSpecialty || '',
            goalMode: 'hours',
            targetHours: 2,
            completedHoursToday: 0,
            targetLessons: 4,
            completedLessonsToday: 0,
            goalDate: todayIso(),
            xp: 0,
            weeklyXp: 0,
            monthlyXp: 0,
            weekKey: currentWeek,
            monthKey: currentMonth,
            streakDays: 1,
            longestStreak: 1,
            lastActivityDate: getTodayDateKey(),
            gamesWon: 0,
            bestQuizScore: 0,
            activitiesCompleted: 0,
            quizzesCompleted: 0,
            highScoreQuizzes: 0,
            perfectQuizzes: 0,
            pdfSessions: 0,
            aiTutorSessions: 0,
            exploredModules: ['dashboard'],
            claimedStreakMilestones: [],
            badges: [],
            offlineMode: false,
            preferredLanguage: 'English',
            privacyLeaderboardOptIn: false,
          };
          if (canWriteCloud) {
            try {
              await setDoc(userRef, {
                ...loadedProfile,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
            }
            await syncLeaderboard(loadedProfile, true, {});
          } else {
            setSyncNotice(
              'Verify your email address to enable cloud sync. Your study workspace is saved locally in the meantime.',
            );
          }
        } else {
          const data = userSnap.data();
          const sameDay = data.goalDate === todayIso();
          const sameWeek = data.weekKey === currentWeek;
          const sameMonth = data.monthKey === currentMonth;
          const storedRole: AccountRole = data.accountRole === 'teacher' ? 'teacher' : 'student';
          const effectiveRole: AccountRole = storedRole;
          const effectiveInstitution =
            pendingRole?.institutionName ||
            (typeof data.institutionName === 'string' ? data.institutionName : '');
          const effectiveSpecialty =
            pendingRole?.subjectSpecialty ||
            (typeof data.subjectSpecialty === 'string' ? data.subjectSpecialty : '');
          const loadedAvatarUrl =
            typeof data.avatarUrl === 'string'
              ? data.avatarUrl.slice(0, 512)
              : (currentUser.photoURL || '').slice(0, 512);
          loadedProfile = {
            userId: uid,
            displayName: data.displayName || fallbackName,
            avatarUrl: loadedAvatarUrl,
            accountRole: effectiveRole,
            institutionName: effectiveInstitution,
            subjectSpecialty: effectiveSpecialty,
            goalMode: data.goalMode === 'lessons' ? 'lessons' : 'hours',
            targetHours: Number(data.targetHours) || 2,
            completedHoursToday: sameDay ? Number(data.completedHoursToday) || 0 : 0,
            targetLessons: Number(data.targetLessons) || 4,
            completedLessonsToday: sameDay ? Number(data.completedLessonsToday) || 0 : 0,
            goalDate: todayIso(),
            xp: Number(data.xp) || 0,
            weeklyXp: sameWeek ? Number(data.weeklyXp) || 0 : 0,
            monthlyXp: sameMonth ? Number(data.monthlyXp) || 0 : 0,
            weekKey: currentWeek,
            monthKey: currentMonth,
            streakDays: Number(data.streakDays) || 1,
            longestStreak: Math.max(Number(data.streakDays) || 1, Number(data.longestStreak) || 1),
            lastActivityDate: typeof data.lastActivityDate === 'string' ? data.lastActivityDate : '',
            gamesWon: Number(data.gamesWon) || 0,
            bestQuizScore: Number(data.bestQuizScore) || 0,
            activitiesCompleted: Number(data.activitiesCompleted) || 0,
            quizzesCompleted: Number(data.quizzesCompleted) || 0,
            highScoreQuizzes: Number(data.highScoreQuizzes) || 0,
            perfectQuizzes: Number(data.perfectQuizzes) || 0,
            pdfSessions: Number(data.pdfSessions) || 0,
            aiTutorSessions: Number(data.aiTutorSessions) || 0,
            exploredModules: Array.isArray(data.exploredModules) ? data.exploredModules : ['dashboard'],
            claimedStreakMilestones: Array.isArray(data.claimedStreakMilestones)
              ? data.claimedStreakMilestones.filter((n: unknown) => typeof n === 'number')
              : [],
            badges: Array.isArray(data.badges) ? data.badges : [],
            offlineMode: Boolean(data.offlineMode),
            preferredLanguage: data.preferredLanguage || 'English',
            username: typeof data.username === 'string' ? data.username.slice(0, 40) : '',
            bio: typeof data.bio === 'string' ? data.bio.slice(0, 280) : '',
            academicLevel: typeof data.academicLevel === 'string' ? data.academicLevel.slice(0, 60) : '',
            subjects: Array.isArray(data.subjects)
              ? data.subjects.filter((s: unknown): s is string => typeof s === 'string').slice(0, 15)
              : [],
            privacyLeaderboardOptIn: data.privacyLeaderboardOptIn === true,
            highContrastMode: Boolean(data.highContrastMode),
            phoneE164: typeof data.phoneE164 === 'string' ? data.phoneE164 : '',
            phoneCountryCode: typeof data.phoneCountryCode === 'string' ? data.phoneCountryCode : '',
            phoneMasked: typeof data.phoneMasked === 'string' ? data.phoneMasked : '',
            phoneVerified: Boolean(data.phoneVerified),
            phoneVerifiedAtMs: Number(data.phoneVerifiedAtMs) || undefined,
          };

          if (
            canWriteCloud &&
            pendingRole &&
            (pendingRole.accountRole !== storedRole ||
              Boolean(pendingRole.institutionName) ||
              Boolean(pendingRole.subjectSpecialty))
          ) {
            updateDoc(userRef, {
              accountRole: effectiveRole,
              institutionName: effectiveInstitution.slice(0, 120),
              subjectSpecialty: effectiveSpecialty.slice(0, 120),
              updatedAt: serverTimestamp(),
            }).catch((err) => {
              if (!isOfflineOrTransientError(err)) {
                handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
              }
            });
          }
        }

        setProfile(loadedProfile);
        writeLocalCache(uid, 'profile', loadedProfile);

        const [
          notesSnap,
          decksSnap,
          quizzesSnap,
          pdfsSnap,
          chatsSnap,
          eventsSnap,
          recordsSnap,
          lbSnap,
          badgesSnap,
          streaksSnap,
          certsSnap,
          notifsSnap,
        ] = await Promise.all([
          getDocs(query(collection(db, 'users', uid, 'notes'), where('ownerId', '==', uid), limit(50))).catch((err) =>
            handleFirestoreError(err, OperationType.LIST, `users/${uid}/notes`),
          ),
          getDocs(query(collection(db, 'users', uid, 'decks'), where('ownerId', '==', uid), limit(50))).catch((err) =>
            handleFirestoreError(err, OperationType.LIST, `users/${uid}/decks`),
          ),
          getDocs(query(collection(db, 'users', uid, 'quizzes'), where('ownerId', '==', uid), limit(40))).catch((err) =>
            handleFirestoreError(err, OperationType.LIST, `users/${uid}/quizzes`),
          ),
          getDocs(query(collection(db, 'users', uid, 'pdfs'), where('ownerId', '==', uid), limit(30))).catch((err) =>
            handleFirestoreError(err, OperationType.LIST, `users/${uid}/pdfs`),
          ),
          getDocs(query(collection(db, 'users', uid, 'chats'), where('ownerId', '==', uid), limit(30))).catch((err) =>
            handleFirestoreError(err, OperationType.LIST, `users/${uid}/chats`),
          ),
          getDocs(query(collection(db, 'users', uid, 'studyEvents'), where('ownerId', '==', uid), limit(60))).catch((err) =>
            handleFirestoreError(err, OperationType.LIST, `users/${uid}/studyEvents`),
          ),
          getDocs(query(collection(db, 'users', uid, 'records'), where('ownerId', '==', uid), limit(60))).catch((err) =>
            handleFirestoreError(err, OperationType.LIST, `users/${uid}/records`),
          ),
          getDocs(query(collection(db, 'leaderboard'), where('xp', '>=', 0), orderBy('xp', 'desc'), limit(50))).catch(() => null),
          getDocs(query(collection(db, 'users', uid, 'user_badges'), where('ownerId', '==', uid), limit(40))).catch(() => null),
          getDocs(query(collection(db, 'users', uid, 'learning_streaks'), where('ownerId', '==', uid), limit(120))).catch(() => null),
          getDocs(query(collection(db, 'users', uid, 'certificates'), where('ownerId', '==', uid), limit(20))).catch(() => null),
          getDocs(query(collection(db, 'users', uid, 'notifications'), where('ownerId', '==', uid), limit(30))).catch(() => null),
        ]);

        const nextNotes: StudyNote[] = notesSnap.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            ownerId: uid,
            title: v.title || 'Untitled Note',
            subject: v.subject || 'General',
            folder: v.folder || 'Inbox',
            content: v.content || '',
            tags: Array.isArray(v.tags) ? v.tags : [],
            updatedAtMs: v.updatedAt?.toMillis?.() ?? Date.now(),
          };
        });
        setNotes(nextNotes);
        writeLocalCache(uid, 'notes', nextNotes);

        const nextDecks: FlashcardDeck[] = decksSnap.docs
          .map((d) => {
            const v = d.data();
            return {
              id: d.id,
              ownerId: uid,
              title: v.title || 'Untitled Deck',
              subject: v.subject || 'General',
              description: v.description || '',
              difficulty: normalizeDifficulty(v.difficulty),
              tags: normalizeTags(v.tags),
              cardCount: Number(v.cardCount) || 0,
              dueCount: Number(v.dueCount) || 0,
              lastStudiedAt: Number(v.lastStudiedAt) || Date.now(),
            };
          })
          .sort((a, b) => b.lastStudiedAt - a.lastStudiedAt);
        setDecks(nextDecks);
        writeLocalCache(uid, 'decks', nextDecks);

        const nextQuizzes: QuizRecord[] = quizzesSnap.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            ownerId: uid,
            title: v.title || 'Quiz',
            sourceType: v.sourceType || 'topic',
            difficulty: v.difficulty || 'Intermediate',
            score: Number(v.score) || 0,
            totalQuestions: Number(v.totalQuestions) || 0,
            completed: Boolean(v.completed),
            timeSpentSec: Number(v.timeSpentSec) || 0,
            questions: Array.isArray(v.questions) ? v.questions : [],
            createdAtMs: v.createdAt?.toMillis?.() ?? Date.now(),
          };
        });
        setQuizzes(nextQuizzes);
        writeLocalCache(uid, 'quizzes', nextQuizzes);

        const nextPdfs: PdfDocument[] = pdfsSnap.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            ownerId: uid,
            title: v.title || 'Document',
            fileName: v.fileName || 'document.pdf',
            pageCount: Number(v.pageCount) || 1,
            fileSizeBytes: Number(v.fileSizeBytes) || 0,
            extractedPages: Array.isArray(v.extractedPages) ? v.extractedPages : [],
            studyPack: v.studyPack ?? null,
            annotations: normalizeAnnotations(v.annotations),
          };
        });
        setPdfs(nextPdfs);
        writeLocalCache(uid, 'pdfs', nextPdfs);

        const nextChats: ChatSession[] = chatsSnap.docs
          .map((d) => {
            const v = d.data();
            return {
              id: d.id,
              ownerId: uid,
              title: v.title || 'Study Session',
              mode: v.mode || 'tutor',
              language: v.language || 'English',
              attachedPdfId: v.attachedPdfId || '',
              messages: Array.isArray(v.messages) ? v.messages : [],
              updatedAtMs: v.updatedAt?.toMillis?.() ?? Date.now(),
            };
          })
          .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
        setChats(nextChats);
        writeLocalCache(uid, 'chats', nextChats);

        const nextEvents: StudyEvent[] = eventsSnap.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            ownerId: uid,
            title: v.title || 'Study Block',
            subject: v.subject || 'General',
            date: v.date || todayIso(),
            startTime: v.startTime || '09:00',
            durationMin: Number(v.durationMin) || 45,
            completed: Boolean(v.completed),
          };
        });
        setEvents(nextEvents);
        writeLocalCache(uid, 'events', nextEvents);

        const nextRecords: EcosystemRecord[] = recordsSnap.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            ownerId: uid,
            category: v.category || 'homework',
            title: v.title || 'Saved Entry',
            summary: v.summary || '',
            status: v.status || 'active',
            score: Number(v.score) || 0,
            createdAtMs: v.createdAt?.toMillis?.() ?? Date.now(),
          };
        });
        setRecords(nextRecords);
        writeLocalCache(uid, 'records', nextRecords);

        let loadedBadgesMap: Record<string, UserBadgeRecord> = userBadgesRef.current;
        if (badgesSnap) {
          const nextBadges: Record<string, UserBadgeRecord> = {};
          badgesSnap.docs.forEach((d) => {
            const v = d.data();
            const bId = v.badgeId || d.id;
            nextBadges[bId] = {
              badgeId: bId,
              ownerId: uid,
              xpAwarded: Number(v.xpAwarded) || 0,
              unlockedAtMs: v.unlockedAt?.toMillis?.() ?? Date.now(),
            };
          });
          loadedBadgesMap = nextBadges;
          setUserBadges(nextBadges);
          writeLocalCache(uid, 'userBadges', nextBadges);
        }

        if (lbSnap) {
          const nextLb = lbSnap.docs.map(mapLeaderboardDoc);
          leaderboardCursorRef.current =
            lbSnap.docs.length > 0 ? lbSnap.docs[lbSnap.docs.length - 1] : null;
          setLeaderboardHasMore(lbSnap.docs.length === 50);
          setLeaderboard(nextLb);
          writeLocalCache(uid, 'leaderboard', nextLb);

          const myLb = nextLb.find((e) => e.userId === uid);
          const myBadgesLen = Object.keys(loadedBadgesMap).length;
          if (!myLb || myLb.xp < loadedProfile.xp || (myLb.badgeCount ?? 0) < myBadgesLen) {
            syncLeaderboard(loadedProfile, true, loadedBadgesMap).catch(() => {});
          }
        }

        if (streaksSnap) {
          const nextStreaks: Record<string, StreakDayRecord> = {};
          streaksSnap.docs.forEach((d) => {
            const v = d.data();
            const dateKey = v.date || d.id;
            nextStreaks[dateKey] = {
              date: dateKey,
              ownerId: uid,
              activitiesCount: Number(v.activitiesCount) || 0,
              minutesStudied: Number(v.minutesStudied) || 0,
              xpEarned: Number(v.xpEarned) || 0,
              updatedAtMs: v.updatedAt?.toMillis?.() ?? Date.now(),
            };
          });
          setStreakHistory(nextStreaks);
          writeLocalCache(uid, 'streakHistory', nextStreaks);
        }

        if (certsSnap) {
          const nextCerts: AchievementCertificateRecord[] = certsSnap.docs
            .map((d) => {
              const v = d.data();
              return {
                id: d.id,
                milestoneKey: String(v.milestoneKey || d.id),
                ownerId: uid,
                certificateId: String(v.certificateId || ''),
                studentName: String(v.studentName || ''),
                title: String(v.title || 'CERTIFICATE OF ACHIEVEMENT'),
                achievement: String(
                  v.achievement ||
                    'This certificate is proudly awarded for successfully earning all available achievement badges on SCARVEX EDU AI.',
                ),
                totalBadgesEarned: Number(v.totalBadgesEarned) || BADGE_CATALOG.length,
                totalBadgesAvailable: Number(v.totalBadgesAvailable) || BADGE_CATALOG.length,
                completionPercent: Number(v.completionPercent) || 100,
                issuedAtMs: v.issuedAt?.toMillis?.() ?? Date.now(),
                issuedDateFormatted: String(v.issuedDateFormatted || ''),
                verificationUrl: String(v.verificationUrl || ''),
                verificationSignature: String(v.verificationSignature || ''),
                status: v.status === 'revoked' ? ('revoked' as const) : ('valid' as const),
              };
            })
            .filter((c) => Boolean(c.certificateId))
            .sort((a, b) => b.issuedAtMs - a.issuedAtMs);
          setCertificates(nextCerts);
          writeLocalCache(uid, 'certificates', nextCerts);
        }

        if (notifsSnap) {
          const nextNotifs: AchievementNotification[] = notifsSnap.docs
            .map((d) => {
              const v = d.data();
              return {
                id: d.id,
                ownerId: uid,
                type:
                  v.type === 'certificate_unlocked' || v.type === 'badge_unlocked'
                    ? v.type
                    : ('streak_milestone' as const),
                title: String(v.title || 'Achievement Update'),
                message: String(v.message || ''),
                milestoneDays: typeof v.milestoneDays === 'number' ? v.milestoneDays : undefined,
                certificateId: typeof v.certificateId === 'string' ? v.certificateId : undefined,
                read: Boolean(v.read),
                createdAtMs: v.createdAt?.toMillis?.() ?? Date.now(),
              };
            })
            .sort((a, b) => b.createdAtMs - a.createdAtMs);
          setNotifications(nextNotifs);
          writeLocalCache(uid, 'notifications', nextNotifs);
        }
        const syncedAt = Date.now();
        setLastSyncedAt(uid, syncedAt);
        setLastSyncedAtMs(syncedAt);
      } catch (err) {
        console.warn('Cloud sync fallback:', err);
        setSyncNotice('Loaded local IndexedDB cached workspace.');
      } finally {
        setLoadingData(false);
        setIsSyncingCloud(false);
      }
    },
    [hydrateFromCache, syncLeaderboard, flushOfflineSyncQueue],
  );

  // Automatic network reconnection & offline detection for seamless IndexedDB <-> Cloud sync
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsNetworkOnline(true);
      if (user && !isGuest && !offlineMode) {
        void (async () => {
          const synced = await flushOfflineSyncQueue(user, false);
          await loadAllFromCloud(user, false);
          setSyncNotice(
            synced > 0
              ? `Back online — synced ${synced} offline ${synced === 1 ? 'change' : 'changes'} to cloud.`
              : 'Back online — workspace synchronized with cloud.',
          );
        })();
      }
    };
    const handleOffline = () => {
      setIsNetworkOnline(false);
      setSyncNotice(
        'Connection lost — studying from local IndexedDB cache. Changes will auto-sync when reconnected.',
      );
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [user, isGuest, offlineMode, flushOfflineSyncQueue, loadAllFromCloud]);

  useEffect(() => {
    if (!authReady) return;
    if (user) {
      loadAllFromCloud(user);
    } else if (isGuest) {
      hydrateFromCache(GUEST_UID, 'Guest Scholar');
    } else {
      setProfile(null);
    }
  }, [authReady, user, isGuest, loadAllFromCloud, hydrateFromCache]);

  const enterGuestMode = useCallback(
    (
      role?: AccountRole,
      meta?: { institutionName?: string; subjectSpecialty?: string },
    ) => {
      const chosenRole: AccountRole = role === 'teacher' ? 'teacher' : 'student';
      setIsGuest(true);
      try {
        localStorage.setItem(GUEST_SESSION_KEY, 'true');
        localStorage.setItem(LAST_PORTAL_ROLE_KEY, chosenRole);
      } catch {
        // ignore
      }
      hydrateFromCache(
        GUEST_UID,
        chosenRole === 'teacher' ? 'Guest Educator' : 'Guest Scholar',
        {
          accountRole: chosenRole,
          institutionName: meta?.institutionName?.trim().slice(0, 120),
          subjectSpecialty: meta?.subjectSpecialty?.trim().slice(0, 120),
        },
      );
    },
    [hydrateFromCache],
  );

  const exitSession = useCallback(async () => {
    if (isGuest) {
      setIsGuest(false);
      try {
        localStorage.removeItem(GUEST_SESSION_KEY);
      } catch {
        // ignore
      }
      setProfile(null);
      return;
    }
    await signOut(auth);
  }, [isGuest]);

  // Preferences helpers
  const setStudentClass = useCallback(
    (level: string) => {
      setStudentClassState(level);
      if (activeUid) writeLocalCache(activeUid, 'studentClass', level);
    },
    [activeUid],
  );

  const setNotificationsEnabled = useCallback(
    (enabled: boolean) => {
      setNotificationsState(enabled);
      if (activeUid) writeLocalCache(activeUid, 'notifications', enabled);
      if (enabled && typeof window !== 'undefined' && 'Notification' in window) {
        if (Notification.permission === 'default') {
          Notification.requestPermission().catch(() => {});
        }
      }
    },
    [activeUid],
  );

  const updateExamCountdown = useCallback(
    (next: ExamCountdown) => {
      setExamCountdownState(next);
      if (activeUid) writeLocalCache(activeUid, 'examCountdown', next);
    },
    [activeUid],
  );

  const addHomeworkTask = useCallback(
    (task: Omit<HomeworkTask, 'id'>) => {
      if (!activeUid) return;
      const item: HomeworkTask = { ...task, id: makeId('hw') };
      setHomeworkTasks((prev) => {
        const next = [item, ...prev];
        writeLocalCache(activeUid, 'homeworkTasks', next);
        return next;
      });
    },
    [activeUid],
  );

  const toggleHomeworkTask = useCallback(
    (id: string) => {
      if (!activeUid) return;
      setHomeworkTasks((prev) => {
        const next = prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
        writeLocalCache(activeUid, 'homeworkTasks', next);
        return next;
      });
    },
    [activeUid],
  );

  const deleteHomeworkTask = useCallback(
    (id: string) => {
      if (!activeUid) return;
      setHomeworkTasks((prev) => {
        const next = prev.filter((t) => t.id !== id);
        writeLocalCache(activeUid, 'homeworkTasks', next);
        return next;
      });
    },
    [activeUid],
  );

  const addReminder = useCallback(
    (rem: Omit<StudyReminder, 'id'>) => {
      if (!activeUid) return;
      const item: StudyReminder = { ...rem, id: makeId('rem') };
      setReminders((prev) => {
        const next = [item, ...prev];
        writeLocalCache(activeUid, 'reminders', next);
        return next;
      });
    },
    [activeUid],
  );

  const toggleReminder = useCallback(
    (id: string) => {
      if (!activeUid) return;
      setReminders((prev) => {
        const next = prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
        writeLocalCache(activeUid, 'reminders', next);
        return next;
      });
    },
    [activeUid],
  );

  const deleteReminder = useCallback(
    (id: string) => {
      if (!activeUid) return;
      setReminders((prev) => {
        const next = prev.filter((r) => r.id !== id);
        writeLocalCache(activeUid, 'reminders', next);
        return next;
      });
    },
    [activeUid],
  );

  // Profile & Goals
  const updateDailyGoal = useCallback(
    async (
      patch: Partial<
        Pick<
          UserProfile,
          | 'goalMode'
          | 'targetHours'
          | 'completedHoursToday'
          | 'targetLessons'
          | 'completedLessonsToday'
          | 'displayName'
          | 'preferredLanguage'
        >
      >,
    ) => {
      if (!activeUid || !profile) return;
      const updated: UserProfile = { ...profile, ...patch, goalDate: todayIso() };
      setProfile(updated);
      writeLocalCache(activeUid, 'profile', updated);

      if (shouldSyncCloud && user) {
        try {
          await updateDoc(doc(db, 'users', user.uid), {
            ...patch,
            goalDate: todayIso(),
            updatedAt: serverTimestamp(),
          });
          if (patch.displayName) await syncLeaderboard(updated, true);
        } catch (err) {
          if (isOfflineOrTransientError(err)) {
            await queueCloudMutation({
              uid: user.uid,
              entityType: 'profile',
              op: 'update',
              pathSegments: ['users', user.uid],
              payload: { ...patch, goalDate: todayIso() },
              stampUpdatedAt: true,
            });
          } else {
            handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
          }
        }
      } else if (user && !isGuest) {
        await queueCloudMutation({
          uid: user.uid,
          entityType: 'profile',
          op: 'update',
          pathSegments: ['users', user.uid],
          payload: { ...patch, goalDate: todayIso() },
          stampUpdatedAt: true,
        });
      }
    },
    [activeUid, profile, shouldSyncCloud, user, isGuest, syncLeaderboard, isOfflineOrTransientError, queueCloudMutation],
  );

  // Unified Profile Picture state & updater (uploads cropped photos to /api/connect/uploads, syncs Firestore & Leaderboard)
  const [localAvatarOverride, setLocalAvatarOverride] = useState<string>('');

  useEffect(() => {
    if (!activeUid) {
      setLocalAvatarOverride('');
      return;
    }
    try {
      const saved = localStorage.getItem(`scarvex_avatar_${activeUid}`) || '';
      setLocalAvatarOverride(saved);
    } catch {
      setLocalAvatarOverride('');
    }
  }, [activeUid]);

  const avatarUrl = useMemo(() => {
    if (profile && typeof profile.avatarUrl === 'string') {
      if (profile.avatarUrl.trim()) return profile.avatarUrl.trim();
      // If user explicitly cleared avatarUrl to '' on their profile, respect that unless local guest override exists
      if (localAvatarOverride && isGuest) return localAvatarOverride;
      return '';
    }
    if (localAvatarOverride) return localAvatarOverride;
    return user?.photoURL || '';
  }, [profile, localAvatarOverride, isGuest, user?.photoURL]);

  const updateProfileAvatar = useCallback(
    async (nextAvatarUrl: string): Promise<string> => {
      if (!activeUid || !profile) return '';
      let finalUrl = nextAvatarUrl.trim();

      // Upload cropped image data URL to authenticated backend storage when signed in & online
      if (finalUrl.startsWith('data:image/')) {
        if (shouldSyncCloud && user && !isGuest) {
          const mimeMatch = finalUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
          const mimeType = mimeMatch ? mimeMatch[1] : 'image/webp';
          const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/jpeg' ? 'jpg' : 'webp';
          const uploaded = await uploadConnectFile({
            fileName: `avatar_${user.uid.slice(0, 8)}.${ext}`,
            mimeType,
            base64: finalUrl,
            category: 'avatar',
          });
          finalUrl = uploaded.url.slice(0, 512);
        }
      } else {
        finalUrl = finalUrl.slice(0, 512);
      }

      // Persist local instant cache
      setLocalAvatarOverride(finalUrl);
      try {
        if (finalUrl) {
          localStorage.setItem(`scarvex_avatar_${activeUid}`, finalUrl);
        } else {
          localStorage.removeItem(`scarvex_avatar_${activeUid}`);
        }
      } catch {
        // ignore storage quota
      }

      const cloudSafeUrl = finalUrl.startsWith('data:') ? '' : finalUrl.slice(0, 512);
      const updated: UserProfile = {
        ...profile,
        avatarUrl: finalUrl.startsWith('data:') ? finalUrl : cloudSafeUrl,
      };
      setProfile(updated);
      writeLocalCache(activeUid, 'profile', updated);

      // Persist compact URL (or empty string to clear) to Firestore users/{uid} & leaderboard/{uid}
      if (!finalUrl.startsWith('data:') && user && !isGuest) {
        if (shouldSyncCloud) {
          try {
            await updateDoc(doc(db, 'users', user.uid), {
              avatarUrl: cloudSafeUrl,
              updatedAt: serverTimestamp(),
            });
            await syncLeaderboard(updated, true);
          } catch (err) {
            if (isOfflineOrTransientError(err)) {
              await queueCloudMutation({
                uid: user.uid,
                entityType: 'profile',
                op: 'update',
                pathSegments: ['users', user.uid],
                payload: { avatarUrl: cloudSafeUrl },
                stampUpdatedAt: true,
              });
            } else {
              handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
            }
          }
        } else {
          await queueCloudMutation({
            uid: user.uid,
            entityType: 'profile',
            op: 'update',
            pathSegments: ['users', user.uid],
            payload: { avatarUrl: cloudSafeUrl },
            stampUpdatedAt: true,
          });
        }
      }

      return finalUrl;
    },
    [activeUid, profile, shouldSyncCloud, user, isGuest, syncLeaderboard, isOfflineOrTransientError, queueCloudMutation],
  );

  // Sync High-Contrast B&W accessibility attribute on root element
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (profile?.highContrastMode) {
      document.documentElement.setAttribute('data-high-contrast', 'true');
    } else {
      document.documentElement.removeAttribute('data-high-contrast');
    }
  }, [profile?.highContrastMode]);

  const updateExtendedProfile = useCallback(
    async (
      patch: Partial<
        Pick<
          UserProfile,
          | 'displayName'
          | 'username'
          | 'bio'
          | 'academicLevel'
          | 'institutionName'
          | 'subjectSpecialty'
          | 'subjects'
          | 'privacyLeaderboardOptIn'
          | 'highContrastMode'
          | 'preferredLanguage'
        >
      >,
    ) => {
      if (!activeUid || !profile) return;
      const cleanPatch: Record<string, unknown> = {};
      if (patch.displayName !== undefined) {
        cleanPatch.displayName = patch.displayName.trim().slice(0, 100) || profile.displayName;
      }
      if (patch.username !== undefined) {
        cleanPatch.username = patch.username.trim().replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 40);
      }
      if (patch.bio !== undefined) {
        cleanPatch.bio = patch.bio.trim().slice(0, 280);
      }
      if (patch.academicLevel !== undefined) {
        cleanPatch.academicLevel = patch.academicLevel.trim().slice(0, 60);
      }
      if (patch.institutionName !== undefined) {
        cleanPatch.institutionName = patch.institutionName.trim().slice(0, 120);
      }
      if (patch.subjectSpecialty !== undefined) {
        cleanPatch.subjectSpecialty = patch.subjectSpecialty.trim().slice(0, 120);
      }
      if (patch.subjects !== undefined) {
        cleanPatch.subjects = patch.subjects
          .map((s) => s.trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 15);
      }
      if (patch.privacyLeaderboardOptIn !== undefined) {
        cleanPatch.privacyLeaderboardOptIn = Boolean(patch.privacyLeaderboardOptIn);
      }
      if (patch.highContrastMode !== undefined) {
        cleanPatch.highContrastMode = Boolean(patch.highContrastMode);
      }
      if (patch.preferredLanguage !== undefined) {
        cleanPatch.preferredLanguage = patch.preferredLanguage.trim().slice(0, 40) || 'English';
      }

      const updated: UserProfile = { ...profile, ...cleanPatch } as UserProfile;
      setProfile(updated);
      writeLocalCache(activeUid, 'profile', updated);

      if (user && !isGuest) {
        if (shouldSyncCloud) {
          try {
            await updateDoc(doc(db, 'users', user.uid), {
              ...cleanPatch,
              updatedAt: serverTimestamp(),
            });
            if (cleanPatch.displayName !== undefined && updated.privacyLeaderboardOptIn === true) {
              await syncLeaderboard(updated, true);
            }
          } catch (err) {
            if (isOfflineOrTransientError(err)) {
              await queueCloudMutation({
                uid: user.uid,
                entityType: 'profile',
                op: 'update',
                pathSegments: ['users', user.uid],
                payload: cleanPatch,
                stampUpdatedAt: true,
              });
            } else {
              handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
            }
          }
        } else {
          await queueCloudMutation({
            uid: user.uid,
            entityType: 'profile',
            op: 'update',
            pathSegments: ['users', user.uid],
            payload: cleanPatch,
            stampUpdatedAt: true,
          });
        }
      }
    },
    [activeUid, profile, user, isGuest, shouldSyncCloud, syncLeaderboard, isOfflineOrTransientError, queueCloudMutation],
  );

  const startStudyMode = useCallback(
    (opts: {
      subject: string;
      goal: string;
      durationMinutes: number;
      tasks?: string[];
      muteNotifications?: boolean;
      hideDistractingModules?: boolean;
    }) => {
      const next: StudyModeSessionState = {
        active: true,
        subject: opts.subject.trim().slice(0, 80) || 'Focused Study',
        goal: opts.goal.trim().slice(0, 180) || 'Complete planned study objectives',
        startedAtMs: Date.now(),
        plannedMinutes: Math.max(5, Math.min(240, Math.round(opts.durationMinutes || 25))),
        muteNotifications: opts.muteNotifications !== false,
        hideDistractingModules: opts.hideDistractingModules !== false,
        tasks: (opts.tasks ?? [])
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 12)
          .map((title, idx) => ({ id: `sm_${Date.now()}_${idx}`, title, done: false })),
      };
      setStudyMode(next);
      try {
        localStorage.setItem('scarvex_active_study_mode_v1', JSON.stringify(next));
      } catch {
        // ignore
      }
    },
    [],
  );

  const toggleStudyModeTask = useCallback((taskId: string) => {
    setStudyMode((prev) => {
      if (!prev) return prev;
      const next: StudyModeSessionState = {
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
      };
      try {
        localStorage.setItem('scarvex_active_study_mode_v1', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const accountRole: AccountRole = profile?.accountRole === 'teacher' ? 'teacher' : 'student';

  const setAccountRole = useCallback(
    async (
      role: AccountRole,
      meta?: { institutionName?: string; subjectSpecialty?: string },
    ) => {
      if (!activeUid || !profile) return;
      const cleanRole: AccountRole = role === 'teacher' ? 'teacher' : 'student';
      const patch: Partial<Pick<UserProfile, 'accountRole' | 'institutionName' | 'subjectSpecialty'>> = {
        accountRole: cleanRole,
      };
      if (meta?.institutionName !== undefined) {
        patch.institutionName = meta.institutionName.trim().slice(0, 120);
      }
      if (meta?.subjectSpecialty !== undefined) {
        patch.subjectSpecialty = meta.subjectSpecialty.trim().slice(0, 120);
      }
      const updated: UserProfile = { ...profile, ...patch };
      setProfile(updated);
      writeLocalCache(activeUid, 'profile', updated);
      try {
        localStorage.setItem(LAST_PORTAL_ROLE_KEY, cleanRole);
      } catch {
        // ignore
      }

      if (shouldSyncCloud && user) {
        const metaPatch: Record<string, string> = {};
        if (meta?.institutionName !== undefined) {
          metaPatch.institutionName = patch.institutionName || '';
        }
        if (meta?.subjectSpecialty !== undefined) {
          metaPatch.subjectSpecialty = patch.subjectSpecialty || '';
        }
        if (Object.keys(metaPatch).length > 0) {
          try {
            await updateDoc(doc(db, 'users', user.uid), {
              ...metaPatch,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            if (isOfflineOrTransientError(err)) {
              await queueCloudMutation({
                uid: user.uid,
                entityType: 'profile',
                op: 'update',
                pathSegments: ['users', user.uid],
                payload: metaPatch,
                stampUpdatedAt: true,
              });
            } else {
              handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
            }
          }
        }
      }
    },
    [activeUid, profile, shouldSyncCloud, user, isOfflineOrTransientError, queueCloudMutation],
  );

  const toggleOfflineMode = useCallback(
    async (enabled: boolean) => {
      if (!activeUid) return;
      setOfflineMode(enabled);
      setOfflineModeFlag(activeUid, enabled);
      if (profile) {
        const updated = { ...profile, offlineMode: enabled };
        setProfile(updated);
        writeLocalCache(activeUid, 'profile', updated);
      }
      if (enabled) {
        setSyncNotice('Offline Mode enabled — edits are saved to IndexedDB and queued for cloud sync.');
      } else if (user && !isGuest) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setSyncNotice('Offline Mode turned off — waiting for internet reconnection to sync.');
          return;
        }
        const canWrite = Boolean(user.emailVerified || user.phoneNumber);
        const synced = canWrite ? await flushOfflineSyncQueue(user, false) : 0;
        if (canWrite) {
          try {
            await updateDoc(doc(db, 'users', user.uid), {
              offlineMode: false,
              updatedAt: serverTimestamp(),
            });
          } catch {
            // ignore
          }
        }
        await loadAllFromCloud(user, false);
        setSyncNotice(
          !canWrite
            ? 'Verify your email address to enable cloud sync. Changes remain saved locally.'
            : synced > 0
              ? `Online Mode restored — synced ${synced} offline ${synced === 1 ? 'change' : 'changes'}.`
              : 'Online Mode restored — cloud workspace synced.',
        );
      }
    },
    [activeUid, profile, user, isGuest, flushOfflineSyncQueue, loadAllFromCloud],
  );

  const validateXpWithServer = useCallback(
    async (payload: {
      userId: string;
      actionType: XpActionType;
      eventKey: string;
      requestedXp: number;
      badgeId?: string;
      milestoneDays?: number;
    }): Promise<{ valid: boolean; duplicate?: boolean; approvedXp: number }> => {
      if (processedLocalEventsRef.current.has(payload.eventKey)) {
        return { valid: false, duplicate: true, approvedXp: 0 };
      }
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        try {
          const token = await auth.currentUser?.getIdToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        } catch {
          // Guest or offline session
        }
        const resp = await fetch('/api/gamification/validate-xp', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        if (resp.status === 409) {
          processedLocalEventsRef.current.add(payload.eventKey);
          return { valid: false, duplicate: true, approvedXp: 0 };
        }
        if (resp.ok) {
          const data = (await resp.json()) as { valid?: boolean; approvedXp?: number };
          processedLocalEventsRef.current.add(payload.eventKey);
          return {
            valid: Boolean(data.valid),
            approvedXp: Math.max(0, Math.round(Number(data.approvedXp) || 0)),
          };
        }
      } catch {
        // Offline / transient network fallback: enforce client-side cap & deduplication
      }
      processedLocalEventsRef.current.add(payload.eventKey);
      return { valid: true, approvedXp: Math.max(0, Math.min(1500, Math.round(payload.requestedXp))) };
    },
    [],
  );

  const unlockBadgesForProfile = useCallback(
    async (
      nextProfile: UserProfile,
      currentBadges: Record<string, UserBadgeRecord>,
      extraCounts?: {
        completedQuizzes?: number;
        highScoreQuizzes?: number;
        perfectQuizzes?: number;
      },
    ): Promise<{ updatedProfile: UserProfile; updatedBadges: Record<string, UserBadgeRecord> }> => {
      const completedQuizzesCount = quizzes.filter((q) => q.completed).length;
      const highScoreCount = quizzes.filter(
        (q) => q.completed && q.totalQuestions > 0 && (q.score / q.totalQuestions) * 100 >= 75,
      ).length;
      const perfectCount = quizzes.filter(
        (q) => q.completed && q.totalQuestions > 0 && q.score >= q.totalQuestions,
      ).length;

      const metrics = extractMetricsFromState(nextProfile, {
        completedQuizzes: Math.max(completedQuizzesCount, extraCounts?.completedQuizzes ?? 0),
        highScoreQuizzes: Math.max(highScoreCount, extraCounts?.highScoreQuizzes ?? 0),
        perfectQuizzes: Math.max(perfectCount, extraCounts?.perfectQuizzes ?? 0),
        pdfCount: pdfs.length,
        chatCount: chats.length,
        noteCount: notes.length,
      });

      const newlyQualified = findNewlyQualifiedBadges(metrics, currentBadges);
      if (newlyQualified.length === 0) {
        return { updatedProfile: nextProfile, updatedBadges: currentBadges };
      }

      const nextBadgesMap: Record<string, UserBadgeRecord> = { ...currentBadges };
      const unlockedBatch: BadgeDefinition[] = [];
      let bonusXp = 0;
      const badgeNames = new Set(nextProfile.badges);

      for (const badge of newlyQualified) {
        const badgeEventKey = `badge_${badge.id}`;
        const validation = await validateXpWithServer({
          userId: nextProfile.userId,
          actionType: 'badge_unlock',
          eventKey: badgeEventKey,
          requestedXp: badge.xpReward,
          badgeId: badge.id,
        });
        const xpReward = validation.duplicate ? 0 : validation.approvedXp || badge.xpReward;

        nextBadgesMap[badge.id] = {
          badgeId: badge.id,
          ownerId: nextProfile.userId,
          unlockedAtMs: Date.now(),
          xpAwarded: xpReward,
        };
        badgeNames.add(badge.name);
        bonusXp += xpReward;
        unlockedBatch.push(badge);

        if (shouldSyncCloud && user) {
          setDoc(doc(db, 'users', user.uid, 'user_badges', badge.id), {
            ownerId: user.uid,
            badgeId: badge.id,
            xpAwarded: xpReward,
            unlockedAt: serverTimestamp(),
          }).catch(() => {});

          if (xpReward > 0) {
            setDoc(doc(db, 'users', user.uid, 'xp_transactions', badgeEventKey), {
              ownerId: user.uid,
              eventKey: badgeEventKey,
              actionType: 'badge_unlock',
              xpAwarded: xpReward,
              reason: `Unlocked badge: ${badge.name}`,
              createdAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      }

      setUserBadges(nextBadgesMap);
      writeLocalCache(nextProfile.userId, 'userBadges', nextBadgesMap);

      if (unlockedBatch.length > 0) {
        setPendingBadgePopups((prev) => {
          const existingIds = new Set(prev.map((b) => b.id));
          const fresh = unlockedBatch.filter((b) => !existingIds.has(b.id));
          return [...prev, ...fresh];
        });
      }

      const currentWeek = getCurrentWeekKey();
      const currentMonth = getCurrentMonthKey();
      const profWithBonus: UserProfile = {
        ...nextProfile,
        xp: nextProfile.xp + bonusXp,
        weeklyXp: (nextProfile.weekKey === currentWeek ? nextProfile.weeklyXp ?? 0 : 0) + bonusXp,
        monthlyXp: (nextProfile.monthKey === currentMonth ? nextProfile.monthlyXp ?? 0 : 0) + bonusXp,
        weekKey: currentWeek,
        monthKey: currentMonth,
        badges: Array.from(badgeNames).slice(0, 40),
      };

      return { updatedProfile: profWithBonus, updatedBadges: nextBadgesMap };
    },
    [quizzes, pdfs.length, chats.length, notes.length, validateXpWithServer, shouldSyncCloud, user],
  );

  // Automatically grant Early Adopter badge when a student joins SCARVEX EDU AI
  useEffect(() => {
    if (!activeUid || !profile || loadingData) return;
    if (earlyAdopterCheckedRef.current === activeUid) return;
    if (userBadges.early_adopter) {
      earlyAdopterCheckedRef.current = activeUid;
      return;
    }
    earlyAdopterCheckedRef.current = activeUid;
    unlockBadgesForProfile(profile, userBadges).then(({ updatedProfile, updatedBadges }) => {
      if (updatedProfile.xp !== profile.xp || Object.keys(updatedBadges).length !== Object.keys(userBadges).length) {
        setProfile(updatedProfile);
        writeLocalCache(activeUid, 'profile', updatedProfile);
        if (shouldSyncCloud && user) {
          updateDoc(doc(db, 'users', user.uid), {
            xp: updatedProfile.xp,
            weeklyXp: updatedProfile.weeklyXp ?? 0,
            monthlyXp: updatedProfile.monthlyXp ?? 0,
            weekKey: updatedProfile.weekKey ?? getCurrentWeekKey(),
            monthKey: updatedProfile.monthKey ?? getCurrentMonthKey(),
            badges: updatedProfile.badges,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          syncLeaderboard(updatedProfile, true, updatedBadges).catch(() => {});
        }
      }
    });
  }, [activeUid, profile, loadingData, userBadges, unlockBadgesForProfile, shouldSyncCloud, user, syncLeaderboard]);

  const dismissBadgePopup = useCallback(() => {
    setPendingBadgePopups((prev) => prev.slice(1));
  }, []);

  const awardXp = useCallback(
    async (
      amount: number,
      opts?: {
        lessonCompleted?: boolean;
        gameWon?: boolean;
        quizScore?: number;
        quizCompleted?: boolean;
        pdfSession?: boolean;
        aiTutorSession?: boolean;
        focusMinutes?: number;
        badge?: string;
        actionType?: XpActionType;
        eventKey?: string;
        reason?: string;
      },
    ) => {
      if (!activeUid || !profile) return;

      const inferredAction: XpActionType =
        opts?.actionType ??
        (opts?.quizCompleted
          ? 'quiz_complete'
          : opts?.pdfSession
            ? 'pdf_session'
            : opts?.aiTutorSession
              ? 'ai_tutor_session'
              : opts?.focusMinutes
                ? 'focus_session'
                : opts?.gameWon
                  ? 'game_win'
                  : 'activity');

      const rawKey =
        opts?.eventKey ??
        `${inferredAction}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const safeEventKey = rawKey.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);

      const validation = await validateXpWithServer({
        userId: activeUid,
        actionType: inferredAction,
        eventKey: safeEventKey,
        requestedXp: Math.max(0, Math.round(amount)),
      });

      if (!validation.valid || validation.duplicate) {
        return;
      }

      const approvedXp = validation.approvedXp;
      if (approvedXp > 0 && activeUid) {
        const eventCat = opts?.quizCompleted
          ? 'quiz'
          : opts?.pdfSession
            ? 'pdf'
            : opts?.aiTutorSession
              ? 'ai_tutor'
              : opts?.focusMinutes
                ? 'focus'
                : 'flashcards';
        recordVerifiedProgressEvent(activeUid, {
          category: eventCat,
          title: opts?.reason || inferredAction.replace(/_/g, ' '),
          subject: 'General',
          durationSeconds: (opts?.focusMinutes ?? 0) * 60,
          accuracy: typeof opts?.quizScore === 'number' ? opts.quizScore : undefined,
          completed: true,
        });
      }
      const todayKey = getTodayDateKey();
      const yesterdayKey = getYesterdayDateKey();
      const currentWeek = getCurrentWeekKey();
      const currentMonth = getCurrentMonthKey();

      // Calculate daily streak progression
      let nextStreak = Math.max(1, profile.streakDays || 1);
      if (profile.lastActivityDate === todayKey) {
        nextStreak = Math.max(1, profile.streakDays || 1);
      } else if (profile.lastActivityDate === yesterdayKey) {
        nextStreak = Math.max(1, profile.streakDays || 1) + 1;
      } else if (profile.lastActivityDate && profile.lastActivityDate !== todayKey) {
        nextStreak = 1;
      }
      const nextLongestStreak = Math.max(profile.longestStreak ?? 1, nextStreak);

      const nextBadgesList =
        opts?.badge && !profile.badges.includes(opts.badge)
          ? [...profile.badges, opts.badge].slice(0, 40)
          : profile.badges;

      const quizDone = Boolean(opts?.quizCompleted);
      const quizPct = typeof opts?.quizScore === 'number' ? opts.quizScore : -1;
      const addedMinutes = opts?.focusMinutes ?? (opts?.lessonCompleted ? 15 : 5);

      const baseWeekly = profile.weekKey === currentWeek ? profile.weeklyXp ?? 0 : 0;
      const baseMonthly = profile.monthKey === currentMonth ? profile.monthlyXp ?? 0 : 0;

      const candidateProfile: UserProfile = {
        ...profile,
        xp: profile.xp + approvedXp,
        weeklyXp: baseWeekly + approvedXp,
        monthlyXp: baseMonthly + approvedXp,
        weekKey: currentWeek,
        monthKey: currentMonth,
        streakDays: nextStreak,
        longestStreak: nextLongestStreak,
        lastActivityDate: todayKey,
        completedLessonsToday:
          profile.completedLessonsToday + (opts?.lessonCompleted ? 1 : 0),
        completedHoursToday: Number(
          Math.min(24, profile.completedHoursToday + addedMinutes / 60).toFixed(2),
        ),
        gamesWon: profile.gamesWon + (opts?.gameWon ? 1 : 0),
        bestQuizScore: Math.max(profile.bestQuizScore, opts?.quizScore ?? 0),
        activitiesCompleted: (profile.activitiesCompleted ?? 0) + 1,
        quizzesCompleted: (profile.quizzesCompleted ?? 0) + (quizDone ? 1 : 0),
        highScoreQuizzes:
          (profile.highScoreQuizzes ?? 0) + (quizDone && quizPct >= 75 ? 1 : 0),
        perfectQuizzes:
          (profile.perfectQuizzes ?? 0) + (quizDone && quizPct >= 100 ? 1 : 0),
        pdfSessions: (profile.pdfSessions ?? 0) + (opts?.pdfSession ? 1 : 0),
        aiTutorSessions: (profile.aiTutorSessions ?? 0) + (opts?.aiTutorSession ? 1 : 0),
        badges: nextBadgesList,
        goalDate: todayIso(),
      };

      // Update today's streak heatmap log
      const prevDay = streakHistory[todayKey];
      const nextDay: StreakDayRecord = {
        date: todayKey,
        ownerId: activeUid,
        activitiesCount: Math.min(500, (prevDay?.activitiesCount ?? 0) + 1),
        minutesStudied: Math.min(1440, (prevDay?.minutesStudied ?? 0) + Math.round(addedMinutes)),
        xpEarned: Math.min(50000, (prevDay?.xpEarned ?? 0) + approvedXp),
        updatedAtMs: Date.now(),
      };
      setStreakHistory((prev) => {
        const next = { ...prev, [todayKey]: nextDay };
        writeLocalCache(activeUid, 'streakHistory', next);
        return next;
      });

      // Evaluate and unlock any newly qualified badges
      const { updatedProfile, updatedBadges } = await unlockBadgesForProfile(
        candidateProfile,
        userBadges,
      );

      setProfile(updatedProfile);
      writeLocalCache(activeUid, 'profile', updatedProfile);

      const unlockedList = Object.values(updatedBadges).sort(
        (a, b) => b.unlockedAtMs - a.unlockedAtMs,
      );
      const level = getLevelInfo(updatedProfile.xp).level;

      setLeaderboard((prev) => {
        const others = prev.filter((e) => e.userId !== activeUid);
        const next: LeaderboardEntry[] = [
          ...others,
          {
            userId: updatedProfile.userId,
            displayName: updatedProfile.displayName,
            xp: updatedProfile.xp,
            weeklyXp: updatedProfile.weeklyXp ?? 0,
            monthlyXp: updatedProfile.monthlyXp ?? 0,
            weekKey: updatedProfile.weekKey ?? currentWeek,
            monthKey: updatedProfile.monthKey ?? currentMonth,
            level,
            badgeCount: unlockedList.length,
            latestBadgeId: unlockedList[0]?.badgeId ?? '',
            streakDays: updatedProfile.streakDays,
            gamesWon: updatedProfile.gamesWon,
            bestQuizScore: updatedProfile.bestQuizScore,
            quizzesCompleted: updatedProfile.quizzesCompleted ?? 0,
            activitiesCompleted: updatedProfile.activitiesCompleted ?? 0,
            updatedAtMs: Date.now(),
          },
        ];
        writeLocalCache(activeUid, 'leaderboard', next);
        return next;
      });

      if (shouldSyncCloud && user) {
        try {
          await Promise.all([
            updateDoc(doc(db, 'users', user.uid), {
              xp: updatedProfile.xp,
              weeklyXp: updatedProfile.weeklyXp ?? 0,
              monthlyXp: updatedProfile.monthlyXp ?? 0,
              weekKey: updatedProfile.weekKey ?? currentWeek,
              monthKey: updatedProfile.monthKey ?? currentMonth,
              streakDays: updatedProfile.streakDays,
              longestStreak: updatedProfile.longestStreak ?? updatedProfile.streakDays,
              lastActivityDate: todayKey,
              completedLessonsToday: updatedProfile.completedLessonsToday,
              completedHoursToday: updatedProfile.completedHoursToday,
              gamesWon: updatedProfile.gamesWon,
              bestQuizScore: updatedProfile.bestQuizScore,
              activitiesCompleted: updatedProfile.activitiesCompleted ?? 0,
              quizzesCompleted: updatedProfile.quizzesCompleted ?? 0,
              highScoreQuizzes: updatedProfile.highScoreQuizzes ?? 0,
              perfectQuizzes: updatedProfile.perfectQuizzes ?? 0,
              pdfSessions: updatedProfile.pdfSessions ?? 0,
              aiTutorSessions: updatedProfile.aiTutorSessions ?? 0,
              badges: updatedProfile.badges,
              goalDate: updatedProfile.goalDate,
              updatedAt: serverTimestamp(),
            }),
            setDoc(
              doc(db, 'users', user.uid, 'learning_streaks', todayKey),
              {
                ownerId: user.uid,
                date: todayKey,
                activitiesCount: nextDay.activitiesCount,
                minutesStudied: nextDay.minutesStudied,
                xpEarned: nextDay.xpEarned,
                updatedAt: serverTimestamp(),
              },
              { merge: true },
            ),
            setDoc(doc(db, 'users', user.uid, 'xp_transactions', safeEventKey), {
              ownerId: user.uid,
              eventKey: safeEventKey,
              actionType: inferredAction,
              xpAwarded: approvedXp,
              reason: (opts?.reason || `Completed ${inferredAction.replace(/_/g, ' ')}`).slice(0, 180),
              createdAt: serverTimestamp(),
            }).catch(() => {}),
          ]);
          await syncLeaderboard(updatedProfile, true, updatedBadges);
        } catch (err) {
          console.warn('XP sync skipped:', err);
        }
      }
    },
    [
      activeUid,
      profile,
      streakHistory,
      userBadges,
      shouldSyncCloud,
      user,
      validateXpWithServer,
      unlockBadgesForProfile,
      syncLeaderboard,
    ],
  );

  const claimStreakMilestone = useCallback(
    async (days: number): Promise<boolean> => {
      if (!activeUid || !profile) return false;
      const milestone = STREAK_MILESTONES.find((m) => m.days === days);
      if (!milestone) return false;

      const bestStreak = Math.max(profile.streakDays || 0, profile.longestStreak || 0);
      if (bestStreak < days) return false;

      const claimed = profile.claimedStreakMilestones ?? [];
      if (claimed.includes(days)) return false;

      const eventKey = `streak_milestone_${days}`;
      const validation = await validateXpWithServer({
        userId: activeUid,
        actionType: 'streak_milestone',
        eventKey,
        requestedXp: milestone.xpBonus,
        milestoneDays: days,
      });
      if (!validation.valid || validation.duplicate) return false;

      const xpBonus = validation.approvedXp || milestone.xpBonus;
      const currentWeek = getCurrentWeekKey();
      const currentMonth = getCurrentMonthKey();

      const nextProfile: UserProfile = {
        ...profile,
        xp: profile.xp + xpBonus,
        weeklyXp: (profile.weekKey === currentWeek ? profile.weeklyXp ?? 0 : 0) + xpBonus,
        monthlyXp: (profile.monthKey === currentMonth ? profile.monthlyXp ?? 0 : 0) + xpBonus,
        weekKey: currentWeek,
        monthKey: currentMonth,
        claimedStreakMilestones: [...claimed, days],
      };

      setProfile(nextProfile);
      writeLocalCache(activeUid, 'profile', nextProfile);
      setActiveMilestoneToast((prev) => (prev && prev.days === days ? null : prev));

      if (shouldSyncCloud && user) {
        try {
          await updateDoc(doc(db, 'users', user.uid), {
            xp: nextProfile.xp,
            weeklyXp: nextProfile.weeklyXp ?? 0,
            monthlyXp: nextProfile.monthlyXp ?? 0,
            weekKey: currentWeek,
            monthKey: currentMonth,
            claimedStreakMilestones: nextProfile.claimedStreakMilestones,
            updatedAt: serverTimestamp(),
          });
          setDoc(doc(db, 'users', user.uid, 'xp_transactions', eventKey), {
            ownerId: user.uid,
            eventKey,
            actionType: 'streak_milestone',
            xpAwarded: xpBonus,
            reason: `Claimed ${days}-day streak milestone: ${milestone.title}`,
            createdAt: serverTimestamp(),
          }).catch(() => {});
          await syncLeaderboard(nextProfile, true, userBadges);
        } catch (err) {
          console.warn('Milestone claim sync skipped:', err);
        }
      }
      return true;
    },
    [activeUid, profile, shouldSyncCloud, user, userBadges, validateXpWithServer, syncLeaderboard],
  );

  // Master Achievement Certificate Engine (Server-verified 100% badge completion only)
  const masterCertificate = useMemo(
    () =>
      certificates.find((c) => c.milestoneKey === 'master_all_badges' && c.status === 'valid') ??
      certificates.find((c) => c.milestoneKey === 'master_all_badges') ??
      null,
    [certificates],
  );

  const dismissCertificateUnlock = useCallback(() => setPendingCertificateUnlock(null), []);
  const dismissMilestoneToast = useCallback(() => setActiveMilestoneToast(null), []);

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!activeUid) return;
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        writeLocalCache(activeUid, 'notifications', next);
        return next;
      });
      if (shouldSyncCloud && user) {
        updateDoc(doc(db, 'users', user.uid, 'notifications', id), { read: true }).catch(() => {});
      }
    },
    [activeUid, shouldSyncCloud, user],
  );

  const checkAndIssueMasterCertificate = useCallback(
    async (opts?: { silent?: boolean }): Promise<AchievementCertificateRecord | null> => {
      if (!user || isGuest || offlineMode) {
        if (!opts?.silent) {
          setCertificateError('Sign in online with your verified SCARVEX account to generate official certificates.');
        }
        return null;
      }

      const earnedCount = Object.keys(userBadgesRef.current).length;
      if (earnedCount < BADGE_CATALOG.length) {
        if (!opts?.silent) {
          setCertificateError(
            `Earn all ${BADGE_CATALOG.length} badges (${earnedCount}/${BADGE_CATALOG.length} unlocked) to unlock your Master Certificate.`,
          );
        }
        return null;
      }

      setCertificateIssuing(true);
      setCertificateError(null);
      setCertificateProfileIncomplete(false);

      try {
        const idToken = await user.getIdToken();
        const resp = await fetch('/api/certificates/issue', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ milestoneKey: 'master_all_badges' }),
        });

        const data = (await resp.json().catch(() => ({}))) as {
          issued?: boolean;
          alreadyExists?: boolean;
          certificate?: AchievementCertificateRecord;
          code?: string;
          error?: string;
        };

        if (!resp.ok || !data.certificate) {
          if (data.code === 'PROFILE_NAME_REQUIRED') {
            setCertificateProfileIncomplete(true);
            setCertificateError(
              data.error || 'Please add your real full name in your profile before your certificate can be issued.',
            );
          } else if (!opts?.silent) {
            setCertificateError(data.error || 'Unable to verify certificate eligibility right now.');
          }
          return null;
        }

        const issuedCert = data.certificate;
        setCertificates((prev) => {
          const next = [issuedCert, ...prev.filter((c) => c.milestoneKey !== issuedCert.milestoneKey)];
          writeLocalCache(user.uid, 'certificates', next);
          return next;
        });

        if (!data.alreadyExists) {
          setPendingCertificateUnlock(issuedCert);
          const notif: AchievementNotification = {
            id: 'cert_master_all_badges',
            ownerId: user.uid,
            type: 'certificate_unlocked',
            title: 'Master Achievement Certificate Unlocked!',
            message: `Congratulations ${issuedCert.studentName}! You earned all ${issuedCert.totalBadgesAvailable} badges. Certificate ID: ${issuedCert.certificateId}.`,
            certificateId: issuedCert.certificateId,
            read: false,
            createdAtMs: Date.now(),
          };
          setNotifications((prev) => {
            const next = [notif, ...prev.filter((n) => n.id !== notif.id)];
            writeLocalCache(user.uid, 'notifications', next);
            return next;
          });
        }

        return issuedCert;
      } catch (err) {
        if (!opts?.silent) {
          setCertificateError(
            err instanceof Error ? err.message : 'Unable to connect to the certificate service right now.',
          );
        }
        return null;
      } finally {
        setCertificateIssuing(false);
      }
    },
    [user, isGuest, offlineMode],
  );

  // Auto-issue Master Achievement Certificate the moment all 19 badges are verified
  useEffect(() => {
    if (!user || isGuest || offlineMode || loadingData || !profile) return;
    const earnedCount = Object.keys(userBadges).length;
    if (earnedCount < BADGE_CATALOG.length) return;
    if (certificatesRef.current.some((c) => c.milestoneKey === 'master_all_badges')) return;

    const key = `${user.uid}:${earnedCount}:${profile.displayName.trim()}`;
    if (certAutoCheckKeyRef.current === key) return;
    certAutoCheckKeyRef.current = key;

    checkAndIssueMasterCertificate({ silent: true }).catch(() => {});
  }, [user, isGuest, offlineMode, loadingData, profile, userBadges, checkAndIssueMasterCertificate]);

  // Populate programmatic QR data URL on any hydrated certificate missing one
  useEffect(() => {
    if (!activeUid || certificates.length === 0) return;
    const missingQr = certificates.filter((c) => c.certificateId && !c.qrDataUrl);
    if (missingQr.length === 0) return;

    let cancelled = false;
    Promise.all(
      missingQr.map(async (c) => {
        try {
          const resp = await fetch('/api/certificates/qr', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ certificateId: c.certificateId }),
          });
          if (!resp.ok) return null;
          const data = (await resp.json()) as { qrDataUrl?: string; verificationUrl?: string };
          if (!data.qrDataUrl) return null;
          return {
            certificateId: c.certificateId,
            qrDataUrl: data.qrDataUrl,
            verificationUrl: data.verificationUrl || c.verificationUrl,
          };
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      if (cancelled) return;
      const qrMap = new Map(results.filter(Boolean).map((r) => [r!.certificateId, r!]));
      if (qrMap.size === 0) return;
      setCertificates((prev) => {
        const next = prev.map((c) => {
          const found = qrMap.get(c.certificateId);
          return found ? { ...c, qrDataUrl: found.qrDataUrl, verificationUrl: found.verificationUrl } : c;
        });
        writeLocalCache(activeUid, 'certificates', next);
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [activeUid, certificates]);

  // Celebratory Streak Milestone Notification watcher (triggers once per newly reached unclaimed milestone)
  useEffect(() => {
    if (!activeUid || !profile || loadingData) return;
    const bestStreak = Math.max(profile.streakDays || 0, profile.longestStreak || 0);
    const claimed = profile.claimedStreakMilestones ?? [];
    const unclaimedUnlocked = STREAK_MILESTONES.filter(
      (m) => bestStreak >= m.days && !claimed.includes(m.days),
    );
    if (unclaimedUnlocked.length === 0) return;

    const latest = unclaimedUnlocked[unclaimedUnlocked.length - 1];
    const toastKey = `${activeUid}:${latest.days}`;
    if (milestoneToastShownRef.current.has(toastKey)) return;
    milestoneToastShownRef.current.add(toastKey);

    setActiveMilestoneToast({
      days: latest.days,
      title: latest.title,
      xpBonus: latest.xpBonus,
    });

    const notifId = `streak_${latest.days}`;
    const notif: AchievementNotification = {
      id: notifId,
      ownerId: activeUid,
      type: 'streak_milestone',
      title: `${latest.days}-Day Streak Milestone Unlocked!`,
      message: `${latest.title} reached — claim your +${latest.xpBonus} XP reward now.`,
      milestoneDays: latest.days,
      read: false,
      createdAtMs: Date.now(),
    };
    setNotifications((prev) => {
      if (prev.some((n) => n.id === notifId)) return prev;
      const next = [notif, ...prev];
      writeLocalCache(activeUid, 'notifications', next);
      return next;
    });

    if (shouldSyncCloud && user) {
      setDoc(doc(db, 'users', user.uid, 'notifications', notifId), {
        ownerId: user.uid,
        type: 'streak_milestone',
        title: notif.title,
        message: notif.message,
        milestoneDays: latest.days,
        read: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }
  }, [activeUid, profile, loadingData, shouldSyncCloud, user]);

  const updateCertificateStyle = useCallback(
    (patch: Partial<CertificateStylePreferences>) => {
      setCertificateStyle((prev) => {
        const next: CertificateStylePreferences = {
          headerFont: patch.headerFont ?? prev.headerFont,
          emblemStyle: patch.emblemStyle ?? prev.emblemStyle,
        };
        saveCertificateStylePreferences(next);
        return next;
      });
    },
    [],
  );

  const resetCertificateStyle = useCallback(() => {
    const defaults = { ...DEFAULT_CERTIFICATE_STYLE };
    setCertificateStyle(defaults);
    saveCertificateStylePreferences(defaults);
  }, []);

  const downloadCertificatePdf = useCallback(
    async (
      cert: AchievementCertificateRecord,
      styleOverride?: Partial<CertificateStylePreferences>,
    ) => {
      if (!user || isGuest) {
        throw new Error('Please sign in with your verified SCARVEX account to download official PDF certificates.');
      }
      const idToken = await user.getIdToken();
      const effectiveStyle: CertificateStylePreferences = {
        headerFont: styleOverride?.headerFont ?? certificateStyle.headerFont,
        emblemStyle: styleOverride?.emblemStyle ?? certificateStyle.emblemStyle,
      };
      const resp = await fetch(`/api/certificates/${encodeURIComponent(cert.certificateId)}/pdf`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(effectiveStyle),
      });
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Could not generate certificate PDF right now.');
      }
      const blob = await resp.blob();
      const safeName = cert.studentName
        .trim()
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 36) || 'Student';
      const fileName = `SCARVEX_Certificate_${safeName}_${cert.certificateId}.pdf`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    },
    [user, isGuest, certificateStyle],
  );

  const revokeCertificate = useCallback(
    async (cert: AchievementCertificateRecord): Promise<boolean> => {
      if (!user || isGuest || offlineMode) return false;
      try {
        await Promise.all([
          updateDoc(doc(db, 'users', user.uid, 'certificates', cert.milestoneKey), { status: 'revoked' }),
          updateDoc(doc(db, 'certificate_verifications', cert.certificateId), { status: 'revoked' }),
        ]);
        setCertificates((prev) => {
          const next = prev.map((c) =>
            c.certificateId === cert.certificateId ? { ...c, status: 'revoked' as const } : c,
          );
          writeLocalCache(user.uid, 'certificates', next);
          return next;
        });
        return true;
      } catch (err) {
        console.warn('Certificate revocation failed:', err);
        return false;
      }
    },
    [user, isGuest, offlineMode],
  );

  const hasLoadedProfile = Boolean(profile);
  const unlockBadgesForProfileRef = useRef(unlockBadgesForProfile);
  unlockBadgesForProfileRef.current = unlockBadgesForProfile;

  const trackModuleVisited = useCallback(
    (section: NavSection) => {
      const currentProfile = profileRef.current;
      if (!activeUid || !currentProfile || !hasLoadedProfile) return;
      if (!(EXPLORER_MODULES as string[]).includes(section)) return;
      const existingModules = currentProfile.exploredModules ?? [];
      if (existingModules.includes(section)) return;

      const nextModules = Array.from(new Set([...existingModules, section])).slice(0, 40);
      const candidate: UserProfile = { ...currentProfile, exploredModules: nextModules };
      profileRef.current = candidate;
      setProfile(candidate);
      writeLocalCache(activeUid, 'profile', candidate);

      unlockBadgesForProfileRef
        .current(candidate, userBadgesRef.current)
        .then(({ updatedProfile, updatedBadges }) => {
          if (updatedProfile.xp !== candidate.xp || updatedProfile.badges.length !== candidate.badges.length) {
            setProfile(updatedProfile);
            writeLocalCache(activeUid, 'profile', updatedProfile);
          }
          if (shouldSyncCloud && user) {
            updateDoc(doc(db, 'users', user.uid), {
              exploredModules: nextModules,
              xp: updatedProfile.xp,
              weeklyXp: updatedProfile.weeklyXp ?? 0,
              monthlyXp: updatedProfile.monthlyXp ?? 0,
              badges: updatedProfile.badges,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
            if (updatedProfile.xp !== candidate.xp) {
              syncLeaderboard(updatedProfile, true, updatedBadges).catch(() => {});
            }
          }
        });
    },
    [activeUid, hasLoadedProfile, shouldSyncCloud, user, syncLeaderboard],
  );

  const syncOrQueueDoc = useCallback(
    async (
      mutation: Omit<OfflineSyncMutation, 'id' | 'queuedAtMs' | 'uid'>,
      opType: OperationType,
    ) => {
      if (!user || isGuest) return;
      const fullMutation: Omit<OfflineSyncMutation, 'id' | 'queuedAtMs'> = {
        ...mutation,
        uid: user.uid,
      };
      if (!shouldSyncCloud) {
        await queueCloudMutation(fullMutation);
        return;
      }
      const [firstSeg, ...restSegs] = mutation.pathSegments;
      const docRef = doc(db, firstSeg, ...restSegs);
      const pathStr = mutation.pathSegments.join('/');
      try {
        if (mutation.op === 'delete') {
          await deleteDoc(docRef);
        } else if (mutation.op === 'set') {
          const data: Record<string, unknown> = { ...(mutation.payload || {}) };
          if (mutation.stampCreatedAt) data.createdAt = serverTimestamp();
          if (mutation.stampUpdatedAt) data.updatedAt = serverTimestamp();
          await setDoc(docRef, data);
        } else {
          const data: Record<string, unknown> = { ...(mutation.payload || {}) };
          if (mutation.stampUpdatedAt) data.updatedAt = serverTimestamp();
          await updateDoc(docRef, data);
        }
        const now = Date.now();
        setLastSyncedAt(user.uid, now);
        setLastSyncedAtMs(now);
      } catch (err) {
        if (isOfflineOrTransientError(err)) {
          await queueCloudMutation(fullMutation);
        } else {
          handleFirestoreError(err, opType, pathStr);
        }
      }
    },
    [user, isGuest, shouldSyncCloud, queueCloudMutation, isOfflineOrTransientError],
  );

  // NOTES
  const saveNote = useCallback(
    async (input: Omit<StudyNote, 'id' | 'ownerId'> & { id?: string }): Promise<StudyNote> => {
      if (!activeUid) throw new Error('Sign in required');
      const id = input.id || makeId('note');
      const isEdit = Boolean(input.id);
      const note: StudyNote = {
        id,
        ownerId: activeUid,
        title: (typeof input.title === 'string' ? input.title : '').trim().slice(0, 200) || 'Untitled Note',
        subject: (typeof input.subject === 'string' ? input.subject : '').trim().slice(0, 80) || 'General',
        folder: (typeof input.folder === 'string' ? input.folder : '').trim().slice(0, 80) || 'General',
        content: (typeof input.content === 'string' ? input.content : '').slice(0, 40000),
        tags: (Array.isArray(input.tags) ? input.tags : []).slice(0, 10),
        updatedAtMs: Date.now(),
      };

      setNotes((prev) => {
        const next = [note, ...prev.filter((n) => n.id !== id)];
        writeLocalCache(activeUid, 'notes', next);
        return next;
      });

      if (user && !isGuest) {
        if (isEdit) {
          await syncOrQueueDoc(
            {
              entityType: 'note',
              op: 'update',
              pathSegments: ['users', user.uid, 'notes', id],
              payload: {
                title: note.title,
                subject: note.subject,
                folder: note.folder,
                content: note.content,
                tags: note.tags,
              },
              stampUpdatedAt: true,
            },
            OperationType.UPDATE,
          );
        } else {
          await syncOrQueueDoc(
            {
              entityType: 'note',
              op: 'set',
              pathSegments: ['users', user.uid, 'notes', id],
              payload: {
                ownerId: user.uid,
                title: note.title,
                subject: note.subject,
                folder: note.folder,
                content: note.content,
                tags: note.tags,
              },
              stampCreatedAt: true,
              stampUpdatedAt: true,
            },
            OperationType.CREATE,
          );
        }
      }
      return note;
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  const deleteNote = useCallback(
    async (id: string) => {
      if (!activeUid) return;
      setNotes((prev) => {
        const next = prev.filter((n) => n.id !== id);
        writeLocalCache(activeUid, 'notes', next);
        return next;
      });
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'note',
            op: 'delete',
            pathSegments: ['users', user.uid, 'notes', id],
          },
          OperationType.DELETE,
        );
      }
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  // DECKS & CARDS
  const createDeck = useCallback(
    async (input: {
      title: string;
      subject: string;
      description: string;
      difficulty?: DeckDifficulty;
      tags?: string[];
      initialCards?: { front: string; back: string; hint: string }[];
    }): Promise<FlashcardDeck> => {
      if (!activeUid) throw new Error('Sign in required');
      const deckId = makeId('deck');
      const initial = Array.isArray(input.initialCards) ? input.initialCards : [];
      const now = Date.now();
      const deck: FlashcardDeck = {
        id: deckId,
        ownerId: activeUid,
        title: (typeof input.title === 'string' ? input.title : '').trim().slice(0, 160) || 'Untitled Deck',
        subject: (typeof input.subject === 'string' ? input.subject : '').trim().slice(0, 80) || 'General',
        description: (typeof input.description === 'string' ? input.description : '').trim().slice(0, 500),
        difficulty: normalizeDifficulty(input.difficulty),
        tags: normalizeTags(input.tags),
        cardCount: initial.length,
        dueCount: initial.length,
        lastStudiedAt: now,
      };

      const createdCards: Flashcard[] = initial.map((c) => ({
        id: makeId('card'),
        ownerId: activeUid,
        deckId,
        front: (typeof c?.front === 'string' ? c.front : '').slice(0, 1500),
        back: (typeof c?.back === 'string' ? c.back : '').slice(0, 3000),
        hint: (typeof c?.hint === 'string' ? c.hint : '').slice(0, 400),
        easeFactor: 2.5,
        intervalDays: 0,
        repetitions: 0,
        nextDueAt: now,
      }));

      setDecks((prev) => {
        const next = [deck, ...prev];
        writeLocalCache(activeUid, 'decks', next);
        return next;
      });
      setCardsByDeck((prev) => {
        const next = { ...prev, [deckId]: createdCards };
        writeLocalCache(activeUid, 'cardsByDeck', next);
        return next;
      });

      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'deck',
            op: 'set',
            pathSegments: ['users', user.uid, 'decks', deckId],
            payload: {
              ownerId: user.uid,
              title: deck.title,
              subject: deck.subject,
              description: deck.description,
              difficulty: deck.difficulty,
              tags: deck.tags,
              cardCount: deck.cardCount,
              dueCount: deck.dueCount,
              lastStudiedAt: deck.lastStudiedAt,
            },
            stampCreatedAt: true,
            stampUpdatedAt: true,
          },
          OperationType.CREATE,
        );
        for (const card of createdCards) {
          await syncOrQueueDoc(
            {
              entityType: 'card',
              op: 'set',
              parentId: deckId,
              pathSegments: ['users', user.uid, 'decks', deckId, 'cards', card.id],
              payload: {
                ownerId: user.uid,
                deckId,
                front: card.front,
                back: card.back,
                hint: card.hint,
                easeFactor: card.easeFactor,
                intervalDays: card.intervalDays,
                repetitions: card.repetitions,
                nextDueAt: card.nextDueAt,
              },
              stampCreatedAt: true,
              stampUpdatedAt: true,
            },
            OperationType.CREATE,
          );
        }
      }
      return deck;
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  const updateDeckMetadata = useCallback(
    async (
      deckId: string,
      patch: Partial<Pick<FlashcardDeck, 'title' | 'subject' | 'description' | 'difficulty' | 'tags'>>,
    ) => {
      if (!activeUid) return;
      const sanitized: Partial<
        Pick<FlashcardDeck, 'title' | 'subject' | 'description' | 'difficulty' | 'tags'>
      > = {};
      if (patch.title !== undefined) {
        sanitized.title = patch.title.trim().slice(0, 160) || 'Untitled Deck';
      }
      if (patch.subject !== undefined) {
        sanitized.subject = patch.subject.trim().slice(0, 80) || 'General';
      }
      if (patch.description !== undefined) {
        sanitized.description = patch.description.trim().slice(0, 500);
      }
      if (patch.difficulty !== undefined) {
        sanitized.difficulty = normalizeDifficulty(patch.difficulty);
      }
      if (patch.tags !== undefined) {
        sanitized.tags = normalizeTags(patch.tags);
      }
      if (Object.keys(sanitized).length === 0) return;

      setDecks((prev) => {
        const next = prev.map((d) => (d.id === deckId ? { ...d, ...sanitized } : d));
        writeLocalCache(activeUid, 'decks', next);
        return next;
      });

      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'deck',
            op: 'update',
            pathSegments: ['users', user.uid, 'decks', deckId],
            payload: sanitized,
            stampUpdatedAt: true,
          },
          OperationType.UPDATE,
        );
      }
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  const deleteDeck = useCallback(
    async (deckId: string) => {
      if (!activeUid) return;
      setDecks((prev) => {
        const next = prev.filter((d) => d.id !== deckId);
        writeLocalCache(activeUid, 'decks', next);
        return next;
      });
      setCardsByDeck((prev) => {
        const next = { ...prev };
        delete next[deckId];
        writeLocalCache(activeUid, 'cardsByDeck', next);
        return next;
      });
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'deck',
            op: 'delete',
            pathSegments: ['users', user.uid, 'decks', deckId],
          },
          OperationType.DELETE,
        );
      }
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  const loadDeckCards = useCallback(
    async (deckId: string): Promise<Flashcard[]> => {
      if (!activeUid) return [];
      if (!shouldSyncCloud || !user) return cardsByDeck[deckId] || [];
      try {
        const snap = await getDocs(
          query(
            collection(db, 'users', user.uid, 'decks', deckId, 'cards'),
            where('ownerId', '==', user.uid),
            limit(100),
          ),
        );
        const list: Flashcard[] = snap.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            ownerId: user.uid,
            deckId,
            front: v.front || '',
            back: v.back || '',
            hint: v.hint || '',
            easeFactor: Number(v.easeFactor) || 2.5,
            intervalDays: Number(v.intervalDays) || 0,
            repetitions: Number(v.repetitions) || 0,
            nextDueAt: Number(v.nextDueAt) || Date.now(),
          };
        });
        setCardsByDeck((prev) => {
          const next = { ...prev, [deckId]: list };
          writeLocalCache(activeUid, 'cardsByDeck', next);
          return next;
        });
        const liveDue = computeDeckDueCount(list);
        setDecks((prev) => {
          const next = prev.map((d) =>
            d.id === deckId ? { ...d, cardCount: list.length, dueCount: liveDue } : d,
          );
          writeLocalCache(activeUid, 'decks', next);
          return next;
        });
        setLastFlashcardSyncAt(Date.now());
        return list;
      } catch {
        return cardsByDeck[deckId] || [];
      }
    },
    [activeUid, shouldSyncCloud, user, cardsByDeck],
  );

  // Keep offline flashcard decks & cards synchronized across browser tabs via localStorage events
  useEffect(() => {
    if (!activeUid) return;
    const decksKey = `scarvex_cache_v1_${activeUid}_decks`;
    const cardsKey = `scarvex_cache_v1_${activeUid}_cardsByDeck`;
    const onStorage = (e: StorageEvent) => {
      if (e.key === decksKey && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as FlashcardDeck[];
          if (Array.isArray(parsed)) {
            setDecks(parsed);
            setLastFlashcardSyncAt(Date.now());
          }
        } catch {
          // ignore malformed storage updates
        }
      } else if (e.key === cardsKey && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as Record<string, Flashcard[]>;
          if (parsed && typeof parsed === 'object') {
            setCardsByDeck(parsed);
            setLastFlashcardSyncAt(Date.now());
          }
        } catch {
          // ignore malformed storage updates
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [activeUid]);

  const addCardToDeck = useCallback(
    async (deckId: string, input: { front: string; back: string; hint: string }): Promise<Flashcard> => {
      if (!activeUid) throw new Error('Sign in required');
      const now = Date.now();
      const card: Flashcard = {
        id: makeId('card'),
        ownerId: activeUid,
        deckId,
        front: (typeof input.front === 'string' ? input.front : '').trim().slice(0, 1500),
        back: (typeof input.back === 'string' ? input.back : '').trim().slice(0, 3000),
        hint: (typeof input.hint === 'string' ? input.hint : '').trim().slice(0, 400),
        easeFactor: 2.5,
        intervalDays: 0,
        repetitions: 0,
        nextDueAt: now,
      };
      const nextCards = [...(cardsByDeck[deckId] || []), card];
      const nextDue = computeDeckDueCount(nextCards, now);

      setCardsByDeck((prev) => {
        const next = { ...prev, [deckId]: nextCards };
        writeLocalCache(activeUid, 'cardsByDeck', next);
        return next;
      });
      setDecks((prev) => {
        const next = prev.map((d) =>
          d.id === deckId ? { ...d, cardCount: nextCards.length, dueCount: nextDue } : d,
        );
        writeLocalCache(activeUid, 'decks', next);
        return next;
      });
      setLastFlashcardSyncAt(now);

      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'card',
            op: 'set',
            parentId: deckId,
            pathSegments: ['users', user.uid, 'decks', deckId, 'cards', card.id],
            payload: {
              ownerId: user.uid,
              deckId,
              front: card.front,
              back: card.back,
              hint: card.hint,
              easeFactor: card.easeFactor,
              intervalDays: card.intervalDays,
              repetitions: card.repetitions,
              nextDueAt: card.nextDueAt,
            },
            stampCreatedAt: true,
            stampUpdatedAt: true,
          },
          OperationType.CREATE,
        );
        await syncOrQueueDoc(
          {
            entityType: 'deck',
            op: 'update',
            pathSegments: ['users', user.uid, 'decks', deckId],
            payload: { cardCount: nextCards.length, dueCount: nextDue },
            stampUpdatedAt: true,
          },
          OperationType.UPDATE,
        );
      }
      return card;
    },
    [activeUid, user, isGuest, cardsByDeck, syncOrQueueDoc],
  );

  const updateCardInDeck = useCallback(
    async (
      deckId: string,
      cardId: string,
      patch: { front?: string; back?: string; hint?: string },
    ) => {
      if (!activeUid) return;
      const sanitized: Partial<Pick<Flashcard, 'front' | 'back' | 'hint'>> = {};
      if (patch.front !== undefined) {
        sanitized.front = patch.front.trim().slice(0, 1500);
      }
      if (patch.back !== undefined) {
        sanitized.back = patch.back.trim().slice(0, 3000);
      }
      if (patch.hint !== undefined) {
        sanitized.hint = patch.hint.trim().slice(0, 400);
      }
      if (Object.keys(sanitized).length === 0) return;

      const nextCards = (cardsByDeck[deckId] || []).map((c) =>
        c.id === cardId ? { ...c, ...sanitized } : c,
      );

      setCardsByDeck((prev) => {
        const next = { ...prev, [deckId]: nextCards };
        writeLocalCache(activeUid, 'cardsByDeck', next);
        return next;
      });
      setLastFlashcardSyncAt(Date.now());

      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'card',
            op: 'update',
            parentId: deckId,
            pathSegments: ['users', user.uid, 'decks', deckId, 'cards', cardId],
            payload: sanitized,
            stampUpdatedAt: true,
          },
          OperationType.UPDATE,
        );
      }
    },
    [activeUid, user, isGuest, cardsByDeck, syncOrQueueDoc],
  );

  const deleteCardFromDeck = useCallback(
    async (deckId: string, cardId: string) => {
      if (!activeUid) return;
      const now = Date.now();
      const nextCards = (cardsByDeck[deckId] || []).filter((c) => c.id !== cardId);
      const nextDue = computeDeckDueCount(nextCards, now);

      setCardsByDeck((prev) => {
        const next = { ...prev, [deckId]: nextCards };
        writeLocalCache(activeUid, 'cardsByDeck', next);
        return next;
      });
      setDecks((prev) => {
        const next = prev.map((d) =>
          d.id === deckId ? { ...d, cardCount: nextCards.length, dueCount: nextDue } : d,
        );
        writeLocalCache(activeUid, 'decks', next);
        return next;
      });
      setLastFlashcardSyncAt(now);

      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'card',
            op: 'delete',
            parentId: deckId,
            pathSegments: ['users', user.uid, 'decks', deckId, 'cards', cardId],
          },
          OperationType.DELETE,
        );
        await syncOrQueueDoc(
          {
            entityType: 'deck',
            op: 'update',
            pathSegments: ['users', user.uid, 'decks', deckId],
            payload: { cardCount: nextCards.length, dueCount: nextDue },
            stampUpdatedAt: true,
          },
          OperationType.UPDATE,
        );
      }
    },
    [activeUid, user, isGuest, cardsByDeck, syncOrQueueDoc],
  );

  const rateFlashcard = useCallback(
    async (deckId: string, card: Flashcard, rating: ReviewRating): Promise<Flashcard | null> => {
      if (!activeUid) return null;
      const now = Date.now();
      const scheduled = computeNextReview(card, rating, now);
      const updatedCard: Flashcard = {
        ...card,
        easeFactor: scheduled.easeFactor,
        intervalDays: scheduled.intervalDays,
        repetitions: scheduled.repetitions,
        nextDueAt: scheduled.nextDueAt,
      };

      const nextCards = (cardsByDeck[deckId] || []).map((c) => (c.id === card.id ? updatedCard : c));
      const nextDue = computeDeckDueCount(nextCards, now);

      setCardsByDeck((prev) => {
        const next = { ...prev, [deckId]: nextCards };
        writeLocalCache(activeUid, 'cardsByDeck', next);
        return next;
      });
      setDecks((prev) => {
        const next = prev
          .map((d) => (d.id === deckId ? { ...d, dueCount: nextDue, lastStudiedAt: now } : d))
          .sort((a, b) => b.lastStudiedAt - a.lastStudiedAt);
        writeLocalCache(activeUid, 'decks', next);
        return next;
      });
      setLastFlashcardSyncAt(now);

      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'card',
            op: 'update',
            parentId: deckId,
            pathSegments: ['users', user.uid, 'decks', deckId, 'cards', card.id],
            payload: {
              easeFactor: updatedCard.easeFactor,
              intervalDays: updatedCard.intervalDays,
              repetitions: updatedCard.repetitions,
              nextDueAt: updatedCard.nextDueAt,
            },
            stampUpdatedAt: true,
          },
          OperationType.UPDATE,
        );
        await syncOrQueueDoc(
          {
            entityType: 'deck',
            op: 'update',
            pathSegments: ['users', user.uid, 'decks', deckId],
            payload: { dueCount: nextDue, lastStudiedAt: now },
            stampUpdatedAt: true,
          },
          OperationType.UPDATE,
        );
      }
      await awardXp(rating === 'again' ? 5 : 15);
      return updatedCard;
    },
    [activeUid, user, isGuest, cardsByDeck, awardXp, syncOrQueueDoc],
  );

  // QUIZZES
  const saveQuiz = useCallback(
    async (input: Omit<QuizRecord, 'id' | 'ownerId'> & { id?: string }): Promise<QuizRecord> => {
      if (!activeUid) throw new Error('Sign in required');
      const id = input.id || makeId('quiz');
      const isEdit = Boolean(input.id);
      const sanitizedQuestions: QuizQuestion[] = (Array.isArray(input.questions) ? input.questions : [])
        .slice(0, 30)
        .map((q) => ({
          prompt: (typeof q?.prompt === 'string' ? q.prompt : '').slice(0, 600),
          options: (Array.isArray(q?.options) ? q.options : [])
            .slice(0, 6)
            .map((o) => (typeof o === 'string' ? o : '').slice(0, 300)),
          correctIndex: Number.isFinite(q?.correctIndex) ? q.correctIndex : 0,
          explanation: (typeof q?.explanation === 'string' ? q.explanation : '').slice(0, 800),
        }));

      const quiz: QuizRecord = {
        id,
        ownerId: activeUid,
        title: (typeof input.title === 'string' ? input.title : '').trim().slice(0, 200) || 'Quiz',
        sourceType: input.sourceType,
        difficulty: (typeof input.difficulty === 'string' ? input.difficulty : 'Medium').slice(0, 32),
        score: input.score,
        totalQuestions: sanitizedQuestions.length,
        completed: input.completed,
        timeSpentSec: input.timeSpentSec,
        questions: sanitizedQuestions,
        createdAtMs: Date.now(),
      };

      setQuizzes((prev) => {
        const next = [quiz, ...prev.filter((q) => q.id !== id)];
        writeLocalCache(activeUid, 'quizzes', next);
        return next;
      });

      if (user && !isGuest) {
        if (isEdit) {
          await syncOrQueueDoc(
            {
              entityType: 'quiz',
              op: 'update',
              pathSegments: ['users', user.uid, 'quizzes', id],
              payload: {
                score: quiz.score,
                completed: quiz.completed,
                timeSpentSec: quiz.timeSpentSec,
              },
              stampUpdatedAt: true,
            },
            OperationType.UPDATE,
          );
        } else {
          await syncOrQueueDoc(
            {
              entityType: 'quiz',
              op: 'set',
              pathSegments: ['users', user.uid, 'quizzes', id],
              payload: {
                ownerId: user.uid,
                title: quiz.title,
                sourceType: quiz.sourceType,
                difficulty: quiz.difficulty,
                score: quiz.score,
                totalQuestions: quiz.totalQuestions,
                completed: quiz.completed,
                timeSpentSec: quiz.timeSpentSec,
                questions: quiz.questions,
              },
              stampCreatedAt: true,
              stampUpdatedAt: true,
            },
            OperationType.CREATE,
          );
        }
      }
      return quiz;
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  const deleteQuiz = useCallback(
    async (id: string) => {
      if (!activeUid) return;
      setQuizzes((prev) => {
        const next = prev.filter((q) => q.id !== id);
        writeLocalCache(activeUid, 'quizzes', next);
        return next;
      });
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'quiz',
            op: 'delete',
            pathSegments: ['users', user.uid, 'quizzes', id],
          },
          OperationType.DELETE,
        );
      }
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  // PDFS
  const savePdfDocument = useCallback(
    async (input: Omit<PdfDocument, 'ownerId'>): Promise<PdfDocument> => {
      if (!activeUid) throw new Error('Sign in required');
      const docObj: PdfDocument = {
        ...input,
        ownerId: activeUid,
        title: (typeof input.title === 'string' ? input.title : 'Untitled PDF').slice(0, 200),
        fileName: (typeof input.fileName === 'string' ? input.fileName : 'document.pdf').slice(0, 200),
        extractedPages: (Array.isArray(input.extractedPages) ? input.extractedPages : [])
          .slice(0, 40)
          .map((p) => (typeof p === 'string' ? p : '').slice(0, 4000)),
        annotations: normalizeAnnotations(input.annotations),
      };

      setPdfs((prev) => {
        const next = [docObj, ...prev.filter((p) => p.id !== docObj.id)];
        writeLocalCache(activeUid, 'pdfs', next);
        return next;
      });

      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'pdf',
            op: 'set',
            pathSegments: ['users', user.uid, 'pdfs', docObj.id],
            payload: {
              ownerId: user.uid,
              title: docObj.title,
              fileName: docObj.fileName,
              pageCount: docObj.pageCount,
              fileSizeBytes: docObj.fileSizeBytes,
              extractedPages: docObj.extractedPages,
              studyPack: docObj.studyPack ?? null,
              annotations: docObj.annotations ?? [],
            },
            stampCreatedAt: true,
            stampUpdatedAt: true,
          },
          OperationType.CREATE,
        );
      }
      return docObj;
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  const updatePdfStudyPack = useCallback(
    async (pdfId: string, studyPack: PdfStudyPack) => {
      if (!activeUid) return;
      setPdfs((prev) => {
        const next = prev.map((p) => (p.id === pdfId ? { ...p, studyPack } : p));
        writeLocalCache(activeUid, 'pdfs', next);
        return next;
      });
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'pdf',
            op: 'update',
            pathSegments: ['users', user.uid, 'pdfs', pdfId],
            payload: { studyPack },
            stampUpdatedAt: true,
          },
          OperationType.UPDATE,
        );
      }
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  const updatePdfAnnotations = useCallback(
    async (pdfId: string, annotations: PdfAnnotation[]) => {
      if (!activeUid) return;
      const sanitized = normalizeAnnotations(annotations);
      setPdfs((prev) => {
        const next = prev.map((p) => (p.id === pdfId ? { ...p, annotations: sanitized } : p));
        writeLocalCache(activeUid, 'pdfs', next);
        return next;
      });
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'pdf',
            op: 'update',
            pathSegments: ['users', user.uid, 'pdfs', pdfId],
            payload: { annotations: sanitized },
            stampUpdatedAt: true,
          },
          OperationType.UPDATE,
        );
      }
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  const deletePdfDocument = useCallback(
    async (pdfId: string) => {
      if (!activeUid) return;
      setPdfs((prev) => {
        const next = prev.filter((p) => p.id !== pdfId);
        writeLocalCache(activeUid, 'pdfs', next);
        return next;
      });
      await deletePdfBlob(pdfId).catch(() => {});
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'pdf',
            op: 'delete',
            pathSegments: ['users', user.uid, 'pdfs', pdfId],
          },
          OperationType.DELETE,
        );
      }
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  // CHATS
  const saveChatSession = useCallback(
    async (input: {
      id?: string;
      title: string;
      mode: AssistantMode;
      language: string;
      attachedPdfId: string;
      messages: ChatMessage[];
    }): Promise<ChatSession> => {
      if (!activeUid) throw new Error('Sign in required');
      const id = input.id || makeId('chat');
      const exists = chats.some((c) => c.id === id);
      const trimmedMessages = (Array.isArray(input.messages) ? input.messages : [])
        .slice(-50)
        .map((m) => ({
          id: m?.id || makeId('msg'),
          role: m?.role === 'user' ? ('user' as const) : ('assistant' as const),
          content: (typeof m?.content === 'string' ? m.content : '').slice(0, 6000),
          citations: (Array.isArray(m?.citations) ? m.citations : []).slice(0, 20),
          timestamp: Number(m?.timestamp) || Date.now(),
        }));

      const session: ChatSession = {
        id,
        ownerId: activeUid,
        title: (typeof input.title === 'string' ? input.title : '').slice(0, 180) || 'Study Session',
        mode: input.mode,
        language: (typeof input.language === 'string' ? input.language : 'English').slice(0, 40),
        attachedPdfId: (typeof input.attachedPdfId === 'string' ? input.attachedPdfId : '').slice(0, 128),
        messages: trimmedMessages,
        updatedAtMs: Date.now(),
      };

      setChats((prev) => {
        const next = [session, ...prev.filter((c) => c.id !== id)];
        writeLocalCache(activeUid, 'chats', next);
        return next;
      });

      if (user && !isGuest) {
        if (exists) {
          await syncOrQueueDoc(
            {
              entityType: 'chat',
              op: 'update',
              pathSegments: ['users', user.uid, 'chats', id],
              payload: {
                title: session.title,
                mode: session.mode,
                language: session.language,
                attachedPdfId: session.attachedPdfId,
                messages: session.messages,
              },
              stampUpdatedAt: true,
            },
            OperationType.UPDATE,
          );
        } else {
          await syncOrQueueDoc(
            {
              entityType: 'chat',
              op: 'set',
              pathSegments: ['users', user.uid, 'chats', id],
              payload: {
                ownerId: user.uid,
                title: session.title,
                mode: session.mode,
                language: session.language,
                attachedPdfId: session.attachedPdfId,
                messages: session.messages,
              },
              stampCreatedAt: true,
              stampUpdatedAt: true,
            },
            OperationType.CREATE,
          );
        }
      }
      return session;
    },
    [activeUid, user, isGuest, chats, syncOrQueueDoc],
  );

  const deleteChatSession = useCallback(
    async (chatId: string) => {
      if (!activeUid) return;
      setChats((prev) => {
        const next = prev.filter((c) => c.id !== chatId);
        writeLocalCache(activeUid, 'chats', next);
        return next;
      });
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'chat',
            op: 'delete',
            pathSegments: ['users', user.uid, 'chats', chatId],
          },
          OperationType.DELETE,
        );
      }
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  // PLANNER EVENTS
  const saveStudyEvent = useCallback(
    async (input: Omit<StudyEvent, 'id' | 'ownerId'> & { id?: string }): Promise<StudyEvent> => {
      if (!activeUid) throw new Error('Sign in required');
      const id = input.id || makeId('evt');
      const ev: StudyEvent = {
        id,
        ownerId: activeUid,
        title: input.title.trim().slice(0, 180) || 'Study Block',
        subject: input.subject.trim().slice(0, 80) || 'General',
        date: input.date.slice(0, 20),
        startTime: input.startTime.slice(0, 16),
        durationMin: Math.min(Math.max(Number(input.durationMin) || 30, 5), 480),
        completed: Boolean(input.completed),
      };
      setEvents((prev) => {
        const next = [...prev.filter((e) => e.id !== id), ev].sort((a, b) =>
          `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
        );
        writeLocalCache(activeUid, 'events', next);
        return next;
      });
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'studyEvent',
            op: 'set',
            pathSegments: ['users', user.uid, 'studyEvents', id],
            payload: {
              ownerId: user.uid,
              title: ev.title,
              subject: ev.subject,
              date: ev.date,
              startTime: ev.startTime,
              durationMin: ev.durationMin,
              completed: ev.completed,
            },
            stampCreatedAt: true,
            stampUpdatedAt: true,
          },
          OperationType.CREATE,
        );
      }
      return ev;
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  const toggleStudyEvent = useCallback(
    async (id: string, completed: boolean) => {
      if (!activeUid) return;
      setEvents((prev) => {
        const next = prev.map((e) => (e.id === id ? { ...e, completed } : e));
        writeLocalCache(activeUid, 'events', next);
        return next;
      });
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'studyEvent',
            op: 'update',
            pathSegments: ['users', user.uid, 'studyEvents', id],
            payload: { completed },
            stampUpdatedAt: true,
          },
          OperationType.UPDATE,
        );
      }
      if (completed) await awardXp(20, { lessonCompleted: true });
    },
    [activeUid, user, isGuest, awardXp, syncOrQueueDoc],
  );

  const deleteStudyEvent = useCallback(
    async (id: string) => {
      if (!activeUid) return;
      setEvents((prev) => {
        const next = prev.filter((e) => e.id !== id);
        writeLocalCache(activeUid, 'events', next);
        return next;
      });
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'studyEvent',
            op: 'delete',
            pathSegments: ['users', user.uid, 'studyEvents', id],
          },
          OperationType.DELETE,
        );
      }
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  // ECOSYSTEM RECORDS
  const saveEcosystemRecord = useCallback(
    async (input: {
      id?: string;
      category: EcosystemCategory;
      title: string;
      summary: string;
      status: string;
      score?: number;
    }): Promise<EcosystemRecord> => {
      if (!activeUid) throw new Error('Sign in required');
      const id = input.id || makeId('rec');
      const rec: EcosystemRecord = {
        id,
        ownerId: activeUid,
        category: input.category,
        title: input.title.slice(0, 200),
        summary: input.summary.slice(0, 8000),
        status: input.status.slice(0, 40),
        score: Number(input.score) || 0,
        createdAtMs: Date.now(),
      };
      setRecords((prev) => {
        const next = [rec, ...prev.filter((r) => r.id !== id)];
        writeLocalCache(activeUid, 'records', next);
        return next;
      });
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'record',
            op: 'set',
            pathSegments: ['users', user.uid, 'records', id],
            payload: {
              ownerId: user.uid,
              category: rec.category,
              title: rec.title,
              summary: rec.summary,
              status: rec.status,
              score: rec.score,
            },
            stampCreatedAt: true,
            stampUpdatedAt: true,
          },
          OperationType.CREATE,
        );
      }
      return rec;
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  const deleteEcosystemRecord = useCallback(
    async (id: string) => {
      if (!activeUid) return;
      setRecords((prev) => {
        const next = prev.filter((r) => r.id !== id);
        writeLocalCache(activeUid, 'records', next);
        return next;
      });
      if (user && !isGuest) {
        await syncOrQueueDoc(
          {
            entityType: 'record',
            op: 'delete',
            pathSegments: ['users', user.uid, 'records', id],
          },
          OperationType.DELETE,
        );
      }
    },
    [activeUid, user, isGuest, syncOrQueueDoc],
  );

  const seedStarterWorkspace = useCallback(async () => {
    if (!activeUid) return;
    await saveNote({
      title: 'Thermodynamics & Entropy Foundations',
      subject: 'Physics',
      folder: 'STEM Core',
      tags: ['thermodynamics', 'entropy', 'laws'],
      content:
        'First Law of Thermodynamics: Energy cannot be created or destroyed (dU = dQ - dW).\n\nSecond Law of Thermodynamics: Total entropy of an isolated system never decreases over time (dS >= 0). Reversible Carnot efficiency is eta = 1 - T_c / T_h.\n\nGibbs Free Energy (G = H - TS) determines spontaneity at constant temperature and pressure: dG < 0 indicates a spontaneous process.',
    });
    await saveNote({
      title: 'Neural Networks & Backpropagation Summary',
      subject: 'Computer Science',
      folder: 'AI Engineering',
      tags: ['deep-learning', 'calculus', 'gradients'],
      content:
        'Backpropagation computes the gradient of a loss function with respect to each weight using the chain rule.\n\n1. Forward pass evaluates z = Wx + b and nonlinearities.\n2. Loss quantifies prediction error.\n3. Backward pass propagates dL/dW from output to input.\n4. Optimizers like AdamW apply adaptive moments with weight decay.',
    });
    await createDeck({
      title: 'Thermodynamics Rapid Recall',
      subject: 'Physics',
      description: 'Core laws, Carnot cycle efficiency, and Gibbs free energy cues.',
      difficulty: 'Intermediate',
      tags: ['thermodynamics', 'laws', 'exam-prep'],
      initialCards: [
        {
          front: 'What does the First Law of Thermodynamics state mathematically?',
          back: 'dU = dQ - dW: change in internal energy equals heat added minus work done by the system.',
          hint: 'Conservation of energy',
        },
        {
          front: 'What is the maximum theoretical efficiency of a Carnot heat engine?',
          back: 'eta = 1 - (T_cold / T_hot), where temperatures are in Kelvin.',
          hint: 'Absolute temperature ratio',
        },
      ],
    });
    await saveStudyEvent({
      title: 'Review Thermodynamics Flashcards',
      subject: 'Physics',
      date: todayIso(),
      startTime: '17:00',
      durationMin: 30,
      completed: false,
    });
  }, [activeUid, saveNote, createDeck, saveStudyEvent]);

  const totalDueFlashcards = useMemo(
    () => decks.reduce((acc, d) => acc + Math.max(0, d.dueCount), 0),
    [decks],
  );

  const badgeProgress = useMemo(() => {
    const completedQuizzes = quizzes.filter((q) => q.completed).length;
    const highScoreQuizzes = quizzes.filter(
      (q) => q.completed && q.totalQuestions > 0 && (q.score / q.totalQuestions) * 100 >= 75,
    ).length;
    const perfectQuizzes = quizzes.filter(
      (q) => q.completed && q.totalQuestions > 0 && q.score >= q.totalQuestions,
    ).length;

    const metrics = extractMetricsFromState(profile, {
      completedQuizzes,
      highScoreQuizzes,
      perfectQuizzes,
      pdfCount: pdfs.length,
      chatCount: chats.length,
      noteCount: notes.length,
    });
    return evaluateBadgeProgress(metrics, userBadges);
  }, [profile, quizzes, pdfs.length, chats.length, notes.length, userBadges]);

  const clearSyncNotice = useCallback(() => setSyncNotice(null), []);

  const refreshCloudData = useCallback(async () => {
    if (user) await loadAllFromCloud(user, false);
  }, [user, loadAllFromCloud]);

  const syncNow = useCallback(async () => {
    if (!user || isGuest) {
      setSyncNotice('Sign in with a SCARVEX account to synchronize your IndexedDB cache to cloud.');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncNotice('Currently offline — queued changes will auto-sync as soon as connection returns.');
      return;
    }
    if (offlineMode) {
      setOfflineMode(false);
      setOfflineModeFlag(user.uid, false);
    }
    if (!user.emailVerified && !user.phoneNumber) {
      setSyncNotice('Verify your email address first to unlock cloud sync. Your progress is safely stored locally.');
      return;
    }
    const synced = await flushOfflineSyncQueue(user, false);
    await loadAllFromCloud(user, false);
    setSyncNotice(
      synced > 0
        ? `Cloud sync complete — uploaded ${synced} queued ${synced === 1 ? 'change' : 'changes'}.`
        : 'Workspace is fully synchronized with cloud.',
    );
  }, [user, isGuest, offlineMode, flushOfflineSyncQueue, loadAllFromCloud]);

  const clearLocalCache = useCallback(async () => {
    if (!activeUid) return;
    await clearLocalStudyCacheForUser(activeUid);
    if (user && !isGuest && !offlineMode && (typeof navigator === 'undefined' || navigator.onLine)) {
      await loadAllFromCloud(user, false);
      setSyncNotice('Local IndexedDB cache rebuilt from cloud.');
    } else {
      setSyncNotice('Local IndexedDB study cache cleared.');
    }
  }, [activeUid, user, isGuest, offlineMode, loadAllFromCloud]);

  const value: StudyContextValue = {
    user,
    isGuest,
    activeUid,
    authReady,
    loadingData,
    syncNotice,
    clearSyncNotice,
    theme,
    setTheme,
    obsidianVariant,
    setObsidianVariant,
    flashcardFlipDurationMs,
    setFlashcardFlipDurationMs,
    flashcardAutoFlipSec,
    setFlashcardAutoFlipSec,
    studentClass,
    setStudentClass,
    notificationsEnabled,
    setNotificationsEnabled,
    accountRole,
    setAccountRole,
    enterGuestMode,
    exitSession,
    phoneStatus,
    refreshPhoneStatus,
    profile,
    avatarUrl,
    updateProfileAvatar,
    updateExtendedProfile,
    studyMode,
    startStudyMode,
    toggleStudyModeTask,
    stopStudyMode: async (completed = false) => {
      const current = studyMode;
      setStudyMode(null);
      try {
        localStorage.removeItem('scarvex_active_study_mode_v1');
      } catch {
        // ignore
      }
      if (current && activeUid) {
        const elapsedSec = Math.max(1, Math.round((Date.now() - current.startedAtMs) / 1000));
        const completedTasks = current.tasks.filter((t) => t.done).length;
        recordVerifiedProgressEvent(activeUid, {
          category: 'study_mode',
          title: `${current.subject}: ${current.goal}`,
          subject: current.subject,
          durationSeconds: elapsedSec,
          completedSteps: completedTasks,
          totalSteps: current.tasks.length,
          completed: completed || elapsedSec >= 300,
        });
        if (elapsedSec >= 60) {
          await awardXp(Math.min(50, Math.max(10, Math.round(elapsedSec / 60))), {
            focusMinutes: Math.max(1, Math.round(elapsedSec / 60)),
            reason: `Study Mode: ${current.subject}`,
          });
        }
      }
    },
    notes,
    decks,
    cardsByDeck,
    quizzes,
    pdfs,
    chats,
    events,
    records,
    leaderboard,
    leaderboardLoading,
    leaderboardError,
    leaderboardUsingCache,
    leaderboardHasMore,
    refreshLeaderboard,
    loadMoreLeaderboard,
    userBadges,
    badgeProgress,
    streakHistory,
    pendingBadgePopups,
    dismissBadgePopup,
    claimStreakMilestone,
    trackModuleVisited,
    certificates,
    masterCertificate,
    certificateIssuing,
    certificateError,
    certificateProfileIncomplete,
    pendingCertificateUnlock,
    dismissCertificateUnlock,
    checkAndIssueMasterCertificate,
    downloadCertificatePdf,
    revokeCertificate,
    certificateStyle,
    updateCertificateStyle,
    resetCertificateStyle,
    notifications,
    markNotificationRead,
    activeMilestoneToast,
    dismissMilestoneToast,
    offlineMode,
    isNetworkOnline,
    pendingSyncCount,
    isSyncingCloud,
    lastSyncedAtMs,
    syncNow,
    clearLocalCache,
    totalDueFlashcards,
    examCountdown,
    updateExamCountdown,
    homeworkTasks,
    addHomeworkTask,
    toggleHomeworkTask,
    deleteHomeworkTask,
    reminders,
    addReminder,
    toggleReminder,
    deleteReminder,
    updateDailyGoal,
    toggleOfflineMode,
    awardXp,
    saveNote,
    deleteNote,
    createDeck,
    updateDeckMetadata,
    deleteDeck,
    loadDeckCards,
    addCardToDeck,
    updateCardInDeck,
    deleteCardFromDeck,
    rateFlashcard,
    lastFlashcardSyncAt,
    saveQuiz,
    deleteQuiz,
    savePdfDocument,
    updatePdfStudyPack,
    updatePdfAnnotations,
    deletePdfDocument,
    saveChatSession,
    deleteChatSession,
    saveStudyEvent,
    toggleStudyEvent,
    deleteStudyEvent,
    saveEcosystemRecord,
    deleteEcosystemRecord,
    refreshCloudData,
    seedStarterWorkspace,
  };

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

export function useStudy() {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error('useStudy must be used within StudyProvider');
  return ctx;
}
