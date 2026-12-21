export interface V40MemoryEntry {
  id: string;
  label: string;
  category: string;
  value: string;
  active: boolean;
}

export interface V40ScheduledWorkflow {
  id: string;
  name: string;
  cadence: 'Daily' | 'Weekdays' | 'Weekly';
  timeLabel: string;
  goalPrompt: string;
  enabled: boolean;
  lastRunAt?: string;
}

export interface V40SyllabusChapter {
  id: string;
  number: number;
  title: string;
  weightPct: number;
  hours: number;
  subtopics: string[];
  keyOutcome: string;
  completed?: boolean;
}

export interface V40RoboticsProject {
  id: string;
  title: string;
  board: 'Arduino Uno' | 'ESP32' | 'Dual-Board';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  bom: string[];
  summary: string;
}

export interface V40KnowledgeRecord {
  id: string;
  title: string;
  tag: string;
  summary: string;
  createdAt: string;
}

export interface V40PortfolioProject {
  id: string;
  title: string;
  domain: string;
  impact: string;
  skills: string[];
}

export interface V40CollabMessage {
  id: string;
  author: string;
  channel: string;
  text: string;
  createdAt: string;
}

export interface V40Notification {
  id: string;
  title: string;
  body: string;
  category: string;
  read: boolean;
  createdAt: string;
}

export interface V40StoreState {
  contextMemory: V40MemoryEntry[];
  workflows: V40ScheduledWorkflow[];
  syllabusTitle: string;
  syllabusChapters: V40SyllabusChapter[];
  roboticsProjects: V40RoboticsProject[];
  knowledgeDb: V40KnowledgeRecord[];
  portfolioHeadline: string;
  portfolioBio: string;
  portfolioProjects: V40PortfolioProject[];
  collabMessages: V40CollabMessage[];
  marketplaceItems: Array<{
    id: string;
    title: string;
    category: string;
    author: string;
    downloads: number;
    summary: string;
  }>;
  notifications: V40Notification[];
}

const DEFAULT_V40_STATE: V40StoreState = {
  contextMemory: [
    {
      id: 'mem4_1',
      label: 'Mathematical Rigor',
      category: 'Preference',
      value: 'Show SI units, step-by-step derivations, and dimensional checks on STEM problems.',
      active: true,
    },
    {
      id: 'mem4_2',
      label: 'Exam Target',
      category: 'Goal',
      value: 'Preparing for Physics, Calculus, and Embedded Robotics capstone assessments.',
      active: true,
    },
  ],
  workflows: [
    {
      id: 'wf4_1',
      name: 'Morning Formula & Weak-Topic Briefing',
      cadence: 'Daily',
      timeLabel: '07:30',
      goalPrompt: 'Build a 30-minute high-yield drill on Kinematics & Differential Calculus edge cases.',
      enabled: true,
    },
    {
      id: 'wf4_2',
      name: 'Weekly Robotics Lab Code Review',
      cadence: 'Weekly',
      timeLabel: 'Saturday 10:00',
      goalPrompt: 'Review PID loop tuning, PWM frequency limits, and sensor debounce practices for ESP32.',
      enabled: true,
    },
  ],
  syllabusTitle: 'Engineering Physics & Applied Calculus Core',
  syllabusChapters: [
    {
      id: 'ch_1',
      number: 1,
      title: 'Newtonian Mechanics & Rotational Dynamics',
      weightPct: 25,
      hours: 10,
      subtopics: ['Free-body diagrams', 'Work-Energy Theorem', 'Torque & Moment of Inertia'],
      keyOutcome: 'Model multi-body rigid mechanical systems accurately.',
      completed: true,
    },
    {
      id: 'ch_2',
      number: 2,
      title: 'Electromagnetism & Circuit Analysis',
      weightPct: 30,
      hours: 12,
      subtopics: ['Gauss Law', 'RC/RL Transients', 'Faraday Induction'],
      keyOutcome: 'Design and analyze DC/AC sensor and actuator circuits.',
      completed: false,
    },
    {
      id: 'ch_3',
      number: 3,
      title: 'Multivariable Calculus & Differential Equations',
      weightPct: 25,
      hours: 10,
      subtopics: ['Partial derivatives', 'Gradient fields', '2nd-order linear ODEs'],
      keyOutcome: 'Solve damped oscillation and control-system equations.',
      completed: false,
    },
  ],
  roboticsProjects: [
    {
      id: 'rp_1',
      title: 'PID Self-Balancing Two-Wheel Rover',
      board: 'ESP32',
      difficulty: 'Advanced',
      bom: ['ESP32 DevKit', 'MPU-6050 IMU', 'TB6612FNG Driver', '2x N20 Encoded Motors', '2S LiPo Battery'],
      summary: 'Complementary filter pitch estimation paired with a 200Hz closed-loop PID motor controller.',
    },
    {
      id: 'rp_2',
      title: 'Ultrasonic Autonomous Corridor Mapper',
      board: 'Arduino Uno',
      difficulty: 'Intermediate',
      bom: ['Arduino Uno', 'HC-SR04 Ultrasonic', 'SG90 Servo', 'L298N H-Bridge', '2WD Chassis'],
      summary: 'Sweeps a 180-degree servo ultrasonic radar to select collision-free heading vectors.',
    },
    {
      id: 'rp_3',
      title: 'Smart Greenhouse Telemetry Node',
      board: 'ESP32',
      difficulty: 'Beginner',
      bom: ['ESP32', 'DHT22 Temp/Humidity', 'Capacitive Soil Sensor', '5V Relay Module'],
      summary: 'Logs microclimate telemetry and triggers closed-loop irrigation safely via opto-isolated relay.',
    },
  ],
  knowledgeDb: [
    {
      id: 'kb_1',
      title: 'PID Control Tuning Rule of Thumb',
      tag: 'Robotics',
      summary: 'Increase Kp until steady oscillation, add Kd to damp overshoot, then small Ki to eliminate steady-state offset.',
      createdAt: new Date().toISOString().slice(0, 10),
    },
  ],
  portfolioHeadline: 'STEM Scholar · Robotics & Applied Mathematics',
  portfolioBio: 'Focused on computational physics, embedded control systems, and structured research synthesis.',
  portfolioProjects: [
    {
      id: 'pp_1',
      title: 'Autonomous Ultrasonic Obstacle-Avoidance Rover',
      domain: 'Robotics & Control',
      impact: 'Achieved 96% obstacle clearance across 25 test runs using real-time PID steering.',
      skills: ['C++', 'Arduino', 'PID Control', 'Circuit Design'],
    },
  ],
  collabMessages: [
    {
      id: 'cm_1',
      author: 'Lab Coordinator',
      channel: 'Capstone Robotics',
      text: 'Upload your circuit current-budget calculations before Friday motor testing.',
      createdAt: new Date().toISOString(),
    },
  ],
  marketplaceItems: [
    {
      id: 'mk4_1',
      title: 'Differential Equations & Control Systems Problem Pack',
      category: 'Mathematics',
      author: 'SCARVEX Academic Press',
      downloads: 64,
      summary: '40 graded ODE problems with Laplace transforms and stability proofs.',
    },
    {
      id: 'mk4_2',
      title: 'ESP32 + Sensor Fusion Lab Blueprint',
      category: 'Robotics',
      author: 'Mechatronics Guild',
      downloads: 49,
      summary: 'Complete I2C pinout diagrams, Kalman intro, and bench validation checklist.',
    },
  ],
  notifications: [
    {
      id: 'nt_1',
      title: 'SCARVEX Ecosystem Ready',
      body: 'All modules across AI Intelligence, Education, Robotics, Creative Studio, and Platform Ecosystem are live.',
      category: 'System',
      read: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'nt_2',
      title: 'Scheduled Workflow Armed',
      body: 'Morning Formula & Weak-Topic Briefing is enabled in AI Intelligence > Workflow Scheduler.',
      category: 'Workflow',
      read: false,
      createdAt: new Date().toISOString(),
    },
  ],
};

function keyFor(uid: string | null | undefined): string {
  return `scarvex_v40_store_${(uid || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function loadV40Store(uid: string | null | undefined): V40StoreState {
  if (typeof window === 'undefined') return DEFAULT_V40_STATE;
  try {
    const raw = localStorage.getItem(keyFor(uid));
    if (!raw) return DEFAULT_V40_STATE;
    const parsed = JSON.parse(raw) as Partial<V40StoreState>;
    return {
      ...DEFAULT_V40_STATE,
      ...parsed,
      contextMemory: Array.isArray(parsed.contextMemory) ? parsed.contextMemory : DEFAULT_V40_STATE.contextMemory,
      workflows: Array.isArray(parsed.workflows) ? parsed.workflows : DEFAULT_V40_STATE.workflows,
      syllabusChapters: Array.isArray(parsed.syllabusChapters) ? parsed.syllabusChapters : DEFAULT_V40_STATE.syllabusChapters,
      roboticsProjects: Array.isArray(parsed.roboticsProjects) ? parsed.roboticsProjects : DEFAULT_V40_STATE.roboticsProjects,
      knowledgeDb: Array.isArray(parsed.knowledgeDb) ? parsed.knowledgeDb : DEFAULT_V40_STATE.knowledgeDb,
      portfolioProjects: Array.isArray(parsed.portfolioProjects) ? parsed.portfolioProjects : DEFAULT_V40_STATE.portfolioProjects,
      collabMessages: Array.isArray(parsed.collabMessages) ? parsed.collabMessages : DEFAULT_V40_STATE.collabMessages,
      marketplaceItems: Array.isArray(parsed.marketplaceItems) ? parsed.marketplaceItems : DEFAULT_V40_STATE.marketplaceItems,
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : DEFAULT_V40_STATE.notifications,
    };
  } catch {
    return DEFAULT_V40_STATE;
  }
}

export function saveV40Store(uid: string | null | undefined, state: V40StoreState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(keyFor(uid), JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function clearV40Store(uid: string | null | undefined): V40StoreState {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(keyFor(uid));
    } catch {
      // ignore
    }
  }
  return DEFAULT_V40_STATE;
}

export function makeV40Id(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
