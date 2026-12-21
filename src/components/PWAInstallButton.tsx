import React, { useState } from 'react';
import { Check, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'topbar' | 'card' | 'sidebar';
  alwaysShowGuide?: boolean;
}

export function PWAInstallButton({
  variant = 'topbar',
  alwaysShowGuide = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, swRegistered, swStatus, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  if (isInstalled && variant === 'topbar' && !alwaysShowGuide) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        setStatusMessage('SCARVEX EDU AI installed on your device.');
      } else {
        setStatusMessage('Install prompt dismissed. You can install anytime from this button.');
      }
      return;
    }
    setShowGuideModal(true);
  };

  if (variant === 'card') {
    return (
      <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl border border-[#292929] bg-[#111111] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-[#FFFFFF]" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#FFFFFF]">
                Install SCARVEX EDU AI (PWA)
              </h3>
              <p className="text-xs text-[#D0D0D0] mt-0.5">
                Install as a standalone monochrome app on Android, iOS, Windows, macOS, or Linux with offline caching.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono px-2.5 py-1 rounded-md border border-[#292929] bg-[#111111] text-[#D0D0D0]">
            {isInstalled ? 'INSTALLED' : isInstallable ? 'READY TO INSTALL' : 'WEB APP'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-[#292929] bg-[#111111] p-3">
            <p className="text-[#A1A1AA] text-[11px] uppercase tracking-wider">Service Worker</p>
            <p className="text-[#FFFFFF] font-medium mt-1">
              {swRegistered ? 'Registered' : 'Standby'} — {swStatus}
            </p>
          </div>
          <div className="rounded-xl border border-[#292929] bg-[#111111] p-3">
            <p className="text-[#A1A1AA] text-[11px] uppercase tracking-wider">Manifest & Icons</p>
            <p className="text-[#FFFFFF] font-medium mt-1">
              192px, 512px, Maskable & Apple Touch Icons active
            </p>
          </div>
        </div>

        {statusMessage && (
          <p className="text-xs text-[#D0D0D0] border border-[#292929] bg-[#111111] rounded-lg px-3 py-2">
            {statusMessage}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {isInstalled ? (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#FFFFFF] bg-[#000000] text-[#FFFFFF] text-xs font-medium">
              <Check className="w-4 h-4" />
              Running in Standalone App Mode
            </div>
          ) : (
            <button
              type="button"
              onClick={handleClick}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] transition-colors text-xs font-semibold cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {isInstallable
                ? 'Install App Now'
                : isIOS
                  ? 'Add to iOS Home Screen'
                  : 'Install Guide'}
            </button>
          )}
        </div>

        {showGuideModal && (
          <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuideModal(false)} />
        )}
      </div>
    );
  }

  // Topbar / Sidebar compact button
  if (!isInstallable && !isIOS && !alwaysShowGuide) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install SCARVEX EDU AI as an app"
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#292929] bg-[#181818] hover:border-[#FFFFFF] hover:bg-[#222222] text-[#FFFFFF] text-xs font-medium transition-colors cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Install App</span>
      </button>
      {showGuideModal && (
        <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuideModal(false)} />
      )}
    </>
  );
}

function InstallGuideModal({ isIOS, onClose }: { isIOS: boolean; onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Install SCARVEX EDU AI"
      className="fixed inset-0 z-[120] bg-[#000000]/80 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#292929] bg-[#111111] p-6 space-y-4 text-[#FFFFFF]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold">Install SCARVEX EDU AI</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="p-1.5 rounded-lg border border-[#292929] hover:border-[#FFFFFF] text-[#D0D0D0] hover:text-[#FFFFFF] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="space-y-2.5 text-xs text-[#D0D0D0] list-decimal list-inside">
            <li>
              Tap the <Share className="w-3.5 h-3.5 inline mx-1 text-[#FFFFFF]" />{' '}
              <strong className="text-[#FFFFFF]">Share</strong> button in Safari.
            </li>
            <li>
              Scroll down and select <strong className="text-[#FFFFFF]">Add to Home Screen</strong>.
            </li>
            <li>
              Tap <strong className="text-[#FFFFFF]">Add</strong> to launch SCARVEX EDU AI full-screen.
            </li>
          </ol>
        ) : (
          <ol className="space-y-2.5 text-xs text-[#D0D0D0] list-decimal list-inside">
            <li>
              Open this workspace in a top-level browser tab (Chrome, Edge, Brave, or Safari).
            </li>
            <li>
              Click the <strong className="text-[#FFFFFF]">Install</strong> icon in the address bar or open browser menu →{' '}
              <strong className="text-[#FFFFFF]">Install SCARVEX EDU AI</strong>.
            </li>
            <li>
              Once installed, SCARVEX runs standalone with offline service-worker asset caching.
            </li>
          </ol>
        )}

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
