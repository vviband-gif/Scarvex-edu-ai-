/**
 * SCARVEX EDU AI — Centralized Monochrome Design Token System
 * Strictly limited to the 8 canonical black, white, and neutral grayscale tokens.
 */
export const MONOCHROME_TOKENS = {
  pureBlack: '#000000',
  deepBlack: '#0A0A0A',
  darkSurface: '#141414',
  secondarySurface: '#1C1C1C',
  borderGrey: '#303030',
  neutralGrey: '#808080',
  lightGrey: '#D0D0D0',
  pureWhite: '#FFFFFF',
} as const;

/** Grayscale visualization series for charts, graphs, waveforms, and diagrams */
export const MONOCHROME_CHART_PALETTE = [
  '#FFFFFF',
  '#D0D0D0',
  '#808080',
  '#303030',
  '#1C1C1C',
] as const;

/** Monochrome ink swatches for the Digital Whiteboard Studio */
export const MONOCHROME_INK_SWATCHES = [
  { id: 'white', hex: '#FFFFFF', label: 'Pure White' },
  { id: 'light', hex: '#D0D0D0', label: 'Light Grey' },
  { id: 'grey', hex: '#808080', label: 'Neutral Grey' },
  { id: 'charcoal', hex: '#303030', label: 'Border Grey' },
  { id: 'black', hex: '#000000', label: 'Pure Black' },
] as const;
