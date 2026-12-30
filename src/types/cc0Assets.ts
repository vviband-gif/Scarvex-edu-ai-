export const CC0_LIBRARY_CATEGORIES = [
  'Science & Biology',
  'Human Anatomy',
  'Physics',
  'Chemistry',
  'Engineering',
  'Robotics',
  'Space & Astronomy',
  'Architecture',
  'Mathematics',
  'Geography',
  'Educational Objects',
  'AI-Generated Models',
] as const;

export type Cc0LibraryCategory = (typeof CC0_LIBRARY_CATEGORIES)[number];

export type Cc0AssetSource =
  | 'polyhaven'
  | 'ambientcg'
  | 'kenney'
  | 'builtin'
  | 'ai_generated'
  | 'local_import';

export type AssetLicenseId =
  | 'CC0-1.0'
  | 'CC-BY-4.0'
  | 'SCARVEX-BUILTIN'
  | 'AI-GENERATED'
  | 'USER-ORIGINAL'
  | 'UNKNOWN'
  | 'INCOMPATIBLE';

export interface AssetLicenseMetadata {
  licenseId: AssetLicenseId;
  licenseName: string;
  licenseVersion: string;
  creator: string;
  sourceUrl: string;
  attributionRequired: boolean;
  attributionText: string;
  commercialUse: boolean;
  modificationsAllowed: boolean;
  verified: boolean;
  verifiedAtMs: number;
  notes?: string;
}

export type Cc0AssetFormat = 'gltf' | 'glb' | 'obj' | 'zip' | 'hdr' | 'exr' | 'blend' | 'procedural';

export type PolyHavenAssetType = 'models' | 'textures' | 'hdris';

export type AmbientCgAssetType = 'Material' | 'HDRI' | 'Terrain' | 'Decal' | 'Atlas';

export type RenderQualityMode = 'low' | 'high';

export type ViewerBackgroundMode = 'obsidian' | 'charcoal' | 'studio-light' | 'grid';

export interface Cc0AssetRecord {
  id: string;
  externalId: string;
  name: string;
  description: string;
  source: Cc0AssetSource;
  category: Cc0LibraryCategory;
  tags: string[];
  thumbnailUrl?: string;
  format: Cc0AssetFormat;
  assetKind: 'model' | 'material' | 'hdri' | 'terrain' | 'pack' | 'simulation';
  polycount?: number;
  dimensionsMm?: [number, number, number];
  maxResolution?: string;
  downloadCount?: number;
  fileSizeBytes?: number;
  /** Proxy-safe download/preview URL if directly downloadable */
  downloadUrl?: string;
  /** Interactive glTF/GLB URL (lazy-loaded on demand only) */
  previewModelUrl?: string;
  /** Optional alternate resolution download/preview options */
  resolutions?: Array<{
    label: string;
    sizeBytes?: number;
    previewUrl?: string;
    downloadUrl?: string;
    format: Cc0AssetFormat;
  }>;
  /** True only for Poly Haven / ambientCG / Kenney CC0 1.0 records */
  downloadPermitted: boolean;
  /** Required platform credit text (e.g. "Powered by Poly Haven") */
  sourceCredit?: string;
  /** Optional link to built-in SCARVEX 3D experiment */
  linkedExperimentId?: string;
  /** Required license verification metadata */
  license: AssetLicenseMetadata;
  savedAtMs?: number;
}

export interface KenneyPackEntry {
  id: string;
  name: string;
  category: Cc0LibraryCategory;
  description: string;
  assetCountLabel: string;
  formats: string[];
  officialUrl: string;
  tags: string[];
}

export interface LicenseVerificationResult {
  accepted: boolean;
  isCc0: boolean;
  isOpenLicense: boolean;
  reasons: string[];
  badgeLabel: string;
}

export interface Cc0ModelStats {
  meshes: number;
  triangles: number;
  vertices: number;
  dimensionsLabel: string;
  sourceLabel: string;
}
