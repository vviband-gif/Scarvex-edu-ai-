import React from 'react';
import { Box, RotateCcw } from 'lucide-react';

export type SchematicKind =
  | 'rover'
  | 'arm'
  | 'quadrotor'
  | 'gearbox'
  | 'anatomy'
  | 'astronomy'
  | 'mesh'
  | 'vr'
  | 'cad';

interface WebGLFallbackViewProps {
  title: string;
  subtitle?: string;
  reason?: string | null;
  schematic?: SchematicKind;
  metrics?: Array<{ label: string; value: string }>;
  onRetry?: () => void;
  className?: string;
}

function SchematicBlueprintSvg({ kind }: { kind: SchematicKind }) {
  if (kind === 'rover' || kind === 'cad') {
    return (
      <svg viewBox="0 0 280 120" className="w-full max-w-[260px] h-28 mx-auto" aria-hidden="true">
        <rect x="65" y="40" width="150" height="34" rx="4" fill="#181818" stroke="#FFFFFF" strokeWidth="1.5" />
        <rect x="92" y="24" width="96" height="16" rx="2" fill="#111111" stroke="#A1A1AA" strokeWidth="1.2" />
        <circle cx="140" cy="18" r="7" fill="#FFFFFF" />
        <line x1="140" y1="24" x2="140" y2="18" stroke="#FFFFFF" strokeWidth="1.5" />
        {[82, 198].map((cx) => (
          <g key={cx}>
            <circle cx={cx} cy="82" r="17" fill="#111111" stroke="#FFFFFF" strokeWidth="2" />
            <circle cx={cx} cy="82" r="6" fill="#A1A1AA" />
          </g>
        ))}
        <line x1="25" y1="100" x2="255" y2="100" stroke="#292929" strokeWidth="1" strokeDasharray="4 4" />
      </svg>
    );
  }

  if (kind === 'arm') {
    return (
      <svg viewBox="0 0 280 120" className="w-full max-w-[260px] h-28 mx-auto" aria-hidden="true">
        <rect x="65" y="90" width="76" height="14" rx="2" fill="#181818" stroke="#FFFFFF" strokeWidth="1.5" />
        <line x1="103" y1="90" x2="132" y2="44" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" />
        <line x1="132" y1="44" x2="195" y2="52" stroke="#D0D0D0" strokeWidth="4" strokeLinecap="round" />
        <circle cx="103" cy="90" r="6" fill="#FFFFFF" />
        <circle cx="132" cy="44" r="6" fill="#FFFFFF" />
        <circle cx="195" cy="52" r="5" fill="#A1A1AA" />
        <path d="M 200 44 L 214 44 M 200 60 L 214 60" stroke="#FFFFFF" strokeWidth="2" />
      </svg>
    );
  }

  if (kind === 'quadrotor') {
    return (
      <svg viewBox="0 0 280 120" className="w-full max-w-[260px] h-28 mx-auto" aria-hidden="true">
        <line x1="55" y1="58" x2="225" y2="58" stroke="#A1A1AA" strokeWidth="2.5" />
        <rect x="118" y="46" width="44" height="24" rx="4" fill="#181818" stroke="#FFFFFF" strokeWidth="1.5" />
        <ellipse cx="62" cy="44" rx="34" ry="5" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
        <ellipse cx="218" cy="44" rx="34" ry="5" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
        <line x1="62" y1="44" x2="62" y2="58" stroke="#FFFFFF" strokeWidth="2" />
        <line x1="218" y1="44" x2="218" y2="58" stroke="#FFFFFF" strokeWidth="2" />
      </svg>
    );
  }

  if (kind === 'gearbox') {
    return (
      <svg viewBox="0 0 280 120" className="w-full max-w-[260px] h-28 mx-auto" aria-hidden="true">
        <circle cx="140" cy="60" r="46" fill="none" stroke="#52525B" strokeWidth="6" strokeDasharray="6 4" />
        <circle cx="140" cy="60" r="16" fill="#181818" stroke="#FFFFFF" strokeWidth="2" />
        {[0, 120, 240].map((deg) => {
          const rad = (deg * Math.PI) / 180;
          const x = 140 + Math.cos(rad) * 29;
          const y = 60 + Math.sin(rad) * 29;
          return <circle key={deg} cx={x} cy={y} r="10" fill="#111111" stroke="#D0D0D0" strokeWidth="1.5" />;
        })}
      </svg>
    );
  }

  if (kind === 'astronomy') {
    return (
      <svg viewBox="0 0 280 120" className="w-full max-w-[260px] h-28 mx-auto" aria-hidden="true">
        <circle cx="140" cy="60" r="12" fill="#FFFFFF" />
        <ellipse cx="140" cy="60" rx="36" ry="18" fill="none" stroke="#52525B" strokeWidth="1.2" />
        <ellipse cx="140" cy="60" rx="68" ry="30" fill="none" stroke="#52525B" strokeWidth="1.2" />
        <ellipse cx="140" cy="60" rx="102" ry="44" fill="none" stroke="#3F3F46" strokeWidth="1.2" />
        <circle cx="176" cy="60" r="3.5" fill="#D0D0D0" />
        <circle cx="88" cy="40" r="4.5" fill="#FFFFFF" />
        <circle cx="235" cy="74" r="4" fill="#A1A1AA" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 280 120" className="w-full max-w-[260px] h-28 mx-auto" aria-hidden="true">
      <polygon points="140,16 196,42 196,86 140,108 84,86 84,42" fill="#181818" stroke="#FFFFFF" strokeWidth="1.5" />
      <polyline points="84,42 140,64 196,42" fill="none" stroke="#A1A1AA" strokeWidth="1.2" />
      <line x1="140" y1="64" x2="140" y2="108" stroke="#A1A1AA" strokeWidth="1.2" />
    </svg>
  );
}

export function WebGLFallbackView({
  title,
  subtitle = '2D Blueprint & Telemetry Mode',
  reason,
  schematic = 'mesh',
  metrics,
  onRetry,
  className = '',
}: WebGLFallbackViewProps) {
  return (
    <div
      className={`w-full h-full min-h-[260px] bg-[#0A0A0A] border border-[#292929] rounded-xl p-5 flex flex-col items-center justify-center text-center gap-3 ${className}`}
    >
      <div className="inline-flex items-center gap-1.5 rounded-full border border-[#292929] bg-[#141414] px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-[#A1A1AA]">
        <Box className="w-3 h-3 text-[#FFFFFF]" />
        <span>{subtitle}</span>
      </div>

      <SchematicBlueprintSvg kind={schematic} />

      <div className="space-y-1 max-w-md">
        <p className="text-sm font-semibold text-[#FFFFFF]">{title}</p>
        <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
          3D hardware rendering is unavailable or paused in this browser ({reason || 'WebGL context inactive'}).
          All simulation controls, formulas, and labs remain active in 2D blueprint mode.
        </p>
      </div>

      {metrics && metrics.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {metrics.map((m) => (
            <div
              key={m.label}
              className="rounded-lg border border-[#292929] bg-[#141414] px-2.5 py-1 text-[11px] font-mono"
            >
              <span className="text-[#A1A1AA]">{m.label}: </span>
              <span className="text-[#FFFFFF] font-semibold">{m.value}</span>
            </div>
          ))}
        </div>
      )}

      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-[#FFFFFF] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Retry 3D Viewport
        </button>
      )}
    </div>
  );
}
