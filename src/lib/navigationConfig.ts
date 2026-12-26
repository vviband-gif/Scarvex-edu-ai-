import type { ComponentType } from 'react';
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
  Briefcase,
  Calendar,
  CalendarClock,
  ClipboardCheck,
  Cloud,
  Code2,
  Compass,
  Cpu,
  Eye,
  FileCheck2,
  FileText,
  Film,
  FlaskConical,
  FolderKanban,
  Gamepad2,
  Globe,
  GraduationCap,
  Headphones,
  HelpCircle,
  History,
  Home,
  Languages,
  Layers,
  LayoutGrid,
  Library,
  Lock,
  Megaphone,
  MessageSquare,
  Music,
  NotebookPen,
  PenTool,
  Scale,
  School,
  Server,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Trophy,
  User,
  Users,
  Video,
  WifiOff,
  Wind,
  Settings,
} from 'lucide-react';
import type { NavSection } from '../types/study';

export type NavCategoryId =
  | 'dashboard'
  | 'study_hub'
  | 'ai_learning'
  | 'labs_3d'
  | 'notes_docs'
  | 'exams'
  | 'flashcards_rev'
  | 'ai_media'
  | 'classroom'
  | 'planner'
  | 'gamification'
  | 'library'
  | 'ai_assistant'
  | 'communication_hub'
  | 'profile';

export type NavIconComponent = ComponentType<{ className?: string; strokeWidth?: number }>;

export interface NavSubItem {
  id: NavSection;
  label: string;
  shortLabel?: string;
  icon: NavIconComponent;
  categoryId: NavCategoryId;
  /** Keywords & integrated sub-features (used for instant search without creating duplicate routes). */
  keywords: string[];
  adminOnly?: boolean;
}

export interface NavCategory {
  id: NavCategoryId;
  label: string;
  shortLabel: string;
  icon: NavIconComponent;
  items: NavSubItem[];
}

export const NAV_CATEGORIES: NavCategory[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    shortLabel: 'Home',
    icon: Home,
    items: [
      {
        id: 'dashboard',
        label: 'Home & Overview',
        shortLabel: 'Home',
        icon: Home,
        categoryId: 'dashboard',
        keywords: ['home', 'overview', 'recent activity', 'continue learning', 'daily progress', 'notifications', 'start'],
      },
      {
        id: 'progress_hub',
        label: 'Daily Progress & Reports',
        shortLabel: 'Reports',
        icon: BarChart3,
        categoryId: 'dashboard',
        keywords: ['daily progress', 'unified progress', 'reports', 'analytics', 'export', 'verified stats'],
      },
      {
        id: 'progress',
        label: '84-Day Activity Heatmap',
        shortLabel: 'Heatmap',
        icon: TrendingUp,
        categoryId: 'dashboard',
        keywords: ['recent activity', 'heatmap', 'streak history', 'xp chart', 'daily progress'],
      },
    ],
  },
  {
    id: 'study_hub',
    label: 'Study Hub',
    shortLabel: 'Study',
    icon: BookOpen,
    items: [
      {
        id: 'study',
        label: 'Study Workspace',
        shortLabel: 'Workspace',
        icon: BookOpen,
        categoryId: 'study_hub',
        keywords: ['study workspace', 'subject library', 'learning materials', 'study hub'],
      },
      {
        id: 'study_tools_v21',
        label: 'Study Lab',
        shortLabel: 'Study Lab',
        icon: FlaskConical,
        categoryId: 'study_hub',
        keywords: ['learning materials', 'study mode', 'study tools', 'revision aids'],
      },
      {
        id: 'focus',
        label: 'Focus Mode & Timer',
        shortLabel: 'Focus',
        icon: ShieldCheck,
        categoryId: 'study_hub',
        keywords: ['focus mode', 'study timer', 'pomodoro', 'deep work', 'app lock', 'daily study goals'],
      },
      {
        id: 'study_locker',
        label: 'Study Mode & Website Locker',
        shortLabel: 'Locker',
        icon: Lock,
        categoryId: 'study_hub',
        keywords: ['website locker', 'study mode', 'distraction blocker', 'chrome extension', 'daily study goals'],
      },
      {
        id: 'galaxy',
        label: 'Knowledge Galaxy',
        shortLabel: 'Galaxy',
        icon: Compass,
        categoryId: 'study_hub',
        keywords: ['subject library', 'topic map', 'subjects', 'visual explorer'],
      },
      {
        id: 'v40_edu',
        label: 'Curriculum Engine',
        shortLabel: 'Curriculum',
        icon: GraduationCap,
        categoryId: 'study_hub',
        keywords: ['subject library', 'syllabus', 'daily study goals', 'curriculum'],
      },
      {
        id: 'language',
        label: 'Language Coach',
        shortLabel: 'Language',
        icon: Languages,
        categoryId: 'study_hub',
        keywords: ['language', 'grammar', 'vocabulary', 'speaking', 'translation'],
      },
    ],
  },
  {
    id: 'ai_learning',
    label: 'AI Learning',
    shortLabel: 'AI Learn',
    icon: Brain,
    items: [
      {
        id: 'ai_brain',
        label: 'AI Brain & Agents',
        shortLabel: 'AI Brain',
        icon: Brain,
        categoryId: 'ai_learning',
        keywords: ['ai learning', 'ai explanation', 'ai doubt solver', 'multi-agent', 'reasoning'],
      },
      {
        id: 'homework',
        label: 'AI Homework Assistant',
        shortLabel: 'Homework',
        icon: HelpCircle,
        categoryId: 'ai_learning',
        keywords: ['ai homework assistant', 'ai doubt solver', 'step-by-step', 'homework helper'],
      },
      {
        id: 'study_twin',
        label: 'Personalized Study Twin',
        shortLabel: 'Twin',
        icon: Sparkles,
        categoryId: 'ai_learning',
        keywords: ['personalized learning', 'ai learning recommendations', 'adaptive', 'twin'],
      },
      {
        id: 'v50_brain',
        label: 'SCARVEX Brain',
        shortLabel: 'Brain',
        icon: Cpu,
        categoryId: 'ai_learning',
        keywords: ['ai explanation', 'ai learning recommendations', 'reasoning engine'],
      },
      {
        id: 'v40_ai',
        label: 'AI Command Center',
        shortLabel: 'Command',
        icon: Brain,
        categoryId: 'ai_learning',
        keywords: ['ai question generator', 'ai explanation', 'workflows', 'command'],
      },
      {
        id: 'v30_ai',
        label: 'AI Agents & Debate',
        shortLabel: 'Debate',
        icon: Users,
        categoryId: 'ai_learning',
        keywords: ['ai explanation', 'debate', 'critical thinking', 'agents'],
      },
      {
        id: 'v30_student',
        label: 'Student Mentor Suite',
        shortLabel: 'Mentor',
        icon: GraduationCap,
        categoryId: 'ai_learning',
        keywords: ['personalized learning', 'ai learning recommendations', 'mentor', 'guidance'],
      },
      {
        id: 'v22_ai',
        label: 'AI Studio',
        shortLabel: 'AI Studio',
        icon: Sparkles,
        categoryId: 'ai_learning',
        keywords: ['ai question generator', 'ai chat', 'ai tutor', 'prompt studio'],
      },
    ],
  },
  {
    id: 'labs_3d',
    label: '3D Labs',
    shortLabel: '3D Labs',
    icon: Atom,
    items: [
      {
        id: 'lab3d',
        label: '3D Science Lab',
        shortLabel: '3D Lab',
        icon: Atom,
        categoryId: 'labs_3d',
        keywords: [
          '3d science lab',
          'physics lab',
          'chemistry lab',
          'biology lab',
          'mathematics visualizer',
          '3d model creator',
          'ai 3d experiments',
          'interactive 3d animations',
          'simulation center',
          'ai lab assistant',
          'cc0 asset library',
          'cc0 3d models',
          'poly haven',
          'ambientcg',
          'kenney assets',
          'human anatomy',
          'architecture',
          'geography',
          'educational objects',
          'glb',
          'gltf',
          'obj',
          'microsoft trellis',
          'trellis 3d',
          'text-to-3d',
          'image-to-3d',
          'gpu backend',
        ],
      },
      {
        id: 'ar_lab',
        label: 'AR Lab & Hand Gestures',
        shortLabel: 'AR Lab',
        icon: Compass,
        categoryId: 'labs_3d',
        keywords: ['ar lab', 'hand gesture controls', 'augmented reality', 'interactive 3d animations'],
      },
      {
        id: 'vr_lab',
        label: 'Virtual Reality Lab',
        shortLabel: 'VR Lab',
        icon: Eye,
        categoryId: 'labs_3d',
        keywords: ['virtual reality lab', 'vr lab', 'webxr', 'hand gesture controls', 'immersive'],
      },
      {
        id: 'v30_labs',
        label: 'Simulation Center',
        shortLabel: 'Sims',
        icon: FlaskConical,
        categoryId: 'labs_3d',
        keywords: ['simulation center', 'physics lab', 'chemistry lab', 'biology lab', 'virtual labs'],
      },
      {
        id: 'v50_engineering',
        label: 'Engineering Lab',
        shortLabel: 'Engineer',
        icon: Cpu,
        categoryId: 'labs_3d',
        keywords: ['engineering lab', 'cad', 'mechanics', 'structures'],
      },
      {
        id: 'v40_robotics',
        label: 'Robotics & Circuits Lab',
        shortLabel: 'Robotics',
        icon: Bot,
        categoryId: 'labs_3d',
        keywords: ['robotics lab', 'electronics', 'arduino', 'circuits', 'esp32'],
      },
      {
        id: 'coding',
        label: 'Coding Playground',
        shortLabel: 'Coding',
        icon: Code2,
        categoryId: 'labs_3d',
        keywords: ['coding', 'programming', 'debug', 'algorithms', 'code assistant'],
      },
    ],
  },
  {
    id: 'notes_docs',
    label: 'Notes & Documents',
    shortLabel: 'Notes',
    icon: FileText,
    items: [
      {
        id: 'pdf',
        label: 'PDF Reader & Analyzer',
        shortLabel: 'PDF Lab',
        icon: FileText,
        categoryId: 'notes_docs',
        keywords: ['pdf reader', 'pdf analyzer', 'ocr', 'text summarizer', 'chapter analysis', 'important questions'],
      },
      {
        id: 'notes',
        label: 'Smart Notes',
        shortLabel: 'Notes',
        icon: NotebookPen,
        categoryId: 'notes_docs',
        keywords: ['smart notes', 'ai notes generator', 'revision notes', 'markdown', 'a4 pdf export'],
      },
      {
        id: 'notebooks',
        label: 'AI Notebooks',
        shortLabel: 'Notebooks',
        icon: BookMarked,
        categoryId: 'notes_docs',
        keywords: ['document library', 'ai notes generator', 'chapter analysis', 'text summarizer', 'sources'],
      },
      {
        id: 'whiteboard',
        label: 'Whiteboard Studio',
        shortLabel: 'Board',
        icon: PenTool,
        categoryId: 'notes_docs',
        keywords: ['whiteboard', 'diagrams', 'sketch', 'visual notes'],
      },
    ],
  },
  {
    id: 'exams',
    label: 'Exams & Assessments',
    shortLabel: 'Exams',
    icon: ClipboardCheck,
    items: [
      {
        id: 'quizzes',
        label: 'AI Quiz Generator & Tests',
        shortLabel: 'Quizzes',
        icon: ClipboardCheck,
        categoryId: 'exams',
        keywords: [
          'practice tests',
          'mock exams',
          'ai quiz generator',
          'subject-wise tests',
          'question papers',
          'performance analysis',
          'exam preparation',
        ],
      },
      {
        id: 'paper_correction',
        label: 'Paper Correction & Evaluation',
        shortLabel: 'Grading',
        icon: FileCheck2,
        categoryId: 'exams',
        keywords: [
          'answer evaluation',
          'paper correction',
          'question papers',
          'performance analysis',
          'exam preparation',
          'grading',
        ],
      },
    ],
  },
  {
    id: 'flashcards_rev',
    label: 'Flashcards & Revision',
    shortLabel: 'Cards',
    icon: Layers,
    items: [
      {
        id: 'flashcards',
        label: 'Flashcards & Spaced Repetition',
        shortLabel: 'Flashcards',
        icon: Layers,
        categoryId: 'flashcards_rev',
        keywords: [
          'ai flashcards',
          'create flashcards',
          'revision sessions',
          'spaced repetition',
          'quick revision',
          'saved questions',
          'sm-2',
        ],
      },
    ],
  },
  {
    id: 'ai_media',
    label: 'AI Media Studio',
    shortLabel: 'Media',
    icon: Film,
    items: [
      {
        id: 'story_video_studio',
        label: 'AI Story & Video Studio',
        shortLabel: 'Video',
        icon: Film,
        categoryId: 'ai_media',
        keywords: [
          'ai educational video generator',
          'pdf to video',
          'topic to video',
          'ai story creator',
          'animation creator',
          'video library',
        ],
      },
      {
        id: 'podcast_studio',
        label: 'AI Podcast Generator',
        shortLabel: 'Podcast',
        icon: Headphones,
        categoryId: 'ai_media',
        keywords: ['ai podcast generator', 'audio overview', 'transcript', 'pdf to podcast'],
      },
      {
        id: 'music_studio',
        label: 'AI Music Studio',
        shortLabel: 'Music',
        icon: Music,
        categoryId: 'ai_media',
        keywords: ['study songs', 'music', 'lyrics', 'audio revision'],
      },
      {
        id: 'v50_creative',
        label: 'Creative Suite',
        shortLabel: 'Creative',
        icon: Sparkles,
        categoryId: 'ai_media',
        keywords: ['educational presentations', 'animation creator', 'creative suite'],
      },
      {
        id: 'v40_creative',
        label: 'Media Studio',
        shortLabel: 'Media',
        icon: LayoutGrid,
        categoryId: 'ai_media',
        keywords: ['educational presentations', 'video library', 'media tools'],
      },
      {
        id: 'v30_creative',
        label: 'Production Studio',
        shortLabel: 'Studio',
        icon: Film,
        categoryId: 'ai_media',
        keywords: ['animation creator', 'educational presentations', 'production'],
      },
      {
        id: 'v22_creative',
        label: 'Video Learning Studio',
        shortLabel: 'Video Lab',
        icon: Video,
        categoryId: 'ai_media',
        keywords: ['video library', 'educational video', 'topic breakdown'],
      },
    ],
  },
  {
    id: 'classroom',
    label: 'Classroom',
    shortLabel: 'Class',
    icon: School,
    items: [
      {
        id: 'connect',
        label: 'Live Classes & Chat',
        shortLabel: 'Live Class',
        icon: Video,
        categoryId: 'classroom',
        keywords: ['live classes', 'classroom chat', 'virtual classroom', 'shared learning', 'webrtc', 'meetings'],
      },
      {
        id: 'classroom',
        label: 'Classroom Portal',
        shortLabel: 'Classroom',
        icon: School,
        categoryId: 'classroom',
        keywords: ['virtual classroom', 'class materials', 'classroom activities', 'teacher portal'],
      },
      {
        id: 'v50_connect',
        label: 'Study Connect',
        shortLabel: 'Connect',
        icon: Users,
        categoryId: 'classroom',
        keywords: ['shared learning', 'study groups', 'community', 'forums'],
      },
      {
        id: 'v30_classroom',
        label: 'Collaborative Classroom',
        shortLabel: 'Collab',
        icon: Users,
        categoryId: 'classroom',
        keywords: ['classroom activities', 'shared learning', 'collaborative'],
      },
      {
        id: 'v22_classroom',
        label: 'Classroom Pro',
        shortLabel: 'Class Pro',
        icon: School,
        categoryId: 'classroom',
        keywords: ['class materials', 'virtual classroom', 'assignments'],
      },
      {
        id: 'projects',
        label: 'Projects Studio',
        shortLabel: 'Projects',
        icon: FolderKanban,
        categoryId: 'classroom',
        keywords: ['classroom activities', 'group projects', 'project workspace'],
      },
    ],
  },
  {
    id: 'planner',
    label: 'Planner & Productivity',
    shortLabel: 'Planner',
    icon: Calendar,
    items: [
      {
        id: 'planner',
        label: 'Study Planner & Schedule',
        shortLabel: 'Planner',
        icon: Calendar,
        categoryId: 'planner',
        keywords: ['study planner', 'daily schedule', 'weekly planner', 'tasks', 'reminders', 'progress tracker', 'exam countdown'],
      },
      {
        id: 'nap_alarm',
        label: 'Nap Timer & Alarms',
        shortLabel: 'Alarms',
        icon: AlarmClock,
        categoryId: 'planner',
        keywords: ['nap timer', 'alarm', 'reminders', 'daily schedule', 'ics export'],
      },
      {
        id: 'mood_reset',
        label: 'Mood Reset',
        shortLabel: 'Reset',
        icon: Wind,
        categoryId: 'planner',
        keywords: ['mood reset', 'breathing', 'stress relief', 'calm break'],
      },
      {
        id: 'productivity_v21',
        label: 'Productivity Suite',
        shortLabel: 'Suite',
        icon: CalendarClock,
        categoryId: 'planner',
        keywords: ['weekly planner', 'tasks', 'progress tracker', 'productivity'],
      },
      {
        id: 'games',
        label: 'Brain Games',
        shortLabel: 'Games',
        icon: Gamepad2,
        categoryId: 'planner',
        keywords: ['brain games', 'focus warm-up', 'memory puzzles', 'breaks'],
      },
    ],
  },
  {
    id: 'gamification',
    label: 'Gamification',
    shortLabel: 'Awards',
    icon: Trophy,
    items: [
      {
        id: 'achievements',
        label: 'Achievements & Badges',
        shortLabel: 'Badges',
        icon: Award,
        categoryId: 'gamification',
        keywords: ['achievements', 'badges', 'learning challenges', 'quiz milestones', 'streaks', 'gamification'],
      },
      {
        id: 'leaderboard',
        label: 'Leaderboard',
        shortLabel: 'Ranks',
        icon: Trophy,
        categoryId: 'gamification',
        keywords: ['leaderboard', 'rankings', 'xp', 'weekly top', 'learning challenges'],
      },
      {
        id: 'certificates',
        label: 'Certificates & History',
        shortLabel: 'Certs',
        icon: BadgeCheck,
        categoryId: 'gamification',
        keywords: ['certificates', 'certificate history', 'verify', 'qr code', 'master certificate'],
      },
      {
        id: 'career',
        label: 'Career & Skill Passport',
        shortLabel: 'Career',
        icon: Briefcase,
        categoryId: 'gamification',
        keywords: ['career', 'skill passport', 'portfolio', 'milestones'],
      },
      {
        id: 'v50_products',
        label: 'Career & Ecosystem',
        shortLabel: 'Pathways',
        icon: Globe,
        categoryId: 'gamification',
        keywords: ['learning challenges', 'pathways', 'ecosystem', 'credentials'],
      },
    ],
  },
  {
    id: 'library',
    label: 'Library',
    shortLabel: 'Library',
    icon: Library,
    items: [
      {
        id: 'v50_knowledge',
        label: 'Knowledge Hub',
        shortLabel: 'Knowledge',
        icon: Library,
        categoryId: 'library',
        keywords: ['my library', 'saved materials', 'bookmarks', 'recent files'],
      },
      {
        id: 'offline_hub',
        label: 'Offline Library & Downloads',
        shortLabel: 'Offline',
        icon: WifiOff,
        categoryId: 'library',
        keywords: ['downloaded files', 'recent files', 'uploaded documents', 'cached pdfs', 'offline hub'],
      },
      {
        id: 'marketplace',
        label: 'Study Marketplace',
        shortLabel: 'Store',
        icon: ShoppingBag,
        categoryId: 'library',
        keywords: ['saved materials', 'templates', 'study packs', 'bookmarks'],
      },
    ],
  },
  {
    id: 'ai_assistant',
    label: 'AI Assistant',
    shortLabel: 'Assistant',
    icon: Bot,
    items: [
      {
        id: 'assistant',
        label: 'SCARVEX AI & Voice Tutor',
        shortLabel: 'AI Tutor',
        icon: Bot,
        categoryId: 'ai_assistant',
        keywords: [
          'scarvex assistant',
          'voice assistant',
          'ai conversation',
          'smart suggestions',
          'learning assistant',
          'ai tutor',
          'ai chat',
          'pdf tutor',
        ],
      },
    ],
  },
  {
    id: 'communication_hub',
    label: 'SCARVEX Communication Hub',
    shortLabel: 'Comm Hub',
    icon: MessageSquare,
    items: [
      {
        id: 'comm_whatsapp_connect',
        label: 'WhatsApp Connect',
        shortLabel: 'WhatsApp',
        icon: MessageSquare,
        categoryId: 'communication_hub',
        keywords: ['whatsapp connect', 'openwa', 'meta cloud', 'qr pairing', 'sessions', 'scarvex whatsapp'],
        adminOnly: true,
      },
      {
        id: 'comm_student_notifications',
        label: 'Student Notifications',
        shortLabel: 'Students',
        icon: Bell,
        categoryId: 'communication_hub',
        keywords: ['student notifications', 'homework', 'exam reminder', 'timetable', 'study alerts'],
      },
      {
        id: 'comm_parent_communication',
        label: 'Parent Communication',
        shortLabel: 'Parents',
        icon: Users,
        categoryId: 'communication_hub',
        keywords: ['parent communication', 'guardian updates', 'progress notices', 'attendance'],
      },
      {
        id: 'comm_teacher_communication',
        label: 'Teacher Communication',
        shortLabel: 'Teachers',
        icon: GraduationCap,
        categoryId: 'communication_hub',
        keywords: ['teacher communication', 'faculty notices', 'staff updates', 'schedule coordination'],
      },
      {
        id: 'comm_class_announcements',
        label: 'Class Announcements',
        shortLabel: 'Announce',
        icon: Megaphone,
        categoryId: 'communication_hub',
        keywords: ['class announcements', 'educational resources', 'broadcast', 'circulars'],
      },
      {
        id: 'comm_ai_assistant',
        label: 'AI Message Assistant',
        shortLabel: 'AI Draft',
        icon: Bot,
        categoryId: 'communication_hub',
        keywords: ['ai message assistant', 'drafting', 'faq', 'summarize', 'translate', 'multilingual'],
      },
      {
        id: 'comm_templates',
        label: 'Message Templates',
        shortLabel: 'Templates',
        icon: FileText,
        categoryId: 'communication_hub',
        keywords: ['message templates', 'homework template', 'exam template', 'consent templates'],
      },
      {
        id: 'comm_history',
        label: 'Communication History',
        shortLabel: 'History',
        icon: History,
        categoryId: 'communication_hub',
        keywords: ['communication history', 'delivery logs', 'audit logs', 'usage statistics', 'read receipts'],
      },
      {
        id: 'comm_settings',
        label: 'Connection Settings',
        shortLabel: 'Settings',
        icon: Settings,
        categoryId: 'communication_hub',
        keywords: ['connection settings', 'meta cloud api', 'openwa experimental', 'webhooks', 'api keys', 'security'],
        adminOnly: true,
      },
    ],
  },
  {
    id: 'profile',
    label: 'Profile & Account',
    shortLabel: 'Account',
    icon: User,
    items: [
      {
        id: 'settings',
        label: 'Profile & Account Settings',
        shortLabel: 'Settings',
        icon: Settings,
        categoryId: 'profile',
        keywords: [
          'my profile',
          'edit profile',
          'profile picture',
          'account settings',
          'privacy settings',
          'security',
          'help & support',
        ],
      },
      {
        id: 'legal',
        label: 'Privacy, Legal & Parent Consent',
        shortLabel: 'Privacy',
        icon: Scale,
        categoryId: 'profile',
        keywords: [
          'parent consent settings',
          'privacy settings',
          'guardian portal',
          'dpdp',
          'terms',
          'refund policy',
          'grievance',
          'help & support',
        ],
      },
      {
        id: 'v40_ecosystem',
        label: 'Platform Ecosystem',
        shortLabel: 'Platform',
        icon: Compass,
        categoryId: 'profile',
        keywords: ['platform ecosystem', 'integrations', 'account'],
      },
      {
        id: 'v50_cloud',
        label: 'Cloud Sync',
        shortLabel: 'Cloud',
        icon: Cloud,
        categoryId: 'profile',
        keywords: ['cloud sync', 'backup', 'security', 'firebase'],
      },
      {
        id: 'v30_system',
        label: 'System Management',
        shortLabel: 'System',
        icon: Server,
        categoryId: 'profile',
        keywords: ['system management', 'security', 'diagnostics'],
      },
      {
        id: 'v22_infra',
        label: 'System & Ops',
        shortLabel: 'Ops',
        icon: ShieldCheck,
        categoryId: 'profile',
        keywords: ['security', 'operations', 'infrastructure'],
      },
      {
        id: 'admin',
        label: 'Admin Control Center',
        shortLabel: 'Admin',
        icon: ShieldAlert,
        categoryId: 'profile',
        keywords: ['admin', 'compliance', 'moderation', 'audit'],
        adminOnly: true,
      },
      {
        id: 'messaging_gateway',
        label: 'Messaging Gateway (OpenWA)',
        shortLabel: 'Messaging',
        icon: MessageSquare,
        categoryId: 'profile',
        keywords: ['openwa', 'whatsapp', 'messaging', 'webhooks', 'qr', 'templates', 'gateway', 'notifications'],
        adminOnly: true,
      },
    ],
  },
];

/** Flat canonical list of every unique navigable item (one entry per route). */
export const ALL_NAV_ITEMS: NavSubItem[] = NAV_CATEGORIES.flatMap((category) => category.items);

/** Alias resolution for legacy route IDs that map onto an existing canonical view. */
export function normalizeNavSection(section: NavSection): NavSection {
  return section === 'gamification' ? 'achievements' : section;
}

export function findNavItem(section: NavSection): NavSubItem {
  const normalized = normalizeNavSection(section);
  return ALL_NAV_ITEMS.find((item) => item.id === normalized) ?? ALL_NAV_ITEMS[0];
}

export function findNavCategory(categoryId: NavCategoryId): NavCategory {
  return NAV_CATEGORIES.find((cat) => cat.id === categoryId) ?? NAV_CATEGORIES[0];
}

export function findCategoryForSection(section: NavSection): NavCategory {
  const item = findNavItem(section);
  return findNavCategory(item.categoryId);
}

export function matchesNavQuery(item: NavSubItem, category: NavCategory, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (item.label.toLowerCase().includes(q)) return true;
  if (category.label.toLowerCase().includes(q)) return true;
  if (item.id.toLowerCase().includes(q)) return true;
  return item.keywords.some((kw) => kw.toLowerCase().includes(q));
}

export const EXPANDED_CATEGORIES_STORAGE_KEY = 'scarvex_nav_expanded_cats_v1';

export function loadExpandedCategories(activeSection: NavSection): NavCategoryId[] {
  const activeCategoryId = findCategoryForSection(activeSection).id;
  if (typeof window === 'undefined') return [activeCategoryId];
  try {
    const raw = localStorage.getItem(EXPANDED_CATEGORIES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const validIds = new Set<NavCategoryId>(NAV_CATEGORIES.map((c) => c.id));
        const filtered = parsed.filter((id): id is NavCategoryId => validIds.has(id));
        return filtered.includes(activeCategoryId)
          ? filtered
          : [...filtered, activeCategoryId];
      }
    }
  } catch {
    // ignore storage errors
  }
  // Default: expand ONLY the active item's category
  return [activeCategoryId];
}

export function saveExpandedCategories(expanded: NavCategoryId[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(EXPANDED_CATEGORIES_STORAGE_KEY, JSON.stringify(expanded));
  } catch {
    // ignore storage errors
  }
}

export function filterVisibleCategories(isVerifiedAdmin: boolean): NavCategory[] {
  return NAV_CATEGORIES.map((category) => ({
    ...category,
    items: category.items.filter((item) => !item.adminOnly || isVerifiedAdmin),
  })).filter((category) => category.items.length > 0);
}
