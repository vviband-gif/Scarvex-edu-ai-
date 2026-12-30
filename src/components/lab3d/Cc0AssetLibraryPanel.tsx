import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Box,
  Download,
  ExternalLink,
  Eye,
  Info,
  Loader2,
  Package,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CC0_LIBRARY_CATEGORIES,
  KENNEY_CC0_PACKS,
  buildAiGeneratedLicense,
  buildKenneyLicense,
  formatBytesCompact,
  loadSavedCc0Library,
  removeSavedCc0Asset,
  saveCc0AssetToLibrary,
  verifyAssetLicense,
} from '../../lib/cc0License';
import { useStudy } from '../../context/StudyContext';
import { Cc0ModelViewer } from './Cc0ModelViewer';
import {
  Cc0ImportLicenseModal,
  type ImportedLocalModelPayload,
} from './Cc0ImportLicenseModal';
import type {
  AmbientCgAssetType,
  Cc0AssetRecord,
  Cc0LibraryCategory,
  PolyHavenAssetType,
  RenderQualityMode,
} from '../../types/cc0Assets';

type SourceTabId = 'polyhaven' | 'ambientcg' | 'kenney' | 'saved' | 'ai_generated';

interface Cc0AssetLibraryPanelProps {
  onOpenAiStudio?: () => void;
}

const QUALITY_STORAGE_KEY = 'scarvex_3d_quality_mode';

function readInitialQuality(): RenderQualityMode {
  if (typeof window === 'undefined') return 'high';
  try {
    const saved = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    if (saved === 'low' || saved === 'high') return saved;
    const isNarrow = window.innerWidth < 768;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (isNarrow || conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === '3g') {
      return 'low';
    }
  } catch {
    // Default safely
  }
  return 'high';
}

function LicenseInspectorCard({
  asset,
  isSaved,
  onToggleSave,
}: {
  asset: Cc0AssetRecord;
  isSaved: boolean;
  onToggleSave: () => void;
}) {
  const result = verifyAssetLicense(asset.license);
  return (
    <div className="rounded-2xl border border-[#27272A] bg-[#111113] p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded border border-[#52525B] bg-[#18181B] text-[10px] font-mono uppercase tracking-wider text-[#FFFFFF]">
              {result.badgeLabel}
            </span>
            <span className="text-[10px] font-mono text-[#A1A1AA]">{asset.category}</span>
            {asset.polycount ? (
              <span className="text-[10px] font-mono text-[#71717A]">
                {asset.polycount.toLocaleString()} tris
              </span>
            ) : null}
          </div>
          <h4 className="text-sm font-semibold text-[#FFFFFF]">{asset.name}</h4>
          <p className="text-xs text-[#A1A1AA] leading-relaxed">{asset.description}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSave}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors ${
              isSaved
                ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                : 'border-[#3F3F46] bg-[#18181B] text-[#FFFFFF] hover:border-[#FFFFFF]'
            }`}
          >
            {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
            {isSaved ? 'Saved' : 'Save to Library'}
          </button>
          {asset.downloadPermitted && asset.downloadUrl && (
            <a
              href={asset.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#18181B] border border-[#52525B] text-[#FFFFFF] hover:bg-[#27272A] inline-flex items-center gap-1.5"
            >
              {asset.downloadUrl.startsWith('/api/') ? (
                <Download className="w-3.5 h-3.5" />
              ) : (
                <ExternalLink className="w-3.5 h-3.5" />
              )}
              Download
            </a>
          )}
        </div>
      </div>

      {/* Verified License Metadata Table */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-[#27272A] text-[11px]">
        <div>
          <span className="text-[#71717A] block text-[10px] font-mono uppercase">License</span>
          <span className="text-[#E4E4E7]">
            {asset.license.licenseName} ({asset.license.licenseVersion})
          </span>
        </div>
        <div>
          <span className="text-[#71717A] block text-[10px] font-mono uppercase">Original Creator</span>
          <span className="text-[#E4E4E7]">{asset.license.creator}</span>
        </div>
        <div>
          <span className="text-[#71717A] block text-[10px] font-mono uppercase">Attribution</span>
          <span className="text-[#E4E4E7]">
            {asset.license.attributionRequired ? 'Required' : 'Not required (credited)'}
          </span>
        </div>
        <div>
          <span className="text-[#71717A] block text-[10px] font-mono uppercase">Commercial Use</span>
          <span className="text-[#E4E4E7]">{asset.license.commercialUse ? 'Permitted' : 'Restricted'}</span>
        </div>
        <div>
          <span className="text-[#71717A] block text-[10px] font-mono uppercase">Modifications</span>
          <span className="text-[#E4E4E7]">{asset.license.modificationsAllowed ? 'Permitted' : 'Restricted'}</span>
        </div>
        <div>
          <span className="text-[#71717A] block text-[10px] font-mono uppercase">Source URL</span>
          <a
            href={asset.license.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#FFFFFF] underline underline-offset-2 inline-flex items-center gap-1 truncate max-w-full"
          >
            Open official page
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        </div>
      </div>

      {asset.license.attributionText && (
        <p className="text-[10px] font-mono text-[#A1A1AA] bg-[#18181B] border border-[#27272A] rounded-lg px-2.5 py-1.5">
          Credit: {asset.license.attributionText}
        </p>
      )}

      {asset.resolutions && asset.resolutions.some((r) => Boolean(r.downloadUrl)) && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[10px] font-mono uppercase text-[#71717A] mr-1">
            Direct Downloads:
          </span>
          {asset.resolutions
            .filter((r) => Boolean(r.downloadUrl))
            .map((r) => (
              <a
                key={`${r.label}_${r.format}`}
                href={r.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-md border border-[#3F3F46] bg-[#18181B] text-[10px] font-mono text-[#FFFFFF] hover:border-[#FFFFFF] inline-flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                {r.label}
              </a>
            ))}
        </div>
      )}
    </div>
  );
}

export function Cc0AssetLibraryPanel({ onOpenAiStudio }: Cc0AssetLibraryPanelProps) {
  const { user } = useStudy();
  const uid = user?.uid ?? null;

  const [sourceTab, setSourceTab] = useState<SourceTabId>('polyhaven');
  const [category, setCategory] = useState<Cc0LibraryCategory | 'all'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [ambientType, setAmbientType] = useState<AmbientCgAssetType>('Material');
  const [polyHavenType, setPolyHavenType] = useState<PolyHavenAssetType>('models');
  const [polyHavenCategory, setPolyHavenCategory] = useState<string>('all');
  const [quality, setQuality] = useState<RenderQualityMode>(readInitialQuality);

  const [items, setItems] = useState<Cc0AssetRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [savedItems, setSavedItems] = useState<Cc0AssetRecord[]>(() => loadSavedCc0Library(uid));
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const [viewerAsset, setViewerAsset] = useState<Cc0AssetRecord | null>(null);
  const [localPayload, setLocalPayload] = useState<ImportedLocalModelPayload | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  // Sync saved library when account switches
  useEffect(() => {
    setSavedItems(loadSavedCc0Library(uid));
  }, [uid]);

  // Persist preferred quality mode for Android/Web/Windows performance
  const handleQualityChange = useCallback((next: RenderQualityMode) => {
    setQuality(next);
    try {
      window.localStorage.setItem(QUALITY_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Debounce search typing
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(searchInput.trim()), 320);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  // Fetch Poly Haven or ambientCG live catalogs via secure backend proxy
  useEffect(() => {
    if (sourceTab !== 'polyhaven' && sourceTab !== 'ambientcg') {
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        let url = '';
        if (sourceTab === 'polyhaven') {
          const params = new URLSearchParams({
            type: polyHavenType,
            limit: '24',
            offset: '0',
          });
          if (debouncedQuery) params.set('q', debouncedQuery);
          if (polyHavenType === 'textures' && polyHavenCategory !== 'all') {
            params.set('category', polyHavenCategory);
          } else if (category !== 'all') {
            params.set('libCategory', category);
          }
          url = `/api/lab/cc0/polyhaven/assets?${params.toString()}`;
        } else {
          const params = new URLSearchParams({
            type: ambientType,
            limit: '24',
            offset: '0',
            sort: 'Popular',
          });
          if (debouncedQuery) params.set('q', debouncedQuery);
          url = `/api/lab/cc0/ambientcg?${params.toString()}`;
        }

        const { resilientFetch } = await import('../../lib/resilientFetch');
        const resp = await resilientFetch(url, {
          signal: controller.signal,
          retries: 2,
          timeoutMs: 18_000,
          friendlyFallback: 'Unable to reach official CC0 asset catalog right now. Please tap Retry.',
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data?.error || `HTTP ${resp.status}`);
        }
        setItems(Array.isArray(data.items) ? data.items : []);
        setTotalCount(Number(data.total) || 0);
      } catch (err) {
        if ((err as { name?: string }).name === 'AbortError') return;
        setItems([]);
        setError(
          err instanceof Error ? err.message : 'Unable to reach official CC0 asset catalog.',
        );
      } finally {
        setLoading(false);
      }
    };

    void load();
    return () => controller.abort();
  }, [sourceTab, debouncedQuery, category, ambientType, polyHavenType, polyHavenCategory]);

  const savedIdSet = useMemo(() => new Set(savedItems.map((i) => i.id)), [savedItems]);

  const filteredKenney = useMemo(() => {
    const q = debouncedQuery.toLowerCase();
    return KENNEY_CC0_PACKS.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [debouncedQuery, category]);

  const filteredSaved = useMemo(() => {
    const q = debouncedQuery.toLowerCase();
    return savedItems.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [savedItems, debouncedQuery, category]);

  const handleToggleSave = (asset: Cc0AssetRecord) => {
    setStatusNote(null);
    if (savedIdSet.has(asset.id)) {
      const next = removeSavedCc0Asset(uid, asset.id);
      setSavedItems(next);
      setStatusNote(`Removed "${asset.name}" from your personal library.`);
      return;
    }
    const res = saveCc0AssetToLibrary(uid, asset);
    setSavedItems(res.items);
    setStatusNote(
      res.ok ? `Saved "${asset.name}" with verified license metadata.` : res.error || 'Could not save.',
    );
  };

  const handleOpenPreview = (asset: Cc0AssetRecord) => {
    setLocalPayload(null);
    setViewerAsset(asset);
  };

  const handleLocalImport = (payload: ImportedLocalModelPayload) => {
    setLocalPayload(payload);
    setViewerAsset(payload.asset);
    const saved = saveCc0AssetToLibrary(uid, payload.asset);
    setSavedItems(saved.items);
    setStatusNote(`Verified & opened "${payload.asset.name}" (${verifyAssetLicense(payload.asset.license).badgeLabel}).`);
  };

  const aiSampleRecord: Cc0AssetRecord = useMemo(
    () => ({
      id: 'scarvex_ai_3d_studio_ref',
      externalId: 'ai-3d-studio',
      name: 'SCARVEX AI 3D Studio Outputs',
      description:
        'Custom procedural 3D models created inside SCARVEX AI 3D Studio from text, topics, or sketches. Always labeled as AI-Generated (not CC0 1.0).',
      source: 'ai_generated',
      category: 'AI-Generated Models',
      tags: ['ai-generated', 'procedural', 'not-cc0'],
      format: 'procedural',
      assetKind: 'simulation',
      downloadPermitted: false,
      license: buildAiGeneratedLicense('AI 3D Studio Procedural Blueprint'),
    }),
    [],
  );

  const activeCategoryCountsLabel =
    sourceTab === 'polyhaven'
      ? `${totalCount} matching CC0 3D models`
      : sourceTab === 'ambientcg'
        ? `${totalCount} matching CC0 ${ambientType} assets`
        : sourceTab === 'kenney'
          ? `${filteredKenney.length} official CC0 packs`
          : sourceTab === 'saved'
            ? `${filteredSaved.length} saved models`
            : 'Separated from CC0 assets';

  return (
    <div className="space-y-4">
      {/* Header Banner — Strict Monochrome SCARVEX Aesthetic */}
      <div className="rounded-2xl border border-[#27272A] bg-[#111113] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <ShieldCheck className="w-4 h-4 text-[#FFFFFF]" />
              <h2 className="text-base font-semibold text-[#FFFFFF]">
                CC0 Asset Library
              </h2>
              <span className="px-2 py-0.5 rounded border border-[#52525B] bg-[#18181B] text-[10px] font-mono uppercase tracking-wider text-[#FFFFFF]">
                CC0 1.0 &amp; Verified CC BY 4.0
              </span>
            </div>
            <p className="text-xs text-[#A1A1AA] max-w-2xl">
              Official open-license 3D resources from Poly Haven, ambientCG, and Kenney Assets.
              Software libraries (Three.js — MIT) are tracked separately from 3D asset licenses.
              AI-generated and built-in models are never labeled as CC0.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleQualityChange(quality === 'low' ? 'high' : 'low')}
              className="px-3 py-2 rounded-xl border border-[#3F3F46] bg-[#18181B] text-xs font-mono text-[#FFFFFF] hover:border-[#FFFFFF]"
              title="Toggle low/high rendering quality for mobile, Web, and Windows"
            >
              Render: {quality === 'high' ? 'HIGH' : 'LOW (Mobile)'}
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold hover:bg-[#E4E4E7] inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Verified Model
            </button>
          </div>
        </div>

        {/* Source Switcher Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1 pb-0.5">
          {[
            { id: 'polyhaven' as const, label: 'Poly Haven (CC0 3D)' },
            { id: 'ambientcg' as const, label: 'ambientCG (CC0 PBR/HDRI)' },
            { id: 'kenney' as const, label: 'Kenney Assets (CC0 Packs)' },
            { id: 'saved' as const, label: `Saved Library (${savedItems.length})` },
            { id: 'ai_generated' as const, label: 'AI-Generated (Not CC0)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSourceTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors ${
                sourceTab === tab.id
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : 'bg-[#18181B] text-[#D4D4D8] border-[#27272A] hover:border-[#52525B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Required Poly Haven Credit Notice + Type & Category Switcher */}
        {sourceTab === 'polyhaven' && (
          <div className="space-y-2 text-[11px] text-[#D4D4D8] bg-[#18181B] border border-[#27272A] rounded-lg px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong className="text-[#FFFFFF]">Powered by Poly Haven</strong> — Official keyless API (CC0 1.0).
              </span>
              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    { id: 'models' as const, label: 'Models' },
                    { id: 'textures' as const, label: 'Textures' },
                    { id: 'hdris' as const, label: 'HDRIs' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPolyHavenType(t.id)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                      polyHavenType === t.id
                        ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                        : 'border-[#3F3F46] text-[#D4D4D8] hover:border-[#71717A]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
                <a
                  href="https://polyhaven.com/support-us"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-2 underline underline-offset-2 text-[#FFFFFF] inline-flex items-center gap-1 text-[10px]"
                >
                  Support Poly Haven
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {polyHavenType === 'textures' && (
              <div className="flex items-center gap-1 overflow-x-auto pt-1 border-t border-[#27272A]">
                <span className="text-[10px] font-mono text-[#71717A] mr-1">Category:</span>
                {['all', 'wood', 'metal', 'rock', 'brick', 'fabric', 'plaster', 'ground', 'concrete'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPolyHavenCategory(cat)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono capitalize border whitespace-nowrap ${
                      polyHavenCategory === cat
                        ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                        : 'border-[#3F3F46] text-[#D4D4D8] hover:border-[#71717A]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {sourceTab === 'ambientcg' && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#D4D4D8] bg-[#18181B] border border-[#27272A] rounded-lg px-3 py-1.5">
            <span>
              Official <strong className="text-[#FFFFFF]">ambientCG v2 API</strong> (CC0 1.0 PBR Materials, HDRIs, 3D Terrains, Decals &amp; Atlases).
            </span>
            <div className="flex items-center gap-1 flex-wrap">
              {(['Material', 'HDRI', 'Terrain', 'Decal', 'Atlas'] as AmbientCgAssetType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAmbientType(t)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                    ambientType === t
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                      : 'border-[#3F3F46] text-[#D4D4D8] hover:border-[#71717A]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}

        {sourceTab === 'kenney' && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#D4D4D8] bg-[#18181B] border border-[#27272A] rounded-lg px-3 py-1.5">
            <span>
              Kenney has no official public REST API. Open any official CC0 pack page below, download the ZIP (includes <code className="text-[#FFFFFF]">LICENSE.txt</code>), then import <code className="text-[#FFFFFF]">.glb/.gltf/.obj</code> files using <strong className="text-[#FFFFFF]">Import Verified Model</strong>.
            </span>
          </div>
        )}
      </div>

      {statusNote && (
        <div className="rounded-xl border border-[#52525B] bg-[#18181B] px-3.5 py-2 text-xs text-[#FFFFFF]">
          {statusNote}
        </div>
      )}

      {/* Active On-Demand 3D Viewer + License Inspector */}
      {viewerAsset && (
        <div className="space-y-3">
          <Cc0ModelViewer
            asset={viewerAsset}
            localBuffer={localPayload?.buffer}
            localObjText={localPayload?.objText}
            localFileName={localPayload?.fileName}
            quality={quality}
            onQualityChange={handleQualityChange}
            onClose={() => {
              setViewerAsset(null);
              setLocalPayload(null);
            }}
          />
          <LicenseInspectorCard
            asset={viewerAsset}
            isSaved={savedIdSet.has(viewerAsset.id)}
            onToggleSave={() => handleToggleSave(viewerAsset)}
          />
        </div>
      )}

      {/* Search + All 12 Required Category Filter Pills */}
      {sourceTab !== 'ai_generated' && (
        <div className="rounded-2xl border border-[#27272A] bg-[#111113] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search CC0 3D models, materials, HDRIs, categories..."
                className="w-full rounded-lg border border-[#3F3F46] bg-[#18181B] pl-8 pr-3 py-1.5 text-xs text-[#FFFFFF] placeholder:text-[#71717A] focus:outline-none focus:border-[#FFFFFF]"
              />
            </div>
            <span className="text-[10px] font-mono text-[#A1A1AA]">{activeCategoryCountsLabel}</span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap border ${
                category === 'all'
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : 'bg-[#18181B] text-[#A1A1AA] border-[#27272A] hover:text-[#FFFFFF]'
              }`}
            >
              All 12 Categories
            </button>
            {CC0_LIBRARY_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap border ${
                  category === cat
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                    : 'bg-[#18181B] text-[#A1A1AA] border-[#27272A] hover:text-[#FFFFFF]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Results Area */}
      {(sourceTab === 'polyhaven' || sourceTab === 'ambientcg') && (
        <>
          {loading ? (
            <div className="rounded-2xl border border-[#27272A] bg-[#111113] p-10 flex flex-col items-center justify-center gap-2 text-center">
              <Loader2 className="w-5 h-5 text-[#FFFFFF] animate-spin" />
              <p className="text-xs text-[#A1A1AA]">
                Loading official {sourceTab === 'polyhaven' ? 'Poly Haven' : 'ambientCG'} CC0 catalog...
              </p>
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-[#52525B] bg-[#111113] p-6 text-center space-y-2">
              <p className="text-xs font-semibold text-[#FFFFFF]">Catalog Unavailable</p>
              <p className="text-xs text-[#A1A1AA]">{error}</p>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-[#27272A] bg-[#111113] p-8 text-center text-xs text-[#A1A1AA]">
              No CC0 assets matched this search and category filter. Try &ldquo;All 12 Categories&rdquo; or another keyword.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {items.map((asset) => {
                const isSaved = savedIdSet.has(asset.id);
                const selected = viewerAsset?.id === asset.id;
                return (
                  <div
                    key={asset.id}
                    className={`rounded-2xl border overflow-hidden flex flex-col bg-[#111113] transition-colors ${
                      selected ? 'border-[#FFFFFF]' : 'border-[#27272A] hover:border-[#52525B]'
                    }`}
                  >
                    <div className="aspect-[4/3] bg-[#0A0A0A] relative overflow-hidden flex items-center justify-center">
                      {asset.thumbnailUrl ? (
                        <img
                          src={asset.thumbnailUrl}
                          alt={asset.name}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Box className="w-8 h-8 text-[#52525B]" />
                      )}
                      <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/80 border border-[#52525B] text-[9px] font-mono uppercase text-[#FFFFFF]">
                        CC0 1.0
                      </span>
                      {asset.assetKind !== 'model' && (
                        <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/80 border border-[#3F3F46] text-[9px] font-mono uppercase text-[#D4D4D8]">
                          {asset.assetKind}
                        </span>
                      )}
                    </div>

                    <div className="p-3 flex-1 flex flex-col gap-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-mono text-[#71717A] truncate">
                          {asset.category}
                          {asset.polycount ? ` · ${asset.polycount.toLocaleString()} tris` : ''}
                          {asset.fileSizeBytes ? ` · ${formatBytesCompact(asset.fileSizeBytes)}` : ''}
                        </p>
                        <h3 className="text-xs font-semibold text-[#FFFFFF] truncate mt-0.5">
                          {asset.name}
                        </h3>
                        <p className="text-[11px] text-[#A1A1AA] line-clamp-2 mt-0.5">
                          {asset.description}
                        </p>
                      </div>

                      <div className="mt-auto pt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenPreview(asset)}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-[11px] font-semibold hover:bg-[#E4E4E7] inline-flex items-center justify-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          {asset.assetKind === 'model' ? 'Preview 3D' : 'Inspect'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSave(asset)}
                          className={`p-1.5 rounded-lg border ${
                            isSaved
                              ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                              : 'border-[#3F3F46] bg-[#18181B] text-[#D4D4D8] hover:border-[#FFFFFF]'
                          }`}
                          title={isSaved ? 'Remove from library' : 'Save to personal library'}
                        >
                          {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                        </button>
                        {asset.downloadUrl && (
                          <a
                            href={asset.downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg border border-[#3F3F46] bg-[#18181B] text-[#D4D4D8] hover:border-[#FFFFFF]"
                            title="Open official download source"
                          >
                            {asset.downloadUrl.startsWith('/api/') ? (
                              <Download className="w-3.5 h-3.5" />
                            ) : (
                              <ExternalLink className="w-3.5 h-3.5" />
                            )}
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {sourceTab === 'kenney' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredKenney.map((pack) => {
            const packRecord: Cc0AssetRecord = {
              id: pack.id,
              externalId: pack.id,
              name: `Kenney — ${pack.name}`,
              description: pack.description,
              source: 'kenney',
              category: pack.category,
              tags: pack.tags,
              format: 'zip',
              assetKind: 'pack',
              downloadUrl: pack.officialUrl,
              downloadPermitted: true,
              sourceCredit: 'Kenney Assets (CC0 1.0)',
              license: buildKenneyLicense(pack.officialUrl),
            };
            const isSaved = savedIdSet.has(pack.id);
            return (
              <div
                key={pack.id}
                className="rounded-2xl border border-[#27272A] bg-[#111113] p-4 flex flex-col gap-3 hover:border-[#52525B] transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-lg border border-[#3F3F46] bg-[#18181B] flex items-center justify-center shrink-0">
                      <Package className="w-4 h-4 text-[#FFFFFF]" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-[#FFFFFF] truncate">{pack.name}</h3>
                      <p className="text-[10px] font-mono text-[#A1A1AA] truncate">
                        {pack.category} · {pack.assetCountLabel}
                      </p>
                    </div>
                  </div>
                  <span className="px-1.5 py-0.5 rounded border border-[#52525B] bg-[#18181B] text-[9px] font-mono text-[#FFFFFF] shrink-0">
                    CC0 1.0
                  </span>
                </div>

                <p className="text-[11px] text-[#A1A1AA] leading-relaxed">{pack.description}</p>

                <div className="flex items-center gap-1 flex-wrap">
                  {pack.formats.map((f) => (
                    <span
                      key={f}
                      className="px-1.5 py-0.5 rounded bg-[#18181B] border border-[#27272A] text-[9px] font-mono text-[#D4D4D8]"
                    >
                      {f}
                    </span>
                  ))}
                </div>

                <div className="mt-auto pt-2 flex items-center gap-1.5">
                  <a
                    href={pack.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 px-3 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-[11px] font-semibold hover:bg-[#E4E4E7] inline-flex items-center justify-center gap-1.5"
                  >
                    Official Pack Page
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => handleToggleSave(packRecord)}
                    className={`p-1.5 rounded-lg border ${
                      isSaved
                        ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                        : 'border-[#3F3F46] bg-[#18181B] text-[#D4D4D8] hover:border-[#FFFFFF]'
                    }`}
                    title="Save pack bookmark"
                  >
                    {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {sourceTab === 'saved' && (
        <>
          {filteredSaved.length === 0 ? (
            <div className="rounded-2xl border border-[#27272A] bg-[#111113] p-8 text-center space-y-2">
              <Bookmark className="w-6 h-6 text-[#52525B] mx-auto" />
              <p className="text-xs font-semibold text-[#FFFFFF]">Your Personal 3D Library Is Empty</p>
              <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
                Save verified models from Poly Haven, ambientCG, Kenney packs, or import your own .GLB/.GLTF/.OBJ files with license metadata.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredSaved.map((item) => {
                const v = verifyAssetLicense(item.license);
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-[#27272A] bg-[#111113] p-4 flex flex-col gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border border-[#52525B] bg-[#18181B] text-[#FFFFFF]">
                          {v.badgeLabel}
                        </span>
                        <h3 className="text-xs font-semibold text-[#FFFFFF] mt-1 truncate">
                          {item.name}
                        </h3>
                        <p className="text-[10px] font-mono text-[#71717A] truncate">
                          {item.category} · {item.license.creator}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleSave(item)}
                        className="p-1.5 rounded-lg border border-[#3F3F46] text-[#A1A1AA] hover:text-[#FFFFFF]"
                        title="Remove from saved library"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-[#A1A1AA] line-clamp-2">{item.description}</p>
                    <div className="mt-auto pt-2 flex items-center gap-1.5">
                      {item.previewModelUrl || item.assetKind !== 'pack' ? (
                        <button
                          type="button"
                          onClick={() => handleOpenPreview(item)}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-[11px] font-semibold hover:bg-[#E4E4E7] inline-flex items-center justify-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          Open Viewer
                        </button>
                      ) : (
                        <a
                          href={item.license.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-[11px] font-semibold hover:bg-[#E4E4E7] inline-flex items-center justify-center gap-1"
                        >
                          Official Source
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {sourceTab === 'ai_generated' && (
        <div className="rounded-2xl border border-[#27272A] bg-[#111113] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2 flex-wrap">
                <Sparkles className="w-4 h-4 text-[#FFFFFF]" />
                <h3 className="text-sm font-semibold text-[#FFFFFF]">
                  AI-Generated Models (Explicitly Not CC0)
                </h3>
                <span className="px-2 py-0.5 rounded border border-[#52525B] bg-[#18181B] text-[10px] font-mono uppercase text-[#FFFFFF]">
                  Not CC0 1.0
                </span>
              </div>
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Models created through SCARVEX AI 3D Studio are procedurally assembled from AI output
                and are strictly separated from CC0 1.0 public-domain assets. Always review export rights
                before republishing AI-generated or third-party models.
              </p>
            </div>
            {onOpenAiStudio && (
              <button
                type="button"
                onClick={onOpenAiStudio}
                className="px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold hover:bg-[#E4E4E7] inline-flex items-center gap-1.5 shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Open AI 3D Studio
              </button>
            )}
          </div>
          <LicenseInspectorCard
            asset={aiSampleRecord}
            isSaved={savedIdSet.has(aiSampleRecord.id)}
            onToggleSave={() => handleToggleSave(aiSampleRecord)}
          />
        </div>
      )}

      {/* License Clarity Footer */}
      <div className="rounded-xl border border-[#27272A] bg-[#0F0F12] px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-[#A1A1AA]">
        <Info className="w-3.5 h-3.5 text-[#FFFFFF] shrink-0 mt-0.5" />
        <p>
          Software rendering uses <strong className="text-[#FFFFFF]">Three.js (MIT License)</strong>.
          3D asset licenses are verified independently per asset. Unknown, proprietary, NC, or ND assets are rejected at import.
        </p>
      </div>

      <Cc0ImportLicenseModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={handleLocalImport}
      />
    </div>
  );
}
