import React from 'react';
import {
  BookOpen,
  Bot,
  Calendar,
  Compass,
  Crown,
  Diamond,
  FileText,
  Flag,
  Flame,
  Footprints,
  GraduationCap,
  Infinity as InfinityIcon,
  Lock,
  Medal,
  Orbit,
  Shield,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { BadgeDefinition, BadgeRarity } from '../types/study';

interface BadgeArtworkProps {
  badge: BadgeDefinition;
  unlocked: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export const RARITY_STYLES: Record<
  BadgeRarity,
  {
    ring: string;
    glow: string;
    metalFrom: string;
    metalTo: string;
    pillClass: string;
    iconColor: string;
  }
> = {
  Common: {
    ring: '#808080',
    glow: 'rgba(255, 255, 255, 0.08)',
    metalFrom: '#141414',
    metalTo: '#0A0A0A',
    pillClass: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-hairline)]',
    iconColor: '#D0D0D0',
  },
  Uncommon: {
    ring: '#808080',
    glow: 'rgba(255, 255, 255, 0.1)',
    metalFrom: '#141414',
    metalTo: '#0A0A0A',
    pillClass: 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-hairline)]',
    iconColor: '#D0D0D0',
  },
  Rare: {
    ring: '#D0D0D0',
    glow: 'rgba(255, 255, 255, 0.12)',
    metalFrom: '#1C1C1C',
    metalTo: '#0A0A0A',
    pillClass: 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-strong)]',
    iconColor: '#FFFFFF',
  },
  Epic: {
    ring: '#D0D0D0',
    glow: 'rgba(255, 255, 255, 0.14)',
    metalFrom: '#1C1C1C',
    metalTo: '#0A0A0A',
    pillClass: 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-strong)]',
    iconColor: '#FFFFFF',
  },
  Legendary: {
    ring: '#FFFFFF',
    glow: 'rgba(255, 255, 255, 0.18)',
    metalFrom: '#000000',
    metalTo: '#000000',
    pillClass: 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]',
    iconColor: '#FFFFFF',
  },
};

function renderBadgeIcon(iconKey: string, className: string) {
  switch (iconKey) {
    case 'footprints':
      return <Footprints className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'book_open':
      return <BookOpen className={className} />;
    case 'graduation':
      return <GraduationCap className={className} />;
    case 'crown':
      return <Crown className={className} />;
    case 'flag':
      return <Flag className={className} />;
    case 'medal':
      return <Medal className={className} />;
    case 'target':
    case 'bullseye':
      return <Target className={className} />;
    case 'shield_star':
      return <Shield className={className} />;
    case 'trophy':
      return <Trophy className={className} />;
    case 'flame_spark':
    case 'flame':
      return <Flame className={className} />;
    case 'calendar_flame':
      return <Calendar className={className} />;
    case 'infinity_flame':
      return <InfinityIcon className={className} />;
    case 'diamond_star':
      return <Diamond className={className} />;
    case 'orbit':
      return <Orbit className={className} />;
    case 'file_sparkles':
      return <FileText className={className} />;
    case 'bot_spark':
      return <Bot className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

const SIZE_MAP = {
  xs: { box: 'w-9 h-9', icon: 'w-4 h-4', lock: 'w-2.5 h-2.5' },
  sm: { box: 'w-12 h-12', icon: 'w-5 h-5', lock: 'w-3 h-3' },
  md: { box: 'w-16 h-16', icon: 'w-7 h-7', lock: 'w-3.5 h-3.5' },
  lg: { box: 'w-24 h-24', icon: 'w-10 h-10', lock: 'w-4 h-4' },
};

export function BadgeArtwork({
  badge,
  unlocked,
  size = 'md',
  className = '',
}: BadgeArtworkProps) {
  const rarity = RARITY_STYLES[badge.rarity];
  const dims = SIZE_MAP[size];
  const fillColor = unlocked ? rarity.metalFrom : '#0A0A0A';
  const strokeColor = unlocked ? rarity.ring : '#303030';
  const innerStroke = unlocked ? rarity.ring : '#303030';

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${dims.box} ${
        unlocked ? '' : 'opacity-60'
      } ${className}`}
    >
      {/* Flat Monochrome Geometric Crest SVG (Zero Gradients) */}
      <svg
        viewBox="0 0 100 100"
        className="absolute inset-0 w-full h-full"
        aria-hidden="true"
      >
        {badge.category === 'quiz' ? (
          <>
            <path
              d="M50 5 L88 19 L84 56 C82 74 68 88 50 95 C32 88 18 74 16 56 L12 19 Z"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              d="M50 12 L81 24 L78 54 C76 69 65 81 50 87 C35 81 24 69 22 54 L19 24 Z"
              fill="none"
              stroke={innerStroke}
              strokeOpacity="0.4"
              strokeWidth="1.2"
            />
          </>
        ) : badge.category === 'consistency' ? (
          <>
            <polygon
              points="50,4 82,18 96,50 82,82 50,96 18,82 4,50 18,18"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <polygon
              points="50,12 76,24 88,50 76,76 50,88 24,76 12,50 24,24"
              fill="none"
              stroke={innerStroke}
              strokeOpacity="0.4"
              strokeWidth="1.2"
            />
          </>
        ) : badge.category === 'special' ? (
          <>
            <circle
              cx="50"
              cy="50"
              r="45"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="3"
            />
            <circle
              cx="50"
              cy="50"
              r="37"
              fill="none"
              stroke={innerStroke}
              strokeOpacity="0.45"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
          </>
        ) : (
          <>
            <polygon
              points="50,4 90,27 90,73 50,96 10,73 10,27"
              fill={fillColor}
              stroke={strokeColor}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <polygon
              points="50,12 83,31 83,69 50,88 17,69 17,31"
              fill="none"
              stroke={innerStroke}
              strokeOpacity="0.4"
              strokeWidth="1.2"
            />
          </>
        )}
      </svg>

      {/* Center Emblem */}
      <div
        className="relative z-10 flex items-center justify-center"
        style={{ color: unlocked ? rarity.iconColor : '#808080' }}
      >
        {renderBadgeIcon(badge.icon, dims.icon)}
      </div>

      {/* Locked Indicator */}
      {!unlocked && (
        <span className="absolute -bottom-0.5 -right-0.5 z-20 w-5 h-5 rounded-full bg-[#000000] border border-[#292929] flex items-center justify-center text-[#A1A1AA]">
          <Lock className={dims.lock} />
        </span>
      )}
    </div>
  );
}
