export type ViewportMode = 'desktop' | 'tablet' | 'mobile';
export type ThemeMode = 'dark' | 'light';
export type ObsidianThemeVariant =
  | 'obsidian_purple'
  | 'lucent_glass'
  | 'pure_obsidian'
  | 'charcoal'
  | 'slate';

export type NavSection =
  | 'dashboard'
  | 'v50_brain'
  | 'v50_knowledge'
  | 'v50_engineering'
  | 'v50_creative'
  | 'v50_connect'
  | 'v50_cloud'
  | 'v50_products'
  | 'v40_ai'
  | 'v40_edu'
  | 'v40_robotics'
  | 'v40_creative'
  | 'v40_ecosystem'
  | 'v30_ai'
  | 'v30_labs'
  | 'v30_student'
  | 'v30_creative'
  | 'v30_classroom'
  | 'v30_system'
  | 'v22_ai'
  | 'v22_creative'
  | 'v22_classroom'
  | 'v22_infra'
  | 'ai_brain'
  | 'study_tools_v21'
  | 'productivity_v21'
  | 'notebooks'
  | 'music_studio'
  | 'connect'
  | 'lab3d'
  | 'ar_lab'
  | 'planner'
  | 'assistant'
  | 'study'
  | 'pdf'
  | 'notes'
  | 'flashcards'
  | 'quizzes'
  | 'paper_correction'
  | 'coding'
  | 'whiteboard'
  | 'focus'
  | 'progress'
  | 'leaderboard'
  | 'achievements'
  | 'certificates'
  | 'mood_reset'
  | 'language'
  | 'games'
  | 'homework'
  | 'galaxy'
  | 'study_twin'
  | 'projects'
  | 'career'
  | 'classroom'
  | 'gamification'
  | 'offline_hub'
  | 'marketplace'
  | 'legal'
  | 'admin'
  | 'settings'
  | 'vr_lab'
  | 'podcast_studio'
  | 'story_video_studio'
  | 'study_locker'
  | 'nap_alarm'
  | 'progress_hub'
  | 'messaging_gateway'
  | 'comm_whatsapp_connect'
  | 'comm_student_notifications'
  | 'comm_parent_communication'
  | 'comm_teacher_communication'
  | 'comm_class_announcements'
  | 'comm_ai_assistant'
  | 'comm_templates'
  | 'comm_history'
  | 'comm_settings';

export type AssistantMode =
  | 'tutor'
  | 'pdf_tutor'
  | 'voice_tutor'
  | 'interviewer'
  | 'explainer'
  | 'exam_prep'
  | 'revision';

export interface ImageAttachment {
  name: string;
  mimeType: string;
  data: string; // raw base64 or data URL
  previewUrl: string;
}

export type BadgeCategory = 'learning' | 'quiz' | 'consistency' | 'special';
export type BadgeRarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';
export type LeaderboardTimeframe = 'global' | 'weekly' | 'monthly' | 'top';

export type XpActionType =
  | 'activity'
  | 'quiz_complete'
  | 'flashcard_review'
  | 'focus_session'
  | 'pdf_session'
  | 'ai_tutor_session'
  | 'game_win'
  | 'streak_milestone'
  | 'badge_unlock';

export interface BadgeDefinition {
  id: string;
  name: string;
  category: BadgeCategory;
  rarity: BadgeRarity;
  description: string;
  requirement: string;
  target: number;
  xpReward: number;
  icon: string;
}

export interface UserBadgeRecord {
  badgeId: string;
  ownerId: string;
  unlockedAtMs: number;
  xpAwarded: number;
}

export interface BadgeProgressItem {
  badge: BadgeDefinition;
  unlocked: boolean;
  unlockedAtMs?: number;
  current: number;
  target: number;
  percent: number;
}

export interface XpTransactionRecord {
  id: string;
  ownerId: string;
  eventKey: string;
  actionType: XpActionType;
  xpAwarded: number;
  reason: string;
  createdAtMs: number;
}

export interface StreakDayRecord {
  date: string; // YYYY-MM-DD
  ownerId: string;
  activitiesCount: number;
  minutesStudied: number;
  xpEarned: number;
  updatedAtMs: number;
}

export type CertificateStatus = 'valid' | 'revoked';

export interface AchievementCertificateRecord {
  id: string; // milestoneKey e.g. 'master_all_badges'
  certificateId: string; // unique e.g. 'SCX-2026-84729'
  ownerId: string;
  milestoneKey: string;
  studentName: string;
  title: string;
  achievement: string;
  totalBadgesEarned: number;
  totalBadgesAvailable: number;
  completionPercent: number;
  issuedAtMs: number;
  issuedDateFormatted: string;
  verificationUrl: string;
  verificationSignature: string;
  qrDataUrl?: string;
  status: CertificateStatus;
}

export interface PublicCertificateVerification {
  certificateId: string;
  studentName: string;
  title: string;
  achievement: string;
  totalBadgesEarned: number;
  totalBadgesAvailable: number;
  completionPercent: number;
  issuedAtMs: number;
  issuedDateFormatted: string;
  status: CertificateStatus;
  verified: boolean;
}

export type AchievementNotificationType =
  | 'streak_milestone'
  | 'certificate_unlocked'
  | 'badge_unlocked';

export interface AchievementNotification {
  id: string;
  ownerId: string;
  type: AchievementNotificationType;
  title: string;
  message: string;
  milestoneDays?: number;
  certificateId?: string;
  read: boolean;
  createdAtMs: number;
}

export type AccountRole = 'student' | 'teacher';

export interface UserProfile {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  username?: string;
  bio?: string;
  academicLevel?: string;
  subjects?: string[];
  privacyLeaderboardOptIn?: boolean;
  highContrastMode?: boolean;
  accountRole?: AccountRole;
  institutionName?: string;
  subjectSpecialty?: string;
  goalMode: 'hours' | 'lessons';
  targetHours: number;
  completedHoursToday: number;
  targetLessons: number;
  completedLessonsToday: number;
  goalDate: string;
  xp: number;
  weeklyXp?: number;
  monthlyXp?: number;
  weekKey?: string;
  monthKey?: string;
  streakDays: number;
  longestStreak?: number;
  lastActivityDate?: string;
  gamesWon: number;
  bestQuizScore: number;
  activitiesCompleted?: number;
  quizzesCompleted?: number;
  highScoreQuizzes?: number;
  perfectQuizzes?: number;
  pdfSessions?: number;
  aiTutorSessions?: number;
  exploredModules?: string[];
  claimedStreakMilestones?: number[];
  badges: string[];
  offlineMode: boolean;
  preferredLanguage: string;
  phoneE164?: string;
  phoneCountryCode?: string;
  phoneMasked?: string;
  phoneVerified?: boolean;
  phoneVerifiedAtMs?: number;
}

export interface StudyModeSessionState {
  active: boolean;
  subject: string;
  goal: string;
  startedAtMs: number;
  plannedMinutes: number;
  durationMinutes?: number;
  endsAtMs?: number;
  muteNotifications: boolean;
  hideDistractingModules: boolean;
  restrictDistractions?: boolean;
  tasks: Array<{ id: string; title: string; done: boolean }>;
}

export type ProgressEventCategory =
  | 'quiz'
  | 'flashcards'
  | 'pdf'
  | 'ai_tutor'
  | 'lab3d'
  | 'vr_lab'
  | 'paper_correction'
  | 'podcast'
  | 'story_video'
  | 'study_mode'
  | 'focus'
  | 'assignment';

export interface VerifiedProgressEvent {
  id: string;
  category: ProgressEventCategory;
  subject: string;
  title: string;
  durationSec?: number;
  durationSeconds?: number;
  scorePercent?: number;
  accuracy?: number;
  correctCount?: number;
  incorrectCount?: number;
  stepsCompleted?: number;
  stepsTotal?: number;
  completedSteps?: number;
  totalSteps?: number;
  completed?: boolean;
  timestampMs: number;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  xp: number;
  weeklyXp?: number;
  monthlyXp?: number;
  weekKey?: string;
  monthKey?: string;
  level?: number;
  badgeCount?: number;
  latestBadgeId?: string;
  streakDays: number;
  gamesWon: number;
  bestQuizScore: number;
  quizzesCompleted?: number;
  activitiesCompleted?: number;
  updatedAtMs?: number;
}

export interface StudyNote {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  folder: string;
  content: string;
  tags: string[];
  updatedAtMs?: number;
}

export type DeckDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export interface FlashcardDeck {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  description: string;
  difficulty: DeckDifficulty;
  tags: string[];
  cardCount: number;
  dueCount: number;
  lastStudiedAt: number;
}

export interface Flashcard {
  id: string;
  ownerId: string;
  deckId: string;
  front: string;
  back: string;
  hint: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextDueAt: number;
}

export interface QuizQuestion {
  id?: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface QuizRecord {
  id: string;
  ownerId: string;
  title: string;
  sourceType: 'topic' | 'note' | 'pdf' | 'mock_exam' | 'predictor';
  difficulty: string;
  score: number;
  totalQuestions: number;
  completed: boolean;
  timeSpentSec: number;
  questions: QuizQuestion[];
  createdAtMs?: number;
}

export interface PdfAttachment {
  name: string;
  mimeType: 'application/pdf';
  data: string; // raw base64 PDF binary
  pageCount: number;
  sizeBytes: number;
  extractedText?: string;
}

export interface PdfTopicStep {
  topicNumber: number;
  topicTitle: string;
  pageRange: string;
  overview: string;
  stepByStepExplanation: string[];
  keyPoints: string[];
  examTip?: string;
}

export interface PdfStudyPack {
  fullSummary: string;
  topicBreakdown?: PdfTopicStep[];
  chapterSummaries: { title: string; pageRange: string; summary: string }[];
  importantQuestions: { question: string; answer: string }[];
  shortQuestions: { question: string; answer: string }[];
  longQuestions: { question: string; outline: string }[];
  definitions: { term: string; definition: string }[];
  formulas: { name: string; expression: string; usage: string }[];
  revisionNotes: string[];
  mindMapNodes: { branch: string; children: string[] }[];
  practiceQuiz: QuizQuestion[];
  flashcards?: { front: string; back: string; hint: string; topic?: string }[];
}

export type HighlightColor = 'purple' | 'amber' | 'emerald' | 'sky';

export interface PdfAnnotation {
  id: string;
  page: number;
  highlightedText: string;
  note: string;
  color: HighlightColor;
  createdAt: number;
}

export interface PdfDocument {
  id: string;
  ownerId: string;
  title: string;
  fileName: string;
  pageCount: number;
  fileSizeBytes: number;
  extractedPages: string[];
  studyPack?: PdfStudyPack | null;
  annotations?: PdfAnnotation[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: number[];
  timestamp: number;
  imageName?: string;
}

export interface ChatSession {
  id: string;
  ownerId: string;
  title: string;
  mode: AssistantMode;
  language: string;
  attachedPdfId: string;
  messages: ChatMessage[];
  updatedAtMs?: number;
}

export interface StudyEvent {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  date: string;
  startTime: string;
  durationMin: number;
  completed: boolean;
}

export type EcosystemCategory =
  | 'homework'
  | 'galaxy'
  | 'study_twin'
  | 'project'
  | 'career'
  | 'certificate'
  | 'classroom'
  | 'language'
  | 'marketplace';

export interface EcosystemRecord {
  id: string;
  ownerId: string;
  category: EcosystemCategory;
  title: string;
  summary: string;
  status: string;
  score: number;
  createdAtMs?: number;
}

export interface PaperCorrectionItem {
  questionLabel: string;
  questionText?: string;
  topic?: string;
  studentAnswerExtract?: string;
  topicMatchStatus?: 'Exact Match' | 'Partial Topic Match' | 'Off-Topic / Missing' | string;
  topicMatchPercent?: number;
  marksAwarded: number;
  marksPossible: number;
  status: string;
  mistakeFound: string;
  correctionSteps: string;
  modelAnswer: string;
}

export interface PaperCorrectionResult {
  studentName?: string;
  studentClass?: string;
  subject?: string;
  chapters?: string;
  mode?: 'full_grade' | 'answer_key_only';
  totalAwarded: number;
  maxMarks: number;
  passMarks?: number;
  passed?: boolean;
  percentage?: number;
  grade: string;
  overallFeedback: string;
  studentStrengths?: string[];
  skillGaps?: string[];
  items: PaperCorrectionItem[];
  studyRecommendations: string[];
}

export interface ExamCountdown {
  title: string;
  date: string; // YYYY-MM-DD
}

export interface HomeworkTask {
  id: string;
  title: string;
  subject: string;
  dueDate: string;
  done: boolean;
}

export interface StudyReminder {
  id: string;
  title: string;
  time: string;
  enabled: boolean;
}
