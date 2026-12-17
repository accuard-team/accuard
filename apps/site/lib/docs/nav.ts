/**
 * The docs' table of contents. The sidebar, the previous/next links and each page's place in the
 * reading order all come from this list. Add a page here and under app/docs/<slug>/page.tsx.
 *
 * Every fact in the docs comes from the repository: the README, the package sources
 * (packages/policy/src/schema.ts for the policy file, src/rules for the rules) and the demos.
 */

export type DocPage = {
  /** Path under /docs. '' is the docs home. */
  slug: string;
  title: string;
  /** One line, shown on the docs home and as the page's description. */
  summary: string;
};

export type DocSection = { title: string; pages: DocPage[] };

export const docSections: DocSection[] = [
  {
    title: 'Start here',
    pages: [
      {
        slug: '',
        title: 'Introduction',
        summary: 'What Accuard is, the problem it solves and the three answers it gives.',
      },
      {
        slug: 'how-it-works',
        title: 'How it works',
        summary: 'The path of one transaction, from what the agent read to the signature.',
      },
      {
        slug: 'quickstart',
        title: 'Quickstart',
        summary: 'Install Accuard from npm, run its attack demos, then check your first intent.',
      },
    ],
  },
  {
    title: 'Concepts',
    pages: [
      {
        slug: 'verdicts',
        title: 'Verdicts and approvals',
        summary: 'Allow, needs approval and block: how they are reached and what happens next.',
      },
      {
        slug: 'provenance',
        title: 'Provenance',
        summary: 'Why an address is trusted only if you listed it or a human approved it.',
      },
      {
        slug: 'scanner',
        title: 'Injection scanner',
        summary: 'How hidden instructions are decoded and why the scanner can only add caution.',
      },
      {
        slug: 'simulation',
        title: 'Simulation',
        summary: 'Running the transaction on a private fork to see what it really does.',
      },
      {
        slug: 'stock-tokens',
        title: 'Stock tokens',
        summary: 'Extra rules for tokenized stocks on Robinhood Chain.',
      },
    ],
  },
  {
    title: 'Build with it',
    pages: [
      {
        slug: 'sdk',
        title: 'SDK',
        summary: 'One object for your agent: read, check, send, approve.',
      },
      {
        slug: 'python',
        title: 'Python',
        summary: 'Let a Python agent pay from a wallet without giving it the wallet.',
      },
      {
        slug: 'guards',
        title: 'Tool, memory and payment guards',
        summary: 'Protect tool definitions, long-term memory and x402 payments.',
      },
      {
        slug: 'http-api',
        title: 'HTTP API',
        summary: 'Run Accuard as a service for agents in another process or language.',
      },
      {
        slug: 'mcp',
        title: 'Claude Code, Codex and Cursor',
        summary:
          'Connect any MCP client to Accuard, so its agent can only pay through the firewall.',
      },
    ],
  },
  {
    title: 'Reference',
    pages: [
      {
        slug: 'policy',
        title: 'Policy file',
        summary: 'Every field of policy.json, with its default and what it does.',
      },
      {
        slug: 'rules',
        title: 'Rules',
        summary: 'Every rule the engine runs, and when it holds or blocks.',
      },
      {
        slug: 'security',
        title: 'Security and limits',
        summary: 'What Accuard guarantees, what it does not yet, and the roadmap.',
      },
    ],
  },
];

export const docPages: DocPage[] = docSections.flatMap((s) => s.pages);

export function docHref(slug: string): string {
  return slug ? `/docs/${slug}` : '/docs';
}

export function docPage(slug: string): DocPage {
  const page = docPages.find((p) => p.slug === slug);
  if (!page) throw new Error(`No docs page with slug "${slug}"`);
  return page;
}

/** The page before and after this one, in reading order. */
export function neighbours(slug: string): { prev?: DocPage; next?: DocPage } {
  const i = docPages.findIndex((p) => p.slug === slug);
  return { prev: docPages[i - 1], next: docPages[i + 1] };
}
