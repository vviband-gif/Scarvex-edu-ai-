export type AiProviderPreference =
  | 'auto'
  | 'gemini_primary'
  | 'gemini_fast'
  | 'openai'
  | 'openrouter';

export interface MultiAiProviderInfo {
  id: Exclude<AiProviderPreference, 'auto'>;
  name: string;
  model: string;
  role: string;
  configured: boolean;
  supportsVision: boolean;
}

export interface AiResponseMeta {
  providerId: string;
  providerLabel: string;
  model: string;
  latencyMs: number;
}

export interface BrainContextPermissions {
  includeNotes: boolean;
  includePdfs: boolean;
  includeQuizzes: boolean;
  includeFlashcards: boolean;
  includePlanner: boolean;
  includeHomework: boolean;
  includeAnalytics: boolean;
}

export const DEFAULT_BRAIN_PERMISSIONS: BrainContextPermissions = {
  includeNotes: true,
  includePdfs: true,
  includeQuizzes: true,
  includeFlashcards: true,
  includePlanner: true,
  includeHomework: true,
  includeAnalytics: true,
};

export interface SharedStudentContext {
  role: 'student' | 'teacher';
  displayName: string;
  preferredLanguage: string;
  analytics?: {
    xp: number;
    streakDays: number;
    bestQuizScore: number;
    quizzesCompleted: number;
    completedHoursToday: number;
    targetHours: number;
  };
  notesSummary?: Array<{ title: string; subject: string; excerpt: string }>;
  pdfsSummary?: Array<{ title: string; pageCount: number; excerpt: string }>;
  quizPerformance?: {
    recentQuizzes: Array<{ title: string; scorePct: number; difficulty: string }>;
    weakTopics: string[];
  };
  flashcardsSummary?: {
    totalDecks: number;
    totalDue: number;
    deckSubjects: string[];
  };
  upcomingEvents?: Array<{ title: string; subject: string; date: string; startTime: string; completed: boolean }>;
  homeworkSummary?: Array<{ title: string; status: string }>;
}

export interface BrainExecutableAction {
  id: string;
  type:
    | 'create_note'
    | 'schedule_revision'
    | 'create_flashcards'
    | 'create_song'
    | 'ask_tutor'
    | 'open_quiz'
    | 'open_3d_lab';
  label: string;
  description: string;
  subject: string;
  topic: string;
  noteContent?: string;
  durationMin?: number;
  flashcards?: Array<{ front: string; back: string; hint: string }>;
}

export interface BrainOrchestrationResult {
  headline: string;
  executiveSummary: string;
  detectedWeakTopics: string[];
  agentContributions: Array<{
    agent: string;
    insight: string;
    priority: 'high' | 'medium' | 'low';
  }>;
  recommendedActions: BrainExecutableAction[];
  meta?: AiResponseMeta;
}

export interface SpecializedAgentMeta {
  id: string;
  name: string;
  domain: string;
  tagline: string;
  bestFor: string;
  samplePrompt: string;
  audience: 'both' | 'student' | 'teacher';
}

export interface AgentRunResponse {
  agentId: string;
  agentName: string;
  domain: string;
  title: string;
  answerMarkdown: string;
  keyTakeaways: string[];
  followUpDrill: string;
  suggestedFlashcards: Array<{ front: string; back: string; hint: string }>;
  meta?: AiResponseMeta;
}

export interface KnowledgeGraphNode {
  id: string;
  label: string;
  subject: string;
  mastery: 'mastered' | 'developing' | 'needs_focus';
  summary: string;
  prerequisites: string[];
}

export interface KnowledgeGraphEdge {
  from: string;
  to: string;
  relation: string;
}

export interface KnowledgeGraphResponse {
  graphTitle: string;
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
  crossSubjectBridges: Array<{ fromSubject: string; toSubject: string; connection: string }>;
  meta?: AiResponseMeta;
}

export interface AdaptiveProfileResponse {
  recommendedTier: 'Foundational' | 'Standard' | 'Mastery' | 'Olympiad';
  explanationStyle: string;
  readinessScore: number;
  subjectMastery: Array<{
    subject: string;
    masteryPct: number;
    recommendedDifficulty: string;
    nextMilestone: string;
  }>;
  adaptiveDrills: Array<{
    id: string;
    subject: string;
    difficulty: string;
    question: string;
    hint: string;
    answer: string;
  }>;
  meta?: AiResponseMeta;
}

export interface MindMapNodeItem {
  id: string;
  label: string;
  note: string;
  children: MindMapNodeItem[];
}

export interface DiagramSpecResponse {
  title: string;
  diagramType: string;
  caption: string;
  nodes: Array<{
    id: string;
    label: string;
    sublabel?: string;
    x: number;
    y: number;
    shape: 'rect' | 'rounded' | 'circle' | 'diamond';
    emphasis: 'primary' | 'secondary' | 'muted';
  }>;
  edges: Array<{
    from: string;
    to: string;
    label?: string;
    dashed?: boolean;
  }>;
  walkthroughSteps: string[];
  meta?: AiResponseMeta;
}

export interface V21AgentRunRecord {
  id: string;
  ownerId: string;
  kind:
    | 'brain_orchestration'
    | 'agent_run'
    | 'knowledge_graph'
    | 'adaptive_profile'
    | 'mind_map'
    | 'learning_report'
    | 'study_artifact';
  agentId: string;
  title: string;
  subject: string;
  summary: string;
  payloadJson: string;
  providerUsed: string;
  createdAtMs: number;
}

export interface V21SharedNoteRecord {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  subject: string;
  roomTag: string;
  content: string;
  visibility: 'class' | 'private';
  collaboratorIds: string[];
  lastEditedByName: string;
  updatedAtMs: number;
}

export interface GroupSubmissionEntry {
  id: string;
  teamName: string;
  submittedByUid: string;
  submittedByName: string;
  members: string[];
  summary: string;
  deliverableUrl: string;
  submittedAtIso: string;
  teacherScore?: number;
  teacherFeedback?: string;
}

export interface V21GroupAssignmentRecord {
  id: string;
  teacherId: string;
  teacherName: string;
  title: string;
  subject: string;
  description: string;
  dueDateIso: string;
  maxPoints: number;
  status: 'open' | 'closed' | 'graded';
  submissions: GroupSubmissionEntry[];
  updatedAtMs: number;
}

export interface ForumReplyEntry {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: 'student' | 'teacher' | 'admin';
  body: string;
  createdAtIso: string;
}

export interface V21ForumThreadRecord {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: 'student' | 'teacher' | 'admin';
  title: string;
  subject: string;
  body: string;
  tags: string[];
  upvoterIds: string[];
  replies: ForumReplyEntry[];
  verifiedByTeacher: boolean;
  verifiedReplyId: string;
  updatedAtMs: number;
}

export interface V21ClassResourceRecord {
  id: string;
  uploaderId: string;
  uploaderName: string;
  uploaderRole: 'student' | 'teacher' | 'admin';
  title: string;
  subject: string;
  resourceType: 'notes' | 'formula_sheet' | 'syllabus' | 'slides' | 'link' | 'practice_set';
  description: string;
  contentMarkdown: string;
  externalUrl: string;
  tags: string[];
  updatedAtMs: number;
}
