export interface LearningMemoryItem {
  id: string;
  category: 'style' | 'goal' | 'weak_area' | 'subject' | 'constraint';
  content: string;
  enabled: boolean;
  createdAt: string;
}

export interface MistakeEntry {
  id: string;
  subject: string;
  question: string;
  myMistake: string;
  correctConcept: string;
  mastered: boolean;
  createdAt: string;
}

export interface SavedPathway {
  id: string;
  title: string;
  overview: string;
  prerequisites: string[];
  milestones: Array<{
    id: string;
    week: number;
    title: string;
    objectives: string[];
    estimatedHours: number;
    checkpointProject: string;
    completed?: boolean;
  }>;
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  date: string;
  className: string;
  entries: Array<{
    studentId: string;
    studentName: string;
    status: 'present' | 'late' | 'absent';
    note?: string;
  }>;
}

export interface ClassroomResource {
  id: string;
  title: string;
  subject: string;
  type: 'note' | 'worksheet' | 'slides' | 'reference';
  summary: string;
  sharedBy: string;
  createdAt: string;
}

export interface ScheduledAnnouncement {
  id: string;
  title: string;
  message: string;
  audience: 'All Students' | 'Parents & Guardians' | 'Teachers';
  scheduledFor: string;
  status: 'scheduled' | 'published';
  createdAt: string;
}

export interface V22WorkspaceState {
  memoryEnabled: boolean;
  memories: LearningMemoryItem[];
  mistakes: MistakeEntry[];
  pathways: SavedPathway[];
  attendance: AttendanceRecord[];
  resources: ClassroomResource[];
  announcements: ScheduledAnnouncement[];
}

const DEFAULT_STATE: V22WorkspaceState = {
  memoryEnabled: true,
  memories: [
    {
      id: 'mem_default_1',
      category: 'style',
      content: 'Prefer step-by-step derivations with concise real-world examples before formal proofs.',
      enabled: true,
      createdAt: new Date().toISOString(),
    },
  ],
  mistakes: [],
  pathways: [],
  attendance: [
    {
      id: 'att_seed_1',
      date: new Date().toISOString().slice(0, 10),
      className: 'STEM Cohort A',
      entries: [
        { studentId: 'STU-001', studentName: 'Aarav M.', status: 'present' },
        { studentId: 'STU-002', studentName: 'Diya K.', status: 'present' },
        { studentId: 'STU-003', studentName: 'Rohan S.', status: 'late', note: '5m late' },
        { studentId: 'STU-004', studentName: 'Meera P.', status: 'present' },
        { studentId: 'STU-005', studentName: 'Kabir R.', status: 'absent', note: 'Medical leave' },
      ],
    },
  ],
  resources: [
    {
      id: 'res_seed_1',
      title: 'Mechanics & Kinematics Formula Compendium',
      subject: 'Physics',
      type: 'reference',
      summary: 'Core equations of motion, Newton laws, work-energy theorem, and conservation laws.',
      sharedBy: 'Faculty Desk',
      createdAt: new Date().toISOString(),
    },
  ],
  announcements: [
    {
      id: 'ann_seed_1',
      title: 'Weekly Revision & Practice Check-In',
      message: 'Complete your spaced-repetition flashcards and upload any tricky doubts to the AI Doubt Camera before Friday.',
      audience: 'All Students',
      scheduledFor: new Date(Date.now() + 86_400_000).toISOString().slice(0, 16),
      status: 'scheduled',
      createdAt: new Date().toISOString(),
    },
  ],
};

function storageKey(uid: string | null | undefined): string {
  return `scarvex_v22_store_${(uid || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function loadV22Store(uid: string | null | undefined): V22WorkspaceState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = localStorage.getItem(storageKey(uid));
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<V22WorkspaceState>;
    return {
      memoryEnabled: typeof parsed.memoryEnabled === 'boolean' ? parsed.memoryEnabled : true,
      memories: Array.isArray(parsed.memories) ? parsed.memories : DEFAULT_STATE.memories,
      mistakes: Array.isArray(parsed.mistakes) ? parsed.mistakes : [],
      pathways: Array.isArray(parsed.pathways) ? parsed.pathways : [],
      attendance: Array.isArray(parsed.attendance) && parsed.attendance.length > 0 ? parsed.attendance : DEFAULT_STATE.attendance,
      resources: Array.isArray(parsed.resources) ? parsed.resources : DEFAULT_STATE.resources,
      announcements: Array.isArray(parsed.announcements) ? parsed.announcements : DEFAULT_STATE.announcements,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function saveV22Store(uid: string | null | undefined, state: V22WorkspaceState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(storageKey(uid), JSON.stringify(state));
  } catch {
    // storage quota ignored gracefully
  }
}

export function makeV22Id(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
