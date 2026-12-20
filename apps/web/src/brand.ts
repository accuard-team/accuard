/**
 * Everything that names the product lives here. The name is temporary: renaming the product is
 * a change to this file only.
 */
export const BRAND = {
  name: 'Accuard',
  tagline: 'A firewall between an AI agent and its wallet',
  chain: 'Robinhood Chain',
  // The code repositories are private; the organization page is public.
  repoUrl: 'https://github.com/accuard-team',
  securityPolicyUrl: 'https://accuard.sh/security',
  /** The marketing site's home page. Overridden at run time by ACCUARD_WEB_SITE_URL. */
  siteUrl: 'http://127.0.0.1:4317/',
} as const;

export const pageTitle = (page?: string): string =>
  page ? `${page} · ${BRAND.name}` : `${BRAND.name}: ${BRAND.tagline}`;
