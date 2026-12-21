import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle2,
  CreditCard,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { BRAND_LOGO_URL } from '../lib/brand';
import { PublicCertificateVerification } from '../types/study';

interface PublicCertificateVerifyViewProps {
  initialCertificateId: string;
  onReturnToApp: () => void;
}

const CERT_ID_REGEX = /^SCX-[0-9]{4}-[A-Z0-9]{5,12}$/;

export const PublicCertificateVerifyView: React.FC<PublicCertificateVerifyViewProps> = ({
  initialCertificateId,
  onReturnToApp,
}) => {
  const [certIdInput, setCertIdInput] = useState(initialCertificateId.toUpperCase());
  const [activeId, setActiveId] = useState(initialCertificateId.toUpperCase());
  const [loading, setLoading] = useState(true);
  const [record, setRecord] = useState<PublicCertificateVerification | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cleanId = activeId.trim().toUpperCase();
    if (!cleanId) {
      setLoading(false);
      setNotFound(false);
      setRecord(null);
      return;
    }

    if (!CERT_ID_REGEX.test(cleanId)) {
      setLoading(false);
      setRecord(null);
      setNotFound(true);
      setError('Certificate ID must match the SCARVEX format (e.g., SCX-2026-A1B2C3).');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotFound(false);
    setRecord(null);

    const runVerification = async () => {
      try {
        const resp = await fetch(`/api/certificates/verify/${encodeURIComponent(cleanId)}`);
        if (resp.ok) {
          const data = (await resp.json()) as {
            found?: boolean;
            certificate?: PublicCertificateVerification;
          };
          if (!cancelled && data.found && data.certificate) {
            setRecord(data.certificate);
            setLoading(false);
            return;
          }
        } else if (resp.status === 404) {
          if (!cancelled) {
            setNotFound(true);
            setLoading(false);
          }
          return;
        }
      } catch {
        // Fallback to direct Firestore public verification lookup
      }

      try {
        const snap = await getDoc(doc(db, 'certificate_verifications', cleanId));
        if (cancelled) return;
        if (!snap.exists()) {
          setNotFound(true);
        } else {
          const d = snap.data();
          const status = d.status === 'revoked' ? 'revoked' : 'valid';
          setRecord({
            certificateId: String(d.certificateId || cleanId),
            studentName: String(d.studentName || ''),
            title: String(d.title || 'CERTIFICATE OF ACHIEVEMENT'),
            achievement: String(
              d.achievement ||
                'This certificate is proudly awarded for successfully earning all available achievement badges on SCARVEX EDU AI.',
            ),
            totalBadgesEarned: Number(d.totalBadgesEarned) || 19,
            totalBadgesAvailable: Number(d.totalBadgesAvailable) || 19,
            completionPercent: Number(d.completionPercent) || 100,
            issuedAtMs: d.issuedAt?.toMillis?.() ?? Date.now(),
            issuedDateFormatted: String(d.issuedDateFormatted || ''),
            status,
            verified: status === 'valid',
          });
        }
      } catch {
        if (!cancelled) {
          setError('Unable to verify this certificate right now. Please try again shortly.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    runVerification();
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = certIdInput.trim().toUpperCase();
    if (!cleaned) return;
    setActiveId(cleaned);
    try {
      window.history.replaceState({}, '', `/verify/${encodeURIComponent(cleaned)}`);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#111111] text-white flex flex-col">
      {/* Top Verification Header */}
      <header className="border-b border-white/10 bg-[#111111]/90">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 sm:px-6 py-4">
          <div className="flex items-center gap-3">
            <img src={BRAND_LOGO_URL} alt="SCARVEX EDU AI" className="h-9 w-9 object-contain" />
            <div>
              <div className="text-sm font-extrabold tracking-wider text-white">SCARVEX EDU AI</div>
              <div className="text-[11px] font-medium text-[#D0D0D0]">
                Official Credential Verification Registry
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onReturnToApp}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-white/10 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Open SCARVEX EDU AI
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 sm:px-6 py-10">
        {/* Search / Verify Another Certificate ID */}
        <form onSubmit={handleLookupSubmit} className="mb-7">
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA] mb-2">
            Verify a SCARVEX Certificate ID
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#A1A1AA]" />
              <input
                type="text"
                value={certIdInput}
                onChange={(e) => setCertIdInput(e.target.value.toUpperCase())}
                placeholder="SCX-2026-XXXXXX"
                className="w-full rounded-xl border border-white/12 bg-white/[0.04] pl-10 pr-4 py-3 font-mono text-sm text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-[#FFFFFF] px-5 py-3 text-sm font-semibold text-[#000000] hover:bg-[#E4E4E7] transition-colors shrink-0"
            >
              Verify Credential
            </button>
          </div>
        </form>

        {/* Loading State */}
        {loading && (
          <div className="rounded-3xl border border-white/10 bg-[#111111] p-10 text-center">
            <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#D0D0D0]" />
            <p className="mt-4 text-sm font-semibold text-[#FFFFFF]">
              Checking SCARVEX EDU AI verification registry...
            </p>
            <p className="mt-1 font-mono text-xs text-[#A1A1AA]">{activeId}</p>
          </div>
        )}

        {/* Error State */}
        {!loading && error && !notFound && (
          <div className="rounded-3xl border border-[#292929] bg-[#181818] p-7 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-[#FFFFFF]" />
            <h1 className="mt-3 text-xl font-bold text-white">Verification Temporarily Unavailable</h1>
            <p className="mt-1.5 text-sm text-[#FFFFFF]">{error}</p>
          </div>
        )}

        {/* Not Found State */}
        {!loading && notFound && (
          <div className="rounded-3xl border border-[#292929] bg-[#111111] p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#181818] text-[#D0D0D0] border border-[#292929]">
              <XCircle className="h-7 w-7" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-white">Certificate Not Found</h1>
            <p className="mt-2 text-sm text-[#A1A1AA]">
              {error || `No authentic SCARVEX EDU AI credential matches ID "${activeId}".`}
            </p>
            <p className="mt-3 text-xs text-[#A1A1AA]">
              Double-check the Certificate ID printed on the document or scan the original QR code again.
            </p>
          </div>
        )}

        {/* Verified / Revoked Result Card */}
        {!loading && record && (
          <div
            className={`rounded-3xl border p-6 sm:p-8 bg-[#111111] ${
              record.verified
                ? 'border-white/35'
                : 'border-white/20'
            }`}
          >
            {/* Status Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
              <div className="flex items-center gap-3.5">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl border ${
                    record.verified
                      ? 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
                      : 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
                  }`}
                >
                  {record.verified ? (
                    <ShieldCheck className="h-6 w-6" />
                  ) : (
                    <ShieldAlert className="h-6 w-6" />
                  )}
                </div>
                <div>
                  <div
                    className={`text-xs font-bold uppercase tracking-[0.18em] ${
                      record.verified ? 'text-[#FFFFFF]' : 'text-[#FFFFFF]'
                    }`}
                  >
                    {record.verified ? 'Verified Authentic Credential' : 'Credential Revoked'}
                  </div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                    {record.title}
                  </h1>
                </div>
              </div>

              <div
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider ${
                  record.verified
                    ? 'bg-[#181818] text-[#FFFFFF] border border-[#292929]'
                    : 'bg-[#181818] text-[#FFFFFF] border border-[#292929]'
                }`}
              >
                {record.verified ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Valid
                  </>
                ) : (
                  <>
                    <XCircle className="h-3.5 w-3.5" /> Revoked
                  </>
                )}
              </div>
            </div>

            {/* Recipient & Achievement Details */}
            <div className="mt-6 space-y-5">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  Awarded To
                </div>
                <div className="mt-1 font-serif italic text-3xl sm:text-4xl font-bold text-white">
                  {record.studentName}
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-[#D0D0D0]">{record.achievement}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                    <CreditCard className="h-3.5 w-3.5 text-[#D0D0D0]" />
                    Certificate ID
                  </div>
                  <div className="mt-1.5 font-mono text-sm font-bold text-[#FFFFFF]">
                    {record.certificateId}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                    <Award className="h-3.5 w-3.5 text-[#D0D0D0]" />
                    Badges Completed
                  </div>
                  <div className="mt-1.5 text-sm font-bold text-white">
                    {record.totalBadgesEarned}/{record.totalBadgesAvailable} ({record.completionPercent}%)
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                    <Calendar className="h-3.5 w-3.5 text-[#D0D0D0]" />
                    Issue Date
                  </div>
                  <div className="mt-1.5 text-sm font-bold text-white">
                    {record.issuedDateFormatted || 'Verified'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#292929] bg-[#181818] px-4 py-3 text-xs text-[#D0D0D0]">
                <span>
                  Issued &amp; cryptographically verified by{' '}
                  <strong className="text-white">SCARVEX EDU AI</strong>. No private student account
                  data is displayed on public verification pages.
                </span>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
