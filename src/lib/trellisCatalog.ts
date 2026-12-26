import type {
  Provider3DCapabilities,
  TrellisCheckpointId,
  TrellisCheckpointInfo,
  TrellisGenerationSettings,
  TrellisLicenseAuditItem,
  TrellisOutputFormat,
} from '../types/trellis3d.ts';

export const TRELLIS_REPOSITORY_URL = 'https://github.com/microsoft/TRELLIS';

export const TRELLIS_NO_GPU_MESSAGE = '3D AI Engine: Ready for Backend Connection';

export const TRELLIS_NO_GPU_DETAIL =
  'Connect a compatible Linux NVIDIA GPU backend (16 GB+ VRAM with CUDA) running the Microsoft TRELLIS worker to enable live 3D generation. No fake models or simulated progress are produced while disconnected.';

export const TRELLIS_LICENSE_NOTICE =
  'Core Microsoft TRELLIS code & official model weights are MIT-licensed. Optional/transitively used GPU dependencies (nvdiffrast, kaolin, Meta DINOv2/DINOv3, flash-attn, spconv, diffoctreerast, mipgaussian) carry separate licenses and must be reviewed individually before commercial deployment.';

export const TRELLIS_CHECKPOINTS: TrellisCheckpointInfo[] = [
  {
    id: 'TRELLIS-image-large',
    hfRepo: 'microsoft/TRELLIS-image-large',
    label: 'TRELLIS Image-Large (~1.2B)',
    mode: 'image_to_3d',
    paramsApprox: '1.2B parameters (includes VAEs)',
    minVramGb: 16,
    license: 'MIT (weights) — review runtime CUDA dependencies',
    recommended: true,
    notes:
      'Primary official Image-to-3D checkpoint. Microsoft recommends generating a clean reference image first and reconstructing with TRELLIS-image-large for highest geometric fidelity.',
  },
  {
    id: 'TRELLIS-text-xlarge',
    hfRepo: 'microsoft/TRELLIS-text-xlarge',
    label: 'TRELLIS Text-XLarge (~2.0B)',
    mode: 'text_to_3d',
    paramsApprox: '2.0B parameters',
    minVramGb: 24,
    license: 'MIT (weights) — review runtime CUDA dependencies',
    recommended: false,
    notes: 'Largest direct Text-to-3D checkpoint for detailed prompts on high-VRAM GPUs (24 GB+ recommended).',
  },
  {
    id: 'TRELLIS-text-large',
    hfRepo: 'microsoft/TRELLIS-text-large',
    label: 'TRELLIS Text-Large (~1.1B)',
    mode: 'text_to_3d',
    paramsApprox: '1.1B parameters',
    minVramGb: 16,
    license: 'MIT (weights) — review runtime CUDA dependencies',
    recommended: false,
    notes: 'Balanced direct Text-to-3D model suitable for 16 GB+ NVIDIA GPUs.',
  },
  {
    id: 'TRELLIS-text-base',
    hfRepo: 'microsoft/TRELLIS-text-base',
    label: 'TRELLIS Text-Base (~342M)',
    mode: 'text_to_3d',
    paramsApprox: '342M parameters',
    minVramGb: 16,
    license: 'MIT (weights) — review runtime CUDA dependencies',
    recommended: false,
    notes: 'Fastest direct Text-to-3D model for rapid draft prototyping once a GPU worker is attached.',
  },
];

export const TRELLIS_CAPABILITIES: Provider3DCapabilities = {
  providerId: 'microsoft-trellis',
  displayName: 'Microsoft TRELLIS',
  repositoryUrl: TRELLIS_REPOSITORY_URL,
  supportedModes: ['text_to_3d', 'image_to_3d'],
  supportedFormats: ['glb', 'obj', 'ply'],
  checkpoints: TRELLIS_CHECKPOINTS.map((c) => c.id),
  minVramGb: 16,
  supportsCancellation: true,
};

export const TRELLIS_LICENSE_AUDIT: TrellisLicenseAuditItem[] = [
  {
    id: 'trellis-core',
    component: 'microsoft/TRELLIS (Code & Model Weights)',
    maintainer: 'Microsoft',
    license: 'MIT License',
    commercialRisk: 'low',
    summary:
      'Core repository code and official TRELLIS checkpoints are distributed under the permissive MIT License with copyright notice retention.',
    sourceUrl: 'https://github.com/microsoft/TRELLIS/blob/main/LICENSE',
  },
  {
    id: 'nvdiffrast',
    component: 'nvdiffrast / nvdiffrec',
    maintainer: 'NVIDIA',
    license: 'NVIDIA Source Code License (non-commercial clauses)',
    commercialRisk: 'restricted',
    summary:
      'Used in GLB baking/differentiable rasterization pipelines. Verify commercial licensing or substitute an MIT/Apache mesh baker before paid SaaS launch.',
    sourceUrl: 'https://github.com/NVlabs/nvdiffrast/blob/main/LICENSE.txt',
  },
  {
    id: 'kaolin',
    component: 'kaolin',
    maintainer: 'NVIDIA',
    license: 'NVIDIA Source Code License / Kaolin Terms',
    commercialRisk: 'review_required',
    summary:
      'Optional 3D geometry helper used by certain research scripts. Review redistribution and commercial SaaS terms before bundling in worker containers.',
    sourceUrl: 'https://github.com/NVIDIAGameWorks/kaolin/blob/master/LICENSE',
  },
  {
    id: 'dinov2-v3',
    component: 'Meta DINOv2 / DINOv3 Vision Backbones',
    maintainer: 'Meta AI',
    license: 'Meta DINO Model License (varies by version)',
    commercialRisk: 'review_required',
    summary:
      'Feature extractor used during Image-to-3D encoding. Check the exact Hugging Face model card license for the downloaded checkpoint (DINOv2 Apache-2.0 vs newer DINO terms).',
    sourceUrl: 'https://github.com/facebookresearch/dinov2/blob/main/LICENSE',
  },
  {
    id: 'flash-attn-spconv',
    component: 'flash-attn / xformers / spconv',
    maintainer: 'Dao-AILab / Meta / Traveller59',
    license: 'BSD-3-Clause / Apache-2.0 (mixed)',
    commercialRisk: 'low',
    summary:
      'GPU acceleration kernels with permissive open-source licenses; retain notices in container bill of materials (SBOM).',
    sourceUrl: 'https://github.com/Dao-AILab/flash-attention/blob/main/LICENSE',
  },
  {
    id: 'diffoctreerast-mipgaussian',
    component: 'diffoctreerast / diff-gaussian-rasterization (mipgaussian)',
    maintainer: 'Third-party research authors',
    license: 'Custom / Research-Only terms on select submodules',
    commercialRisk: 'restricted',
    summary:
      'Gaussian splat and octree rasterizers may include non-commercial clauses. Audit exact submodule LICENSE files inside the GPU worker image before commercial release.',
    sourceUrl: 'https://github.com/microsoft/TRELLIS#license',
  },
];

export type TrellisSpeedPresetId = 'lightning' | 'balanced' | 'quality';

export interface TrellisSpeedPreset {
  id: TrellisSpeedPresetId;
  label: string;
  description: string;
  sparseSteps: number;
  sparseGuidance: number;
  slatSteps: number;
  slatGuidance: number;
  simplifyRatio: number;
  textureResolution: 512 | 1024 | 2048;
  recommendedTextCheckpoint: TrellisCheckpointId;
  recommendedImageCheckpoint: TrellisCheckpointId;
}

export const TRELLIS_SPEED_PRESETS: TrellisSpeedPreset[] = [
  {
    id: 'lightning',
    label: 'Lightning',
    description: '6/6 steps · 512 px · fastest GPU turnaround',
    sparseSteps: 6,
    sparseGuidance: 6.5,
    slatSteps: 6,
    slatGuidance: 3.0,
    simplifyRatio: 0.9,
    textureResolution: 512,
    recommendedTextCheckpoint: 'TRELLIS-text-base',
    recommendedImageCheckpoint: 'TRELLIS-image-large',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    description: '12/12 steps · 1024 px · standard fidelity',
    sparseSteps: 12,
    sparseGuidance: 7.5,
    slatSteps: 12,
    slatGuidance: 3.0,
    simplifyRatio: 0.95,
    textureResolution: 1024,
    recommendedTextCheckpoint: 'TRELLIS-text-large',
    recommendedImageCheckpoint: 'TRELLIS-image-large',
  },
  {
    id: 'quality',
    label: 'Quality',
    description: '25/25 steps · 2048 px · maximum detail',
    sparseSteps: 25,
    sparseGuidance: 7.5,
    slatSteps: 25,
    slatGuidance: 3.5,
    simplifyRatio: 0.97,
    textureResolution: 2048,
    recommendedTextCheckpoint: 'TRELLIS-text-xlarge',
    recommendedImageCheckpoint: 'TRELLIS-image-large',
  },
];

export const DEFAULT_TRELLIS_SETTINGS: TrellisGenerationSettings = {
  checkpoint: 'TRELLIS-image-large',
  outputFormat: 'glb',
  seed: 42,
  sparseSteps: 6,
  sparseGuidance: 6.5,
  slatSteps: 6,
  slatGuidance: 3.0,
  simplifyRatio: 0.9,
  textureResolution: 512,
  preprocessRemoveBg: true,
};

const VALID_CHECKPOINTS = new Set<TrellisCheckpointId>(TRELLIS_CHECKPOINTS.map((c) => c.id));
const VALID_FORMATS = new Set<TrellisOutputFormat>(['glb', 'obj', 'ply']);
const VALID_TEX_RES = new Set<number>([512, 1024, 2048]);

export function validateTrellisPrompt(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Prompt must be text.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length < 3) {
    return { ok: false, error: 'Enter at least 3 characters describing the 3D object.' };
  }
  if (trimmed.length > 800) {
    return { ok: false, error: 'Prompt must be 800 characters or fewer.' };
  }
  return { ok: true, value: trimmed };
}

export function sanitizeTrellisSettings(
  raw: Partial<TrellisGenerationSettings> | undefined,
  mode: 'text_to_3d' | 'image_to_3d',
): TrellisGenerationSettings {
  const defaultCheckpoint: TrellisCheckpointId =
    mode === 'image_to_3d' ? 'TRELLIS-image-large' : 'TRELLIS-text-large';
  const requestedCheckpoint = raw?.checkpoint as TrellisCheckpointId;
  const checkpoint =
    requestedCheckpoint && VALID_CHECKPOINTS.has(requestedCheckpoint)
      ? requestedCheckpoint
      : defaultCheckpoint;

  const requestedFormat = raw?.outputFormat as TrellisOutputFormat;
  const outputFormat: TrellisOutputFormat =
    requestedFormat && VALID_FORMATS.has(requestedFormat) ? requestedFormat : 'glb';

  const clampInt = (val: unknown, min: number, max: number, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  };
  const clampFloat = (val: unknown, min: number, max: number, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Number(n.toFixed(2))));
  };

  const texRes = Number(raw?.textureResolution);
  const textureResolution: 512 | 1024 | 2048 = VALID_TEX_RES.has(texRes)
    ? (texRes as 512 | 1024 | 2048)
    : 1024;

  return {
    checkpoint,
    outputFormat,
    seed: clampInt(raw?.seed, 0, 2_147_483_647, DEFAULT_TRELLIS_SETTINGS.seed),
    sparseSteps: clampInt(raw?.sparseSteps, 4, 50, DEFAULT_TRELLIS_SETTINGS.sparseSteps),
    sparseGuidance: clampFloat(raw?.sparseGuidance, 1.0, 20.0, DEFAULT_TRELLIS_SETTINGS.sparseGuidance),
    slatSteps: clampInt(raw?.slatSteps, 4, 50, DEFAULT_TRELLIS_SETTINGS.slatSteps),
    slatGuidance: clampFloat(raw?.slatGuidance, 1.0, 20.0, DEFAULT_TRELLIS_SETTINGS.slatGuidance),
    simplifyRatio: clampFloat(raw?.simplifyRatio, 0.5, 0.99, DEFAULT_TRELLIS_SETTINGS.simplifyRatio),
    textureResolution,
    preprocessRemoveBg: raw?.preprocessRemoveBg !== false,
  };
}

export function buildTrellisStoragePaths(ownerId: string, projectId: string, format: TrellisOutputFormat) {
  const safeUid = ownerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'unknown';
  const safePid = projectId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'project';
  return {
    inputImageStoragePath: `users/${safeUid}/trellis/${safePid}/input.png`,
    modelStoragePath: `users/${safeUid}/trellis/${safePid}/model.${format}`,
  };
}

export function getCheckpointInfo(id: TrellisCheckpointId): TrellisCheckpointInfo | undefined {
  return TRELLIS_CHECKPOINTS.find((c) => c.id === id);
}
