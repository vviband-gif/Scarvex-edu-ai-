export type CertificateHeaderFont =
  | 'classic_serif'
  | 'editorial_display'
  | 'modern_geometric'
  | 'monograph_tech';

export type CertificateEmblemStyle =
  | 'laurel_crest'
  | 'royal_shield'
  | 'orbital_star'
  | 'minimal_seal';

export interface CertificateStylePreferences {
  headerFont: CertificateHeaderFont;
  emblemStyle: CertificateEmblemStyle;
}

export const DEFAULT_CERTIFICATE_STYLE: CertificateStylePreferences = {
  headerFont: 'classic_serif',
  emblemStyle: 'laurel_crest',
};

export interface CertificateHeaderFontOption {
  id: CertificateHeaderFont;
  label: string;
  subtitle: string;
  fontFamily: string;
  letterSpacing: string;
  fontWeight: number;
  subtitleTracking: string;
}

export interface CertificateEmblemOption {
  id: CertificateEmblemStyle;
  label: string;
  subtitle: string;
}

export const CERTIFICATE_HEADER_FONT_OPTIONS: readonly CertificateHeaderFontOption[] = [
  {
    id: 'classic_serif',
    label: 'Imperial Serif',
    subtitle: 'Engraved academic capitals',
    fontFamily: "'Cinzel', Georgia, 'Times New Roman', serif",
    letterSpacing: '0.16em',
    fontWeight: 700,
    subtitleTracking: '0.38em',
  },
  {
    id: 'editorial_display',
    label: 'Editorial Display',
    subtitle: 'High-contrast ceremonial serif',
    fontFamily: "'Playfair Display', Georgia, serif",
    letterSpacing: '0.1em',
    fontWeight: 700,
    subtitleTracking: '0.32em',
  },
  {
    id: 'modern_geometric',
    label: 'Modern Geometric',
    subtitle: 'Crisp contemporary sans',
    fontFamily: "'Bricolage Grotesque', 'DM Sans', sans-serif",
    letterSpacing: '0.12em',
    fontWeight: 700,
    subtitleTracking: '0.34em',
  },
  {
    id: 'monograph_tech',
    label: 'Monograph Tech',
    subtitle: 'Precision architectural mono',
    fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
    letterSpacing: '0.18em',
    fontWeight: 600,
    subtitleTracking: '0.28em',
  },
] as const;

export const CERTIFICATE_EMBLEM_OPTIONS: readonly CertificateEmblemOption[] = [
  {
    id: 'laurel_crest',
    label: 'Laurel Crest',
    subtitle: 'Classic medallion & twin wreath',
  },
  {
    id: 'royal_shield',
    label: 'Heraldic Shield',
    subtitle: 'Faceted crest & winged crown',
  },
  {
    id: 'orbital_star',
    label: 'Orbital Seal',
    subtitle: 'Gyro rings & eight-point star',
  },
  {
    id: 'minimal_seal',
    label: 'Architectural Ring',
    subtitle: 'Hairline wax seal & notches',
  },
] as const;

export const VALID_HEADER_FONTS = new Set<CertificateHeaderFont>(
  CERTIFICATE_HEADER_FONT_OPTIONS.map((o) => o.id),
);

export const VALID_EMBLEM_STYLES = new Set<CertificateEmblemStyle>(
  CERTIFICATE_EMBLEM_OPTIONS.map((o) => o.id),
);

export function getHeaderFontOption(
  id?: CertificateHeaderFont,
): CertificateHeaderFontOption {
  return (
    CERTIFICATE_HEADER_FONT_OPTIONS.find((opt) => opt.id === id) ??
    CERTIFICATE_HEADER_FONT_OPTIONS[0]
  );
}

const STORAGE_KEY = 'scarvex_certificate_style_v1';

export function loadCertificateStylePreferences(): CertificateStylePreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_CERTIFICATE_STYLE };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CERTIFICATE_STYLE };
    const parsed = JSON.parse(raw) as Partial<CertificateStylePreferences>;
    const headerFont =
      parsed.headerFont && VALID_HEADER_FONTS.has(parsed.headerFont)
        ? parsed.headerFont
        : DEFAULT_CERTIFICATE_STYLE.headerFont;
    const emblemStyle =
      parsed.emblemStyle && VALID_EMBLEM_STYLES.has(parsed.emblemStyle)
        ? parsed.emblemStyle
        : DEFAULT_CERTIFICATE_STYLE.emblemStyle;
    return { headerFont, emblemStyle };
  } catch {
    return { ...DEFAULT_CERTIFICATE_STYLE };
  }
}

export function saveCertificateStylePreferences(
  prefs: CertificateStylePreferences,
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}
