export type Master3DDisciplineId =
  | 'biology_anatomy'
  | 'physics'
  | 'chemistry'
  | 'mathematics'
  | 'astronomy_space'
  | 'mechanical_eng'
  | 'electrical_electronics'
  | 'robotics_automation'
  | 'computer_science'
  | 'civil_architecture'
  | 'geography_earth'
  | 'agriculture_env'
  | 'transportation_auto'
  | 'medical_healthcare'
  | 'art_design_product'
  | 'history_archaeology'
  | 'defence_aerospace'
  | 'advanced_research';

export type AcademicLevel =
  | 'Primary (Grades 1–5)'
  | 'Middle School (Grades 6–8)'
  | 'High School (Grades 9–10)'
  | 'Intermediate / Higher Secondary (11–12)'
  | 'Undergraduate / Engineering'
  | 'Research / Postgraduate';

export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced' | 'Research';

export type CurriculumTag =
  | 'NCERT'
  | 'CBSE'
  | 'ICSE'
  | 'State Boards'
  | 'Intermediate MPC'
  | 'Intermediate BiPC'
  | 'Engineering'
  | 'University';

export type GenerationStatus =
  | 'catalog_ready'
  | 'queued'
  | 'generating'
  | 'needs_correction'
  | 'failed'
  | 'qa_review'
  | 'published_glb'
  | 'published_builtin';

export type SimulationArchetype =
  | 'mechanical_rotation'
  | 'engine_reciprocating'
  | 'robotics_articulation'
  | 'electronics_signal_flow'
  | 'orbital_mechanics'
  | 'harmonic_wave'
  | 'biological_pulse'
  | 'fluid_convection'
  | 'structural_load'
  | 'static_inspect';

export interface Master3DPart {
  mesh_name: string;
  label: string;
  description: string;
  function: string;
  material_note: string;
  connections?: string[];
}

export interface Master3DQuizQuestion {
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
}

export interface Master3DQaChecks {
  geometry_topology: 'pass' | 'pending' | 'fail';
  scale_proportion: 'pass' | 'pending' | 'fail';
  material_texture: 'pass' | 'pending' | 'fail';
  lighting_naming: 'pass' | 'pending' | 'fail';
  animation_playback: 'pass' | 'pending' | 'fail';
  glb_export_integrity: 'pass' | 'pending' | 'fail';
  desktop_mobile_render: 'pass' | 'pending' | 'fail';
  scientific_accuracy: 'pass' | 'pending' | 'fail';
}

export interface Master3DAssets {
  glb_url: string | null;
  blend_url: string | null;
  thumbnail_urls: string[];
  poly_count: number;
  file_size_bytes: number;
  builtin_experiment_id?: string;
}

export interface Master3DModel {
  id: string;
  name: string;
  slug: string;
  subject: Master3DDisciplineId;
  category: string;
  subcategory: string;
  academic_level: AcademicLevel;
  difficulty_level: DifficultyLevel;
  curriculum_tags: CurriculumTag[];
  educational_purpose: string;
  working_principle: string;
  assets: Master3DAssets;
  parts: Master3DPart[];
  interactive_controls: Array<'explode' | 'cutaway' | 'orbit' | 'part_highlight' | 'simulation' | 'hide_show' | 'isolate'>;
  animations: string[];
  simulation_config: {
    archetype: SimulationArchetype;
    is_real_physics: boolean;
    physics_note: string;
    default_speed: number;
  };
  search_keywords: string[];
  related_model_ids: string[];
  learning_objectives: string[];
  quiz_questions: Master3DQuizQuestion[];
  accuracy_status: 'verified_curriculum' | 'ai_assisted_review' | 'approximation';
  source_references: string[];
  approximation_disclosure: string;
  generation_status: GenerationStatus;
  qa_checks: Master3DQaChecks;
  sculta_pipe_hint?: string;
  popularity_score: number;
  trending_score: number;
  is_expanded?: boolean;
  created_at: number;
}

export interface Master3DDisciplineMeta {
  id: Master3DDisciplineId;
  index: number;
  name: string;
  shortName: string;
  description: string;
  accentHex: string;
  defaultSimulation: SimulationArchetype;
  defaultCurricula: CurriculumTag[];
  subcategories: string[];
}

export type PipelineStepStatus = 'pending' | 'running' | 'done' | 'failed';

export interface PipelineStepState {
  step: number;
  label: string;
  status: PipelineStepStatus;
  note?: string;
}

export interface ModelQueueJob {
  id: string;
  modelId: string;
  modelName: string;
  subject: Master3DDisciplineId;
  status: 'queued' | 'generating' | 'qa_review' | 'needs_correction' | 'completed' | 'failed';
  currentStep: number;
  steps: PipelineStepState[];
  orchestratorModel?: string;
  bpyScript?: string;
  specJson?: string;
  glbBase64?: string;
  qaApproved: boolean;
  logs: string[];
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ExtractedMeshInfo {
  meshName: string;
  vertices: number;
  triangles: number;
  materialName: string;
  dimensions: [number, number, number];
  position: [number, number, number];
  colorHex?: string;
}

export interface ModelAnalysisResult {
  identifiedName: string;
  category: string;
  discipline: Master3DDisciplineId | string;
  confidenceLabel: string;
  purpose: string;
  workingPrinciple: string;
  simulationArchetype: SimulationArchetype;
  isRealPhysics: boolean;
  physicsDisclosure: string;
  environmentPreset: 'studio' | 'day' | 'dark';
  parts: Array<{
    meshName: string;
    label: string;
    description: string;
    function: string;
    connections: string[];
    materialNote: string;
  }>;
  modelUsed: string;
  source: 'ai_orchestrated' | 'local_heuristic';
}

export interface EngineStatusReport {
  orchestrator: {
    preferredModel: 'gemini-4-neon';
    activeFallbackChain: string[];
    serverKeyConfigured: boolean;
    note: string;
  };
  scultaWasm: {
    available: boolean;
    version: string;
    keylessLocal: true;
  };
  blenderWorker: {
    available: boolean;
    mode: 'local_binary' | 'remote_worker' | 'offline_script_export';
    note: string;
  };
  hostedImageTo3d: {
    available: boolean;
    provider: string;
    note: string;
  };
}

export const PIPELINE_15_STEPS: string[] = [
  'Research real-world subject & references',
  'Generate modeling & educational spec JSON',
  'Generate Blender Python (bpy) production script',
  'Execute headless Blender geometry build',
  'Separate & name individual components',
  'Apply PBR materials & procedural textures',
  'Configure studio lighting & preview cameras',
  'Add animations, exploded view & simulations',
  'Render multi-angle preview snapshots',
  'Inspect geometry, normals & scientific accuracy',
  'Auto-repair or flag defects for regeneration',
  'Export web-optimized .glb (glTF 2.0 binary)',
  'Save editable .blend master project',
  'Attach learning objectives & quiz questions',
  'Publish validated model to SCARVEX EDU AI',
];
