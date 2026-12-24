import React, { useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  ChevronRight,
  Clock,
  ExternalLink,
  User,
} from 'lucide-react';
import {
  PUBLIC_SEO_PAGE_LIST,
  SEO_BLOG_ARTICLES,
  SEO_SITE,
  resolveSeoRoute,
  type SeoBlogArticle,
  type SeoPageConfig,
} from '../../lib/seoConfig';
import { useSeoHead } from '../../hooks/useSeoHead';
import { BRAND_CONFIG } from '../../lib/brand';

interface PublicSeoPagesProps {
  pathname: string;
  onNavigatePath: (path: string) => void;
  onOpenApp: () => void;
}

const HEADER_NAV_LINKS = [
  { path: '/features', label: 'Features' },
  { path: '/ai-study-assistant', label: 'AI Tutor' },
  { path: '/ai-3d-learning-lab', label: '3D Lab' },
  { path: '/student-tools', label: 'Students' },
  { path: '/teacher-solutions', label: 'Teachers' },
  { path: '/blog', label: 'Blog' },
  { path: '/faq', label: 'FAQ' },
];

const FOOTER_LINK_GROUPS = [
  {
    heading: 'Platform',
    links: [
      { path: '/features', label: 'Features' },
      { path: '/ai-study-assistant', label: 'AI Study Assistant' },
      { path: '/ai-3d-learning-lab', label: 'AI 3D Learning Lab' },
      { path: '/student-tools', label: 'Student Tools' },
    ],
  },
  {
    heading: 'Solutions',
    links: [
      { path: '/teacher-solutions', label: 'Teacher Solutions' },
      { path: '/institution-solutions', label: 'Institution Solutions' },
      { path: '/blog', label: 'Educational Blog' },
      { path: '/faq', label: 'FAQ' },
    ],
  },
  {
    heading: 'Company & Legal',
    links: [
      { path: '/about', label: 'About SCARVEX' },
      { path: '/contact', label: 'Contact' },
      { path: '/privacy-policy', label: 'Privacy Policy' },
      { path: '/terms', label: 'Terms & Conditions' },
      { path: '/refund-policy', label: 'Refund & Cancellation' },
    ],
  },
];

function getLabelForPath(targetPath: string): string {
  const page = PUBLIC_SEO_PAGE_LIST.find((p) => p.path === targetPath);
  if (page) return page.label;
  const article = SEO_BLOG_ARTICLES.find((a) => a.path === targetPath);
  if (article) return article.title;
  return targetPath;
}

function PublicLink({
  href,
  onNavigatePath,
  className = '',
  children,
}: {
  href: string;
  onNavigatePath: (path: string) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onNavigatePath(href);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
      className={className}
    >
      {children}
    </a>
  );
}

/**
 * Compact crawlable footer directory links shown beneath AuthScreen so crawlers
 * and prospective visitors can discover every public SEO page without altering the UI.
 */
export function PublicSeoFooterLinks({
  onNavigatePath,
}: {
  onNavigatePath: (path: string) => void;
}) {
  const quickLinks = [
    { path: '/about', label: 'About' },
    { path: '/features', label: 'Features' },
    { path: '/ai-study-assistant', label: 'AI Study Assistant' },
    { path: '/ai-3d-learning-lab', label: '3D Lab' },
    { path: '/student-tools', label: 'Student Tools' },
    { path: '/teacher-solutions', label: 'Teachers' },
    { path: '/institution-solutions', label: 'Institutions' },
    { path: '/blog', label: 'Blog' },
    { path: '/faq', label: 'FAQ' },
    { path: '/contact', label: 'Contact' },
    { path: '/privacy-policy', label: 'Privacy Policy' },
    { path: '/terms', label: 'Terms' },
    { path: '/refund-policy', label: 'Refund Policy' },
  ];

  return (
    <nav
      aria-label="SCARVEX EDU AI public pages"
      className="mt-4 pt-3 border-t border-[#292929] flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] text-[#A1A1AA]"
    >
      {quickLinks.map((item) => (
        <PublicLink
          key={item.path}
          href={item.path}
          onNavigatePath={onNavigatePath}
          className="hover:text-[#FFFFFF] transition-colors"
        >
          {item.label}
        </PublicLink>
      ))}
    </nav>
  );
}

export function PublicSeoPages({
  pathname,
  onNavigatePath,
  onOpenApp,
}: PublicSeoPagesProps) {
  useSeoHead(pathname);
  const resolved = resolveSeoRoute(pathname);
  const page: SeoPageConfig | undefined = resolved.page;
  const article: SeoBlogArticle | undefined = resolved.article;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.hash) return;
    const id = window.location.hash.slice(1);
    if (!id) return;
    const timer = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  return (
    <div className="min-h-dvh w-full bg-[#000000] text-[#FFFFFF] flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#292929] bg-[#000000]/95">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <PublicLink
            href="/"
            onNavigatePath={() => onOpenApp()}
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] rounded-lg"
          >
            <img
              src="/pwa-192x192.png?v=3"
              alt="SCARVEX EDU AI logo"
              width={32}
              height={32}
              className="w-8 h-8 rounded-lg object-cover border border-[#292929]"
            />
            <span className="font-display text-sm sm:text-base font-bold tracking-tight text-[#FFFFFF]">
              SCARVEX EDU AI
            </span>
          </PublicLink>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 lg:gap-2"
          >
            {HEADER_NAV_LINKS.map((item) => {
              const active =
                pathname === item.path ||
                (item.path === '/blog' && pathname.startsWith('/blog/'));
              return (
                <PublicLink
                  key={item.path}
                  href={item.path}
                  onNavigatePath={onNavigatePath}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#181818] text-[#FFFFFF] border border-[#292929]'
                      : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                  }`}
                >
                  {item.label}
                </PublicLink>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={onOpenApp}
            className="min-h-[38px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold hover:bg-[#E4E4E7] transition-colors shrink-0 inline-flex items-center gap-1.5"
          >
            <span>Open App</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-4xl px-4 sm:px-6 py-10 sm:py-14 space-y-10">
        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="text-xs text-[#A1A1AA]">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <PublicLink
                href="/"
                onNavigatePath={() => onOpenApp()}
                className="hover:text-[#FFFFFF] transition-colors"
              >
                Home
              </PublicLink>
            </li>
            {article && (
              <>
                <li aria-hidden="true">
                  <ChevronRight className="w-3.5 h-3.5" />
                </li>
                <li>
                  <PublicLink
                    href="/blog"
                    onNavigatePath={onNavigatePath}
                    className="hover:text-[#FFFFFF] transition-colors"
                  >
                    Blog
                  </PublicLink>
                </li>
              </>
            )}
            <li aria-hidden="true">
              <ChevronRight className="w-3.5 h-3.5" />
            </li>
            <li aria-current="page" className="text-[#FFFFFF] font-medium truncate max-w-[260px]">
              {article ? article.title : page?.breadcrumbLabel || 'SCARVEX EDU AI'}
            </li>
          </ol>
        </nav>

        {/* Blog Article View */}
        {article ? (
          <article className="space-y-8">
            <header className="space-y-4 border-b border-[#292929] pb-8">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#A1A1AA]">
                {article.category}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#FFFFFF] leading-tight">
                {article.title}
              </h1>
              <p className="text-base text-[#A1A1AA] leading-relaxed">{article.excerpt}</p>
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#A1A1AA] pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" aria-hidden="true" />
                  By {article.author}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  <time dateTime={article.publishedDate}>{article.publishedDate}</time>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {article.readingTime}
                </span>
              </div>
            </header>

            <div className="space-y-8">
              {article.sections.map((section) => (
                <section key={section.heading} className="space-y-3">
                  <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#FFFFFF]">
                    {section.heading}
                  </h2>
                  {section.body.map((paragraph, idx) => (
                    <p
                      key={idx}
                      className="text-sm sm:text-base text-[#E4E4E7] leading-relaxed"
                    >
                      {paragraph}
                    </p>
                  ))}
                  {section.bullets && (
                    <ul className="space-y-2 pl-5 list-disc text-sm sm:text-base text-[#E4E4E7]">
                      {section.bullets.map((bullet) => (
                        <li key={bullet} className="leading-relaxed">
                          {bullet}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>

            <div className="pt-6 border-t border-[#292929] flex flex-wrap items-center justify-between gap-4">
              <PublicLink
                href="/blog"
                onNavigatePath={onNavigatePath}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#A1A1AA] hover:text-[#FFFFFF] transition-colors"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Back to all articles
              </PublicLink>
              <button
                type="button"
                onClick={onOpenApp}
                className="min-h-[42px] px-5 rounded-xl bg-[#FFFFFF] text-[#000000] text-sm font-semibold hover:bg-[#E4E4E7] transition-colors inline-flex items-center gap-2"
              >
                <span>Try SCARVEX EDU AI</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </article>
        ) : page ? (
          <div className="space-y-10">
            <header className="space-y-4 border-b border-[#292929] pb-8">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#A1A1AA]">
                {SEO_SITE.brandName} · {SEO_SITE.parentBrand}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#FFFFFF] leading-tight">
                {page.h1}
              </h1>
              <p className="text-base text-[#A1A1AA] leading-relaxed max-w-2xl">
                {page.subtitle}
              </p>
              {page.ctaLabel && (
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onOpenApp}
                    className="min-h-[44px] px-5 rounded-xl bg-[#FFFFFF] text-[#000000] text-sm font-semibold hover:bg-[#E4E4E7] transition-colors inline-flex items-center gap-2"
                  >
                    <span>{page.ctaLabel}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </header>

            {page.sections.length > 0 && (
              <div className="space-y-6">
                {page.sections.map((section) => (
                  <section
                    key={section.heading}
                    className="p-6 rounded-2xl bg-[#111111] border border-[#292929] space-y-3"
                  >
                    <h2 className="font-display text-xl font-semibold text-[#FFFFFF]">
                      {section.heading}
                    </h2>
                    {section.body.map((paragraph, idx) => (
                      <p
                        key={idx}
                        className="text-sm sm:text-base text-[#E4E4E7] leading-relaxed"
                      >
                        {paragraph}
                      </p>
                    ))}
                    {section.bullets && (
                      <ul className="space-y-2 pl-5 list-disc text-sm text-[#E4E4E7]">
                        {section.bullets.map((bullet) => (
                          <li key={bullet} className="leading-relaxed">
                            {bullet}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
              </div>
            )}

            {/* Blog Index List */}
            {page.id === 'blog' && (
              <section aria-label="Published articles" className="grid grid-cols-1 gap-4">
                {SEO_BLOG_ARTICLES.map((post) => (
                  <article
                    key={post.slug}
                    className="p-6 rounded-2xl bg-[#111111] border border-[#292929] hover:border-[#52525B] transition-colors space-y-3"
                  >
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#A1A1AA] uppercase tracking-wider">
                      <span>{post.category}</span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={post.publishedDate}>{post.publishedDate}</time>
                      <span aria-hidden="true">·</span>
                      <span>{post.readingTime}</span>
                    </div>
                    <h2 className="font-display text-xl font-semibold text-[#FFFFFF]">
                      <PublicLink
                        href={post.path}
                        onNavigatePath={onNavigatePath}
                        className="hover:underline underline-offset-4"
                      >
                        {post.title}
                      </PublicLink>
                    </h2>
                    <p className="text-sm text-[#A1A1AA] leading-relaxed">{post.excerpt}</p>
                    <PublicLink
                      href={post.path}
                      onNavigatePath={onNavigatePath}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FFFFFF] hover:text-[#E4E4E7]"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      Read guide
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </PublicLink>
                  </article>
                ))}
              </section>
            )}

            {/* FAQ Section */}
            {page.faqs && page.faqs.length > 0 && (
              <section aria-label="Questions and answers" className="space-y-4">
                {page.faqs.map((faq) => (
                  <details
                    key={faq.question}
                    open
                    className="p-5 rounded-2xl bg-[#111111] border border-[#292929] space-y-2"
                  >
                    <summary className="font-display text-base sm:text-lg font-semibold text-[#FFFFFF] cursor-pointer">
                      {faq.question}
                    </summary>
                    <p className="text-sm text-[#E4E4E7] leading-relaxed pt-1">{faq.answer}</p>
                  </details>
                ))}
              </section>
            )}

            {/* Official Contact / Social Cards */}
            {(page.id === 'about' || page.id === 'contact') && (
              <section
                aria-label="Official SCARVEX social profiles"
                className="grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                <a
                  href="https://www.instagram.com/scarvex.labs/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 rounded-2xl bg-[#111111] border border-[#292929] hover:border-[#FFFFFF] transition-colors flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-display text-sm font-semibold text-[#FFFFFF]">
                      SCARVEX LABS
                    </p>
                    <p className="text-xs text-[#A1A1AA]">@scarvex.labs · Official Brand</p>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                </a>
                <a
                  href="https://www.instagram.com/vigneshfx08/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 rounded-2xl bg-[#111111] border border-[#292929] hover:border-[#FFFFFF] transition-colors flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-display text-sm font-semibold text-[#FFFFFF]">Vignesh</p>
                    <p className="text-xs text-[#A1A1AA]">@vigneshfx08 · Creator &amp; Founder</p>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                </a>
              </section>
            )}
            {/* Grievance Officer Section (#grievance) inside /privacy-policy */}
            {page.id === 'privacy-policy' && (
              <section
                id="grievance"
                aria-labelledby="grievance-heading"
                className="p-6 rounded-2xl bg-[#111111] border border-[#52525B] space-y-4 scroll-mt-24"
              >
                <div className="space-y-1">
                  <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#A1A1AA]">
                    IT Rules, 2021 · Consumer Protection (E-Commerce) Rules, 2020 · DPDP Act, 2023
                  </p>
                  <h2 id="grievance-heading" className="font-display text-xl font-semibold text-[#FFFFFF]">
                    Grievance Officer
                  </h2>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">
                    Bracketed placeholder items must be replaced with verified operator details prior to commercial launch.
                  </p>
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl border border-[#292929] bg-[#000000] p-3.5">
                    <dt className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Name</dt>
                    <dd className="mt-1 font-medium text-[#FFFFFF]">
                      {BRAND_CONFIG.grievanceOfficerNamePlaceholder}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#292929] bg-[#000000] p-3.5">
                    <dt className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Email</dt>
                    <dd className="mt-1 font-medium text-[#FFFFFF]">
                      {BRAND_CONFIG.grievanceOfficerEmailPlaceholder}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#292929] bg-[#000000] p-3.5">
                    <dt className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Phone</dt>
                    <dd className="mt-1 font-medium text-[#FFFFFF]">
                      {BRAND_CONFIG.grievanceOfficerPhonePlaceholder}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#292929] bg-[#000000] p-3.5">
                    <dt className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Address</dt>
                    <dd className="mt-1 font-medium text-[#FFFFFF]">
                      {BRAND_CONFIG.registeredAddressPlaceholder}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#292929] bg-[#000000] p-3.5">
                    <dt className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Working Hours</dt>
                    <dd className="mt-1 text-xs leading-relaxed text-[#E4E4E7]">
                      {BRAND_CONFIG.grievanceWorkingHours}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#292929] bg-[#000000] p-3.5">
                    <dt className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Response SLA</dt>
                    <dd className="mt-1 text-xs leading-relaxed text-[#E4E4E7]">
                      {BRAND_CONFIG.grievanceResponseSla}
                    </dd>
                  </div>
                </dl>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  Signed-in users and guardians may also file tracked grievance tickets directly inside the app via{' '}
                  <strong className="text-[#FFFFFF]">Legal &amp; Privacy Center → Grievance Redressal</strong>.
                </p>
              </section>
            )}
          </div>
        ) : null}

        {/* Related Internal Links */}
        {((article?.relatedPaths?.length ?? 0) > 0 || (page?.relatedPaths?.length ?? 0) > 0) && (
          <section
            aria-label="Related resources"
            className="pt-8 border-t border-[#292929] space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-[#FFFFFF]">
              Related SCARVEX EDU AI Pages
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(article ? article.relatedPaths : page?.relatedPaths || []).map((target) => (
                <PublicLink
                  key={target}
                  href={target}
                  onNavigatePath={onNavigatePath}
                  className="p-4 rounded-xl bg-[#111111] border border-[#292929] hover:border-[#FFFFFF] text-sm font-medium text-[#E4E4E7] hover:text-[#FFFFFF] flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="truncate">{getLabelForPath(target)}</span>
                  <ArrowRight className="w-4 h-4 shrink-0 text-[#A1A1AA]" aria-hidden="true" />
                </PublicLink>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-[#292929] bg-[#000000]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png?v=3"
                  alt="SCARVEX EDU AI"
                  width={28}
                  height={28}
                  className="w-7 h-7 rounded-lg object-cover border border-[#292929]"
                />
                <span className="font-display text-sm font-bold text-[#FFFFFF]">
                  SCARVEX EDU AI
                </span>
              </div>
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Adaptive AI learning ecosystem created by Vignesh under SCARVEX LABS.
              </p>
            </div>

            {FOOTER_LINK_GROUPS.map((group) => (
              <div key={group.heading} className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#FFFFFF]">
                  {group.heading}
                </h3>
                <ul className="space-y-1.5 text-xs text-[#A1A1AA]">
                  {group.links.map((link) => (
                    <li key={link.path}>
                      <PublicLink
                        href={link.path}
                        onNavigatePath={onNavigatePath}
                        className="hover:text-[#FFFFFF] transition-colors"
                      >
                        {link.label}
                      </PublicLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="pt-6 border-t border-[#292929] flex flex-col gap-3 text-xs text-[#A1A1AA]">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2">
              <p className="text-center sm:text-left">
                <strong className="text-[#FFFFFF]">{BRAND_CONFIG.brandName}</strong> ({BRAND_CONFIG.productName}) · Developed by{' '}
                <strong className="text-[#FFFFFF]">{BRAND_CONFIG.founderName}</strong>
              </p>
              <div className="flex items-center gap-4">
                <a
                  href="/privacy-policy#grievance"
                  className="hover:text-[#FFFFFF] transition-colors"
                >
                  Grievance Officer
                </a>
                <a
                  href="https://www.instagram.com/scarvex.labs/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#FFFFFF] transition-colors"
                >
                  @scarvex.labs
                </a>
                <a
                  href="https://www.instagram.com/vigneshfx08/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#FFFFFF] transition-colors"
                >
                  @vigneshfx08
                </a>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
              <span>Contact Email: {BRAND_CONFIG.contactEmailPlaceholder}</span>
              <span>Business Address: {BRAND_CONFIG.registeredAddressPlaceholder}</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
