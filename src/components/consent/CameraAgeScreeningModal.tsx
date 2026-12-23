import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { useConsent } from '../../context/ConsentContext';
import { analyzeCameraFrameEphemeral, type CameraAnalyzeResponse } from '../../lib/consentApi';

export const CameraAgeScreeningModal: React.FC = () => {
  const { cameraModalOpen, completeCameraScreening, submitDob } = useConsent();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [step, setStep] = useState<'intro' | 'camera' | 'result' | 'dob'>('intro');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lightingLevel, setLightingLevel] = useState<number>(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<CameraAnalyzeResponse | null>(null);

  // Alternative DOB confirmation form
  const [dob, setDob] = useState('');
  const [dobError, setDobError] = useState<string | null>(null);
  const [dobSubmitting, setDobSubmitting] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!cameraModalOpen) {
      stopCamera();
      setStep('intro');
      setResult(null);
      setCameraError(null);
      setDobError(null);
    }
    return () => stopCamera();
  }, [cameraModalOpen, stopCamera]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not available on this device/browser. Continue with Date of Birth instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setStep('camera');
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError('Camera permission was denied or unavailable. No image was captured — you can continue with Date of Birth below.');
      await completeCameraScreening('camera_unavailable');
    }
  }, [completeCameraScreening]);

  // Real client-side lighting brightness sampling (no face recognition, no data retained)
  useEffect(() => {
    if (step !== 'camera') return;
    const interval = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;
      const w = 64;
      const h = 48;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h).data;
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        sum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      }
      setLightingLevel(Math.round(sum / (w * h)));
    }, 450);
    return () => window.clearInterval(interval);
  }, [step]);

  const captureAndScreen = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    setAnalyzing(true);
    try {
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      // Clear canvas immediately after extracting ephemeral RAM payload
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      stopCamera();

      const resp = await analyzeCameraFrameEphemeral({
        imageBase64: dataUrl,
        mimeType: 'image/jpeg',
      });
      setResult(resp);
      setStep('result');
    } catch {
      stopCamera();
      setResult({
        estimate: 'uncertain_range',
        lightingOk: false,
        confidenceNote: 'Screening could not be completed. Please confirm your Date of Birth below.',
        isVerifiedAge: false,
        biometricDataRetained: false,
        frameDiscardedImmediately: true,
        providerUsed: 'unavailable',
      });
      setStep('result');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDobSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDobError(null);
    if (!dob) {
      setDobError('Please select your date of birth.');
      return;
    }
    setDobSubmitting(true);
    try {
      await submitDob(dob);
    } catch (err) {
      setDobError(err instanceof Error ? err.message : 'Unable to verify date of birth.');
    } finally {
      setDobSubmitting(false);
    }
  };

  const handleFinishWithScreening = async () => {
    if (!result) {
      await completeCameraScreening('skipped_to_dob');
      return;
    }
    const status =
      result.providerUsed === 'unavailable'
        ? 'provider_unavailable'
        : result.estimate === 'likely_under_18'
          ? 'completed_likely_minor'
          : result.estimate === 'likely_18_plus'
            ? 'completed_likely_adult'
            : 'completed_uncertain';
    // Always proceed to server-side DOB confirmation — screening is NEVER treated as verified age!
    await completeCameraScreening(status, result.estimate);
    setStep('dob');
  };

  if (!cameraModalOpen) return null;

  const lightingGood = lightingLevel >= 45;

  return (
    <div
      className="fixed inset-0 z-[98] flex items-center justify-center bg-[#000000]/90 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="age-screening-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#292929] bg-[#0B0B0D] p-5 text-[#FFFFFF] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#1E1E22] pb-3.5">
          <div className="space-y-0.5">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-[#A1A1AA]">
              Age Eligibility Check
            </p>
            <h2 id="age-screening-title" className="text-base font-semibold text-[#FFFFFF]">
              {step === 'dob'
                ? 'Confirm Date of Birth'
                : step === 'result'
                  ? 'Screening Complete (Not Verified Age)'
                  : 'Optional Quick Camera Screening'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setStep('dob');
            }}
            aria-label="Switch to Date of Birth verification"
            className="rounded-lg border border-[#292929] p-1.5 text-[#A1A1AA] hover:text-[#FFFFFF] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

        {step === 'intro' && (
          <div className="mt-4 space-y-4 text-xs">
            <div className="rounded-xl border border-[#222226] bg-[#121215] p-3.5 space-y-2 text-[#D0D0D0] leading-relaxed">
              <div className="flex items-center gap-2 text-[#FFFFFF] font-semibold">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                Privacy-First, Non-Biometric Screening
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-[#A1A1AA]">
                <li>Single ephemeral frame checked in memory and immediately discarded.</li>
                <li>Zero image storage, zero facial recognition, and zero biometric templates.</li>
                <li>Coarse estimate is <strong className="text-[#FFFFFF]">uncertain only</strong> — never verified age.</li>
                <li>You can always skip directly to Date of Birth or Parent/Guardian verification.</li>
              </ul>
            </div>

            {cameraError && (
              <p className="rounded-xl border border-[#3A3A3E] bg-[#17171A] px-3 py-2 text-[11px] text-[#E4E4E7]">
                {cameraError}
              </p>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void startCamera()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] transition-colors"
              >
                <Camera className="h-4 w-4" />
                Enable Front Camera (Optional)
              </button>
              <button
                type="button"
                onClick={() => setStep('dob')}
                className="w-full rounded-xl border border-[#292929] bg-[#121215] px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:border-[#52525B] transition-colors"
              >
                Use Date of Birth Instead (Recommended)
              </button>
            </div>
          </div>
        )}

        {step === 'camera' && (
          <div className="mt-4 space-y-3 text-xs">
            <div className="relative overflow-hidden rounded-2xl border border-[#292929] bg-[#000000] aspect-[4/3]">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover scale-x-[-1]"
              />
              {/* Face oval positioning guide */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-52 w-40 rounded-full border-2 border-dashed border-[#FFFFFF]/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
              </div>
              <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-full border border-[#3A3A3E] bg-[#0B0B0D]/90 px-3 py-1 text-[10px] font-medium text-[#FFFFFF]">
                {lightingGood ? 'Lighting OK — Center face in oval' : 'Move to brighter light'}
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={analyzing}
                onClick={() => void captureAndScreen()}
                className="flex-1 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-60 transition-colors"
              >
                {analyzing ? 'Checking frame in RAM...' : 'Check Estimate'}
              </button>
              <button
                type="button"
                disabled={analyzing}
                onClick={() => {
                  stopCamera();
                  setStep('dob');
                }}
                className="rounded-xl border border-[#292929] bg-[#121215] px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:border-[#52525B] transition-colors"
              >
                Use Date of Birth
              </button>
            </div>
          </div>
        )}

        {step === 'result' && result && (
          <div className="mt-4 space-y-4 text-xs">
            <div className="rounded-xl border border-[#292929] bg-[#121215] p-4 space-y-2">
              <div className="flex items-center gap-2 text-[#FFFFFF] font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Coarse Estimate:{' '}
                {result.estimate === 'likely_under_18'
                  ? 'Likely Under 18 (Uncertain)'
                  : result.estimate === 'likely_18_plus'
                    ? 'Likely 18+ (Uncertain)'
                    : 'Uncertain Range'}
              </div>
              <p className="text-[11px] leading-relaxed text-[#A1A1AA]">{result.confidenceNote}</p>
              <p className="text-[10px] text-[#71717A]">
                Frame discarded immediately. Zero biometric data or images stored.
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => void startCamera()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#292929] bg-[#121215] px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:border-[#52525B]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
              <button
                type="button"
                onClick={() => void handleFinishWithScreening()}
                className="flex-1 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
              >
                Confirm Date of Birth
              </button>
            </div>
          </div>
        )}

        {step === 'dob' && (
          <form onSubmit={handleDobSubmit} className="mt-4 space-y-4 text-xs">
            <p className="text-[11px] leading-relaxed text-[#A1A1AA]">
              Age is calculated securely on our server. Only birth year, birth month, and eligibility
              status are retained — your full birth date is discarded immediately after evaluation.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="screening-dob" className="block font-medium text-[#FFFFFF]">
                Date of Birth
              </label>
              <input
                id="screening-dob"
                type="date"
                required
                max={new Date().toISOString().slice(0, 10)}
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full rounded-xl border border-[#292929] bg-[#121215] px-3 py-2.5 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
            </div>

            {dobError && (
              <p className="rounded-xl border border-[#3A3A3E] bg-[#17171A] px-3 py-2 text-[11px] text-[#E4E4E7]">
                {dobError}
              </p>
            )}

            <button
              type="submit"
              disabled={dobSubmitting}
              className="w-full rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-60 transition-colors"
            >
              {dobSubmitting ? 'Evaluating on server...' : 'Verify Age Eligibility'}
            </button>
            <p className="text-[10px] leading-snug text-[#71717A]">
              Under-18 accounts are placed in restricted Child Safety Mode until verifiable parent
              or legal guardian consent is completed.
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
