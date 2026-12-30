import type { Express, Request, Response } from 'express';
import { assertSafePublicUrl, sanitizeErrorForClient } from './serverSecurity.ts';
import {
  ALLOWED_CC0_PROXY_HOSTS,
  buildAmbientCgLicense,
  buildPolyHavenLicense,
  classifyAssetToCategory,
  isAllowedCc0ProxyUrl,
} from './src/lib/cc0License.ts';
import type {
  AmbientCgAssetType,
  Cc0AssetRecord,
  Cc0LibraryCategory,
  PolyHavenAssetType,
} from './src/types/cc0Assets.ts';

const CC0_USER_AGENT =
  'SCARVEX-EDU-AI/1.0 (+https://scarvexeduai.ai.studio/; CC0 educational 3D library)';
const CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes to respect upstream rate limits
const MAX_PROXY_BYTES = 25 * 1024 * 1024; // 25 MB hard cap for downloads
const MAX_JSON_BYTES = 8 * 1024 * 1024; // 8 MB cap for catalog/glTF JSON
const UPSTREAM_TIMEOUT_MS = 18_000;

const VALID_ASSET_ID = /^[a-zA-Z0-9_-]{1,80}$/;
const VALID_CATEGORY_SLUG = /^[a-z0-9 _-]{1,40}$/;
const VALID_RES = new Set(['1k', '2k', '4k']);
const VALID_PH_TYPES = new Set<PolyHavenAssetType>(['models', 'textures', 'hdris']);
const VALID_PH_DOWNLOAD_KINDS = new Set(['blend', 'hdr', 'exr', 'diffuse']);
const VALID_AMBIENTCG_TYPES = new Set<AmbientCgAssetType>([
  'Material',
  'HDRI',
  'Terrain',
  'Decal',
  'Atlas',
]);
const VALID_AMBIENTCG_SORTS = new Set(['Popular', 'Latest', 'Downloads', 'Alphabet']);

const SAFE_PROXY_MIME_PREFIXES = [
  'model/',
  'application/octet-stream',
  'application/json',
  'application/zip',
  'application/x-zip',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
];

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const proxyRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkCc0RateLimit(req: Request, res: Response, maxPerMin: number): boolean {
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
  const key = `${ip}:${req.path}`;
  const now = Date.now();
  const entry = proxyRateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    proxyRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= maxPerMin) {
    res.status(429).json({ error: 'Too many 3D asset requests. Please wait a minute and retry.' });
    return false;
  }
  entry.count += 1;
  return true;
}

function getCached<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    cache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setCached<T>(key: string, value: T, ttlMs = CACHE_TTL_MS): void {
  if (cache.size > 200) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function fetchUpstreamJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': CC0_USER_AGENT,
        Accept: 'application/json',
      },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`Upstream API returned HTTP ${resp.status}`);
    }
    const text = await resp.text();
    if (text.length > MAX_JSON_BYTES) {
      throw new Error('Upstream JSON response exceeded safety limit.');
    }
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

interface PolyHavenRawAsset {
  name?: string;
  description?: string;
  categories?: string[];
  category?: string;
  tags?: string[];
  authors?: Record<string, string>;
  max_resolution?: [number, number];
  polycount?: number;
  dimensions?: [number, number, number];
  download_count?: number;
  thumbnail_url?: string;
}

async function loadPolyHavenCatalog(
  assetType: PolyHavenAssetType,
  phCategory?: string,
): Promise<Cc0AssetRecord[]> {
  const safeCat =
    phCategory && phCategory !== 'all' && VALID_CATEGORY_SLUG.test(phCategory.toLowerCase())
      ? phCategory.toLowerCase()
      : '';
  const cacheKey = `ph:${assetType}:${safeCat || 'all'}:v2`;
  const cached = getCached<Cc0AssetRecord[]>(cacheKey);
  if (cached) return cached;

  const qs = new URLSearchParams({ type: assetType });
  if (safeCat) qs.set('category', safeCat);
  const raw = (await fetchUpstreamJson(
    `https://api.polyhaven.com/assets?${qs.toString()}`,
  )) as Record<string, PolyHavenRawAsset>;
  const items: Cc0AssetRecord[] = [];

  for (const [id, entry] of Object.entries(raw || {})) {
    if (!VALID_ASSET_ID.test(id) || !entry || typeof entry !== 'object') continue;
    const name = String(entry.name || id.replace(/_/g, ' ')).slice(0, 140);
    const tags = Array.isArray(entry.tags)
      ? entry.tags.map((t) => String(t).slice(0, 48)).slice(0, 20)
      : [];
    const rawCats = [
      ...(Array.isArray(entry.categories) ? entry.categories.map((c) => String(c)) : []),
      ...(entry.category ? [String(entry.category)] : []),
    ];
    const authors =
      entry.authors && typeof entry.authors === 'object'
        ? Object.keys(entry.authors).slice(0, 6)
        : [];
    const thumb =
      typeof entry.thumbnail_url === 'string' && isAllowedCc0ProxyUrl(entry.thumbnail_url)
        ? entry.thumbnail_url
        : undefined;
    const maxRes =
      Array.isArray(entry.max_resolution) && entry.max_resolution.length >= 2
        ? `${entry.max_resolution[0]}×${entry.max_resolution[1]}`
        : undefined;
    const dims =
      Array.isArray(entry.dimensions) && entry.dimensions.length >= 3
        ? ([
            Math.round(Number(entry.dimensions[0]) || 0),
            Math.round(Number(entry.dimensions[1]) || 0),
            Math.round(Number(entry.dimensions[2]) || 0),
          ] as [number, number, number])
        : undefined;

    const kindLabel =
      assetType === 'textures'
        ? 'PBR texture'
        : assetType === 'hdris'
          ? 'HDRI environment'
          : '3D model';
    const assetKind: Cc0AssetRecord['assetKind'] =
      assetType === 'textures' ? 'material' : assetType === 'hdris' ? 'hdri' : 'model';
    const format: Cc0AssetRecord['format'] =
      assetType === 'hdris' ? 'hdr' : assetType === 'textures' ? 'blend' : 'gltf';

    const resolutions: Cc0AssetRecord['resolutions'] =
      assetType === 'hdris'
        ? [
            {
              label: '1K HDR',
              format: 'hdr',
              downloadUrl: `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=hdr&res=1k`,
            },
            {
              label: '2K HDR',
              format: 'hdr',
              downloadUrl: `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=hdr&res=2k`,
            },
            {
              label: '2K EXR',
              format: 'exr',
              downloadUrl: `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=exr&res=2k`,
            },
          ]
        : assetType === 'textures'
          ? [
              {
                label: '1K .blend',
                format: 'blend',
                downloadUrl: `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=blend&res=1k`,
              },
              {
                label: '2K .blend',
                format: 'blend',
                downloadUrl: `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=blend&res=2k`,
              },
              {
                label: '1K Diffuse Map',
                format: 'gltf',
                downloadUrl: `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=diffuse&res=1k`,
              },
              {
                label: '1K glTF',
                format: 'gltf',
                previewUrl: `/api/lab/cc0/polyhaven/gltf/${encodeURIComponent(id)}?res=1k`,
              },
            ]
          : [
              {
                label: '1K (Mobile / Fast)',
                format: 'gltf',
                previewUrl: `/api/lab/cc0/polyhaven/gltf/${encodeURIComponent(id)}?res=1k`,
              },
              {
                label: '2K (Desktop / High)',
                format: 'gltf',
                previewUrl: `/api/lab/cc0/polyhaven/gltf/${encodeURIComponent(id)}?res=2k`,
              },
              {
                label: '1K .blend',
                format: 'blend',
                downloadUrl: `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=blend&res=1k`,
              },
            ];

    const defaultDownloadUrl =
      assetType === 'hdris'
        ? `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=hdr&res=1k`
        : assetType === 'textures'
          ? `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=blend&res=1k`
          : `https://polyhaven.com/a/${encodeURIComponent(id)}`;

    items.push({
      id: `ph_${id}`,
      externalId: id,
      name,
      description: String(
        entry.description || `CC0 1.0 ${kindLabel} from Poly Haven (${name}).`,
      ).slice(0, 400),
      source: 'polyhaven',
      category: classifyAssetToCategory(name, tags, rawCats, 'polyhaven'),
      tags: Array.from(new Set([...rawCats.slice(0, 4), ...tags])).slice(0, 20),
      thumbnailUrl: thumb,
      format,
      assetKind,
      polycount: typeof entry.polycount === 'number' ? Math.round(entry.polycount) : undefined,
      dimensionsMm: dims,
      maxResolution: maxRes,
      downloadCount:
        typeof entry.download_count === 'number' ? Math.round(entry.download_count) : undefined,
      previewModelUrl:
        assetType === 'hdris'
          ? undefined
          : `/api/lab/cc0/polyhaven/gltf/${encodeURIComponent(id)}?res=1k`,
      downloadUrl: defaultDownloadUrl,
      resolutions,
      downloadPermitted: true,
      sourceCredit: 'Powered by Poly Haven',
      license: buildPolyHavenLicense(id, authors),
    });
  }

  items.sort((a, b) => (b.downloadCount || 0) - (a.downloadCount || 0));
  setCached(cacheKey, items);
  return items;
}

async function loadPolyHavenModelsCatalog(): Promise<Cc0AssetRecord[]> {
  return loadPolyHavenCatalog('models');
}

interface PolyHavenFileInclude {
  url?: string;
  size?: number;
}

interface PolyHavenFileEntry {
  url?: string;
  size?: number;
  include?: Record<string, PolyHavenFileInclude>;
}

interface PolyHavenFilesResponse {
  gltf?: Record<string, { gltf?: PolyHavenFileEntry }>;
  blend?: Record<string, { blend?: PolyHavenFileEntry }>;
  hdri?: Record<string, { hdr?: PolyHavenFileEntry; exr?: PolyHavenFileEntry }>;
  Diffuse?: Record<string, { jpg?: PolyHavenFileEntry; png?: PolyHavenFileEntry }>;
  Rough?: Record<string, { jpg?: PolyHavenFileEntry; png?: PolyHavenFileEntry; exr?: PolyHavenFileEntry }>;
  nor_gl?: Record<string, { jpg?: PolyHavenFileEntry; png?: PolyHavenFileEntry; exr?: PolyHavenFileEntry }>;
  AO?: Record<string, { jpg?: PolyHavenFileEntry; png?: PolyHavenFileEntry }>;
  Displacement?: Record<string, { jpg?: PolyHavenFileEntry; png?: PolyHavenFileEntry; exr?: PolyHavenFileEntry }>;
  [key: string]: unknown;
}

async function fetchPolyHavenFiles(id: string): Promise<PolyHavenFilesResponse> {
  const cacheKey = `ph:files:${id}`;
  const cached = getCached<PolyHavenFilesResponse>(cacheKey);
  if (cached) return cached;
  const data = (await fetchUpstreamJson(
    `https://api.polyhaven.com/files/${encodeURIComponent(id)}`,
  )) as PolyHavenFilesResponse;
  setCached(cacheKey, data);
  return data;
}

function rewriteGltfUrisToProxy(
  gltfJson: Record<string, unknown>,
  includeMap: Record<string, PolyHavenFileInclude>,
): Record<string, unknown> {
  const mapUri = (rawUri: unknown): string | undefined => {
    if (typeof rawUri !== 'string' || !rawUri || rawUri.startsWith('data:')) return undefined;
    const decoded = decodeURIComponent(rawUri);
    const hit = includeMap[rawUri] || includeMap[decoded];
    if (hit?.url && isAllowedCc0ProxyUrl(hit.url)) {
      return `/api/lab/cc0/proxy?url=${encodeURIComponent(hit.url)}`;
    }
    // Fallback by filename match inside include map
    const baseName = decoded.split('/').pop();
    if (baseName) {
      for (const [k, v] of Object.entries(includeMap)) {
        if (k.split('/').pop() === baseName && v?.url && isAllowedCc0ProxyUrl(v.url)) {
          return `/api/lab/cc0/proxy?url=${encodeURIComponent(v.url)}`;
        }
      }
    }
    return undefined;
  };

  const cloned = { ...gltfJson };
  if (Array.isArray(cloned.buffers)) {
    cloned.buffers = cloned.buffers.map((b) => {
      if (!b || typeof b !== 'object') return b;
      const obj = b as Record<string, unknown>;
      const rewritten = mapUri(obj.uri);
      return rewritten ? { ...obj, uri: rewritten } : obj;
    });
  }
  if (Array.isArray(cloned.images)) {
    cloned.images = cloned.images.map((img) => {
      if (!img || typeof img !== 'object') return img;
      const obj = img as Record<string, unknown>;
      const rewritten = mapUri(obj.uri);
      return rewritten ? { ...obj, uri: rewritten } : obj;
    });
  }
  return cloned;
}

interface AmbientCgDownloadItem {
  downloadLink?: string;
  fullDownloadPath?: string;
  fileName?: string;
  size?: number;
  filetype?: string;
  attribute?: string;
}

interface AmbientCgRawAsset {
  assetId?: string;
  dataType?: string;
  displayName?: string;
  displayCategory?: string;
  description?: string;
  tags?: string[];
  shortLink?: string;
  downloadCount?: number;
  previewImage?: Record<string, string>;
  downloadFolders?: {
    default?: {
      downloadFiletypeCategories?: Record<
        string,
        {
          downloads?: AmbientCgDownloadItem[];
        }
      >;
    };
  };
}

function normalizeAmbientCgAsset(raw: AmbientCgRawAsset): Cc0AssetRecord | null {
  const id = String(raw.assetId || '').trim();
  if (!VALID_ASSET_ID.test(id)) return null;
  const name = String(raw.displayName || id).slice(0, 140);
  const tags = Array.isArray(raw.tags)
    ? raw.tags.map((t) => String(t).slice(0, 48)).slice(0, 20)
    : [];
  const rawCats = raw.displayCategory ? [String(raw.displayCategory)] : [];
  const dataType = String(raw.dataType || 'Material');

  const thumbCandidate =
    raw.previewImage?.['512-WEBP'] ||
    raw.previewImage?.['512-PNG'] ||
    raw.previewImage?.['256-WEBP'] ||
    raw.previewImage?.['256-PNG'];
  const thumbnailUrl =
    thumbCandidate && isAllowedCc0ProxyUrl(thumbCandidate) ? thumbCandidate : undefined;

  const zipDownloads =
    raw.downloadFolders?.default?.downloadFiletypeCategories?.zip?.downloads ?? [];
  const resolutions = zipDownloads
    .map((d) => {
      const link = d.fullDownloadPath || d.downloadLink || '';
      if (!link || !isAllowedCc0ProxyUrl(link)) return null;
      return {
        label: String(d.attribute || d.fileName || 'ZIP').slice(0, 32),
        sizeBytes: typeof d.size === 'number' ? d.size : undefined,
        downloadUrl: `/api/lab/cc0/proxy?url=${encodeURIComponent(link)}`,
        format: 'zip' as const,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .slice(0, 6);

  // Prefer smaller 1K/2K ZIP for default download on mobile/slow connections
  const preferred =
    resolutions.find((r) => /1K/i.test(r.label)) ||
    resolutions.find((r) => /2K/i.test(r.label)) ||
    resolutions[0];

  const assetKind: Cc0AssetRecord['assetKind'] =
    dataType === 'HDRI'
      ? 'hdri'
      : dataType === 'Terrain'
        ? 'terrain'
        : 'material';

  return {
    id: `acg_${id}`,
    externalId: id,
    name,
    description: String(
      raw.description ||
        `CC0 1.0 ${dataType} asset from ambientCG (${raw.displayCategory || dataType}).`,
    ).slice(0, 400),
    source: 'ambientcg',
    category: classifyAssetToCategory(name, tags, rawCats, 'ambientcg'),
    tags,
    thumbnailUrl,
    format: 'zip',
    assetKind,
    downloadCount: typeof raw.downloadCount === 'number' ? Math.round(raw.downloadCount) : undefined,
    fileSizeBytes: preferred?.sizeBytes,
    downloadUrl: preferred?.downloadUrl,
    resolutions,
    downloadPermitted: true,
    sourceCredit: 'ambientCG (CC0 1.0)',
    license: buildAmbientCgLicense(id, raw.shortLink),
  };
}

export function registerCc0AssetRoutes(app: Express): void {
  // 1. Poly Haven CC0 3D Models Catalog (522+ real models, cached 20 min)
  app.get('/api/lab/cc0/polyhaven/models', async (req: Request, res: Response) => {
    if (!checkCc0RateLimit(req, res, 45)) return;
    try {
      const q = String(req.query.q || '').trim().toLowerCase().slice(0, 100);
      const category = String(req.query.category || '').trim() as Cc0LibraryCategory | '';
      const limit = Math.min(80, Math.max(1, Number(req.query.limit) || 24));
      const offset = Math.max(0, Number(req.query.offset) || 0);

      const all = await loadPolyHavenModelsCatalog();
      const filtered = all.filter((item) => {
        if (category && category !== ('all' as string) && item.category !== category) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q)) ||
          item.category.toLowerCase().includes(q)
        );
      });

      const page = filtered.slice(offset, offset + limit);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({
        source: 'polyhaven',
        credit: 'Powered by Poly Haven',
        license: 'CC0-1.0',
        total: filtered.length,
        catalogTotal: all.length,
        items: page,
      });
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorForClient(err, 'Poly Haven CC0 catalog is temporarily unavailable.'),
      });
    }
  });

  // 1B. Poly Haven Unified CC0 Catalog (models, textures with category filter, and HDRIs)
  app.get('/api/lab/cc0/polyhaven/assets', async (req: Request, res: Response) => {
    if (!checkCc0RateLimit(req, res, 45)) return;
    try {
      const rawType = String(req.query.type || 'models').trim().toLowerCase() as PolyHavenAssetType;
      const assetType: PolyHavenAssetType = VALID_PH_TYPES.has(rawType) ? rawType : 'models';
      const phCategory = String(req.query.phCategory || req.query.category || '').trim().toLowerCase();
      const q = String(req.query.q || '').trim().toLowerCase().slice(0, 100);
      const libCategory = String(req.query.libCategory || '').trim() as Cc0LibraryCategory | '';
      const limit = Math.min(80, Math.max(1, Number(req.query.limit) || 24));
      const offset = Math.max(0, Number(req.query.offset) || 0);

      // Treat Poly Haven texture categories (wood, metal, etc.) distinctly from SCARVEX 12 categories
      const knownPhCat =
        assetType === 'textures' && phCategory && phCategory !== 'all' && VALID_CATEGORY_SLUG.test(phCategory)
          ? phCategory
          : undefined;
      const all = await loadPolyHavenCatalog(assetType, knownPhCat);
      const filtered = all.filter((item) => {
        if (libCategory && libCategory !== ('all' as string) && item.category !== libCategory) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q)) ||
          item.category.toLowerCase().includes(q)
        );
      });

      const page = filtered.slice(offset, offset + limit);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({
        source: 'polyhaven',
        type: assetType,
        phCategory: knownPhCat || 'all',
        credit: 'Powered by Poly Haven',
        supportUrl: 'https://polyhaven.com/support-us',
        license: 'CC0-1.0',
        total: filtered.length,
        catalogTotal: all.length,
        items: page,
      });
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorForClient(err, 'Poly Haven CC0 catalog is temporarily unavailable.'),
      });
    }
  });

  // 2. Poly Haven asset file list (1K / 2K / 4K glTF, blend, HDR/EXR & PBR map metadata)
  app.get('/api/lab/cc0/polyhaven/files/:id', async (req: Request, res: Response) => {
    if (!checkCc0RateLimit(req, res, 60)) return;
    const id = String(req.params.id || '').trim();
    if (!VALID_ASSET_ID.test(id)) {
      res.status(400).json({ error: 'Invalid Poly Haven asset ID.' });
      return;
    }
    try {
      const files = await fetchPolyHavenFiles(id);
      const gltfMap = files.gltf || {};
      const resolutions = Object.entries(gltfMap)
        .filter(([resKey, entry]) => VALID_RES.has(resKey) && entry?.gltf?.url)
        .map(([resKey, entry]) => {
          const includeSize = Object.values(entry.gltf?.include || {}).reduce(
            (sum, f) => sum + (Number(f.size) || 0),
            0,
          );
          return {
            res: resKey,
            totalBytes: (Number(entry.gltf?.size) || 0) + includeSize,
            previewUrl: `/api/lab/cc0/polyhaven/gltf/${encodeURIComponent(id)}?res=${encodeURIComponent(resKey)}`,
          };
        });

      const blendFiles = Object.entries(files.blend || {})
        .filter(([resKey, entry]) => VALID_RES.has(resKey) && entry?.blend?.url && isAllowedCc0ProxyUrl(entry.blend.url))
        .map(([resKey, entry]) => ({
          res: resKey,
          sizeBytes: Number(entry.blend?.size) || 0,
          downloadUrl: `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=blend&res=${encodeURIComponent(resKey)}`,
          includeCount: Object.keys(entry.blend?.include || {}).length,
        }));

      const hdriFiles = Object.entries(files.hdri || {})
        .filter(([resKey]) => VALID_RES.has(resKey))
        .flatMap(([resKey, entry]) => {
          const out: Array<{ res: string; format: 'hdr' | 'exr'; sizeBytes: number; downloadUrl: string }> = [];
          if (entry?.hdr?.url && isAllowedCc0ProxyUrl(entry.hdr.url)) {
            out.push({
              res: resKey,
              format: 'hdr',
              sizeBytes: Number(entry.hdr.size) || 0,
              downloadUrl: `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=hdr&res=${encodeURIComponent(resKey)}`,
            });
          }
          if (entry?.exr?.url && isAllowedCc0ProxyUrl(entry.exr.url)) {
            out.push({
              res: resKey,
              format: 'exr',
              sizeBytes: Number(entry.exr.size) || 0,
              downloadUrl: `/api/lab/cc0/polyhaven/download/${encodeURIComponent(id)}?kind=exr&res=${encodeURIComponent(resKey)}`,
            });
          }
          return out;
        });

      res.json({ id, supportUrl: 'https://polyhaven.com/support-us', resolutions, blendFiles, hdriFiles });
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorForClient(err, 'Unable to load Poly Haven file metadata.'),
      });
    }
  });

  // 2B. Poly Haven Direct Proxied Asset Download (.blend / .hdr / .exr / Diffuse map)
  app.get('/api/lab/cc0/polyhaven/download/:id', async (req: Request, res: Response) => {
    if (!checkCc0RateLimit(req, res, 45)) return;
    const id = String(req.params.id || '').trim();
    if (!VALID_ASSET_ID.test(id)) {
      res.status(400).json({ error: 'Invalid Poly Haven asset ID.' });
      return;
    }
    const kind = String(req.query.kind || 'blend').trim().toLowerCase();
    if (!VALID_PH_DOWNLOAD_KINDS.has(kind)) {
      res.status(400).json({ error: 'Unsupported Poly Haven download kind.' });
      return;
    }
    const requestedRes = String(req.query.res || '1k').trim().toLowerCase();
    const resKey = VALID_RES.has(requestedRes) ? requestedRes : '1k';

    try {
      const files = await fetchPolyHavenFiles(id);
      let targetUrl: string | undefined;
      if (kind === 'blend') {
        targetUrl =
          files.blend?.[resKey]?.blend?.url ||
          files.blend?.['1k']?.blend?.url ||
          files.blend?.['2k']?.blend?.url;
      } else if (kind === 'hdr') {
        targetUrl =
          files.hdri?.[resKey]?.hdr?.url ||
          files.hdri?.['1k']?.hdr?.url ||
          files.hdri?.['2k']?.hdr?.url;
      } else if (kind === 'exr') {
        targetUrl =
          files.hdri?.[resKey]?.exr?.url ||
          files.hdri?.['1k']?.exr?.url ||
          files.hdri?.['2k']?.exr?.url;
      } else if (kind === 'diffuse') {
        targetUrl =
          files.Diffuse?.[resKey]?.jpg?.url ||
          files.Diffuse?.[resKey]?.png?.url ||
          files.Diffuse?.['1k']?.jpg?.url ||
          files.Diffuse?.['1k']?.png?.url;
      }

      if (!targetUrl || !isAllowedCc0ProxyUrl(targetUrl)) {
        res.status(404).json({ error: `Requested ${kind} (${resKey}) file is not available for ${id}.` });
        return;
      }

      const safe = await assertSafePublicUrl(targetUrl, { httpsOnly: true, resolveDns: true });
      if (!safe.ok) {
        res.status(403).json({ error: 'Blocked upstream asset URL.' });
        return;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
      try {
        const upstream = await fetch(safe.url.toString(), {
          method: 'GET',
          headers: { 'User-Agent': CC0_USER_AGENT },
          redirect: 'follow',
          signal: controller.signal,
        });
        if (!upstream.ok) {
          res.status(upstream.status).json({ error: 'Upstream Poly Haven file unavailable.' });
          return;
        }
        const contentLength = Number(upstream.headers.get('content-length') || 0);
        if (contentLength > MAX_PROXY_BYTES) {
          res.status(413).json({ error: 'Requested file exceeds the 25 MB download cap.' });
          return;
        }
        const buf = Buffer.from(await upstream.arrayBuffer());
        if (buf.byteLength > MAX_PROXY_BYTES) {
          res.status(413).json({ error: 'Requested file exceeds the 25 MB download cap.' });
          return;
        }
        const rawExt = safe.url.pathname.split('.').pop()?.toLowerCase() || kind;
        const cleanExt = /^[a-z0-9]{2,6}$/.test(rawExt) ? rawExt : kind;
        const cleanFile = `${id}_${resKey}.${cleanExt}`;
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${cleanFile}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(buf);
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorForClient(err, 'Unable to download Poly Haven asset.'),
      });
    }
  });

  // 3. Poly Haven glTF 2.0 JSON with external buffer/texture URIs rewritten to our safe proxy
  app.get('/api/lab/cc0/polyhaven/gltf/:id', async (req: Request, res: Response) => {
    if (!checkCc0RateLimit(req, res, 60)) return;
    const id = String(req.params.id || '').trim();
    if (!VALID_ASSET_ID.test(id)) {
      res.status(400).json({ error: 'Invalid Poly Haven asset ID.' });
      return;
    }
    const requestedRes = String(req.query.res || '1k').toLowerCase();
    const resKey = VALID_RES.has(requestedRes) ? requestedRes : '1k';

    try {
      const files = await fetchPolyHavenFiles(id);
      const entry =
        files.gltf?.[resKey]?.gltf ||
        files.gltf?.['1k']?.gltf ||
        files.gltf?.['2k']?.gltf;
      if (!entry?.url || !isAllowedCc0ProxyUrl(entry.url)) {
        res.status(404).json({ error: 'No web-compatible glTF file available for this model.' });
        return;
      }

      const safe = await assertSafePublicUrl(entry.url, { httpsOnly: true, resolveDns: true });
      if (!safe.ok) {
        res.status(403).json({ error: 'Blocked upstream asset URL.' });
        return;
      }

      const rawGltf = (await fetchUpstreamJson(safe.url.toString())) as Record<string, unknown>;
      const rewritten = rewriteGltfUrisToProxy(rawGltf, entry.include || {});

      res.setHeader('Content-Type', 'model/gltf+json; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(rewritten);
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorForClient(err, 'Unable to stream Poly Haven 3D model.'),
      });
    }
  });

  // 4. ambientCG CC0 v2 Catalog (Materials, HDRIs, 3D Terrains, Decals, Atlases)
  app.get('/api/lab/cc0/ambientcg', async (req: Request, res: Response) => {
    if (!checkCc0RateLimit(req, res, 45)) return;
    try {
      const rawType = String(req.query.type || 'Material').trim() as AmbientCgAssetType;
      const assetType: AmbientCgAssetType = VALID_AMBIENTCG_TYPES.has(rawType)
        ? rawType
        : 'Material';
      const q = String(req.query.q || '').trim().slice(0, 80);
      const rawSort = String(req.query.sort || 'Popular').trim();
      const sort = VALID_AMBIENTCG_SORTS.has(rawSort) ? rawSort : 'Popular';
      const limit = Math.min(48, Math.max(1, Number(req.query.limit) || 24));
      const offset = Math.max(0, Number(req.query.offset) || 0);

      const cacheKey = `acg:${assetType}:${q.toLowerCase()}:${sort}:${limit}:${offset}`;
      const cached = getCached<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.json(cached);
        return;
      }

      const params = new URLSearchParams({
        type: assetType,
        sort,
        limit: String(limit),
        offset: String(offset),
        include: 'downloadData,previewData',
      });
      if (q) params.set('q', q);

      const raw = (await fetchUpstreamJson(
        `https://ambientcg.com/api/v2/full_json?${params.toString()}`,
      )) as { numberOfResults?: number; foundAssets?: AmbientCgRawAsset[] };

      const items = (Array.isArray(raw.foundAssets) ? raw.foundAssets : [])
        .map(normalizeAmbientCgAsset)
        .filter((x): x is Cc0AssetRecord => Boolean(x));

      const payload = {
        source: 'ambientcg',
        credit: 'ambientCG (CC0 1.0)',
        license: 'CC0-1.0',
        type: assetType,
        total: Number(raw.numberOfResults) || items.length,
        items,
      };
      setCached(cacheKey, payload);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorForClient(err, 'ambientCG CC0 catalog is temporarily unavailable.'),
      });
    }
  });

  // 5. Strict Allowlisted Asset Proxy (fixes CORS/CSP on Web, Android, and Windows)
  app.get('/api/lab/cc0/proxy', async (req: Request, res: Response) => {
    if (!checkCc0RateLimit(req, res, 120)) return;
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || !isAllowedCc0ProxyUrl(rawUrl)) {
      res.status(403).json({
        error: `Proxy only permits HTTPS assets from: ${ALLOWED_CC0_PROXY_HOSTS.join(', ')}`,
      });
      return;
    }

    const safe = await assertSafePublicUrl(rawUrl, { httpsOnly: true, resolveDns: true });
    if (!safe.ok) {
      res.status(403).json({ error: safe.error });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
      let currentUrl = safe.url;
      let upstream: globalThis.Response | null = null;

      // Follow at most 2 redirects, re-validating each target against the host allowlist
      for (let hop = 0; hop < 3; hop += 1) {
        const resp = await fetch(currentUrl.toString(), {
          method: 'GET',
          headers: { 'User-Agent': CC0_USER_AGENT },
          redirect: 'manual',
          signal: controller.signal,
        });
        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          if (!loc) throw new Error('Invalid upstream redirect.');
          const next = new URL(loc, currentUrl);
          if (!isAllowedCc0ProxyUrl(next.toString())) {
            res.status(403).json({ error: 'Blocked redirect outside CC0 asset allowlist.' });
            return;
          }
          const nextSafe = await assertSafePublicUrl(next.toString(), {
            httpsOnly: true,
            resolveDns: true,
          });
          if (!nextSafe.ok) {
            res.status(403).json({ error: 'Blocked redirect destination.' });
            return;
          }
          currentUrl = nextSafe.url;
          continue;
        }
        upstream = resp;
        break;
      }

      if (!upstream || !upstream.ok) {
        res.status(upstream?.status || 502).json({ error: 'Upstream CC0 asset unavailable.' });
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || 0);
      if (contentLength > MAX_PROXY_BYTES) {
        res.status(413).json({ error: 'Requested 3D asset exceeds the 25 MB download cap.' });
        return;
      }

      const rawMime = (upstream.headers.get('content-type') || 'application/octet-stream')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const mimeAllowed = SAFE_PROXY_MIME_PREFIXES.some((prefix) => rawMime.startsWith(prefix));
      const safeMime = mimeAllowed ? rawMime : 'application/octet-stream';

      const arrBuf = await upstream.arrayBuffer();
      if (arrBuf.byteLength > MAX_PROXY_BYTES) {
        res.status(413).json({ error: 'Requested 3D asset exceeds the 25 MB download cap.' });
        return;
      }

      res.setHeader('Content-Type', safeMime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      if (safeMime === 'application/zip' || safeMime === 'application/x-zip') {
        const fileParam = currentUrl.searchParams.get('file') || currentUrl.pathname.split('/').pop() || 'asset.zip';
        const cleanFile = fileParam.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'asset.zip';
        res.setHeader('Content-Disposition', `attachment; filename="${cleanFile}"`);
      }
      res.send(Buffer.from(arrBuf));
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorForClient(err, 'Failed to stream CC0 asset.'),
      });
    } finally {
      clearTimeout(timer);
    }
  });
}
