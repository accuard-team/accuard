/**
 * The project-registry application form. The registry lives in a public repository
 * (github.com/accuard-team/accuard-registry) and runs its checks there, so this page only
 * collects the application and opens that repository's form with every field filled in.
 */

export const REGISTRY_REPO = 'https://github.com/accuard-team/accuard-registry';
export const REGISTRY_SNAPSHOT =
  'https://raw.githubusercontent.com/accuard-team/accuard-registry/main/registry/robinhood-mainnet.json';

export const PROJECT_CATEGORIES = [
  'dex',
  'lending',
  'bridge',
  'token',
  'launchpad',
  'payments',
  'wallet',
  'infrastructure',
  'other',
] as const;

export const CHAIN_OPTION = 'Robinhood Chain mainnet (4663)';
export const CHAIN_ID = 4663;

export interface ProjectApplication {
  name: string;
  slug: string;
  category: string;
  website: string;
  description: string;
  security: string;
  /** One block per contract: `address | label`, then `signature | description` lines. */
  contracts: string;
}

const ASCII = /^[\x20-\x7e]+$/;
const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** A slug suggested from the project's name. */
export function slugOf(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

/** The addresses in the contracts field, in order. */
export function contractAddresses(contracts: string): string[] {
  return contracts
    .split('\n')
    .map((line) => (line.split('|')[0] ?? '').trim())
    .filter((left) => ADDRESS.test(left));
}

/** What is wrong with the application, in plain sentences. Empty when it can be sent. */
export function problemsWith(a: ProjectApplication): string[] {
  const problems: string[] = [];
  const name = a.name.trim();
  if (name === '' || name.length > 80 || !ASCII.test(name)) {
    problems.push('The name is 1 to 80 plain (ASCII) characters.');
  }
  if (!SLUG.test(a.slug.trim())) {
    problems.push('The slug is 3 to 40 lower-case letters, digits and dashes.');
  }
  if (!(PROJECT_CATEGORIES as readonly string[]).includes(a.category)) {
    problems.push('Choose a category.');
  }
  let https = false;
  try {
    https = new URL(a.website.trim()).protocol === 'https:';
  } catch {
    https = false;
  }
  if (!https) problems.push('The website is an https:// address.');
  if (a.description.trim() === '' || a.description.length > 500) {
    problems.push('The description is 1 to 500 characters.');
  }
  if (a.security.trim() === '') problems.push('Give a security contact: a link or an email.');

  const lines = a.contracts
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (contractAddresses(a.contracts).length === 0) {
    problems.push('List at least one contract: a line with its address, a bar and a label.');
  } else if (!ADDRESS.test((lines[0]!.split('|')[0] ?? '').trim())) {
    problems.push('The first contract line starts with the contract’s address.');
  }
  for (const line of lines) {
    const [left, right] = line.split('|').map((p) => p.trim());
    if (left?.startsWith('0x') && !ADDRESS.test(left)) {
      problems.push(`“${left.slice(0, 50)}” is not an address (0x and 40 hex characters).`);
    } else if (!right) {
      problems.push(`“${line.slice(0, 50)}” needs a bar and a label or description after it.`);
    }
  }
  return [...new Set(problems)];
}

/** The proof file the project must serve at `/.well-known/accuard.json` on its own site. */
export function proofFile(a: ProjectApplication): string {
  return JSON.stringify(
    {
      projects: [
        {
          slug: a.slug.trim(),
          chainId: CHAIN_ID,
          contracts: contractAddresses(a.contracts),
        },
      ],
    },
    null,
    2,
  );
}

export function proofLocation(website: string): string | null {
  try {
    const url = new URL(website.trim());
    return url.protocol === 'https:' ? `https://${url.host}/.well-known/accuard.json` : null;
  } catch {
    return null;
  }
}

/** The registry repository's application form, with every field filled in. */
export function applicationUrl(a: ProjectApplication): string {
  const query = new URLSearchParams({
    template: 'apply.yml',
    title: `Listing: ${a.name.trim()}`,
    name: a.name.trim(),
    slug: a.slug.trim(),
    category: a.category,
    website: a.website.trim(),
    description: a.description.trim(),
    chain: CHAIN_OPTION,
    security: a.security.trim(),
    contracts: a.contracts.trim(),
  });
  return `${REGISTRY_REPO}/issues/new?${query.toString()}`;
}
