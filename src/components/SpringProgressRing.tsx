import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

export interface InnerRingConfig {
  percent: number;
  radius: number;
  strokeWidth?: number;
  strokeColor: string;
  trackOpacity?: number;
  delay?: number;
}

export interface SpringProgressRingProps {
  /** Progress percentage from 0 to 100. */
  percent: number;
  /** SVG viewBox dimension (width & height in user units). */
  size: number;
  /** Circle radius in SVG user units. */
  radius: number;
  /** Stroke thickness in SVG user units. */
  strokeWidth?: number;
  /** Active arc stroke color (CSS color or variable). */
  strokeColor: string;
  /** Track ring stroke color. */
  trackColor?: string;
  /** Stagger delay in seconds for the initial spring fill on mount. */
  delay?: number;
  /** Optional custom spring stiffness/damping/mass. */
  spring?: {
    stiffness?: number;
    damping?: number;
    mass?: number;
  };
  /** Optional concentric inner ring (e.g. dual daily + weekly progress). */
  innerRing?: InnerRingConfig;
  /** Accessible label for screen readers. */
  ariaLabel?: string;
  className?: string;
  children?: React.ReactNode;
}

/**
 * Metric progress ring with Framer Motion spring-driven fill animation on load
 * and reactive spring updates whenever the underlying metric changes.
 */
export function SpringProgressRing({
  percent,
  size,
  radius,
  strokeWidth = 8,
  strokeColor,
  trackColor = 'var(--border-hairline)',
  delay = 0.08,
  spring,
  innerRing,
  ariaLabel,
  className = '',
  children,
}: SpringProgressRingProps) {
  const prefersReducedMotion = useReducedMotion();
  const center = size / 2;
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - clamped / 100);

  const springTransition = prefersReducedMotion
    ? { duration: 0 }
    : {
        type: 'spring' as const,
        stiffness: spring?.stiffness ?? 78,
        damping: spring?.damping ?? 16,
        mass: spring?.mass ?? 0.9,
        delay,
      };

  const innerClamped = innerRing
    ? Math.max(0, Math.min(100, Number.isFinite(innerRing.percent) ? innerRing.percent : 0))
    : 0;
  const innerCircumference = innerRing ? 2 * Math.PI * innerRing.radius : 0;
  const innerTargetOffset = innerRing ? innerCircumference * (1 - innerClamped / 100) : 0;

  return (
    <div className={`relative shrink-0 ${className}`}>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full h-full -rotate-90"
        role={ariaLabel ? 'img' : undefined}
        aria-label={ariaLabel}
        aria-hidden={ariaLabel ? undefined : true}
      >
        {/* Outer track */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />

        {/* Outer spring-animated progress arc */}
        <motion.circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: prefersReducedMotion ? targetOffset : circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={springTransition}
        />

        {/* Optional concentric inner track & spring arc */}
        {innerRing && (
          <>
            <circle
              cx={center}
              cy={center}
              r={innerRing.radius}
              fill="none"
              stroke={trackColor}
              strokeWidth={innerRing.strokeWidth ?? 3}
              opacity={innerRing.trackOpacity ?? 0.6}
            />
            <motion.circle
              cx={center}
              cy={center}
              r={innerRing.radius}
              fill="none"
              stroke={innerRing.strokeColor}
              strokeWidth={innerRing.strokeWidth ?? 3}
              strokeLinecap="round"
              strokeDasharray={innerCircumference}
              initial={{
                strokeDashoffset: prefersReducedMotion ? innerTargetOffset : innerCircumference,
              }}
              animate={{ strokeDashoffset: innerTargetOffset }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : {
                      type: 'spring' as const,
                      stiffness: spring?.stiffness ?? 78,
                      damping: spring?.damping ?? 16,
                      mass: spring?.mass ?? 0.9,
                      delay: innerRing.delay ?? delay + 0.12,
                    }
              }
            />
          </>
        )}
      </svg>

      {children && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          {children}
        </div>
      )}
    </div>
  );
}
