export interface V50SharedMemory {
  id: string;
  key: string;
  scope: 'Global' | 'STEM' | 'Robotics' | 'Research' | 'Career';
  content: string;
  enabled: boolean;
  updatedAt: string;
}

export interface V50CustomAgent {
  id: string;
  name: string;
  role: string;
  systemPrompt: string;
  preferredTask: 'orchestrator' | 'reasoning' | 'stem' | 'fast' | 'creative';
}

export interface V50WorkflowRule {
  id: string;
  name: string;
  trigger: string;
  steps: string[];
  active: boolean;
  lastExecutedAt?: string;
}

export interface V50ConversationEntry {
  id: string;
  module: string;
  prompt: string;
  responsePreview: string;
  createdAt: string;
}

export interface V50SyllabusItem {
  id: string;
  subject: string;
  unit: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  masteryPct: number;
  completed: boolean;
}

export interface V50ResearchNote {
  id: string;
  title: string;
  citation: string;
  hypothesis: string;
  findings: string;
  updatedAt: string;
}

export interface V50EngPortfolioItem {
  id: string;
  title: string;
  platform: 'Arduino' | 'ESP32' | 'CAD / Mechanical' | 'Circuit / PCB';
  specs: string;
  outcome: string;
}

export interface V50CloudFileVersion {
  versionId: string;
  savedAt: string;
  summary: string;
  content: string;
}

export interface V50CloudProjectFile {
  id: string;
  name: string;
  category: 'Research' | 'Engineering' | 'Course' | 'Notes';
  content: string;
  updatedAt: string;
  versions: V50CloudFileVersion[];
}

export interface V50SkillGoal {
  id: string;
  skill: string;
  category: string;
  levelPct: number;
  targetMilestone: string;
}

export interface V50StoreState {
  sharedMemories: V50SharedMemory[];
  customAgents: V50CustomAgent[];
  workflows: V50WorkflowRule[];
  conversations: V50ConversationEntry[];
  syllabusItems: V50SyllabusItem[];
  researchNotebook: V50ResearchNote[];
  engPortfolio: V50EngPortfolioItem[];
  cloudProjects: V50CloudProjectFile[];
  customFlashcards: Array<{ id: string; deck: string; front: string; back: string; tag: string }>;
  skillGoals: V50SkillGoal[];
}

const DEFAULT_V50_STATE: V50StoreState = {
  sharedMemories: [
    {
      id: 'sm_1',
      key: 'Academic Precision',
      scope: 'Global',
      content: 'Always verify units, cite assumptions explicitly, and avoid unverified claims.',
      enabled: true,
      updatedAt: '2026-12-14',
    },
    {
      id: 'sm_2',
      key: 'Hardware Target',
      scope: 'Robotics',
      content: 'Default microcontroller labs to 5V Arduino Uno and 3.3V ESP32 logic-safe wiring.',
      enabled: true,
      updatedAt: '2026-12-14',
    },
  ],
  customAgents: [
    {
      id: 'ag_1',
      name: 'Proof Auditor',
      role: 'Mathematical Rigor Specialist',
      systemPrompt: 'Audit derivations line-by-line, identify hidden edge cases, and present clean formal proofs.',
      preferredTask: 'stem',
    },
    {
      id: 'ag_2',
      name: 'Firmware Reviewer',
      role: 'Embedded C++ Architect',
      systemPrompt: 'Inspect Arduino/ESP32 sketches for blocking delays, voltage mismatches, and interrupt safety.',
      preferredTask: 'reasoning',
    },
  ],
  workflows: [
    {
      id: 'wf5_1',
      name: 'Chapter Mastery Pipeline',
      trigger: 'Before weekly quiz',
      steps: ['Extract key concepts', 'Map chapter dependencies', 'Generate 6 adaptive exam questions'],
      active: true,
    },
    {
      id: 'wf5_2',
      name: 'Robotics Lab Pre-Flight',
      trigger: 'Before breadboard power-on',
      steps: ['Verify GPIO voltage levels', 'Check current draw budget', 'Audit PID saturation guards'],
      active: true,
    },
  ],
  conversations: [
    {
      id: 'cv_1',
      module: 'SCARVEX Brain Command',
      prompt: 'Outline a 2-week mastery roadmap for Electromagnetism and RC circuits.',
      responsePreview: 'Prioritize Gauss Law symmetry cases, Kirchhoff mesh analysis, and RC time-constant lab drills.',
      createdAt: '2026-12-14T08:00:00Z',
    },
  ],
  syllabusItems: [
    { id: 'sy_1', subject: 'Physics', unit: 'Kinematics & Rigid Body Torque', difficulty: 3, masteryPct: 84, completed: true },
    { id: 'sy_2', subject: 'Physics', unit: 'Electromagnetic Induction & RLC', difficulty: 5, masteryPct: 52, completed: false },
    { id: 'sy_3', subject: 'Calculus', unit: 'Multivariable Gradients & Divergence', difficulty: 4, masteryPct: 68, completed: false },
    { id: 'sy_4', subject: 'Robotics', unit: 'PID Control & Sensor Fusion', difficulty: 4, masteryPct: 75, completed: false },
    { id: 'sy_5', subject: 'Computer Science', unit: 'Graph Algorithms & Dynamic Programming', difficulty: 4, masteryPct: 60, completed: false },
  ],
  researchNotebook: [
    {
      id: 'rn_1',
      title: 'Complementary vs Kalman Filtering for Low-Cost IMUs',
      citation: 'SCARVEX Robotics Lab Internal Technical Memo (2026)',
      hypothesis: 'A 98/2 complementary filter achieves <1.5° tilt error at 200Hz with 10x lower CPU load on Arduino Uno.',
      findings: 'Confirmed zero loop overrun at 5ms sampling interval; Kalman preferred when running on dual-core ESP32.',
      updatedAt: '2026-12-14',
    },
  ],
  engPortfolio: [
    {
      id: 'ep_1',
      title: 'Closed-Loop Differential Drive Mapping Rover',
      platform: 'ESP32',
      specs: 'ESP32-WROOM-32, TB6612FNG, 2x Quadrature Encoders, HC-SR04',
      outcome: 'Maintained ±2% RPM tracking accuracy under varying ramp inclines.',
    },
  ],
  cloudProjects: [
    {
      id: 'cp_1',
      name: 'Capstone_Thermodynamics_Lab.md',
      category: 'Research',
      content: '# Thermodynamics Carnot Efficiency Lab\n\nObserved η = 1 - Tc/Th across three thermal gradients.',
      updatedAt: '2026-12-14T09:15:00Z',
      versions: [
        {
          versionId: 'v1',
          savedAt: '2026-12-14T09:00:00Z',
          summary: 'Initial draft',
          content: '# Thermodynamics Carnot Efficiency Lab\n\nInitial experimental setup notes.',
        },
      ],
    },
  ],
  customFlashcards: [
    {
      id: 'fc5_1',
      deck: 'Control Systems',
      front: 'What physical effect does the Derivative (Kd) term have in a PID loop?',
      back: 'It anticipates future error rate-of-change, adding damping that reduces overshoot and oscillation.',
      tag: 'Robotics',
    },
  ],
  skillGoals: [
    { id: 'sk_1', skill: 'Embedded C++ & RTOS', category: 'Engineering', levelPct: 72, targetMilestone: 'Build ESP32 dual-core telemetry node' },
    { id: 'sk_2', skill: 'Linear Algebra & ODEs', category: 'Mathematics', levelPct: 78, targetMilestone: 'Solve coupled state-space systems' },
    { id: 'sk_3', skill: 'Technical Research Writing', category: 'Research', levelPct: 85, targetMilestone: 'Publish reproducible lab preprint' },
  ],
};

function keyFor(uid: string | null | undefined): string {
  return `scarvex_v50_store_${(uid || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function loadV50Store(uid: string | null | undefined): V50StoreState {
  if (typeof window === 'undefined') return DEFAULT_V50_STATE;
  try {
    const raw = localStorage.getItem(keyFor(uid));
    if (!raw) return DEFAULT_V50_STATE;
    const parsed = JSON.parse(raw) as Partial<V50StoreState>;
    return {
      ...DEFAULT_V50_STATE,
      ...parsed,
      sharedMemories: Array.isArray(parsed.sharedMemories) ? parsed.sharedMemories : DEFAULT_V50_STATE.sharedMemories,
      customAgents: Array.isArray(parsed.customAgents) ? parsed.customAgents : DEFAULT_V50_STATE.customAgents,
      workflows: Array.isArray(parsed.workflows) ? parsed.workflows : DEFAULT_V50_STATE.workflows,
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : DEFAULT_V50_STATE.conversations,
      syllabusItems: Array.isArray(parsed.syllabusItems) ? parsed.syllabusItems : DEFAULT_V50_STATE.syllabusItems,
      researchNotebook: Array.isArray(parsed.researchNotebook) ? parsed.researchNotebook : DEFAULT_V50_STATE.researchNotebook,
      engPortfolio: Array.isArray(parsed.engPortfolio) ? parsed.engPortfolio : DEFAULT_V50_STATE.engPortfolio,
      cloudProjects: Array.isArray(parsed.cloudProjects) ? parsed.cloudProjects : DEFAULT_V50_STATE.cloudProjects,
      customFlashcards: Array.isArray(parsed.customFlashcards) ? parsed.customFlashcards : DEFAULT_V50_STATE.customFlashcards,
      skillGoals: Array.isArray(parsed.skillGoals) ? parsed.skillGoals : DEFAULT_V50_STATE.skillGoals,
    };
  } catch {
    return DEFAULT_V50_STATE;
  }
}

export function saveV50Store(uid: string | null | undefined, state: V50StoreState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(keyFor(uid), JSON.stringify(state));
  } catch {
    // ignore storage quota
  }
}

export function makeV50Id(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
