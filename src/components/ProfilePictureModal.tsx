import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useStudy } from '../context/StudyContext';
import { AVATAR_PRESETS, renderPresetGlyph, UserAvatar } from './UserAvatar';

interface ProfilePictureModalProps {
  open: boolean;
  onClose: () => void;
}

type StudioTab = 'upload' | 'camera' | 'presets';

export function ProfilePictureModal({ open, onClose }: ProfilePictureModalProps) {
  const { user, profile, avatarUrl, updateProfileAvatar } = useStudy();

  const [tab, setTab] = useState<StudioTab>('upload');
  const [sourceImageUrl, setSourceImageUrl] = useState<string>('');
  const [zoom, setZoom] = useState<number>(1.15);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [grayscaleFilter, setGrayscaleFilter] = useState<boolean>(false);
  const [selectedPreset, setSelectedPreset] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [dragOver, setDragOver] = useState<boolean>(false);

  // Pointer-drag panning on the circular cropper
  const draggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const cropImgRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setFeedback(null);
      setSourceImageUrl('');
      setZoom(1.15);
      setOffsetX(0);
      setOffsetY(0);
      setGrayscaleFilter(false);
      setSelectedPreset(avatarUrl.startsWith('preset:') ? avatarUrl : '');
      setTab('upload');
      return;
    }
    setSelectedPreset(avatarUrl.startsWith('preset:') ? avatarUrl : '');
  }, [open, avatarUrl]);

  useEffect(() => {
    if (tab !== 'camera') {
      stopCamera();
    }
  }, [tab]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  const loadFileIntoCropper = (file: File) => {
    setFeedback(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFeedback({ kind: 'err', text: 'Please choose a JPG, PNG, or WEBP image.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ kind: 'err', text: 'Image must be 5 MB or smaller.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      setSourceImageUrl(result);
      setZoom(1.15);
      setOffsetX(0);
      setOffsetY(0);
      setTab('upload');
    };
    reader.readAsDataURL(file);
  };

  const handleStartCamera = async () => {
    setCameraError(null);
    setFeedback(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not available in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError('Could not access camera. Check browser permissions or upload a photo instead.');
    }
  };

  const handleCaptureCamera = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Mirror horizontally to match natural selfie preview
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/webp', 0.92);
    stopCamera();
    setSourceImageUrl(dataUrl);
    setZoom(1.1);
    setOffsetX(0);
    setOffsetY(0);
    setTab('upload');
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!sourceImageUrl) return;
    draggingRef.current = true;
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffsetX(Math.max(-100, Math.min(100, Math.round(dragStartRef.current.ox + dx))));
    setOffsetY(Math.max(-100, Math.min(100, Math.round(dragStartRef.current.oy + dy))));
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const renderCroppedDataUrl = (): string => {
    const img = cropImgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      throw new Error('Image is still loading. Please try again.');
    }
    const size = 400;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable in this browser.');

    ctx.fillStyle = '#111111';
    ctx.fillRect(0, 0, size, size);

    if (grayscaleFilter) {
      ctx.filter = 'grayscale(100%) contrast(108%)';
    }

    const scaleBase = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    const scale = scaleBase * zoom;
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const dx = (size - drawW) / 2 + offsetX * (size / 224);
    const dy = (size - drawH) / 2 + offsetY * (size / 224);
    ctx.drawImage(img, dx, dy, drawW, drawH);

    // Try WebP first; fallback to JPEG if browser returns PNG/unsupported
    const webp = canvas.toDataURL('image/webp', 0.86);
    if (webp.startsWith('data:image/webp')) return webp;
    return canvas.toDataURL('image/jpeg', 0.86);
  };

  const handleSaveCroppedPhoto = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const dataUrl = renderCroppedDataUrl();
      await updateProfileAvatar(dataUrl);
      setFeedback({ kind: 'ok', text: 'Profile picture updated.' });
      setTimeout(() => onClose(), 380);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save profile picture.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreset = async (presetValue: string) => {
    setSelectedPreset(presetValue);
    setSaving(true);
    setFeedback(null);
    try {
      await updateProfileAvatar(presetValue);
      setFeedback({ kind: 'ok', text: 'Avatar emblem saved.' });
      setTimeout(() => onClose(), 320);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save avatar.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUseAccountPhoto = async () => {
    if (!user?.photoURL) return;
    setSaving(true);
    setFeedback(null);
    try {
      await updateProfileAvatar(user.photoURL);
      setFeedback({ kind: 'ok', text: 'Restored account profile photo.' });
      setTimeout(() => onClose(), 320);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not restore account photo.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRemovePhoto = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await updateProfileAvatar('');
      setSourceImageUrl('');
      setSelectedPreset('');
      setFeedback({ kind: 'ok', text: 'Profile picture removed.' });
      setTimeout(() => onClose(), 320);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not remove profile picture.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-pic-studio-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !saving && onClose()}
            className="absolute inset-0 bg-black/80"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg rounded-2xl bg-[#111111] border border-[#292929] shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[#292929] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar
                  src={avatarUrl}
                  name={profile?.displayName}
                  size="sm"
                  shape="circle"
                />
                <div className="min-w-0">
                  <h2
                    id="profile-pic-studio-title"
                    className="font-display text-base font-semibold text-[#FFFFFF] truncate"
                  >
                    Profile Picture
                  </h2>
                  <p className="text-[11px] text-[#A1A1AA] truncate">
                    Upload &amp; crop, take a photo, or choose a monochrome emblem
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                aria-label="Close profile picture editor"
                className="w-8 h-8 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] flex items-center justify-center text-[#A1A1AA] hover:text-[#FFFFFF] transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-5 pt-3.5">
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#000000] border border-[#292929]">
                {[
                  { id: 'upload' as StudioTab, label: 'Upload', icon: Upload },
                  { id: 'camera' as StudioTab, label: 'Camera', icon: Camera },
                  { id: 'presets' as StudioTab, label: 'Emblems', icon: Sparkles },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all ${
                        active
                          ? 'bg-[#FFFFFF] text-[#000000]'
                          : 'text-[#A1A1AA] hover:text-[#FFFFFF] hover:bg-[#181818]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {tab === 'upload' && (
                <div className="space-y-4">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) loadFileIntoCropper(f);
                    }}
                  />

                  {!sourceImageUrl ? (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(true);
                      }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOver(false);
                        const f = e.dataTransfer.files?.[0];
                        if (f) loadFileIntoCropper(f);
                      }}
                      onClick={() => fileInputRef.current?.click()}
                      className={`p-7 rounded-2xl border border-dashed cursor-pointer transition-all flex flex-col items-center justify-center text-center gap-3 ${
                        dragOver
                          ? 'bg-[#181818] border-[#FFFFFF]'
                          : 'bg-[#000000] border-[#292929] hover:border-[#52525B] hover:bg-[#181818]/60'
                      }`}
                    >
                      <div className="w-12 h-12 rounded-2xl bg-[#181818] border border-[#292929] flex items-center justify-center text-[#FFFFFF]">
                        <ImageIcon className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-[#FFFFFF]">
                          Drop your photo here or click to browse
                        </p>
                        <p className="text-xs text-[#A1A1AA]">
                          Supports JPG, PNG, or WEBP up to 5 MB · Interactive crop &amp; zoom
                        </p>
                      </div>
                      <span className="h-9 px-4 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5" />
                        Choose Image
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Interactive Circular Crop Viewport */}
                      <div className="flex flex-col items-center gap-2.5">
                        <div
                          onPointerDown={handlePointerDown}
                          onPointerMove={handlePointerMove}
                          onPointerUp={handlePointerUp}
                          onPointerCancel={handlePointerUp}
                          className="relative w-56 h-56 rounded-full overflow-hidden border-2 border-[#FFFFFF] bg-[#000000] cursor-grab active:cursor-grabbing touch-none select-none"
                        >
                          <img
                            ref={cropImgRef}
                            src={sourceImageUrl}
                            alt="Crop preview"
                            draggable={false}
                            style={{
                              transform: `translate(${offsetX}px, ${offsetY}px) scale(${zoom})`,
                              filter: grayscaleFilter ? 'grayscale(100%) contrast(108%)' : 'none',
                            }}
                            className="w-full h-full object-cover pointer-events-none select-none transition-filter"
                          />
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-white/25"
                          />
                        </div>
                        <p className="text-[11px] text-[#A1A1AA]">
                          Drag image to reposition · Use slider to zoom
                        </p>
                      </div>

                      {/* Crop Controls */}
                      <div className="p-3.5 rounded-xl bg-[#181818] border border-[#292929] space-y-3">
                        <div className="flex items-center gap-3">
                          <ZoomOut className="w-4 h-4 text-[#A1A1AA] shrink-0" />
                          <input
                            type="range"
                            min={1}
                            max={3}
                            step={0.05}
                            value={zoom}
                            onChange={(e) => setZoom(Number(e.target.value))}
                            aria-label="Zoom level"
                            className="flex-1 accent-white cursor-pointer"
                          />
                          <ZoomIn className="w-4 h-4 text-[#A1A1AA] shrink-0" />
                          <span className="font-mono text-[11px] text-[#FFFFFF] tabular-nums w-10 text-right">
                            {zoom.toFixed(1)}x
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-[#292929]">
                          <button
                            type="button"
                            onClick={() => setGrayscaleFilter((v) => !v)}
                            aria-pressed={grayscaleFilter}
                            className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                              grayscaleFilter
                                ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                                : 'bg-[#111111] text-[#A1A1AA] hover:text-[#FFFFFF] border-[#292929]'
                            }`}
                          >
                            <span>B&amp;W Monochrome Filter</span>
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setZoom(1.15);
                                setOffsetX(0);
                                setOffsetY(0);
                              }}
                              className="h-8 px-2.5 rounded-lg bg-[#111111] hover:bg-[#222222] border border-[#292929] text-xs text-[#A1A1AA] hover:text-[#FFFFFF] inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Reset
                            </button>
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="h-8 px-2.5 rounded-lg bg-[#111111] hover:bg-[#222222] border border-[#292929] text-xs text-[#A1A1AA] hover:text-[#FFFFFF]"
                            >
                              Change File
                            </button>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveCroppedPhoto()}
                        className="w-full h-11 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] disabled:opacity-50 text-[#000000] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
                      >
                        {saving ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Check className="w-4 h-4" />
                        )}
                        <span>{saving ? 'Saving Profile Picture...' : 'Save Profile Picture'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {tab === 'camera' && (
                <div className="space-y-4">
                  <div className="relative aspect-square max-w-[260px] mx-auto rounded-full overflow-hidden border-2 border-[#292929] bg-[#000000] flex items-center justify-center">
                    {cameraActive ? (
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        style={{ transform: 'scaleX(-1)' }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="p-6 text-center space-y-2">
                        <Camera className="w-8 h-8 text-[#A1A1AA] mx-auto" />
                        <p className="text-xs text-[#A1A1AA]">
                          {cameraError || 'Start your camera to capture a fresh profile photo'}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-center gap-2">
                    {!cameraActive ? (
                      <button
                        type="button"
                        onClick={() => void handleStartCamera()}
                        className="h-10 px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-2"
                      >
                        <Camera className="w-4 h-4" />
                        Start Camera
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleCaptureCamera}
                          className="h-10 px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-2"
                        >
                          <Camera className="w-4 h-4" />
                          Capture &amp; Crop
                        </button>
                        <button
                          type="button"
                          onClick={stopCamera}
                          className="h-10 px-4 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-medium text-[#FFFFFF]"
                        >
                          Stop
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {tab === 'presets' && (
                <div className="space-y-3">
                  <p className="text-xs text-[#A1A1AA]">
                    Pick a pure monochrome geometric scholar emblem — syncs instantly across devices and the leaderboard.
                  </p>
                  <div className="grid grid-cols-4 gap-2.5">
                    {AVATAR_PRESETS.map((preset) => {
                      const active = selectedPreset === preset.value || avatarUrl === preset.value;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSavePreset(preset.value)}
                          className={`p-2 rounded-2xl border flex flex-col items-center gap-1.5 transition-all active:scale-95 ${
                            active
                              ? 'bg-[#181818] border-[#FFFFFF]'
                              : 'bg-[#000000] border-[#292929] hover:border-[#52525B]'
                          }`}
                        >
                          <div className="w-12 h-12 rounded-full overflow-hidden border border-[#292929]">
                            {renderPresetGlyph(preset.id)}
                          </div>
                          <span className="text-[11px] font-medium text-[#FFFFFF]">
                            {preset.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {feedback && (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium ${
                    feedback.kind === 'ok'
                      ? 'bg-[#181818] border-[#52525B] text-[#FFFFFF]'
                      : 'bg-[#181818] border-[#71717A] text-[#E4E4E7]'
                  }`}
                >
                  {feedback.text}
                </div>
              )}
            </div>

            {/* Footer Quick Actions */}
            <div className="px-5 py-3.5 border-t border-[#292929] bg-[#0A0A0A] flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                {user?.photoURL && avatarUrl !== user.photoURL && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleUseAccountPhoto()}
                    className="h-9 px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <UserIcon className="w-3.5 h-3.5" />
                    Use Account Photo
                  </button>
                )}
                {avatarUrl && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleRemovePhoto()}
                    className="h-9 px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-medium text-[#A1A1AA] hover:text-[#FFFFFF] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove Picture
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="h-9 px-4 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-medium text-[#FFFFFF]"
              >
                Done
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
