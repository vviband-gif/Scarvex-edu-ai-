import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, Upload, X } from 'lucide-react';
import {
  CC0_LIBRARY_CATEGORIES,
  LICENSE_PRESETS,
  MAX_LOCAL_MODEL_BYTES,
  formatBytesCompact,
  verifyAssetLicense,
} from '../../lib/cc0License';
import type {
  AssetLicenseId,
  Cc0AssetRecord,
  Cc0LibraryCategory,
} from '../../types/cc0Assets';

export interface ImportedLocalModelPayload {
  asset: Cc0AssetRecord;
  buffer?: ArrayBuffer;
  objText?: string;
  fileName: string;
}

interface Cc0ImportLicenseModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (payload: ImportedLocalModelPayload) => void;
}

export function Cc0ImportLicenseModal({
  open,
  onClose,
  onImport,
}: Cc0ImportLicenseModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [category, setCategory] = useState<Cc0LibraryCategory>('Educational Objects');
  const [licenseId, setLicenseId] = useState<AssetLicenseId>('CC0-1.0');
  const [creator, setCreator] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [attributionText, setAttributionText] = useState('');
  const [commercialUse, setCommercialUse] = useState(true);
  const [modificationsAllowed, setModificationsAllowed] = useState(true);
  const [attributionRequired, setAttributionRequired] = useState(false);
  const [notes, setNotes] = useState('');

  const handleLicenseChange = (nextId: AssetLicenseId) => {
    setLicenseId(nextId);
    const preset = LICENSE_PRESETS[nextId];
    setCommercialUse(preset.commercialUseDefault);
    setModificationsAllowed(preset.modificationsDefault);
    setAttributionRequired(preset.attributionRequiredDefault);
  };

  const verification = useMemo(
    () =>
      verifyAssetLicense({
        licenseId,
        licenseName: LICENSE_PRESETS[licenseId].label,
        licenseVersion: LICENSE_PRESETS[licenseId].version,
        creator,
        sourceUrl,
        attributionText,
        attributionRequired,
        commercialUse,
        modificationsAllowed,
        notes,
      }),
    [
      licenseId,
      creator,
      sourceUrl,
      attributionText,
      attributionRequired,
      commercialUse,
      modificationsAllowed,
      notes,
    ],
  );

  if (!open) return null;

  const validateAndPickFile = (candidate: File | null) => {
    setFileError(null);
    if (!candidate) return;
    const lower = candidate.name.toLowerCase();
    if (!lower.endsWith('.glb') && !lower.endsWith('.gltf') && !lower.endsWith('.obj')) {
      setFileError('Only .glb, .gltf, or .obj 3D model files are supported.');
      return;
    }
    if (candidate.size > MAX_LOCAL_MODEL_BYTES) {
      setFileError('File exceeds the 15 MB browser safety cap.');
      return;
    }
    setFile(candidate);
    if (!displayName.trim()) {
      setDisplayName(candidate.name.replace(/\.(glb|gltf|obj)$/i, '').replace(/[_-]+/g, ' '));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFileError(null);
    if (!file) {
      setFileError('Choose a .glb, .gltf, or .obj file first.');
      return;
    }
    if (!verification.accepted) return;

    const lower = file.name.toLowerCase();
    const isObj = lower.endsWith('.obj');
    const isGlb = lower.endsWith('.glb');

    let buffer: ArrayBuffer | undefined;
    let objText: string | undefined;

    if (isObj) {
      objText = await file.text();
      if (!objText.includes('v ')) {
        setFileError('Invalid .OBJ file: no vertex definitions found.');
        return;
      }
    } else {
      buffer = await file.arrayBuffer();
      if (isGlb) {
        const view = new DataView(buffer, 0, Math.min(4, buffer.byteLength));
        if (buffer.byteLength < 12 || view.getUint32(0, true) !== 0x46546c67) {
          setFileError('Invalid GLB binary header. Please choose a valid glTF 2.0 .glb file.');
          return;
        }
      }
    }

    const asset: Cc0AssetRecord = {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      externalId: file.name,
      name: displayName.trim() || file.name,
      description: notes.trim() || `Locally imported ${isObj ? 'OBJ' : isGlb ? 'GLB' : 'GLTF'} 3D model.`,
      source: licenseId === 'AI-GENERATED' ? 'ai_generated' : 'local_import',
      category: licenseId === 'AI-GENERATED' ? 'AI-Generated Models' : category,
      tags: ['imported', isObj ? 'obj' : isGlb ? 'glb' : 'gltf'],
      format: isObj ? 'obj' : isGlb ? 'glb' : 'gltf',
      assetKind: 'model',
      fileSizeBytes: file.size,
      downloadPermitted: false,
      license: {
        licenseId,
        licenseName: LICENSE_PRESETS[licenseId].label,
        licenseVersion: LICENSE_PRESETS[licenseId].version,
        creator: creator.trim(),
        sourceUrl: sourceUrl.trim() || 'https://scarvexeduai.ai.studio/#local-import',
        attributionRequired,
        attributionText: attributionText.trim() || `${LICENSE_PRESETS[licenseId].label} — ${creator.trim()}`,
        commercialUse,
        modificationsAllowed,
        verified: true,
        verifiedAtMs: Date.now(),
        notes: notes.trim() || undefined,
      },
    };

    onImport({ asset, buffer, objText, fileName: file.name });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl border border-[#3F3F46] bg-[#111113] text-[#FFFFFF] overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#27272A] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold">Import 3D Model with License Verification</h3>
            <p className="text-[11px] text-[#A1A1AA]">
              Supports .GLB, .GLTF, and .OBJ (max 15 MB). Unknown or incompatible licenses are blocked.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FFFFFF] hover:bg-[#1F1F23]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* File Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              validateAndPickFile(e.dataTransfer.files?.[0] ?? null);
            }}
            onClick={() => fileRef.current?.click()}
            className={`rounded-xl border border-dashed p-5 text-center cursor-pointer transition-colors ${
              dragActive
                ? 'border-[#FFFFFF] bg-[#1F1F23]'
                : 'border-[#3F3F46] bg-[#18181B] hover:border-[#71717A]'
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".glb,.gltf,.obj"
              onChange={(e) => validateAndPickFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            <Upload className="w-5 h-5 mx-auto text-[#FFFFFF] mb-1.5" />
            {file ? (
              <p className="text-xs font-medium text-[#FFFFFF]">
                {file.name} · {formatBytesCompact(file.size)}
              </p>
            ) : (
              <p className="text-xs text-[#D4D4D8]">
                Drop a Kenney, Poly Haven, or local .GLB / .GLTF / .OBJ file here, or click to browse
              </p>
            )}
          </div>

          {fileError && (
            <div className="rounded-xl border border-[#71717A] bg-[#1F1F23] px-3 py-2 text-[11px] text-[#FFFFFF] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {fileError}
            </div>
          )}

          {/* Metadata Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-[11px]">
              <span className="text-[#A1A1AA]">Model Name</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Kenney Space Rover"
                className="w-full rounded-lg border border-[#3F3F46] bg-[#18181B] px-3 py-2 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-[#A1A1AA]">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Cc0LibraryCategory)}
                className="w-full rounded-lg border border-[#3F3F46] bg-[#18181B] px-3 py-2 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              >
                {CC0_LIBRARY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1 text-[11px]">
            <span className="text-[#A1A1AA]">Asset License (required — never guess CC0)</span>
            <select
              value={licenseId}
              onChange={(e) => handleLicenseChange(e.target.value as AssetLicenseId)}
              className="w-full rounded-lg border border-[#3F3F46] bg-[#18181B] px-3 py-2 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
            >
              {(Object.keys(LICENSE_PRESETS) as AssetLicenseId[])
                .filter((id) => id !== 'SCARVEX-BUILTIN')
                .map((id) => (
                  <option key={id} value={id}>
                    {LICENSE_PRESETS[id].label}
                  </option>
                ))}
            </select>
            <p className="text-[10px] text-[#71717A]">{LICENSE_PRESETS[licenseId].summary}</p>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-[11px]">
              <span className="text-[#A1A1AA]">Original Creator *</span>
              <input
                type="text"
                value={creator}
                onChange={(e) => setCreator(e.target.value)}
                placeholder="e.g. Kenney (kenney.nl)"
                className="w-full rounded-lg border border-[#3F3F46] bg-[#18181B] px-3 py-2 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-[#A1A1AA]">Source URL (HTTPS) *</span>
              <input
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://kenney.nl/assets/space-kit"
                className="w-full rounded-lg border border-[#3F3F46] bg-[#18181B] px-3 py-2 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
            </label>
          </div>

          <label className="block space-y-1 text-[11px]">
            <span className="text-[#A1A1AA]">
              Attribution Text {licenseId === 'CC-BY-4.0' ? '*' : '(optional)'}
            </span>
            <input
              type="text"
              value={attributionText}
              onChange={(e) => setAttributionText(e.target.value)}
              placeholder='e.g. "Asset Name" by Creator, CC BY 4.0'
              className="w-full rounded-lg border border-[#3F3F46] bg-[#18181B] px-3 py-2 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
            />
          </label>

          <div className="flex flex-wrap gap-4 text-[11px] text-[#D4D4D8]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={commercialUse}
                onChange={(e) => setCommercialUse(e.target.checked)}
                className="accent-white"
              />
              Commercial use permitted
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={modificationsAllowed}
                onChange={(e) => setModificationsAllowed(e.target.checked)}
                className="accent-white"
              />
              Modifications permitted
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={attributionRequired}
                onChange={(e) => setAttributionRequired(e.target.checked)}
                className="accent-white"
              />
              Attribution required
            </label>
          </div>

          <label className="block space-y-1 text-[11px]">
            <span className="text-[#A1A1AA]">License Verification Notes</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Verified LICENSE.txt inside official pack archive"
              className="w-full rounded-lg border border-[#3F3F46] bg-[#18181B] px-3 py-2 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
            />
          </label>

          {/* Real-time Verification Status */}
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-[11px] space-y-1 ${
              verification.accepted
                ? 'border-[#52525B] bg-[#18181B] text-[#E4E4E7]'
                : 'border-[#A1A1AA] bg-[#1F1F23] text-[#FFFFFF]'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              {verification.accepted ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#FFFFFF]" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-[#FFFFFF]" />
              )}
              <span>{verification.badgeLabel}</span>
            </div>
            {verification.reasons.map((r) => (
              <p key={r} className="text-[10px] text-[#D4D4D8] pl-5">
                • {r}
              </p>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#27272A]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-[#3F3F46] text-xs text-[#D4D4D8] hover:bg-[#1F1F23]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!verification.accepted || !file}
              className="px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold hover:bg-[#E4E4E7] disabled:opacity-35 disabled:cursor-not-allowed"
            >
              Verify &amp; Open in 3D Viewer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
