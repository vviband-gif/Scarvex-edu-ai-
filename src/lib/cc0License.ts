import {
  CC0_LIBRARY_CATEGORIES,
  type AssetLicenseId,
  type AssetLicenseMetadata,
  type Cc0AssetRecord,
  type Cc0AssetSource,
  type Cc0LibraryCategory,
  type KenneyPackEntry,
  type LicenseVerificationResult,
} from '../types/cc0Assets.ts';

export { CC0_LIBRARY_CATEGORIES };

export const ALLOWED_CC0_PROXY_HOSTS = [
  'dl.polyhaven.org',
  'cdn.polyhaven.org',
  'ambientcg.com',
  'acg-media.struffelproductions.com',
] as const;

export const MAX_LOCAL_MODEL_BYTES = 15 * 1024 * 1024; // 15 MB browser safety cap
export const MAX_SAVED_LIBRARY_ITEMS = 60;

export const LICENSE_PRESETS: Record<
  AssetLicenseId,
  {
    label: string;
    version: string;
    commercialUseDefault: boolean;
    modificationsDefault: boolean;
    attributionRequiredDefault: boolean;
    summary: string;
    blocked: boolean;
  }
> = {
  'CC0-1.0': {
    label: 'Creative Commons Zero (CC0 1.0)',
    version: '1.0 Universal',
    commercialUseDefault: true,
    modificationsDefault: true,
    attributionRequiredDefault: false,
    summary: 'Public domain dedication. Free to use, modify, download, and redistribute for educational or commercial projects.',
    blocked: false,
  },
  'CC-BY-4.0': {
    label: 'Creative Commons Attribution (CC BY 4.0)',
    version: '4.0 International',
    commercialUseDefault: true,
    modificationsDefault: true,
    attributionRequiredDefault: true,
    summary: 'Open license permitting commercial use and modification provided the original creator and source are credited.',
    blocked: false,
  },
  'USER-ORIGINAL': {
    label: 'User Original / Self-Authored',
    version: 'Owner-Supplied',
    commercialUseDefault: true,
    modificationsDefault: true,
    attributionRequiredDefault: false,
    summary: 'Created by the importing student or educator. Not labeled as CC0 unless explicitly dedicated.',
    blocked: false,
  },
  'SCARVEX-BUILTIN': {
    label: 'SCARVEX EDU AI Built-in Simulation',
    version: 'App Procedural',
    commercialUseDefault: false,
    modificationsDefault: false,
    attributionRequiredDefault: true,
    summary: 'Built-in procedural Three.js model authored for SCARVEX EDU AI. Distinct from CC0 external assets.',
    blocked: false,
  },
  'AI-GENERATED': {
    label: 'AI-Generated 3D Blueprint (Not CC0)',
    version: 'Generated Output',
    commercialUseDefault: false,
    modificationsDefault: true,
    attributionRequiredDefault: true,
    summary: 'Procedurally assembled from AI output inside SCARVEX. Never labeled as CC0 1.0.',
    blocked: false,
  },
  UNKNOWN: {
    label: 'Unknown / Unverified License',
    version: 'Unknown',
    commercialUseDefault: false,
    modificationsDefault: false,
    attributionRequiredDefault: true,
    summary: 'Assets with unknown or unverified licenses cannot be imported into the verified 3D library.',
    blocked: true,
  },
  INCOMPATIBLE: {
    label: 'Incompatible (NC / ND / Proprietary)',
    version: 'Restricted',
    commercialUseDefault: false,
    modificationsDefault: false,
    attributionRequiredDefault: true,
    summary: 'Non-Commercial, No-Derivatives, or restricted proprietary assets are blocked from import.',
    blocked: true,
  },
};

export function isSafeCc0ExternalUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isAllowedCc0ProxyUrl(raw: string): boolean {
  if (!isSafeCc0ExternalUrl(raw)) return false;
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.toLowerCase();
    return (ALLOWED_CC0_PROXY_HOSTS as readonly string[]).includes(host);
  } catch {
    return false;
  }
}

const RESTRICTED_LICENSE_REGEX = /\b(non[-\s]?commercial|cc\s+by[-\s]?nc|no[-\s]?deriv|cc\s+by[-\s]?nd|all rights reserved|editorial only|proprietary|sf3d|hunyuan)\b/i;

/**
 * Strictly validates an asset's license metadata.
 * - Accepts CC0 1.0 Universal (requires creator + safe source URL).
 * - Accepts CC BY 4.0 (requires creator + safe source URL + attribution text + commercial/mod flags).
 * - Allows SCARVEX-BUILTIN / AI-GENERATED / USER-ORIGINAL ONLY with honest non-CC0 badges.
 * - Rejects UNKNOWN, INCOMPATIBLE, NC/ND claims, or incomplete attribution records.
 */
export function verifyAssetLicense(meta: Partial<AssetLicenseMetadata>): LicenseVerificationResult {
  const reasons: string[] = [];
  const licenseId = meta.licenseId ?? 'UNKNOWN';
  const combinedText = `${meta.licenseName ?? ''} ${meta.licenseVersion ?? ''} ${meta.notes ?? ''}`;

  if (licenseId === 'UNKNOWN') {
    reasons.push('License is unknown or unverified. Please choose a verified license before importing.');
    return {
      accepted: false,
      isCc0: false,
      isOpenLicense: false,
      reasons,
      badgeLabel: 'Blocked · Unknown License',
    };
  }

  if (licenseId === 'INCOMPATIBLE') {
    reasons.push('Asset license is marked incompatible (Non-Commercial, No-Derivatives, or Proprietary).');
    return {
      accepted: false,
      isCc0: false,
      isOpenLicense: false,
      reasons,
      badgeLabel: 'Blocked · Incompatible License',
    };
  }

  if (licenseId === 'CC0-1.0' || licenseId === 'CC-BY-4.0') {
    if (RESTRICTED_LICENSE_REGEX.test(combinedText)) {
      reasons.push('License notes mention restricted terms (NC, ND, proprietary, or revenue caps) that conflict with CC0 / CC BY 4.0.');
    }
    if (!meta.commercialUse) {
      reasons.push('CC0 1.0 and CC BY 4.0 require commercial-use permission.');
    }
    if (!meta.modificationsAllowed) {
      reasons.push('CC0 1.0 and CC BY 4.0 require modification/derivative permission.');
    }
    if (!meta.creator || !meta.creator.trim()) {
      reasons.push('Original creator or rights-holder name is required.');
    }
    if (!meta.sourceUrl || !isSafeCc0ExternalUrl(meta.sourceUrl)) {
      reasons.push('A valid HTTPS source URL is required for license verification.');
    }
    if (licenseId === 'CC-BY-4.0') {
      if (!meta.attributionRequired) {
        reasons.push('CC BY 4.0 assets must have attribution marked as required.');
      }
      if (!meta.attributionText || meta.attributionText.trim().length < 5) {
        reasons.push('CC BY 4.0 requires explicit attribution text crediting the creator and license.');
      }
    }
  }

  if (licenseId === 'USER-ORIGINAL') {
    if (!meta.creator || !meta.creator.trim()) {
      reasons.push('Enter the author/owner name for a self-authored model.');
    }
  }

  const accepted = reasons.length === 0;
  const isCc0 = accepted && licenseId === 'CC0-1.0';
  const isOpenLicense = accepted && (licenseId === 'CC0-1.0' || licenseId === 'CC-BY-4.0');

  let badgeLabel = 'Unverified';
  if (!accepted) {
    badgeLabel = 'Rejected · Verification Failed';
  } else if (licenseId === 'CC0-1.0') {
    badgeLabel = 'CC0 1.0';
  } else if (licenseId === 'CC-BY-4.0') {
    badgeLabel = 'CC BY 4.0';
  } else if (licenseId === 'SCARVEX-BUILTIN') {
    badgeLabel = 'SCARVEX Built-in';
  } else if (licenseId === 'AI-GENERATED') {
    badgeLabel = 'AI-Generated · Not CC0';
  } else if (licenseId === 'USER-ORIGINAL') {
    badgeLabel = 'User Original';
  }

  return { accepted, isCc0, isOpenLicense, reasons, badgeLabel };
}

export function buildPolyHavenLicense(assetId: string, authors: string[]): AssetLicenseMetadata {
  const creator = authors.length > 0 ? authors.join(', ') : 'Poly Haven Contributors';
  return {
    licenseId: 'CC0-1.0',
    licenseName: 'Creative Commons Zero',
    licenseVersion: '1.0 Universal',
    creator,
    sourceUrl: `https://polyhaven.com/a/${encodeURIComponent(assetId)}`,
    attributionRequired: false,
    attributionText: 'Powered by Poly Haven (CC0 1.0 Universal)',
    commercialUse: true,
    modificationsAllowed: true,
    verified: true,
    verifiedAtMs: Date.now(),
    notes: 'Asset is CC0 1.0. Poly Haven API guidelines request displaying "Powered by Poly Haven".',
  };
}

export function buildAmbientCgLicense(assetId: string, shortLink?: string): AssetLicenseMetadata {
  const safeUrl =
    shortLink && isSafeCc0ExternalUrl(shortLink)
      ? shortLink
      : `https://ambientcg.com/a/${encodeURIComponent(assetId)}`;
  return {
    licenseId: 'CC0-1.0',
    licenseName: 'Creative Commons Zero',
    licenseVersion: '1.0 Universal',
    creator: 'ambientCG (Lennart Demes)',
    sourceUrl: safeUrl,
    attributionRequired: false,
    attributionText: 'Sourced from ambientCG (CC0 1.0 Universal)',
    commercialUse: true,
    modificationsAllowed: true,
    verified: true,
    verifiedAtMs: Date.now(),
    notes: 'CC0 1.0 Public Domain asset fetched from the official ambientCG v2 API.',
  };
}

export function buildKenneyLicense(packUrl: string): AssetLicenseMetadata {
  return {
    licenseId: 'CC0-1.0',
    licenseName: 'Creative Commons Zero',
    licenseVersion: '1.0 Universal',
    creator: 'Kenney (kenney.nl)',
    sourceUrl: packUrl,
    attributionRequired: false,
    attributionText: 'Kenney Assets (CC0 1.0 Universal)',
    commercialUse: true,
    modificationsAllowed: true,
    verified: true,
    verifiedAtMs: Date.now(),
    notes: 'Verify the bundled LICENSE.txt inside the official Kenney ZIP before importing.',
  };
}

export function buildBuiltinLicense(experimentId: string): AssetLicenseMetadata {
  return {
    licenseId: 'SCARVEX-BUILTIN',
    licenseName: 'SCARVEX EDU AI Built-in Simulation',
    licenseVersion: 'Procedural v1',
    creator: 'SCARVEX EDU AI',
    sourceUrl: `https://scarvexeduai.ai.studio/?lab=${encodeURIComponent(experimentId)}`,
    attributionRequired: true,
    attributionText: 'SCARVEX EDU AI Built-in 3D Simulation (Not CC0)',
    commercialUse: false,
    modificationsAllowed: false,
    verified: true,
    verifiedAtMs: Date.now(),
    notes: 'Procedural Three.js educational scene built inside SCARVEX EDU AI. Not a CC0 asset.',
  };
}

export function buildAiGeneratedLicense(title: string): AssetLicenseMetadata {
  return {
    licenseId: 'AI-GENERATED',
    licenseName: 'AI-Generated 3D Blueprint',
    licenseVersion: 'Procedural Output',
    creator: 'User Prompt + SCARVEX AI 3D Studio',
    sourceUrl: 'https://scarvexeduai.ai.studio/#lab3d-ai-studio',
    attributionRequired: true,
    attributionText: `AI-Generated procedural blueprint "${title}" — not CC0 1.0.`,
    commercialUse: false,
    modificationsAllowed: true,
    verified: true,
    verifiedAtMs: Date.now(),
    notes: 'AI-generated outputs are NOT labeled as CC0 1.0.',
  };
}

/**
 * Maps raw asset names, tags, and upstream categories into the 12 SCARVEX 3D Library categories.
 */
export function classifyAssetToCategory(
  name: string,
  tags: string[] = [],
  rawCategories: string[] = [],
  source: Cc0AssetSource = 'polyhaven',
): Cc0LibraryCategory {
  if (source === 'ai_generated') return 'AI-Generated Models';
  const hay = `${name} ${tags.join(' ')} ${rawCategories.join(' ')}`.toLowerCase();

  if (/\b(skull|skeleton|heart|brain|lung|organ|bone|anatomy|torso|hand|eye|rib|spine|muscle)\b/.test(hay)) {
    return 'Human Anatomy';
  }
  if (/\b(robot|droid|servo|mech|automation|actuator|rover|drone|cyber|sci-?fi|bot)\b/.test(hay)) {
    return 'Robotics';
  }
  if (/\b(space|planet|moon|asteroid|rocket|satellite|telescope|observatory|solar|galaxy|star|mars|lunar|crater|orbit|cosmos)\b/.test(hay)) {
    return 'Space & Astronomy';
  }
  if (/\b(beaker|flask|vial|bottle|potion|lab\s*glass|test\s*tube|chemical|molecule|acid|crystal|mineral|atom)\b/.test(hay)) {
    return 'Chemistry';
  }
  if (/\b(cell|plant|leaf|fern|tree|moss|flower|mushroom|biology|nature|flora|ivy|vine|grass|forest|foliage|bark|coral|fauna|seed)\b/.test(hay)) {
    return 'Science & Biology';
  }
  if (/\b(pendulum|lens|prism|optics|magnet|coil|wave|light|lamp|lantern|bulb|mirror|camera|clock|scale|balance|compass|gyro)\b/.test(hay)) {
    return 'Physics';
  }
  if (/\b(gear|wrench|hammer|drill|engine|motor|turbine|bolt|nut|pipe|valve|industrial|machine|tool|barrel|anvil|metal|circuit|electronic|radio|meter|conveyor)\b/.test(hay)) {
    return 'Engineering';
  }
  if (/\b(polyhedron|cube|sphere|cone|torus|geometry|grid|measure|ruler|prototype|checker|tile|pattern|math)\b/.test(hay)) {
    return 'Mathematics';
  }
  if (/\b(terrain|rock|cliff|mountain|canyon|volcano|earth|globe|map|river|sand|desert|stone|gravel|mud|soil|beach|snow|ice|ground|landscape)\b/.test(hay)) {
    return 'Geography';
  }
  if (/\b(building|house|wall|brick|concrete|roof|door|window|column|arch|castle|bridge|facade|temple|stairs|city|urban|floor|marble|plaster|architecture|room|tower|fence|pillar)\b/.test(hay)) {
    return 'Architecture';
  }
  return 'Educational Objects';
}

/**
 * Curated directory of official Kenney Assets CC0 1.0 3D packs.
 * Kenney does not publish an official public REST API, so SCARVEX links directly
 * to official pack pages and never scrapes download links.
 */
export const KENNEY_CC0_PACKS: KenneyPackEntry[] = [
  {
    id: 'kenney-space-kit',
    name: 'Space Kit',
    category: 'Space & Astronomy',
    description: 'Modular spacecraft, satellites, rovers, craters, launch pads, and solar panels for astronomy and orbital scenes.',
    assetCountLabel: '140+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/space-kit',
    tags: ['space', 'rocket', 'rover', 'satellite', 'cc0'],
  },
  {
    id: 'kenney-nature-kit',
    name: 'Nature Kit',
    category: 'Science & Biology',
    description: 'Trees, plants, rocks, logs, water edges, and terrain tiles for ecology, botany, and ecosystem labs.',
    assetCountLabel: '300+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/nature-kit',
    tags: ['nature', 'biology', 'ecology', 'trees', 'cc0'],
  },
  {
    id: 'kenney-city-kit-commercial',
    name: 'City Kit (Commercial)',
    category: 'Architecture',
    description: 'Clean modular commercial buildings, storefronts, and urban architecture blocks for structural design studies.',
    assetCountLabel: '70+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/city-kit-commercial',
    tags: ['architecture', 'buildings', 'urban', 'cc0'],
  },
  {
    id: 'kenney-city-kit-industrial',
    name: 'City Kit (Industrial)',
    category: 'Engineering',
    description: 'Factory halls, silos, chimneys, warehouses, and industrial structures for civil and mechanical layouts.',
    assetCountLabel: '70+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/city-kit-industrial',
    tags: ['engineering', 'industrial', 'structures', 'cc0'],
  },
  {
    id: 'kenney-city-kit-suburban',
    name: 'City Kit (Suburban)',
    category: 'Architecture',
    description: 'Residential houses, fences, driveways, and roof variations for architectural geometry and geography dioramas.',
    assetCountLabel: '60+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/city-kit-suburban',
    tags: ['architecture', 'housing', 'geography', 'cc0'],
  },
  {
    id: 'kenney-conveyor-kit',
    name: 'Conveyor Kit',
    category: 'Robotics',
    description: 'Conveyor belts, robotic arms, factory scanners, rollers, and assembly lines for automation and robotics labs.',
    assetCountLabel: '60+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/conveyor-kit',
    tags: ['robotics', 'automation', 'factory', 'engineering', 'cc0'],
  },
  {
    id: 'kenney-prototype-kit',
    name: 'Prototype Kit',
    category: 'Mathematics',
    description: 'Clean geometric shapes, ramps, arches, pillars, stairs, and reference blocks for 3D geometry and physics tests.',
    assetCountLabel: '50+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/prototype-kit',
    tags: ['math', 'geometry', 'physics', 'ramps', 'cc0'],
  },
  {
    id: 'kenney-furniture-kit',
    name: 'Furniture Kit',
    category: 'Educational Objects',
    description: 'Desks, tables, chairs, lamps, bookshelves, and classroom/interior props for spatial layout demonstrations.',
    assetCountLabel: '140+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/furniture-kit',
    tags: ['desk', 'classroom', 'interior', 'objects', 'cc0'],
  },
  {
    id: 'kenney-train-kit',
    name: 'Train Kit',
    category: 'Physics',
    description: 'Locomotives, carriages, tracks, switches, and signals for kinematics, momentum, and transport engineering.',
    assetCountLabel: '90+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/train-kit',
    tags: ['physics', 'motion', 'engineering', 'tracks', 'cc0'],
  },
  {
    id: 'kenney-watercraft-pack',
    name: 'Watercraft Pack',
    category: 'Geography',
    description: 'Boats, cargo ships, buoys, and coastal docks for oceanography, buoyancy, and trade-route geography.',
    assetCountLabel: '30+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/watercraft-pack',
    tags: ['geography', 'ocean', 'buoyancy', 'ships', 'cc0'],
  },
  {
    id: 'kenney-modular-space-kit',
    name: 'Modular Space Kit',
    category: 'Space & Astronomy',
    description: 'Interlocking orbital station corridors, airlocks, consoles, and domes for space habitat studies.',
    assetCountLabel: '100+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/modular-space-kit',
    tags: ['space', 'station', 'habitat', 'astronomy', 'cc0'],
  },
  {
    id: 'kenney-car-kit',
    name: 'Car Kit',
    category: 'Engineering',
    description: 'Low-poly vehicles including sedans, trucks, vans, and emergency vehicles for aerodynamics and motion labs.',
    assetCountLabel: '40+ 3D models',
    formats: ['GLTF', 'OBJ', 'FBX'],
    officialUrl: 'https://kenney.nl/assets/car-kit',
    tags: ['engineering', 'vehicles', 'kinematics', 'cc0'],
  },
];

function libraryStorageKey(uid?: string | null): string {
  const safeUid = (uid || 'guest').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'guest';
  return `scarvex_cc0_library_v1_${safeUid}`;
}

export function loadSavedCc0Library(uid?: string | null): Cc0AssetRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(libraryStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Cc0AssetRecord =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && item.license),
    );
  } catch {
    return [];
  }
}

export function saveCc0AssetToLibrary(
  uid: string | null | undefined,
  asset: Cc0AssetRecord,
): { ok: boolean; items: Cc0AssetRecord[]; error?: string } {
  const verification = verifyAssetLicense(asset.license);
  if (!verification.accepted) {
    return {
      ok: false,
      items: loadSavedCc0Library(uid),
      error: verification.reasons[0] || 'Asset failed license verification.',
    };
  }
  const existing = loadSavedCc0Library(uid);
  const record: Cc0AssetRecord = {
    ...asset,
    savedAtMs: Date.now(),
  };
  const next = [record, ...existing.filter((item) => item.id !== record.id)].slice(
    0,
    MAX_SAVED_LIBRARY_ITEMS,
  );
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(libraryStorageKey(uid), JSON.stringify(next));
    } catch {
      return {
        ok: false,
        items: existing,
        error: 'Local library storage is full. Remove a saved model and try again.',
      };
    }
  }
  return { ok: true, items: next };
}

export function removeSavedCc0Asset(uid: string | null | undefined, assetId: string): Cc0AssetRecord[] {
  const next = loadSavedCc0Library(uid).filter((item) => item.id !== assetId);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(libraryStorageKey(uid), JSON.stringify(next));
    } catch {
      // Ignore storage errors on delete
    }
  }
  return next;
}

export function formatBytesCompact(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
