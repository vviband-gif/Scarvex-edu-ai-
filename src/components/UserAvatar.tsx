import React, { useEffect, useState } from 'react';
import { sanitizeAvatarUrl } from '../lib/safeUrl';
import { getInitials } from '../lib/gamification';

export interface AvatarPresetDefinition {
  id: string;
  value: string;
  label: string;
}

export const AVATAR_PRESETS: AvatarPresetDefinition[] = [
  { id: 'orbit', value: 'preset:orbit', label: 'Orbit' },
  { id: 'prism', value: 'preset:prism', label: 'Prism' },
  { id: 'neural', value: 'preset:neural', label: 'Neural' },
  { id: 'scholar', value: 'preset:scholar', label: 'Scholar' },
  { id: 'atom', value: 'preset:atom', label: 'Atom' },
  { id: 'grid', value: 'preset:grid', label: 'Matrix' },
  { id: 'wave', value: 'preset:wave', label: 'Pulse' },
  { id: 'crown', value: 'preset:crown', label: 'Apex' },
];

export function renderPresetGlyph(presetId: string, className = 'w-full h-full') {
  switch (presetId) {
    case 'orbit':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect width="64" height="64" fill="#111111" />
          <circle cx="32" cy="32" r="20" stroke="#FFFFFF" strokeWidth="1.75" strokeOpacity="0.3" />
          <ellipse
            cx="32"
            cy="32"
            rx="22"
            ry="9"
            transform="rotate(-30 32 32)"
            stroke="#FFFFFF"
            strokeWidth="2"
          />
          <circle cx="32" cy="32" r="6" fill="#FFFFFF" />
          <circle cx="48" cy="22" r="3" fill="#FFFFFF" />
        </svg>
      );
    case 'prism':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect width="64" height="64" fill="#111111" />
          <polygon points="32,12 52,48 12,48" stroke="#FFFFFF" strokeWidth="2.2" fill="#181818" />
          <polygon points="32,22 44,44 20,44" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.6" />
          <line x1="32" y1="12" x2="32" y2="48" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.5" />
          <circle cx="32" cy="36" r="3" fill="#FFFFFF" />
        </svg>
      );
    case 'neural':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect width="64" height="64" fill="#111111" />
          <path
            d="M18 22L32 16L46 22L42 42L32 48L22 42L18 22Z"
            stroke="#FFFFFF"
            strokeWidth="1.6"
            strokeOpacity="0.45"
          />
          <line x1="18" y1="22" x2="42" y2="42" stroke="#FFFFFF" strokeWidth="1.4" strokeOpacity="0.35" />
          <line x1="46" y1="22" x2="22" y2="42" stroke="#FFFFFF" strokeWidth="1.4" strokeOpacity="0.35" />
          <circle cx="32" cy="16" r="3" fill="#FFFFFF" />
          <circle cx="18" cy="22" r="2.8" fill="#FFFFFF" />
          <circle cx="46" cy="22" r="2.8" fill="#FFFFFF" />
          <circle cx="32" cy="32" r="4.5" fill="#FFFFFF" />
          <circle cx="22" cy="42" r="2.8" fill="#FFFFFF" />
          <circle cx="42" cy="42" r="2.8" fill="#FFFFFF" />
          <circle cx="32" cy="48" r="3" fill="#FFFFFF" />
        </svg>
      );
    case 'scholar':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect width="64" height="64" fill="#111111" />
          <polygon points="32,16 52,26 32,36 12,26" fill="#FFFFFF" />
          <path
            d="M20 31V41C20 44 25.4 47 32 47C38.6 47 44 44 44 41V31"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <line x1="50" y1="27" x2="50" y2="42" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
          <circle cx="50" cy="43" r="2.5" fill="#FFFFFF" />
        </svg>
      );
    case 'atom':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect width="64" height="64" fill="#111111" />
          <ellipse cx="32" cy="32" rx="22" ry="9" stroke="#FFFFFF" strokeWidth="1.75" />
          <ellipse
            cx="32"
            cy="32"
            rx="22"
            ry="9"
            transform="rotate(60 32 32)"
            stroke="#FFFFFF"
            strokeWidth="1.75"
          />
          <ellipse
            cx="32"
            cy="32"
            rx="22"
            ry="9"
            transform="rotate(120 32 32)"
            stroke="#FFFFFF"
            strokeWidth="1.75"
          />
          <circle cx="32" cy="32" r="4.5" fill="#FFFFFF" />
        </svg>
      );
    case 'grid':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect width="64" height="64" fill="#111111" />
          <rect x="14" y="14" width="15" height="15" rx="3" fill="#FFFFFF" />
          <rect x="35" y="14" width="15" height="15" rx="3" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="14" y="35" width="15" height="15" rx="3" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="35" y="35" width="15" height="15" rx="3" fill="#FFFFFF" fillOpacity="0.35" stroke="#FFFFFF" strokeWidth="1.5" />
        </svg>
      );
    case 'wave':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect width="64" height="64" fill="#111111" />
          <path
            d="M10 34H18L23 20L30 45L36 26L41 38L46 34H54"
            stroke="#FFFFFF"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="23" cy="20" r="2.2" fill="#FFFFFF" />
          <circle cx="30" cy="45" r="2.2" fill="#FFFFFF" />
        </svg>
      );
    case 'crown':
    default:
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <rect width="64" height="64" fill="#111111" />
          <path
            d="M14 44L17 22L26 32L32 18L38 32L47 22L50 44H14Z"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinejoin="round"
            fill="#181818"
          />
          <line x1="16" y1="49" x2="48" y2="49" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="32" cy="18" r="2.5" fill="#FFFFFF" />
        </svg>
      );
  }
}

export type AvatarSize = '2xs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<AvatarSize, { box: string; text: string }> = {
  '2xs': { box: 'w-[20px] h-[20px]', text: 'text-[8px]' },
  xs: { box: 'w-7 h-7', text: 'text-[10px]' },
  sm: { box: 'w-8 h-8', text: 'text-[11px]' },
  md: { box: 'w-9 h-9', text: 'text-xs' },
  lg: { box: 'w-14 h-14', text: 'text-base' },
  xl: { box: 'w-20 h-20', text: 'text-xl' },
};

interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  size?: AvatarSize;
  shape?: 'circle' | 'rounded';
  className?: string;
  alt?: string;
}

export function UserAvatar({
  src,
  name,
  size = 'md',
  shape = 'circle',
  className = '',
  alt,
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const trimmedSrc = sanitizeAvatarUrl(src) || '';

  useEffect(() => {
    setImgFailed(false);
  }, [trimmedSrc]);

  const shapeClass = shape === 'circle' ? 'rounded-full' : 'rounded-xl';
  const sizeSpec = SIZE_CLASSES[size];
  const label = alt || `${name || 'Scholar'} profile picture`;

  if (trimmedSrc.startsWith('preset:')) {
    const presetId = trimmedSrc.slice('preset:'.length);
    return (
      <div
        role="img"
        aria-label={label}
        className={`${sizeSpec.box} ${shapeClass} overflow-hidden border border-[#292929] bg-[#111111] shrink-0 select-none ${className}`}
      >
        {renderPresetGlyph(presetId)}
      </div>
    );
  }

  if (trimmedSrc && !imgFailed) {
    return (
      <div
        className={`${sizeSpec.box} ${shapeClass} overflow-hidden border border-[#292929] bg-[#181818] shrink-0 select-none ${className}`}
      >
        <img
          src={trimmedSrc}
          alt={label}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={label}
      className={`${sizeSpec.box} ${shapeClass} border border-[#292929] bg-[#222222] text-[#FFFFFF] font-display font-semibold ${sizeSpec.text} flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {getInitials(name || 'Scholar')}
    </div>
  );
}
