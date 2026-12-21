import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface BouncyCheckmarkProps {
  checked: boolean;
  variant?: 'circle' | 'rounded';
  size?: 'sm' | 'md';
  accentClassName?: string;
}

/**
 * Tactile spring-physics task completion checkmark with true damped-spring overshoot,
 * SVG stroke-draw checkmark, and a one-shot radial burst ring on completion.
 */
export function BouncyCheckmark({
  checked,
  variant = 'circle',
  size = 'sm',
  accentClassName = 'bg-[#FFFFFF] border-[#808080] text-[#000000]',
}: BouncyCheckmarkProps) {
  const prevCheckedRef = useRef(checked);
  const [burstKey, setBurstKey] = useState(0);

  useEffect(() => {
    if (!prevCheckedRef.current && checked) {
      setBurstKey((k) => k + 1);
    }
    prevCheckedRef.current = checked;
  }, [checked]);

  const boxSize = size === 'md' ? 'w-6 h-6' : 'w-[18px] h-[18px]';
  const radiusClass = variant === 'circle' ? 'rounded-full' : 'rounded-lg';
  const svgSize = size === 'md' ? 14 : 11;

  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${boxSize}`}>
      {/* One-shot spring pop ring when marking a task complete */}
      <AnimatePresence>
        {burstKey > 0 && checked && (
          <motion.span
            key={burstKey}
            aria-hidden="true"
            initial={{ scale: 0.7, opacity: 0.8 }}
            animate={{ scale: 1.75, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
            className={`pointer-events-none absolute inset-0 border-2 border-[#808080] ${radiusClass}`}
          />
        )}
      </AnimatePresence>

      {/* Outer tactile frame */}
      <motion.span
        aria-hidden="true"
        whileTap={{ scale: 0.82 }}
        transition={{ type: 'spring', stiffness: 520, damping: 18 }}
        className={`relative w-full h-full border flex items-center justify-center overflow-visible transition-colors duration-150 ${radiusClass} ${
          checked
            ? 'border-transparent'
            : 'bg-transparent border-[var(--border-strong)] hover:border-[#52525B]'
        }`}
      >
        {/* True spring-physics checked fill & SVG checkmark */}
        <AnimatePresence initial={false}>
          {checked && (
            <motion.span
              key="bouncy-fill"
              initial={{ scale: 0.4, rotate: -14, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              exit={{ scale: 0.45, opacity: 0 }}
              transition={{
                type: 'spring',
                stiffness: 520,
                damping: 13,
                mass: 0.72,
              }}
              className={`absolute inset-[-1px] border flex items-center justify-center ${radiusClass} ${accentClassName}`}
            >
              <svg width={svgSize} height={svgSize} viewBox="0 0 16 16" fill="none">
                <motion.path
                  d="M3.25 8.4L6.55 11.6L12.75 4.75"
                  stroke="currentColor"
                  strokeWidth="2.35"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{
                    duration: 0.24,
                    delay: 0.05,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                />
              </svg>
            </motion.span>
          )}
        </AnimatePresence>
      </motion.span>
    </span>
  );
}
