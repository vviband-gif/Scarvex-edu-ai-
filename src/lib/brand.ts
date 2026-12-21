/**
 * Centralized SCARVEX EDU AI Brand, Founder & Official Social Profile Config.
 * Update URLs or attribution details here to propagate across the entire app.
 */

export interface SocialProfileConfig {
  id: 'brand' | 'founder';
  displayName: string;
  handle: string;
  role: string;
  ctaLabel: string;
  ariaLabel: string;
  url: string;
}

export const BRAND_CONFIG = {
  productName: 'SCARVEX EDU AI',
  brandName: 'SCARVEX LABS',
  founderName: 'Vignesh',
  tagline: 'Intelligent Obsidian Study Workspace',
  logoUrl: '/assets/aistudio/file_00000000ed6082089c5c3ccbf49bbd4f_cd6da171.png',
} as const;

export const BRAND_LOGO_URL = BRAND_CONFIG.logoUrl;

export const OFFICIAL_SOCIAL_PROFILES: Record<'brand' | 'founder', SocialProfileConfig> = {
  brand: {
    id: 'brand',
    displayName: 'SCARVEX LABS',
    handle: '@scarvex.labs',
    role: 'Official Brand Profile',
    ctaLabel: 'Follow SCARVEX LABS',
    ariaLabel: 'Follow SCARVEX LABS on Instagram (opens in new tab)',
    url: 'https://www.instagram.com/scarvex.labs?fqnt=MWUxYWQ2c3g5c3pzdA==',
  },
  founder: {
    id: 'founder',
    displayName: 'VigneshFX08',
    handle: '@vigneshfx08',
    role: 'Founder & Creator Profile',
    ctaLabel: 'Follow VigneshFX08',
    ariaLabel: 'Follow VigneshFX08 on Instagram (opens in new tab)',
    url: 'https://www.instagram.com/vigneshfx08?gwpx=ZjNubXhmdjNuZzlu',
  },
};
