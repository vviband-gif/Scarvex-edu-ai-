import React from 'react';
import { Calendar, CreditCard, QrCode, ShieldCheck, Star } from 'lucide-react';
import { BRAND_LOGO_URL } from '../lib/brand';
import {
  CertificateEmblemStyle,
  CertificateHeaderFont,
  DEFAULT_CERTIFICATE_STYLE,
  getHeaderFontOption,
} from '../lib/certificateStyles';

interface CertificateArtworkProps {
  studentName: string;
  totalBadgesEarned: number;
  totalBadgesAvailable: number;
  completionPercent: number;
  issuedDateFormatted: string;
  certificateId: string;
  qrDataUrl?: string;
  status?: 'valid' | 'revoked';
  locked?: boolean;
  headerFont?: CertificateHeaderFont;
  emblemStyle?: CertificateEmblemStyle;
  className?: string;
  printTarget?: boolean;
}

/**
 * Reusable flat monochrome vector emblem renderer used both inside CertificateArtwork
 * and inside the Certificate Generator Settings selector.
 */
export const CertificateEmblemSvg: React.FC<{
  style: CertificateEmblemStyle;
  className?: string;
}> = ({ style, className = 'w-24 sm:w-36 md:w-44 h-auto' }) => {
  if (style === 'royal_shield') {
    return (
      <svg viewBox="0 0 180 120" className={className} aria-hidden="true">
        <g fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round">
          <path d="M46 38 L16 26 L26 44 L14 54 L32 62 L24 76 L48 72" />
          <path d="M134 38 L164 26 L154 44 L166 54 L148 62 L156 76 L132 72" />
        </g>
        <g fill="#FFFFFF" fillOpacity="0.16">
          <polygon points="46,38 18,28 28,44 46,48" />
          <polygon points="134,38 162,28 152,44 134,48" />
        </g>
        <polygon points="72,12 81,22 90,8 99,22 108,12 104,24 76,24" fill="#FFFFFF" />
        <path
          d="M90 20 L132 32 L127 72 C125 89 108 101 90 108 C72 101 55 89 53 72 L48 32 Z"
          fill="#000000"
          stroke="#FFFFFF"
          strokeWidth="2.4"
        />
        <path
          d="M90 27 L125 37 L121 71 C119 85 105 95 90 101 C75 95 61 85 59 71 L55 37 Z"
          fill="none"
          stroke="#808080"
          strokeWidth="1.4"
        />
      </svg>
    );
  }

  if (style === 'orbital_star') {
    return (
      <svg viewBox="0 0 180 120" className={className} aria-hidden="true">
        <ellipse
          cx="90"
          cy="56"
          rx="74"
          ry="24"
          transform="rotate(-22 90 56)"
          fill="none"
          stroke="#D0D0D0"
          strokeWidth="1.6"
          strokeDasharray="6 4"
        />
        <ellipse
          cx="90"
          cy="56"
          rx="74"
          ry="24"
          transform="rotate(22 90 56)"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.6"
        />
        <polygon
          points="90,4 101,34 132,22 114,50 144,56 114,62 132,90 101,78 90,108 79,78 48,90 66,62 36,56 66,50 48,22 79,34"
          fill="#FFFFFF"
          fillOpacity="0.14"
          stroke="#D0D0D0"
          strokeWidth="1.2"
        />
        <circle cx="24" cy="40" r="3.5" fill="#FFFFFF" />
        <circle cx="156" cy="72" r="3.5" fill="#FFFFFF" />
        <circle cx="156" cy="40" r="2.8" fill="#808080" />
        <circle cx="24" cy="72" r="2.8" fill="#808080" />
        <circle cx="90" cy="56" r="38" fill="#000000" stroke="#FFFFFF" strokeWidth="2.2" />
        <circle cx="90" cy="56" r="33" fill="none" stroke="#808080" strokeWidth="1.3" />
      </svg>
    );
  }

  if (style === 'minimal_seal') {
    return (
      <svg viewBox="0 0 180 120" className={className} aria-hidden="true">
        <circle
          cx="90"
          cy="56"
          r="50"
          fill="none"
          stroke="#808080"
          strokeOpacity="0.6"
          strokeWidth="1.2"
          strokeDasharray="2 5"
        />
        <line x1="22" y1="56" x2="36" y2="56" stroke="#FFFFFF" strokeWidth="1.5" />
        <line x1="144" y1="56" x2="158" y2="56" stroke="#FFFFFF" strokeWidth="1.5" />
        <polygon points="20,56 24,52 28,56 24,60" fill="#FFFFFF" />
        <polygon points="152,56 156,52 160,56 156,60" fill="#FFFFFF" />
        <polygon points="90,4 94,9 90,14 86,9" fill="#FFFFFF" />
        <circle cx="90" cy="56" r="43" fill="#000000" stroke="#FFFFFF" strokeWidth="2" />
        <circle cx="90" cy="56" r="36" fill="none" stroke="#D0D0D0" strokeWidth="1.1" />
        <circle cx="90" cy="56" r="31" fill="none" stroke="#FFFFFF" strokeOpacity="0.25" strokeWidth="0.9" />
      </svg>
    );
  }

  // Default: 'laurel_crest'
  return (
    <svg viewBox="0 0 180 120" className={className} aria-hidden="true">
      <g fill="#D0D0D0">
        <ellipse cx="36" cy="24" rx="9" ry="4" transform="rotate(-35 36 24)" />
        <ellipse cx="29" cy="39" rx="9" ry="4" transform="rotate(-20 29 39)" />
        <ellipse cx="26" cy="55" rx="9" ry="4" transform="rotate(-4 26 55)" />
        <ellipse cx="28" cy="71" rx="9" ry="4" transform="rotate(14 28 71)" />
        <ellipse cx="36" cy="86" rx="9" ry="4" transform="rotate(32 36 86)" />
      </g>
      <g fill="#D0D0D0">
        <ellipse cx="144" cy="24" rx="9" ry="4" transform="rotate(35 144 24)" />
        <ellipse cx="151" cy="39" rx="9" ry="4" transform="rotate(20 151 39)" />
        <ellipse cx="154" cy="55" rx="9" ry="4" transform="rotate(4 154 55)" />
        <ellipse cx="152" cy="71" rx="9" ry="4" transform="rotate(-14 152 71)" />
        <ellipse cx="144" cy="86" rx="9" ry="4" transform="rotate(-32 144 86)" />
      </g>
      <circle cx="90" cy="56" r="44" fill="#000000" stroke="#FFFFFF" strokeWidth="2.5" />
      <circle cx="90" cy="56" r="39" fill="none" stroke="#808080" strokeWidth="1.5" />
    </svg>
  );
};

/**
 * Pure black-and-white architectural vector rendition of the SCARVEX EDU AI
 * Master Achievement Certificate (A4 landscape aspect ratio 1122:794, zero gradients).
 */
export const CertificateArtwork: React.FC<CertificateArtworkProps> = ({
  studentName,
  totalBadgesEarned,
  totalBadgesAvailable,
  completionPercent,
  issuedDateFormatted,
  certificateId,
  qrDataUrl,
  status = 'valid',
  locked = false,
  headerFont = DEFAULT_CERTIFICATE_STYLE.headerFont,
  emblemStyle = DEFAULT_CERTIFICATE_STYLE.emblemStyle,
  className = '',
  printTarget = false,
}) => {
  const displayName = studentName.trim() || 'Your Full Name';
  const nameLength = displayName.length;
  const nameSizeClass =
    nameLength > 34
      ? 'text-xl sm:text-2xl md:text-3xl'
      : nameLength > 22
        ? 'text-2xl sm:text-3xl md:text-4xl'
        : 'text-3xl sm:text-4xl md:text-5xl';

  const headerFontSpec = getHeaderFontOption(headerFont);

  return (
    <div
      className={`relative w-full aspect-[1122/794] overflow-hidden rounded-2xl bg-black text-white select-none border border-white/30 ${
        printTarget ? 'scarvex-cert-print-root' : ''
      } ${className}`}
    >
      {/* Flat Monochrome Architectural Frame SVG (Zero Gradients) */}
      <svg
        viewBox="0 0 1122 794"
        className="absolute inset-0 h-full w-full pointer-events-none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <rect width="1122" height="794" fill="#000000" />

        {/* Subtle geometric hairline accents */}
        <g stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="1.4" fill="none">
          <path d="M0 195 L185 380 M0 225 L155 380" />
          <path d="M0 545 L245 794 M0 580 L210 794" />
          <path d="M840 0 L680 160 M870 0 L710 160" />
          <path d="M1122 570 L900 794" />
        </g>

        {/* Corner beveled solid monochrome plates */}
        <polygon points="0,0 112,0 88,16 16,16 16,88 0,112" fill="#FFFFFF" opacity="0.9" />
        <polygon points="1122,0 1010,0 1034,16 1106,16 1106,88 1122,112" fill="#FFFFFF" opacity="0.9" />
        <polygon points="0,794 112,794 88,778 16,778 16,706 0,682" fill="#FFFFFF" opacity="0.9" />
        <polygon points="1122,794 1010,794 1034,778 1106,778 1106,706 1122,682" fill="#FFFFFF" opacity="0.9" />

        {/* Outer geometric chamfered border */}
        <polygon
          points="56,22 1066,22 1100,56 1100,738 1066,772 56,772 22,738 22,56"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.4"
        />
        {/* Inner hairline border */}
        <polygon
          points="66,32 1056,32 1090,66 1090,728 1056,762 66,762 32,728 32,66"
          fill="none"
          stroke="#808080"
          strokeOpacity="0.45"
          strokeWidth="1.1"
        />

        {/* Right-side monochrome neural geometry motif */}
        <g opacity="0.22" transform="translate(885, 195)">
          <circle cx="150" cy="140" r="105" fill="none" stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="8 6" />
          <circle cx="150" cy="140" r="78" fill="#0A0A0A" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="150" cy="140" r="34" fill="#1C1C1C" stroke="#FFFFFF" strokeWidth="1.8" />
          <ellipse cx="102" cy="128" rx="18" ry="6" fill="#D0D0D0" />
          <path d="M72 140 L34 140 M95 85 L52 52 M95 195 L52 228" stroke="#FFFFFF" strokeWidth="1.6" />
          <circle cx="34" cy="140" r="4" fill="#FFFFFF" />
          <circle cx="52" cy="52" r="4" fill="#FFFFFF" />
          <circle cx="52" cy="228" r="4" fill="#FFFFFF" />
          <path d="M90 225 Q138 275 195 335" fill="none" stroke="#808080" strokeWidth="2" />
          <path d="M115 215 Q162 265 210 315" fill="none" stroke="#FFFFFF" strokeWidth="1.4" />
        </g>

        {/* Crisp solid hairline beneath Master Achievement crest */}
        <rect x="145" y="198" width="832" height="1.5" fill="#303030" />
      </svg>

      {/* Left lower-mid translucent SCARVEX watermark */}
      <div className="pointer-events-none absolute left-[4.2%] top-[44%] w-[13.5%] opacity-[0.12] grayscale">
        <img src={BRAND_LOGO_URL} alt="" className="w-full h-auto object-contain" />
      </div>

      {/* Main Content Layer */}
      <div
        className={`relative z-10 flex h-full w-full flex-col justify-between px-[5.5%] py-[4.4%] transition-all duration-500 ${
          locked ? 'blur-[5px] opacity-75 scale-[0.99]' : ''
        }`}
      >
        {/* TOP HEADER ROW */}
        <div className="grid grid-cols-3 items-start gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3.5">
            <div className="flex h-11 w-11 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-xl border border-white/50 bg-black p-1.5">
              <img
                src={BRAND_LOGO_URL}
                alt="SCARVEX EDU AI Logo"
                className="h-full w-full object-contain grayscale contrast-125"
              />
            </div>
            <div className="h-10 sm:h-14 w-[1.5px] bg-white/50 shrink-0" />
            <div className="min-w-0 leading-tight">
              <div className="text-[12px] sm:text-xl md:text-2xl font-extrabold tracking-[0.08em] text-white">
                SCARVEX
              </div>
              <div className="text-[11px] sm:text-lg md:text-xl font-extrabold tracking-[0.08em] text-[#D0D0D0]">
                EDU AI
              </div>
              <div className="mt-0.5 text-[6px] sm:text-[9px] tracking-[0.18em] text-[#A1A1AA] font-medium">
                LEARN • PRACTICE • GROW
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center -mt-1">
            <div className="relative flex items-center justify-center">
              <CertificateEmblemSvg style={emblemStyle} />
              <div className="absolute inset-0 flex flex-col items-center justify-center pb-2">
                <img
                  src={BRAND_LOGO_URL}
                  alt=""
                  className="h-7 w-7 sm:h-11 sm:w-11 object-contain grayscale contrast-125"
                />
              </div>
              <div className="absolute -bottom-1 sm:bottom-0 rounded-md border border-white bg-white px-2.5 sm:px-4 py-0.5 text-[6px] sm:text-[9px] font-black tracking-[0.14em] text-black whitespace-nowrap">
                MASTER ACHIEVEMENT
              </div>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-white">
              <Star className="h-2 w-2 sm:h-2.5 sm:w-2.5 fill-current" />
              <Star className="h-2.5 w-2.5 sm:h-3 sm:w-3 fill-current" />
              <Star className="h-2 w-2 sm:h-2.5 sm:w-2.5 fill-current" />
            </div>
          </div>

          <div className="text-right pt-1">
            <p className="font-serif italic text-[10px] sm:text-base md:text-lg leading-snug text-white">
              Smarter Learning.
              <br />A Brighter Future.
            </p>
            <div className="ml-auto mt-1.5 h-[2px] w-20 sm:w-36 rounded-full bg-white/50" />
          </div>
        </div>

        {/* CENTERPIECE */}
        <div className="flex flex-col items-center text-center my-auto px-2 sm:px-6">
          <h2
            style={{
              fontFamily: headerFontSpec.fontFamily,
              letterSpacing: headerFontSpec.letterSpacing,
              fontWeight: headerFontSpec.fontWeight,
            }}
            className="text-2xl sm:text-5xl md:text-6xl text-white transition-all duration-200"
          >
            CERTIFICATE
          </h2>

          <div className="mt-1 flex items-center justify-center gap-3 w-full max-w-xl">
            <span className="h-[1.5px] flex-1 bg-white/40" />
            <span
              style={{
                fontFamily: headerFontSpec.fontFamily,
                letterSpacing: headerFontSpec.subtitleTracking,
              }}
              className="text-[9px] sm:text-sm md:text-base font-bold text-[#FFFFFF] whitespace-nowrap"
            >
              OF ACHIEVEMENT
            </span>
            <span className="h-[1.5px] flex-1 bg-white/40" />
          </div>

          <p className="mt-2 sm:mt-3.5 max-w-2xl text-[9px] sm:text-sm md:text-[15px] leading-relaxed text-[#D0D0D0]">
            This certificate is proudly awarded for successfully earning
            <br className="hidden sm:inline" /> all available achievement badges on{' '}
            <span className="font-bold text-white">SCARVEX EDU AI</span>.
          </p>

          <div className="mt-2.5 sm:mt-4 flex items-center justify-center gap-3 w-full max-w-md">
            <span className="h-px flex-1 bg-white/30" />
            <span className="font-serif italic text-[9px] sm:text-xs md:text-sm text-[#D0D0D0]">
              Presented to
            </span>
            <span className="h-px flex-1 bg-white/30" />
          </div>

          <div className="mt-1 sm:mt-2 w-full max-w-2xl px-2">
            <p
              className={`font-serif italic font-bold tracking-wide text-white truncate ${nameSizeClass}`}
              title={displayName}
            >
              {displayName}
            </p>
          </div>

          <div className="mt-1.5 sm:mt-2.5 flex items-center justify-center gap-2 w-full max-w-lg">
            <span className="h-[1.5px] flex-1 bg-white/40" />
            <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rotate-45 bg-white" />
            <span className="h-[1.5px] flex-1 bg-white/40" />
          </div>

          <div className="mt-2 sm:mt-3.5 inline-flex items-center gap-2 rounded-full border border-[#808080] bg-[#111111] px-3.5 sm:px-6 py-1 sm:py-1.5">
            <span className="flex h-4 w-4 sm:h-6 sm:w-6 items-center justify-center rounded-full bg-white text-black">
              <Star className="h-2.5 w-2.5 sm:h-3.5 sm:w-3.5 fill-current" />
            </span>
            <span className="text-[9px] sm:text-sm md:text-base font-semibold tracking-wide text-white tabular-nums">
              Total Badges Earned:{' '}
              <span className="font-extrabold text-white">
                {totalBadgesEarned}/{totalBadgesAvailable} ({completionPercent}%)
              </span>
            </span>
          </div>
        </div>

        {/* BOTTOM METADATA + QR + AUTHORIZED SIGNATURE */}
        <div className="mt-1">
          <div className="grid grid-cols-4 items-center gap-2 sm:gap-4 border-t border-white/20 pt-2.5 sm:pt-3.5">
            <div className="flex items-center gap-1.5 sm:gap-2.5 border-r border-white/20 pr-2">
              <Calendar className="h-3.5 w-3.5 sm:h-6 sm:w-6 shrink-0 text-white" />
              <div className="min-w-0">
                <div className="text-[7px] sm:text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                  Completion Date
                </div>
                <div className="truncate text-[8px] sm:text-xs md:text-sm font-semibold text-white">
                  {issuedDateFormatted || 'Auto-Generated'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2.5 border-r border-white/20 pr-2">
              <CreditCard className="h-3.5 w-3.5 sm:h-6 sm:w-6 shrink-0 text-white" />
              <div className="min-w-0">
                <div className="text-[7px] sm:text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                  Certificate ID
                </div>
                <div className="truncate font-mono text-[8px] sm:text-xs md:text-sm font-bold text-white">
                  {certificateId || 'SCX-XXXX-XXXXXX'}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center border-r border-white/20 pr-2">
              <div className="flex items-center gap-2">
                <div className="flex h-10 w-10 sm:h-16 sm:w-16 items-center justify-center rounded-md bg-white p-1 border border-white">
                  {qrDataUrl && !locked ? (
                    <img
                      src={qrDataUrl}
                      alt={`Verification QR code for ${certificateId}`}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <QrCode className="h-6 w-6 sm:h-10 sm:w-10 text-black" />
                  )}
                </div>
                <div className="hidden md:block text-left">
                  <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-white">
                    <ShieldCheck className="h-3 w-3" />
                    Verified
                  </div>
                  <div className="text-[9px] text-[#A1A1AA] leading-tight">
                    Scan QR to verify
                    <br />
                    authenticity
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center text-center pl-1">
              <div className="font-serif italic text-base sm:text-2xl md:text-3xl font-bold leading-none text-white">
                Scarvex
              </div>
              <div className="mt-1 h-px w-full max-w-[140px] bg-white/50" />
              <div className="mt-1 text-[7px] sm:text-[10px] text-[#D0D0D0]">Authorized Signature</div>
              <div className="text-[7px] sm:text-[11px] font-extrabold tracking-[0.1em] text-white">
                SCARVEX EDU AI
              </div>
            </div>
          </div>

          <div className="mt-2 sm:mt-3 flex flex-col items-center text-center">
            <div className="flex items-center justify-center gap-3 w-full max-w-md">
              <span className="h-px flex-1 bg-white/30" />
              <span className="text-[7px] sm:text-[11px] tracking-[0.28em] text-[#FFFFFF] font-medium">
                LEARN • EXPLORE • ACHIEVE
              </span>
              <span className="h-px flex-1 bg-white/30" />
            </div>
            <div className="mt-0.5 text-[7px] sm:text-[10px] text-[#A1A1AA]">
              Powered by SCARVEX EDU AI
            </div>
          </div>
        </div>
      </div>

      {status === 'revoked' && !locked && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/75">
          <div className="-rotate-12 rounded-xl border-2 border-white bg-black px-6 py-2 text-lg sm:text-3xl font-black tracking-[0.25em] text-white uppercase">
            REVOKED
          </div>
        </div>
      )}
    </div>
  );
};
