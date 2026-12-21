export type LabSubjectId =
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'mathematics'
  | 'electronics'
  | 'robotics'
  | 'astronomy'
  | 'engineering'
  | 'environmental'
  | 'computer_science';

export type LabDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export type LabSceneFamily =
  | 'physics_projectile'
  | 'physics_incline_friction'
  | 'physics_pendulum'
  | 'physics_collision'
  | 'physics_wave'
  | 'physics_optics'
  | 'physics_electromagnetism'
  | 'physics_gravity_freefall'
  | 'chemistry_atom_bohr'
  | 'chemistry_molecule'
  | 'chemistry_titration_ph'
  | 'chemistry_gas_laws'
  | 'chemistry_reaction_balance'
  | 'biology_anatomy_heart'
  | 'biology_cell'
  | 'biology_dna'
  | 'biology_mitosis'
  | 'biology_photosynthesis'
  | 'math_surface_3d'
  | 'math_vectors_3d'
  | 'math_geometry_solids'
  | 'math_calculus_riemann'
  | 'electronics_breadboard'
  | 'robotics_rover_arm'
  | 'astronomy_solar_system'
  | 'astronomy_black_hole'
  | 'astronomy_moon_phases'
  | 'engineering_truss_bridge'
  | 'engineering_gear_train'
  | 'engineering_wind_turbine'
  | 'environmental_earth_layers'
  | 'environmental_water_cycle'
  | 'cs_sorting_3d'
  | 'cs_pathfinding_3d';

export type CameraPresetId = 'isometric' | 'front' | 'top' | 'closeup' | 'side';

export interface LabParameterDef {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  description?: string;
  options?: Array<{ value: number; label: string }>;
}

export interface LabTelemetryMetric {
  key: string;
  label: string;
  value: string;
  unit?: string;
  status?: 'nominal' | 'elevated' | 'warning';
}

export interface LabGraphPoint {
  x: number;
  y: number;
  y2?: number;
}

export interface LabGraphSeries {
  title: string;
  xLabel: string;
  yLabel: string;
  y2Label?: string;
  color: string;
  color2?: string;
  points: LabGraphPoint[];
}

export interface LabInspectionPart {
  id: string;
  name: string;
  role: string;
  description: string;
  metrics?: string;
}

export interface LabExperimentDefinition {
  id: string;
  title: string;
  subject: LabSubjectId;
  sceneFamily: LabSceneFamily;
  difficulty: LabDifficulty;
  durationMin: number;
  featured?: boolean;
  tagline: string;
  objective: string;
  theory: string;
  formula: string;
  safetyNote?: string;
  parameters: LabParameterDef[];
  procedure: string[];
  expectedObservations: string[];
  vivaQuestions: Array<{ question: string; answer: string }>;
  inspectableParts: LabInspectionPart[];
}

export interface LabSubjectMeta {
  id: LabSubjectId;
  name: string;
  shortName: string;
  description: string;
  accentHex: string;
  badgeColor: string;
  highlights: string[];
}

// ============================================================================
// ELECTRONICS & ROBOTICS 3D WORKBENCH TYPES
// ============================================================================
export type MicrocontrollerBoardType = 'arduino_uno' | 'arduino_mega' | 'esp32';

export type CircuitComponentKind =
  | 'led_red'
  | 'led_green'
  | 'led_blue'
  | 'resistor'
  | 'capacitor'
  | 'switch'
  | 'battery_9v'
  | 'dc_motor'
  | 'servo_motor'
  | 'ultrasonic'
  | 'lcd_16x2'
  | 'potentiometer';

export interface CircuitComponentItem {
  id: string;
  kind: CircuitComponentKind;
  label: string;
  pin: string; // e.g. 'D13', 'D9', 'A0', 'D7/D8', 'I2C'
  resistanceOhms?: number;
  capacitanceUf?: number;
  voltageV?: number;
  enabled: boolean;
  slotIndex: number; // 0..7 slot on breadboard
}

export interface CircuitWireItem {
  id: string;
  fromPin: string;
  toComponentId: string;
  color: string;
}

export interface ArduinoRuntimeState {
  running: boolean;
  board: MicrocontrollerBoardType;
  digitalPins: Record<number, boolean>;
  pwmPins: Record<number, number>; // 0..255
  servoAngle: number; // 0..180
  motorSpeedRpm: number; // -120..120
  roverSpeed: number; // -1..1
  roverTurn: number; // -1..1
  ultrasonicDistanceCm: number;
  lcdLine1: string;
  lcdLine2: string;
  serialLog: string[];
  totalCurrentMa: number;
  powerMw: number;
  warnings: string[];
  activeStepLine: number;
}

export interface ElectronicsWorkbenchState {
  board: MicrocontrollerBoardType;
  supplyVoltage: number;
  obstacleDistanceCm: number;
  components: CircuitComponentItem[];
  wires: CircuitWireItem[];
  code: string;
  templateId: string;
}

// ============================================================================
// PRACTICAL NOTEBOOK, SAVED SESSIONS, 3D MODEL LIBRARY & ANALYTICS
// ============================================================================
export interface LabPracticalReport {
  id: string;
  ownerId: string;
  experimentId: string;
  experimentName: string;
  subject: LabSubjectId;
  dateIso: string;
  objective: string;
  theory: string;
  formula: string;
  variablesJson: string;
  procedure: string[];
  observations: string[];
  calculations: string;
  result: string;
  conclusion: string;
  vivaNotes: Array<{ question: string; answer: string }>;
  screenshotDataUrl?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LabSavedSession {
  id: string;
  ownerId: string;
  experimentId: string;
  title: string;
  subject: LabSubjectId;
  params: Record<string, number>;
  favorite: boolean;
  notes: string;
  durationSec: number;
  lastOpenedAtMs: number;
}

export interface LabUserAnalytics {
  userId: string;
  completedExperimentIds: string[];
  subjectsExplored: LabSubjectId[];
  totalTimeSec: number;
  totalSimRuns: number;
  reportsSaved: number;
  circuitsBuilt: number;
  quizCorrect: number;
  quizTotal: number;
  updatedAtMs: number;
}

export interface Lab3DModelAsset {
  id: string;
  name: string;
  category: LabSubjectId;
  sceneFamily: LabSceneFamily;
  experimentId: string;
  summary: string;
  partsCount: number;
  difficulty: LabDifficulty;
  defaultParams: Record<string, number>;
}

export interface LabAiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestampMs: number;
}
