/**
 * Everything that names the product lives here. The name is temporary: renaming the product is
 * a change to this file only.
 */
export const BRAND = {
  name: 'Drawlet',
  tagline: 'A firewall between an AI agent and its wallet',
  chain: 'Robinhood Chain',
  repoUrl: 'https://github.com/drawlet-team/drawlet',
  securityPolicyUrl: 'https://github.com/drawlet-team/.github/blob/main/SECURITY.md',
} as const;

export const pageTitle = (page?: string): string =>
  page ? `${page} · ${BRAND.name}` : `${BRAND.name}: ${BRAND.tagline}`;
