export type Provider3DId = 'microsoft-trellis' | (string & {});

export type TrellisCheckpointId =
  | 'TRELLIS-image-large'
  | 'TRELLIS-text-xlarge'
  | 'TRELLIS-text-large'
  | 'TRELLIS-text-base';

export type TrellisGenerationMode = 'text_to_3d' | 'image_to_3d';

export type TrellisOutputFormat = 'glb' | 'obj' | 'ply';

export type TrellisJobStatus =
  | 'backend_unavailable'
  | 'queued'
  | 'processing'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export type Scarvex3DContextModule = 'edu_ai' | 'scarvex_labs' | 'scarvex_build';

export interface TrellisCheckpointInfo {
  id: TrellisCheckpointId;
  hfRepo: string;
  label: string;
  mode: TrellisGenerationMode;
  paramsApprox: string;
  minVramGb: number;
  license: string;
  recommended: boolean;
  notes: string;
}

export interface TrellisLicenseAuditItem {
  id: string;
  component: string;
  maintainer: string;
  license: string;
  commercialRisk: 'low' | 'review_required' | 'restricted';
  summary: string;
  sourceUrl: string;
}

export interface TrellisGenerationSettings {
  checkpoint: TrellisCheckpointId;
  outputFormat: TrellisOutputFormat;
  seed: number;
  sparseSteps: number;
  sparseGuidance: number;
  slatSteps: number;
  slatGuidance: number;
  simplifyRatio: number;
  textureResolution: 512 | 1024 | 2048;
  preprocessRemoveBg: boolean;
}

export interface Provider3DCapabilities {
  providerId: Provider3DId;
  displayName: string;
  repositoryUrl: string;
  supportedModes: TrellisGenerationMode[];
  supportedFormats: TrellisOutputFormat[];
  checkpoints: TrellisCheckpointId[];
  minVramGb: number;
  supportsCancellation: boolean;
}

export interface TrellisGpuInfo {
  available: boolean;
  deviceName?: string;
  vramTotalGb?: number;
  vramFreeGb?: number;
  cudaVersion?: string;
}

export interface TrellisHealthResponse {
  connected: boolean;
  generationEnabled: boolean;
  provider: Provider3DId;
  providerName: string;
  statusMessage: string;
  backendConfigured: boolean;
  workerReachable: boolean;
  workerMode: 'unconfigured' | 'unreachable' | 'gpu_unavailable' | 'ready';
  endpointHost?: string;
  gpu?: TrellisGpuInfo;
  loadedCheckpoint?: string;
  envConfig?: {
    backendUrlConfigured: boolean;
    workerSecretConfigured: boolean;
    defaultModelConfigured: boolean;
    matchedVars: string[];
  };
  capabilities: Provider3DCapabilities;
  checkedAt: string;
  licenseNotice: string;
}

export interface TrellisGenerateRequest {
  mode: TrellisGenerationMode;
  prompt?: string;
  negativePrompt?: string;
  imageBase64?: string;
  imageMimeType?: string;
  settings: TrellisGenerationSettings;
  contextModule: Scarvex3DContextModule;
  projectTitle?: string;
}

export interface TrellisJobRecord {
  id: string;
  ownerId: string;
  provider: Provider3DId;
  mode: TrellisGenerationMode;
  contextModule: Scarvex3DContextModule;
  status: TrellisJobStatus;
  checkpoint: TrellisCheckpointId;
  outputFormat: TrellisOutputFormat;
  promptSummary: string;
  projectTitle: string;
  projectId: string;
  statusMessage: string;
  progressPercent?: number;
  outputUrl?: string;
  storagePath?: string;
  errorMessage?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TrellisProjectRecord {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  provider: Provider3DId;
  mode: TrellisGenerationMode;
  contextModule: Scarvex3DContextModule;
  checkpoint: TrellisCheckpointId;
  outputFormat: TrellisOutputFormat;
  status: 'draft_awaiting_backend' | 'queued' | 'processing' | 'ready' | 'failed';
  prompt: string;
  modelStoragePath: string;
  inputImageStoragePath: string;
  outputUrl: string;
  lastJobId: string;
  licenseNote: string;
  tags: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TrellisConnectRequest {
  backendUrl: string;
  defaultCheckpoint?: TrellisCheckpointId;
}

export interface TrellisConnectResponse {
  connected: boolean;
  generationEnabled: boolean;
  statusMessage: string;
  health: TrellisHealthResponse;
}
