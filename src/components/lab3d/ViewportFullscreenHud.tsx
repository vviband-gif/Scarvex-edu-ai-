import React, { useEffect, useId, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Tag,
  X,
  Box,
} from 'lucide-react';

const activeFullscreenIds = new Set<string>();

/**
 * Broadcasts whether any AR, VR, or 3D viewport is occupying the full screen so
 * AppShell can hide its header, sidebar, and mobile bottom dock without unmounting state.
 */
export function setViewportFullscreenActive(id: string, active: boolean): void {
  if (typeof window === 'undefined') return;
  const prevSize = activeFullscreenIds.size;
  if (active) {
    activeFullscreenIds.add(id);
  } else {
    activeFullscreenIds.delete(id);
  }
  const nextActive = activeFullscreenIds.size > 0;
  if ((prevSize > 0) !== nextActive) {
    document.body.dataset.scarvexViewportFullscreen = nextActive ? 'true' : '';
    window.dispatchEvent(
      new CustomEvent('scarvex:viewport-fullscreen', { detail: { active: nextActive } }),
    );
  }
}

export interface ViewportFullscreenHudProps {
  /** Whether the viewport is currently expanded to fullscreen */
  isFullscreen: boolean;
  /** Toggle fullscreen callback */
  onToggleFullscreen: () => void;
  /** Show/hide the top-right fullscreen button (default: true) */
  showFullscreenButton?: boolean;
  /** Placement override for the bottom-corner Tools button */
  toolsPositionClass?: string;
  /** Placement override for the top-right Fullscreen button */
  fullscreenPositionClass?: string;
  /** Optional label for the tools panel header */
  title?: string;
  /** Built-in common toggle controls */
  showLabels?: boolean;
  onToggleLabels?: () => void;
  autoRotate?: boolean;
  onToggleAutoRotate?: () => void;
  wireframe?: boolean;
  onToggleWireframe?: () => void;
  onResetView?: () => void;
  /** Optional extra adjustment sliders/controls rendered inside the bottom-corner Tools popover */
  children?: React.ReactNode;
  /** Optional callback to notify parent when the tools panel opens/closes */
  onOpenChange?: (open: boolean) => void;
}

/**
 * Reusable zero-blur floating Fullscreen button + bottom-corner Tools/Adjustments popover
 * for every 3D, AR, and VR viewport. Avoids backdrop-filter over WebGL for GPU stability.
 */
export const ViewportFullscreenHud: React.FC<ViewportFullscreenHudProps> = ({
  isFullscreen,
  onToggleFullscreen,
  showFullscreenButton = true,
  toolsPositionClass = 'bottom-3 right-3',
  fullscreenPositionClass = 'top-2.5 right-2.5',
  title = 'Adjustments & Tools',
  showLabels,
  onToggleLabels,
  autoRotate,
  onToggleAutoRotate,
  wireframe,
  onToggleWireframe,
  onResetView,
  children,
  onOpenChange,
}) => {
  const instanceId = useId();
  const [open, setOpen] = useState(false);

  const setPanelOpen = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };

  // Notify AppShell while this viewport is expanded to fullscreen
  useEffect(() => {
    setViewportFullscreenActive(instanceId, isFullscreen);
    return () => {
      setViewportFullscreenActive(instanceId, false);
    };
  }, [instanceId, isFullscreen]);

  // Trigger resize after fullscreen toggles so Three.js renderers fit immediately
  useEffect(() => {
    const t1 = window.setTimeout(() => window.dispatchEvent(new Event('resize')), 40);
    const t2 = window.setTimeout(() => window.dispatchEvent(new Event('resize')), 200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isFullscreen]);

  // Allow mobile back gesture & Escape to close Tools popover or exit fullscreen cleanly
  useEffect(() => {
    const onBackRequest = (e: Event) => {
      if (e.defaultPrevented) return;
      if (open) {
        e.preventDefault();
        setPanelOpen(false);
      } else if (isFullscreen) {
        e.preventDefault();
        onToggleFullscreen();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (open) setPanelOpen(false);
        else if (isFullscreen) onToggleFullscreen();
      }
    };
    window.addEventListener('scarvex:back-request', onBackRequest);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('scarvex:back-request', onBackRequest);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, isFullscreen, onToggleFullscreen]);

  const hasCommonControls =
    onToggleLabels !== undefined ||
    onToggleAutoRotate !== undefined ||
    onToggleWireframe !== undefined ||
    onResetView !== undefined;

  return (
    <>
      {showFullscreenButton && (
        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Open fullscreen'}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Open fullscreen'}
          className={`absolute ${fullscreenPositionClass} z-30 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium shadow-lg transition-colors active:scale-[0.96] ${
            isFullscreen
              ? 'border-white/40 bg-white text-black hover:bg-zinc-200'
              : 'border-white/20 bg-[#0b0b10]/92 text-white hover:border-white/45 hover:bg-[#171722]'
          }`}
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="h-3.5 w-3.5" />
              <span>Exit</span>
            </>
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>
      )}

      {/* Bottom-Corner Adjustments & Tools Popover */}
      {open && (
        <div
          role="dialog"
          aria-label={title}
          className={`absolute ${toolsPositionClass} mb-11 z-40 w-[268px] max-w-[calc(100vw-24px)] max-h-[68%] overflow-y-auto rounded-2xl border border-white/20 bg-[#0b0b10]/96 p-3.5 text-white shadow-2xl space-y-3`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold tracking-tight">
              <SlidersHorizontal className="h-3.5 w-3.5 text-violet-300" />
              <span>{title}</span>
            </div>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              aria-label="Close adjustments"
              className="rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {hasCommonControls && (
            <div className="grid grid-cols-2 gap-1.5">
              {onToggleLabels !== undefined && (
                <button
                  type="button"
                  onClick={onToggleLabels}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors ${
                    showLabels
                      ? 'border-white/40 bg-white text-black'
                      : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  <Tag className="h-3.5 w-3.5" />
                  Labels
                </button>
              )}
              {onToggleAutoRotate !== undefined && (
                <button
                  type="button"
                  onClick={onToggleAutoRotate}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors ${
                    autoRotate
                      ? 'border-violet-400/50 bg-violet-500/25 text-white'
                      : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  {autoRotate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {autoRotate ? 'Pause Spin' : 'Auto Spin'}
                </button>
              )}
              {onToggleWireframe !== undefined && (
                <button
                  type="button"
                  onClick={onToggleWireframe}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors ${
                    wireframe
                      ? 'border-sky-400/50 bg-sky-500/25 text-white'
                      : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  <Box className="h-3.5 w-3.5" />
                  Wireframe
                </button>
              )}
              {onResetView !== undefined && (
                <button
                  type="button"
                  onClick={onResetView}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-[11px] font-medium text-zinc-200 hover:bg-white/10 transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset View
                </button>
              )}
            </div>
          )}

          {children && <div className="space-y-2.5 border-t border-white/10 pt-2.5">{children}</div>}

          <button
            type="button"
            onClick={onToggleFullscreen}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-2 text-[11px] font-medium text-white transition-colors"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                Exit Fullscreen
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" />
                Enter Fullscreen
              </>
            )}
          </button>
        </div>
      )}

      {/* Persistent Bottom-Corner Tools / Adjustments Button */}
      <button
        type="button"
        onClick={() => setPanelOpen(!open)}
        aria-expanded={open}
        aria-label={open ? 'Close adjustments and tools' : 'Open adjustments and tools'}
        title="Adjustments & Tools"
        className={`absolute ${toolsPositionClass} z-30 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold shadow-xl transition-all active:scale-[0.95] ${
          open
            ? 'border-white/50 bg-white text-black'
            : 'border-white/25 bg-[#0b0b10]/94 text-white hover:border-white/50 hover:bg-[#171722]'
        }`}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
        <span>Tools</span>
      </button>
    </>
  );
};
