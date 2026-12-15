/**
 * Everything that names the product lives here. The name is temporary: renaming the product is
 * a change to this file only.
 */
export const BRAND = {
  name: 'Accuard',
  tagline: 'A firewall between an AI agent and its wallet',
  chain: 'Robinhood Chain',
  repoUrl: 'https://github.com/accuard/accuard',
  securityPolicyUrl: 'https://github.com/accuard/.github/blob/main/SECURITY.md',
} as const;

export const pageTitle = (page?: string): string =>
  page ? `${page} · ${BRAND.name}` : `${BRAND.name}: ${BRAND.tagline}`;
