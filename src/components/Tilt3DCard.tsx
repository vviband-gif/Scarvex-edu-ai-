import React from 'react';

export interface Tilt3DCardProps {
  children: React.ReactNode;
  className?: string;
  /** Kept for API compatibility. */
  maxTilt?: number;
  /** Kept for API compatibility. */
  horizontalShift?: number;
  /** Kept for API compatibility. */
  scaleOnHover?: number;
  /** Kept for API compatibility. */
  glare?: boolean;
  /** Kept for API compatibility. */
  perspective?: number;
  /** Kept for API compatibility. */
  glareColor?: string;
}

/**
 * Flat studio card wrapper preserving the Tilt3DCard props API.
 * Uses calm hairline border hover styling without 3D tilt, glide, or glare bars.
 */
export function Tilt3DCard({ children, className = '' }: Tilt3DCardProps) {
  return <div className={`relative h-full w-full ${className}`}>{children}</div>;
}
