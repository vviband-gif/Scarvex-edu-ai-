import type { NavSection } from '../types/study';

export type FeatureHubCategory =
  | 'AI Tools'
  | 'Labs'
  | 'Productivity'
  | 'Academic'
  | 'Connect & System';

export interface FeatureModuleMeta {
  id: NavSection;
  label: string;
  category: FeatureHubCategory;
  description: string;
  isNew?: boolean;
  releasedAt?: string;
  status?: 'Live' | 'Interactive' | 'Companion Ext';
  distracting?: boolean;
}

export const FEATURE_HUB_MODULES: FeatureModuleMeta[] = [
  // Recently Added Next-Gen Core Modules
  {
    id: 'vr_lab',
    label: 'AI VR Experience Lab',
    category: 'Labs',
    description: '10 interactive 3D/VR classrooms & labs with WebXR headset support and optional hand gestures.',
    isNew: true,
    releasedAt: '2026-12',
    status: 'Interactive',
  },
  {
    id: 'podcast_studio',
    label: 'AI Podcast Generator',
    category: 'AI Tools',
    description: 'Convert PDFs, chapters, and notes into multi-speaker study podcasts with synchronized transcripts.',
    isNew: true,
    releasedAt: '2026-12',
    status: 'Live',
  },
  {
    id: 'story_video_studio',
    label: 'AI Story & Video Studio',
    category: 'AI Tools',
    description: 'Build factually grounded animated educational storyboards and export WebM videos.',
    isNew: true,
    releasedAt: '2026-12',
    status: 'Live',
  },
  {
    id: 'progress_hub',
    label: 'Unified Progress Engine',
    category: 'Academic',
    description: 'Real verified progress reports across quizzes, labs, PDFs, and study sessions with export.',
    isNew: true,
    releasedAt: '2026-12',
    status: 'Live',
  },
  {
    id: 'study_locker',
    label: 'Study Mode & Website Locker',
    category: 'Productivity',
    description: 'Distraction-free in-app Study Mode plus Manifest V3 Chrome/Edge/Brave website locker builder.',
    isNew: true,
    releasedAt: '2026-12',
    status: 'Companion Ext',
  },
  {
    id: 'nap_alarm',
    label: 'Nap Time, Alarms & Scheduler',
    category: 'Productivity',
    description: 'Power nap presets, gradual wake-up chimes, multi-day study alarms, and .ics calendar export.',
    isNew: true,
    releasedAt: '2026-12',
    status: 'Live',
  },

  // Existing Core Ecosystem Modules
  {
    id: 'lab3d',
    label: '3D Experimental Lab',
    category: 'Labs',
    description: 'Interactive 3D simulations, AI Text/PDF/Image-to-3D model builder, and GLB/GLTF/OBJ export.',
    status: 'Interactive',
  },
  {
    id: 'assistant',
    label: 'AI Tutor',
    category: 'AI Tools',
    description: 'Personal AI tutor for step-by-step explanations, doubt solving, and guided reasoning.',
    status: 'Live',
  },
  {
    id: 'pdf',
    label: 'PDF Workspace & OCR',
    category: 'Academic',
    description: 'Upload textbooks & scanned PDFs for Vision OCR, page-cited summaries, formulas, and study packs.',
    status: 'Live',
  },
  {
    id: 'paper_correction',
    label: 'AI Paper Correction',
    category: 'Academic',
    description: 'Automated answer-sheet grading with confidence flags and Teacher Manual Review override.',
    status: 'Live',
  },
  {
    id: 'notebooks',
    label: 'AI Notebooks',
    category: 'AI Tools',
    description: 'Source-grounded multi-document notebooks with audio overviews and structured research.',
    status: 'Live',
  },
  {
    id: 'quizzes',
    label: 'Quiz Center',
    category: 'Academic',
    description: 'Adaptive quizzes with instant feedback, score analytics, and keyboard navigation.',
    status: 'Live',
  },
  {
    id: 'flashcards',
    label: 'Flashcards',
    category: 'Academic',
    description: 'Spaced-repetition active recall decks with keyboard flip and mastery tracking.',
    status: 'Live',
  },
  {
    id: 'notes',
    label: 'Notes Studio',
    category: 'Academic',
    description: 'Structured markdown study notes with cloud sync and styled A4 PDF export.',
    status: 'Live',
  },
  {
    id: 'planner',
    label: 'Study Planner',
    category: 'Productivity',
    description: 'Exam countdowns, daily homework checklists, and timetable planning.',
    status: 'Live',
  },
  {
    id: 'focus',
    label: 'Focus Timer',
    category: 'Productivity',
    description: 'Pomodoro deep-work timer logging verified focus minutes.',
    status: 'Live',
  },
  {
    id: 'music_studio',
    label: 'AI Music Studio',
    category: 'AI Tools',
    description: 'Turn revision topics into memorable educational lyrics and study songs.',
    status: 'Live',
  },
  {
    id: 'v22_creative',
    label: 'Video Learning Studio',
    category: 'AI Tools',
    description: 'Structured video lesson breakdowns and study summaries.',
    status: 'Live',
  },
  {
    id: 'connect',
    label: 'Student Community',
    category: 'Connect & System',
    description: 'Live classrooms, study groups, and collaborative channels.',
    status: 'Live',
    distracting: true,
  },
  {
    id: 'games',
    label: 'Brain Games',
    category: 'Connect & System',
    description: 'Cognitive warm-up puzzles and rapid recall mini-games.',
    status: 'Interactive',
    distracting: true,
  },
  {
    id: 'achievements',
    label: 'Achievements & Certificates',
    category: 'Academic',
    description: 'Verified badges, study streaks, and QR-verifiable certificates.',
    status: 'Live',
  },
  {
    id: 'leaderboard',
    label: 'Leaderboard',
    category: 'Connect & System',
    description: 'Opt-in global XP and study streak rankings.',
    status: 'Live',
  },
  {
    id: 'settings',
    label: 'Profile & Settings',
    category: 'Connect & System',
    description: 'Personalize avatar, bio, subjects, privacy, high-contrast mode, help center, and problem reports.',
    status: 'Live',
  },
];

export const FEATURE_HUB_CATEGORIES: Array<'All' | FeatureHubCategory> = [
  'All',
  'AI Tools',
  'Labs',
  'Productivity',
  'Academic',
  'Connect & System',
];
