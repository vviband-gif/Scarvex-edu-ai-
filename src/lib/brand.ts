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
  tagline: 'LEARN • PRACTICE • GROW',
  logoUrl: '/logo.png',
  contactEmailPlaceholder: '[SUPPORT_EMAIL]',
  privacyEmailPlaceholder: '[PRIVACY_CONTACT_EMAIL]',
  grievanceOfficerNamePlaceholder: '[GRIEVANCE_OFFICER_NAME]',
  grievanceOfficerEmailPlaceholder: '[GRIEVANCE_OFFICER_EMAIL]',
  grievanceOfficerPhonePlaceholder: '[GRIEVANCE_OFFICER_PHONE]',
  registeredAddressPlaceholder: '[REGISTERED_ADDRESS]',
  jurisdictionPlaceholder: '[JURISDICTION_CITY_STATE_INDIA]',
  grievanceWorkingHours: 'Monday to Friday, 10:00 AM – 6:00 PM IST (excluding Indian public holidays)',
  grievanceResponseSla: 'Acknowledgement within 48 hours; resolution within 15 days (IT Rules) / 30 days (DPDP Rules)',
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
