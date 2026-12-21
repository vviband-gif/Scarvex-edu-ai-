import React, { useState } from 'react';
import { Award, Download, ExternalLink, Loader2, Sparkles, X } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { NavSection } from '../types/study';
import { CertificateArtwork } from './CertificateArtwork';

interface CertificateUnlockModalProps {
  onNavigate: (section: NavSection) => void;
}

export const CertificateUnlockModal: React.FC<CertificateUnlockModalProps> = ({ onNavigate }) => {
  const { pendingCertificateUnlock, dismissCertificateUnlock, downloadCertificatePdf, certificateStyle } = useStudy();
  const [downloading, setDownloading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!pendingCertificateUnlock) return null;

  const cert = pendingCertificateUnlock;

  const handleDownload = async () => {
    setDownloading(true);
    setErr(null);
    try {
      await downloadCertificatePdf(cert);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'PDF download failed.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Master Achievement Certificate Unlocked"
    >
      <div className="relative w-full max-w-3xl overflow-hidden rounded-3xl border border-white/30 bg-[#111111] p-5 sm:p-7">
        <button
          type="button"
          onClick={dismissCertificateUnlock}
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#D0D0D0] hover:bg-white/10 hover:text-white transition-colors"
          aria-label="Close certificate announcement"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center mb-5">
          <div className="relative mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/35 bg-white/10 text-white scarvex-streak-pulse">
            <Award className="h-7 w-7" />
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] text-[#D0D0D0]">
            <Sparkles className="h-3.5 w-3.5" />
            100% Badge Mastery Achieved
          </div>
          <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Master Achievement Certificate Unlocked
          </h2>
          <p className="mt-1.5 max-w-xl text-sm text-[#A1A1AA]">
            Congratulations, <span className="font-semibold text-white">{cert.studentName}</span>! You earned all{' '}
            {cert.totalBadgesAvailable} SCARVEX EDU AI achievement badges. Your official verifiable certificate is ready.
          </p>
        </div>

        <CertificateArtwork
          studentName={cert.studentName}
          totalBadgesEarned={cert.totalBadgesEarned}
          totalBadgesAvailable={cert.totalBadgesAvailable}
          completionPercent={cert.completionPercent}
          issuedDateFormatted={cert.issuedDateFormatted}
          certificateId={cert.certificateId}
          qrDataUrl={cert.qrDataUrl}
          status={cert.status}
          headerFont={certificateStyle.headerFont}
          emblemStyle={certificateStyle.emblemStyle}
        />

        {err && (
          <div className="mt-3 rounded-xl border border-[#292929] bg-[#181818] px-4 py-2 text-xs text-[#FFFFFF]">
            {err}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-5 py-2.5 text-sm font-semibold text-[#000000] hover:bg-[#E4E4E7] transition-colors disabled:opacity-60"
          >
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download A4 PDF
          </button>
          <button
            type="button"
            onClick={() => {
              dismissCertificateUnlock();
              onNavigate('certificates');
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10 transition-colors"
          >
            <ExternalLink className="h-4 w-4" />
            Open Certificate Dashboard
          </button>
        </div>
      </div>
    </div>
  );
};
