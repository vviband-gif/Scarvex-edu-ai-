import React from 'react';
import { motion } from 'motion/react';
import { ExternalLink, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import { BRAND_CONFIG, OFFICIAL_SOCIAL_PROFILES } from '../lib/brand';
import { useLegal } from '../context/LegalContext';

/** Minimal crisp Instagram glyph with clean stroke alignment. */
export function InstagramGlyph({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="2.75" y="2.75" width="18.5" height="18.5" rx="5.2" />
      <circle cx="12" cy="12" r="4.1" />
      <circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Prominent, tastefully highlighted founder name link used consistently everywhere. */
export function HighlightedFounderName({
  size = 'md',
  onDark = false,
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  onDark?: boolean;
  className?: string;
}) {
  const founder = OFFICIAL_SOCIAL_PROFILES.founder;
  const sizeClass =
    size === 'xl'
      ? 'text-xl sm:text-2xl'
      : size === 'lg'
        ? 'text-base sm:text-lg'
        : size === 'md'
          ? 'text-sm sm:text-[15px]'
          : 'text-xs sm:text-sm';

  const colorClass = onDark
    ? 'text-white hover:text-[#D0D0D0]'
    : 'text-[var(--text-primary)] hover:text-[var(--text-secondary)]';

  return (
    <a
      href={founder.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={founder.ariaLabel}
      className={`font-display font-bold tracking-tight underline decoration-[var(--border-strong)] underline-offset-4 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)] rounded-sm ${sizeClass} ${colorClass} ${className}`}
    >
      {BRAND_CONFIG.founderName}
    </a>
  );
}

/** 1. Startup / Splash Screen bottom creator badge: "Made with ❤️ by Vignesh" */
export function SplashCreatorBadge() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
      className="text-center"
    >
      <p className="text-xs sm:text-sm text-[var(--text-muted)] tracking-wide inline-flex items-baseline gap-1.5">
        <span>Made with</span>
        <span aria-label="love" role="img" className="text-xs leading-none">
          ❤️
        </span>
        <span>by</span>
        <HighlightedFounderName size="lg" />
      </p>
    </motion.div>
  );
}

/** 2. Login / Signup creator attribution + clickable official social media buttons */
export function AuthCreatorCredit({
  compact = false,
  showSocialButtons = true,
}: {
  compact?: boolean;
  showSocialButtons?: boolean;
}) {
  const brand = OFFICIAL_SOCIAL_PROFILES.brand;
  const founder = OFFICIAL_SOCIAL_PROFILES.founder;

  return (
    <div className={`space-y-2 ${compact ? 'pt-0.5' : 'pt-1'}`}>
      <div
        className={`flex items-baseline justify-center flex-wrap gap-x-1.5 gap-y-0.5 text-center ${
          compact ? 'text-[11px]' : 'text-xs'
        } text-[#A1A1AA]`}
      >
        <span>Developed by</span>
        <HighlightedFounderName size={compact ? 'sm' : 'md'} onDark />
        <span aria-hidden="true" className="text-[#A1A1AA]">
          |
        </span>
        <a
          href={brand.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={brand.ariaLabel}
          className="text-[#FFFFFF] hover:text-[#FFFFFF] font-semibold tracking-tight transition-colors"
        >
          {BRAND_CONFIG.brandName}
        </a>
      </div>

      {showSocialButtons && (
        <div className="grid grid-cols-2 gap-1.5">
          {[brand, founder].map((profile) => (
            <a
              key={profile.id}
              href={profile.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={profile.ariaLabel}
              className={`min-h-[34px] px-2.5 rounded-xl bg-[#111111] hover:bg-[#222222] border border-white/10 hover:border-[#52525B] text-[#FFFFFF] hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] ${
                compact ? 'text-[10px]' : 'text-[11px]'
              } font-medium`}
            >
              <InstagramGlyph className="w-3.5 h-3.5 text-[#FFFFFF] shrink-0" />
              <span className="truncate">{profile.displayName}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

/** 3. Sidebar Social Links (placed directly above Profile / Sign-Out on Desktop & Tablet) */
export function SidebarSocialLinks({ collapsed = false }: { collapsed?: boolean }) {
  const brand = OFFICIAL_SOCIAL_PROFILES.brand;
  const founder = OFFICIAL_SOCIAL_PROFILES.founder;

  if (collapsed) {
    return (
      <div
        aria-label="Official SCARVEX LABS and VigneshFX08 Instagram links"
        className="w-full px-2 py-2 border-t border-[var(--border-hairline)] flex flex-col items-center gap-1.5 shrink-0"
      >
        <a
          href={brand.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={brand.ariaLabel}
          title={`${brand.ctaLabel} (${brand.handle})`}
          className="w-10 h-9 rounded-xl bg-[var(--bg-surface)] hover:bg-[#222222] border border-[var(--border-hairline)] hover:border-[#52525B] text-[var(--text-secondary)] hover:text-[#FFFFFF] flex items-center justify-center transition-colors"
        >
          <InstagramGlyph className="w-4 h-4" />
        </a>
        <a
          href={founder.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={founder.ariaLabel}
          title={`${founder.ctaLabel} (${founder.handle})`}
          className="w-10 h-9 rounded-xl bg-[var(--bg-surface)] hover:bg-[#222222] border border-[var(--border-hairline)] hover:border-[#52525B] text-[var(--text-secondary)] hover:text-[#FFFFFF] flex items-center justify-center transition-colors"
        >
          <UserCheck className="w-4 h-4" />
        </a>
      </div>
    );
  }

  return (
    <div
      aria-label="Official SCARVEX LABS and VigneshFX08 Instagram links"
      className="px-2.5 py-2.5 border-t border-[var(--border-hairline)] space-y-2 shrink-0 scarvex-panel-blur-in"
    >
      <div className="flex items-baseline justify-between gap-1.5 px-1">
        <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
          Creator
        </span>
        <HighlightedFounderName size="sm" />
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {[brand, founder].map((profile) => (
          <a
            key={profile.id}
            href={profile.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={profile.ariaLabel}
            title={profile.ctaLabel}
            className="min-h-[34px] px-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[#52525B] text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <InstagramGlyph className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />
            <span className="truncate">{profile.id === 'brand' ? 'SCARVEX' : 'Vignesh'}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

/** 4. Home Page Official Brand & Creator Social Card (Desktop & Tablet Home) */
export function HomeSocialStrip() {
  const brand = OFFICIAL_SOCIAL_PROFILES.brand;
  const founder = OFFICIAL_SOCIAL_PROFILES.founder;

  return (
    <section
      aria-label="Creator attribution and official social links"
      className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="flex items-center gap-3 min-w-0">
        <img
          src={BRAND_CONFIG.logoUrl}
          alt={BRAND_CONFIG.productName}
          className="w-10 h-10 rounded-xl object-cover border border-[#808080] shrink-0"
        />
        <div className="min-w-0">
          <p className="text-xs text-[var(--text-muted)] flex items-baseline gap-1.5 flex-wrap">
            <span>Developed by</span>
            <HighlightedFounderName size="lg" />
            <span aria-hidden="true" className="opacity-45">
              |
            </span>
            <a
              href={brand.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={brand.ariaLabel}
              className="font-display font-semibold text-xs sm:text-sm text-[var(--text-primary)] hover:text-[#FFFFFF] transition-colors"
            >
              {BRAND_CONFIG.brandName}
            </a>
          </p>
          <p className="text-[11px] text-[var(--text-muted)] truncate">
            Connect with the official {BRAND_CONFIG.productName} brand &amp; founder on Instagram
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap shrink-0">
        {[brand, founder].map((profile) => (
          <motion.a
            key={profile.id}
            href={profile.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={profile.ariaLabel}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            className="min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <InstagramGlyph className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />
            <span>{profile.ctaLabel}</span>
            <ExternalLink className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
          </motion.a>
        ))}
      </div>
    </section>
  );
}

/** 5. Subtle App & Website Footer ("Developed by Vignesh | SCARVEX LABS" + official Instagram icon links) */
export function AppFooterAttribution({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  const founder = OFFICIAL_SOCIAL_PROFILES.founder;
  const brand = OFFICIAL_SOCIAL_PROFILES.brand;
  const { openLegalModal } = useLegal();

  if (compact) {
    return (
      <footer
        aria-label="Creator attribution and official social links"
        className={`flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)] ${className}`}
      >
        <p className="truncate flex items-baseline gap-1 min-w-0">
          <span>By</span>
          <HighlightedFounderName size="sm" />
          <span aria-hidden="true" className="opacity-50">
            |
          </span>
          <a
            href={brand.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={brand.ariaLabel}
            className="text-[var(--text-secondary)] hover:text-[#D0D0D0] font-semibold truncate transition-colors"
          >
            {BRAND_CONFIG.brandName}
          </a>
        </p>

        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href={brand.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={brand.ariaLabel}
            title={brand.ctaLabel}
            className="h-6 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#52525B] text-[10px] font-medium text-[var(--text-secondary)] hover:text-[#FFFFFF] inline-flex items-center gap-1 transition-colors"
          >
            <InstagramGlyph className="w-3 h-3 text-[#D0D0D0] shrink-0" />
            <span>Labs</span>
          </a>
          <a
            href={founder.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={founder.ariaLabel}
            title={founder.ctaLabel}
            className="h-6 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#52525B] text-[10px] font-medium text-[var(--text-secondary)] hover:text-[#FFFFFF] inline-flex items-center gap-1 transition-colors"
          >
            <InstagramGlyph className="w-3 h-3 text-[#D0D0D0] shrink-0" />
            <span>FX08</span>
          </a>
        </div>
      </footer>
    );
  }

  return (
    <footer
      aria-label="SCARVEX EDU AI footer"
      className={`w-full max-w-[1380px] mx-auto mt-10 pt-5 border-t border-[var(--border-hairline)] flex flex-col gap-3 text-xs text-[var(--text-muted)] ${className}`}
    >
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <p className="flex items-baseline gap-1.5 flex-wrap justify-center sm:justify-start">
          <span>Developed by</span>
          <HighlightedFounderName size="md" />
          <span aria-hidden="true" className="opacity-45">
            |
          </span>
          <a
            href={brand.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={brand.ariaLabel}
            className="font-semibold text-[var(--text-primary)] hover:text-[#D0D0D0] transition-colors"
          >
            {BRAND_CONFIG.brandName}
          </a>
        </p>

        <div className="flex items-center gap-2 flex-wrap justify-center">
          <a
            href={brand.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={brand.ariaLabel}
            className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#52525B] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
          >
            <InstagramGlyph className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />
            <span>{brand.displayName}</span>
          </a>
          <a
            href={founder.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={founder.ariaLabel}
            className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#52525B] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
          >
            <InstagramGlyph className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />
            <span>{founder.displayName}</span>
          </a>
        </div>
      </div>

      <nav
        aria-label="Legal and privacy policies"
        className="flex flex-wrap items-center justify-center sm:justify-between gap-x-4 gap-y-1.5 border-t border-[var(--border-hairline)]/60 pt-3 text-[11px] text-[var(--text-muted)]"
      >
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          {(
            [
              { id: 'privacy', label: 'Privacy Policy' },
              { id: 'terms', label: 'Terms' },
              { id: 'refund_policy', label: 'Refund & Cancellation' },
              { id: 'cookies', label: 'Cookie Policy' },
              { id: 'ai_disclaimer', label: 'AI Disclaimer' },
              { id: 'child_safety', label: 'Child Safety' },
              { id: 'data_deletion', label: 'Data Deletion' },
              { id: 'contact_grievance', label: 'Grievance Redressal' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openLegalModal(item.id)}
              className="hover:text-[#FFFFFF] transition-colors"
            >
              {item.label}
            </button>
          ))}
          <a href="/about" className="hover:text-[#FFFFFF] transition-colors">
            About
          </a>
        </div>
        <span className="text-[10px] text-[var(--text-muted)]">
          {BRAND_CONFIG.brandName} ({BRAND_CONFIG.productName})
        </span>
      </nav>
      <div className="flex flex-wrap items-center justify-center sm:justify-between gap-x-4 gap-y-1 text-[10px] text-[var(--text-muted)] pb-1">
        <span>
          Contact: {BRAND_CONFIG.contactEmailPlaceholder} · Grievance:{' '}
          <a href="/privacy-policy#grievance" className="underline underline-offset-2 hover:text-[var(--text-primary)]">
            {BRAND_CONFIG.grievanceOfficerEmailPlaceholder}
          </a>
        </span>
        <span>Business Address: {BRAND_CONFIG.registeredAddressPlaceholder}</span>
      </div>
    </footer>
  );
}

/** 6. About SCARVEX EDU AI, Founder Info & Official Social Profiles section (Settings / Profile / About) */
export function AboutBrandSection() {
  const brand = OFFICIAL_SOCIAL_PROFILES.brand;
  const founder = OFFICIAL_SOCIAL_PROFILES.founder;

  return (
    <section
      aria-labelledby="about-scarvex-heading"
      className="p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-5"
    >
      {/* Header */}
      <div className="flex items-center gap-3">
        <img
          src={BRAND_CONFIG.logoUrl}
          alt={BRAND_CONFIG.productName}
          className="w-11 h-11 rounded-xl object-cover border border-[#808080] shrink-0"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h3
              id="about-scarvex-heading"
              className="font-display text-base font-semibold text-[var(--text-primary)] truncate"
            >
              About {BRAND_CONFIG.productName}
            </h3>
            <Sparkles className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Official creator attribution, brand identity &amp; social channels
          </p>
        </div>
      </div>

      {/* Founder & Brand Metadata Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] space-y-1">
          <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Founder &amp; Creator
          </p>
          <div>
            <HighlightedFounderName size="xl" />
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1 flex flex-col justify-center">
          <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Brand
          </p>
          <p className="font-display text-base font-semibold text-[var(--text-primary)]">
            {BRAND_CONFIG.brandName}
          </p>
        </div>
        <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1 flex flex-col justify-center">
          <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Product
          </p>
          <p className="font-display text-base font-semibold text-[var(--text-primary)]">
            {BRAND_CONFIG.productName}
          </p>
        </div>
      </div>

      {/* Contact & Official Social Profiles */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D0D0D0]" />
            Contact &amp; Official Social Profiles
          </p>
          <span className="text-[11px] text-[var(--text-muted)]">Instagram</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[brand, founder].map((profile) => (
            <motion.a
              key={profile.id}
              href={profile.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={profile.ariaLabel}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              className="group min-h-[58px] p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] flex items-center justify-between gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#181818] border border-[#292929] text-[#FFFFFF] flex items-center justify-center shrink-0 group-hover:bg-[#E4E4E7] group-hover:text-white transition-colors">
                  <InstagramGlyph className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {profile.ctaLabel}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    {profile.handle} · {profile.role}
                  </p>
                </div>
              </div>
              <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[#FFFFFF] shrink-0 transition-colors" />
            </motion.a>
          ))}
        </div>
      </div>

      <p className="text-xs text-[var(--text-muted)] pt-2 border-t border-[var(--border-hairline)] flex items-baseline gap-1.5 flex-wrap">
        <span>Developed by</span>
        <HighlightedFounderName size="md" />
        <span aria-hidden="true" className="opacity-45">
          |
        </span>
        <a
          href={brand.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--text-secondary)] hover:text-[#FFFFFF] font-semibold transition-colors"
        >
          {BRAND_CONFIG.brandName}
        </a>
      </p>
    </section>
  );
}
