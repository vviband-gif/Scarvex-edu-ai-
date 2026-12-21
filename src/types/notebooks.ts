export type NotebookSubView =
  | 'overview'
  | 'notebooks'
  | 'sources'
  | 'reader'
  | 'chat'
  | 'study_guides'
  | 'flashcards'
  | 'quizzes'
  | 'audio_overview'
  | 'mind_maps'
  | 'presentations'
  | 'notes'
  | 'research'
  | 'studio_ops';

export type NotebookSourceType =
  | 'pdf'
  | 'docx'
  | 'pptx'
  | 'txt'
  | 'md'
  | 'csv'
  | 'image'
  | 'text'
  | 'url'
  | 'youtube'
  | 'audio';

export type SourceProcessingStatus =
  | 'uploading'
  | 'extracting'
  | 'analysing'
  | 'indexing'
  | 'ready'
  | 'error';

export type NotebookArtifactType =
  | 'chat'
  | 'note'
  | 'study_guide'
  | 'summary'
  | 'flashcards'
  | 'quiz'
  | 'mind_map'
  | 'presentation'
  | 'audio_overview'
  | 'video_lesson'
  | 'research'
  | 'tool_output'
  | 'intelligence'
  | 'reader_state'
  | 'knowledge_graph'
  | 'writing_doc'
  | 'tasks'
  | 'automation'
  | 'trust_log'
  | 'preferences'
  | 'agent_output'
  | 'collab_comments';

export interface NotebookActivityItem {
  id: string;
  action: string;
  timestamp: number;
}

export interface AiNotebook {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  icon: string;
  coverTheme: string;
  category?: string;
  tags?: string[];
  linkedNotebookIds?: string[];
  customInstructions?: string;
  favorite: boolean;
  archived: boolean;
  deletedAtMs: number;
  lastOpenedAtMs: number;
  sourceCount: number;
  noteCount: number;
  shareId?: string;
  shareRole: 'private' | 'viewer' | 'editor';
  activityLog: NotebookActivityItem[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface NotebookSourceChunk {
  id: string;
  sourceId: string;
  sourceName: string;
  page: number;
  text: string;
}

export interface NotebookSource {
  id: string;
  ownerId: string;
  notebookId: string;
  title: string;
  sourceType: NotebookSourceType;
  status: SourceProcessingStatus;
  selected: boolean;
  language: string;
  wordCount: number;
  url?: string;
  summary: string;
  keyTopics: string[];
  extractedText: string;
  chunks: NotebookSourceChunk[];
  errorMessage?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

// Module 1: Advanced Source Intelligence
export interface SourceIntelligenceReport {
  id: string;
  sourceId?: string;
  mode: 'single_deep' | 'cross_compare' | 'version_diff';
  documentClass: string;
  detectedSubject: string;
  chapters: Array<{ number: string; title: string; summary: string }>;
  missingChapters: string[];
  structureOutline: string[];
  tables: Array<{ title: string; markdown: string }>;
  equations: Array<{ label: string; expression: string; meaning: string }>;
  diagrams: Array<{ title: string; description: string }>;
  handwritingNotes: string[];
  footnotes: string[];
  bibliography: string[];
  references: string[];
  qualityScore: number;
  qualityNotes: string[];
  reliabilityLevel: 'High' | 'Moderate' | 'Needs Verification';
  reliabilitySignals: string[];
  comparisonMarkdown?: string;
  createdAtMs: number;
}

// Module 3 & 18: Advanced Chat Personas + Trust Metadata
export type ChatPersonaId =
  | 'default'
  | 'teacher'
  | 'professor'
  | 'researcher'
  | 'beginner'
  | 'expert'
  | 'socratic'
  | 'step_by_step'
  | 'debate'
  | 'custom';

export interface GroundedCitation {
  marker: number;
  sourceId: string;
  sourceName: string;
  page: number;
  excerpt: string;
}

export interface ChatTrustMeta {
  coveragePercent: number;
  uncertaintyLevel: 'Low' | 'Medium' | 'High';
  unsupportedWarnings: string[];
  citationAuditNote: string;
}

export interface NotebookChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  persona?: ChatPersonaId;
  branchId?: string;
  alternativeContent?: string;
  alternativeLabel?: string;
  groundedInSources?: boolean;
  usedGeneralKnowledge?: boolean;
  citations?: GroundedCitation[];
  followUpQuestions?: string[];
  contradictions?: string[];
  trustMeta?: ChatTrustMeta;
  feedback?: 'up' | 'down' | 'reported';
  reportReason?: string;
  timestamp: number;
}

export interface NotebookNoteItem {
  id: string;
  title: string;
  folder: string;
  pinned: boolean;
  content: string;
  tags?: string[];
  sourceRef?: string;
  versionHistory?: Array<{ savedAtMs: number; content: string }>;
  updatedAtMs: number;
}

export interface StudyGuidePayload {
  title: string;
  overview: string;
  chapters: Array<{ title: string; summary: string; keyConcepts: string[]; examTip?: string; completed?: boolean }>;
  definitions: Array<{ term: string; definition: string }>;
  formulas: Array<{ name: string; expression: string; usage: string }>;
  takeaways: string[];
  examNotes: string[];
}

export interface SummaryPayload {
  title: string;
  style: string;
  markdown: string;
  highlights: string[];
}

export interface NotebookFlashcardItem {
  id: string;
  question: string;
  answer: string;
  hint: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  category: string;
  sourceRef?: string;
  status: 'new' | 'learned' | 'revision';
  intervalDays: number;
  nextDueAt: number;
  reviewCount?: number;
  lapses?: number;
}

export interface NotebookQuizQuestion {
  id: string;
  type: 'mcq' | 'true_false' | 'fill_blank' | 'short_answer' | 'long_answer';
  topic: string;
  prompt: string;
  options?: string[];
  correctIndex?: number;
  expectedAnswer: string;
  explanation: string;
}

export interface NotebookQuizAttempt {
  id: string;
  title: string;
  difficulty: string;
  mode?: 'quiz' | 'mock_exam' | 'question_bank' | 'previous_paper';
  timedSec?: number;
  questions: NotebookQuizQuestion[];
  scorePercent?: number;
  weakTopics?: string[];
  mistakes?: Array<{ prompt: string; topic: string; userAnswer: string; expectedAnswer: string }>;
  completedAtMs?: number;
}

export interface MindMapNodeData {
  id: string;
  label: string;
  detail?: string;
  collapsed?: boolean;
  x?: number;
  y?: number;
  children: MindMapNodeData[];
}

export interface MindMapPayload {
  title: string;
  root: MindMapNodeData;
}

// Module 7: Knowledge Graph, Timelines, Flowcharts, Process Diagrams & Matrices
export interface KnowledgeGraphPayload {
  title: string;
  nodes: Array<{
    id: string;
    label: string;
    subject: string;
    tier: 'foundation' | 'core' | 'advanced';
    summary: string;
  }>;
  edges: Array<{
    from: string;
    to: string;
    relation: 'prerequisite' | 'depends_on' | 'part_of' | 'contrasts' | 'cross_subject';
    note: string;
  }>;
  timeline: Array<{ period: string; event: string; significance: string }>;
  flowchartSteps: Array<{ step: number; label: string; decision?: string; nextStep?: string }>;
  comparisonMatrix: {
    headers: string[];
    rows: string[][];
  };
  updatedAtMs: number;
}

export interface PresentationSlide {
  id: string;
  type: 'title' | 'topic' | 'diagram' | 'summary' | 'conclusion';
  title: string;
  bullets: string[];
  diagramText?: string;
  speakerNotes: string;
}

export interface PresentationPayload {
  title: string;
  subtitle: string;
  theme: 'obsidian' | 'violet_noir' | 'academic_light' | 'slate_modern';
  slides: PresentationSlide[];
}

// Module 4: Advanced Audio Studio
export interface AudioBookmarkItem {
  id: string;
  label: string;
  lineIndex: number;
  createdAtMs: number;
}

export interface AudioOverviewItem {
  id: string;
  title: string;
  summary: string;
  format: 'two_host' | 'single_speaker' | 'lecture' | 'chapter_wise';
  lengthMode: 'short' | 'detailed';
  language: string;
  lines: Array<{ speaker: string; text: string; chapter?: string }>;
  chapters?: Array<{ title: string; startLine: number }>;
  bookmarks?: AudioBookmarkItem[];
  ttsEngine: string;
  createdAtMs: number;
  audioBlobKey?: string;
}

export interface VideoLessonPayload {
  title: string;
  estimatedDurationMin: number;
  summary: string;
  scenes: Array<{
    sceneNumber: number;
    timestamp: string;
    chapter: string;
    visualStoryboard: string;
    slideBullets: string[];
    narrationScript: string;
    subtitles: string[];
  }>;
}

export interface WebResearchItem {
  id: string;
  query: string;
  mode?: string;
  synthesis: string;
  webSources: Array<{ title: string; url: string }>;
  createdAtMs: number;
}

export interface AdvancedToolOutputItem {
  id: string;
  toolId: string;
  title: string;
  markdown: string;
  createdAtMs: number;
}

// Module 17: Document Reader State (Annotations, Comments, Bookmarks, Progress)
export interface ReaderHighlightItem {
  id: string;
  sourceId: string;
  page: number;
  quote: string;
  comment: string;
  color: 'amber' | 'violet' | 'emerald' | 'sky';
  createdAtMs: number;
}

export interface ReaderBookmarkItem {
  id: string;
  sourceId: string;
  page: number;
  label: string;
  createdAtMs: number;
}

export interface ReaderStatePayload {
  highlights: ReaderHighlightItem[];
  bookmarks: ReaderBookmarkItem[];
  lastReadPageBySource: Record<string, number>;
  pageSummaries: Record<string, string>;
}

// Module 16: Tasks, Calendar, Focus & Checklist
export interface NotebookTaskItem {
  id: string;
  title: string;
  dueDate: string;
  priority: 'Low' | 'Medium' | 'High';
  category: 'assignment' | 'revision' | 'reading' | 'exam';
  completed: boolean;
  createdAtMs: number;
}

export interface FocusSessionRecord {
  id: string;
  minutes: number;
  label: string;
  completedAtMs: number;
}

export interface NotebookTasksPayload {
  tasks: NotebookTaskItem[];
  focusSessions: FocusSessionRecord[];
  dailyChecklist: Array<{ id: string; text: string; done: boolean }>;
}

// Module 18: AI Trust & Transparency Audit Log
export interface TrustLogEntry {
  id: string;
  kind: 'chat' | 'generation' | 'source_process' | 'research' | 'agent' | 'report';
  summary: string;
  model: string;
  grounded: boolean;
  timestamp: number;
}

// Module 12 & 19: Accessibility & Notebook Customization Preferences
export interface NotebookPreferencesPayload {
  textScale: 'sm' | 'md' | 'lg' | 'xl';
  dyslexiaFont: boolean;
  highContrast: boolean;
  outputLanguage: string;
  citationStyle: 'APA' | 'MLA' | 'IEEE' | 'Chicago';
  summaryLength: 'short' | 'balanced' | 'detailed';
  customInstructions: string;
  customPersonaName: string;
  customPersonaPrompt: string;
  sourceColors: Record<string, string>;
  flashcardLayout: 'classic' | 'compact' | 'exam';
  workspaceLayout: 'standard' | 'wide' | 'focused';
  privateProcessingNotice: boolean;
}

// Module 10: Collaboration Comment Thread Item
export interface CollaborationCommentItem {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  mentions: string[];
  sectionRef?: string;
  createdAtMs: number;
}

export interface NotebookArtifactRecord {
  id: string;
  ownerId: string;
  notebookId: string;
  artifactType: NotebookArtifactType;
  title: string;
  folder?: string;
  pinned?: boolean;
  payloadJson: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface NotebookShareRecord {
  shareId: string;
  ownerId: string;
  notebookId: string;
  title: string;
  ownerName: string;
  role: 'viewer' | 'editor';
  active: boolean;
  sharedSnapshotJson: string;
  updatedAtMs: number;
}
