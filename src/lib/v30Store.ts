export interface VaultMemory {
  id: string;
  title: string;
  tag: string;
  content: string;
  enabled: boolean;
  createdAt: string;
}

export interface SavedPromptTemplate {
  id: string;
  title: string;
  category: string;
  template: string;
}

export interface AiContextProfile {
  id: string;
  name: string;
  subject: string;
  rigor: 'Foundational' | 'Balanced' | 'University' | 'Research';
}

export interface SubjectMasteryItem {
  id: string;
  subject: string;
  masteryPct: number;
  hoursLogged: number;
  lastPracticed: string;
}

export interface GroupProject {
  id: string;
  title: string;
  subject: string;
  members: string[];
  tasks: Array<{ id: string; text: string; assignee: string; done: boolean }>;
  createdAt: string;
}

export interface LiveQaQuestion {
  id: string;
  author: string;
  question: string;
  upvotes: number;
  answered: boolean;
  answerText?: string;
}

export interface MarketplaceResource {
  id: string;
  title: string;
  subject: string;
  grade: string;
  author: string;
  downloads: number;
  description: string;
}

export interface V30StoreState {
  activeContextId: string;
  contextProfiles: AiContextProfile[];
  memoryVault: VaultMemory[];
  promptLibrary: SavedPromptTemplate[];
  adaptiveDifficulty: 'Foundational' | 'Intermediate' | 'Advanced' | 'Olympiad';
  masteryList: SubjectMasteryItem[];
  groupProjects: GroupProject[];
  collabDocTitle: string;
  collabDocBody: string;
  liveQa: LiveQaQuestion[];
  marketplace: MarketplaceResource[];
}

const DEFAULT_V30_STATE: V30StoreState = {
  activeContextId: 'ctx_stem',
  contextProfiles: [
    { id: 'ctx_stem', name: 'STEM Problem Solver', subject: 'Physics & Mathematics', rigor: 'University' },
    { id: 'ctx_exam', name: 'Exam Prep Coach', subject: 'All Board Subjects', rigor: 'Balanced' },
    { id: 'ctx_research', name: 'Academic Researcher', subject: 'Interdisciplinary Research', rigor: 'Research' },
    { id: 'ctx_coding', name: 'Embedded & Robotics Lab', subject: 'Arduino, ESP32 & C++', rigor: 'University' },
  ],
  memoryVault: [
    {
      id: 'vmem_1',
      title: 'Derivation Preference',
      tag: 'pedagogy',
      content: 'Always display dimensional units and verify boundary conditions on physics derivations.',
      enabled: true,
      createdAt: new Date().toISOString(),
    },
  ],
  promptLibrary: [
    {
      id: 'pr_1',
      title: 'Feynman First-Principles Breakdown',
      category: 'Understanding',
      template: 'Explain [TOPIC] from first principles using a simple physical intuition, then give the formal mathematical definition.',
    },
    {
      id: 'pr_2',
      title: 'Exam Trap & Edge-Case Audit',
      category: 'Exam Prep',
      template: 'List the 5 most common mistakes students make on [TOPIC] exams and show how to verify each step.',
    },
    {
      id: 'pr_3',
      title: 'Embedded Circuit Debug Checklist',
      category: 'Robotics',
      template: 'Audit this Arduino/ESP32 pin configuration and power budget for [CIRCUIT], checking pull-up resistors and PWM limits.',
    },
  ],
  adaptiveDifficulty: 'Intermediate',
  masteryList: [
    { id: 'ms_1', subject: 'Physics — Mechanics & Waves', masteryPct: 78, hoursLogged: 14, lastPracticed: new Date().toISOString().slice(0, 10) },
    { id: 'ms_2', subject: 'Mathematics — Calculus & Vectors', masteryPct: 82, hoursLogged: 18, lastPracticed: new Date().toISOString().slice(0, 10) },
    { id: 'ms_3', subject: 'Chemistry — Stoichiometry & Kinetics', masteryPct: 71, hoursLogged: 9, lastPracticed: new Date().toISOString().slice(0, 10) },
    { id: 'ms_4', subject: 'Robotics & Embedded C++', masteryPct: 86, hoursLogged: 12, lastPracticed: new Date().toISOString().slice(0, 10) },
  ],
  groupProjects: [
    {
      id: 'gp_1',
      title: 'Autonomous Line-Following Rover Prototype',
      subject: 'Robotics & Physics',
      members: ['Aarav', 'Diya', 'Kabir'],
      tasks: [
        { id: 't1', text: 'Calibrate IR sensor threshold in Arduino simulator', assignee: 'Aarav', done: true },
        { id: 't2', text: 'Implement PID steering formula and test response curve', assignee: 'Diya', done: false },
        { id: 't3', text: 'Document power budget and circuit schematic', assignee: 'Kabir', done: false },
      ],
      createdAt: new Date().toISOString(),
    },
  ],
  collabDocTitle: 'Lab Report — Conservation of Momentum & Elastic Collisions',
  collabDocBody:
    '# Objective\nVerify linear momentum conservation p = m·v across elastic two-body collisions.\n\n# Apparatus\n- Low-friction linear air track\n- Dual photogate timers\n- Calibrated steel gliders\n\n# Observations\nRecord initial and final velocities below for each trial...',
  liveQa: [
    {
      id: 'qa_1',
      author: 'Student Desk',
      question: 'Why does an ESP32 operate at 3.3V logic while Arduino Uno uses 5V logic?',
      upvotes: 5,
      answered: true,
      answerText: 'ESP32 uses a smaller CMOS process node optimized for high-speed Wi-Fi/BLE at lower power; always level-shift 5V signals before connecting to ESP32 GPIO.',
    },
  ],
  marketplace: [
    {
      id: 'mkt_1',
      title: 'Complete Calculus Derivatives & Integrals Drill Pack',
      subject: 'Mathematics',
      grade: 'Grade 12 / AP',
      author: 'SCARVEX Faculty Guild',
      downloads: 42,
      description: '30 graduated problems with step-by-step rubrics and graph checkpoints.',
    },
    {
      id: 'mkt_2',
      title: 'ESP32 IoT Telemetry & PWM Lab Manual',
      subject: 'Electronics & Robotics',
      grade: 'STEM Lab',
      author: 'Robotics Dept.',
      downloads: 31,
      description: 'Hands-on sensor wiring diagrams, debounce routines, and serial monitor labs.',
    },
  ],
};

function keyFor(uid: string | null | undefined): string {
  return `scarvex_v30_store_${(uid || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function loadV30Store(uid: string | null | undefined): V30StoreState {
  if (typeof window === 'undefined') return DEFAULT_V30_STATE;
  try {
    const raw = localStorage.getItem(keyFor(uid));
    if (!raw) return DEFAULT_V30_STATE;
    const parsed = JSON.parse(raw) as Partial<V30StoreState>;
    return {
      ...DEFAULT_V30_STATE,
      ...parsed,
      contextProfiles: Array.isArray(parsed.contextProfiles) && parsed.contextProfiles.length ? parsed.contextProfiles : DEFAULT_V30_STATE.contextProfiles,
      memoryVault: Array.isArray(parsed.memoryVault) ? parsed.memoryVault : DEFAULT_V30_STATE.memoryVault,
      promptLibrary: Array.isArray(parsed.promptLibrary) ? parsed.promptLibrary : DEFAULT_V30_STATE.promptLibrary,
      masteryList: Array.isArray(parsed.masteryList) ? parsed.masteryList : DEFAULT_V30_STATE.masteryList,
      groupProjects: Array.isArray(parsed.groupProjects) ? parsed.groupProjects : DEFAULT_V30_STATE.groupProjects,
      liveQa: Array.isArray(parsed.liveQa) ? parsed.liveQa : DEFAULT_V30_STATE.liveQa,
      marketplace: Array.isArray(parsed.marketplace) ? parsed.marketplace : DEFAULT_V30_STATE.marketplace,
    };
  } catch {
    return DEFAULT_V30_STATE;
  }
}

export function saveV30Store(uid: string | null | undefined, state: V30StoreState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(keyFor(uid), JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function clearV30Store(uid: string | null | undefined): V30StoreState {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(keyFor(uid));
    } catch {
      // ignore
    }
  }
  return DEFAULT_V30_STATE;
}

export function makeV30Id(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
