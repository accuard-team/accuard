import { Code } from './Code';

/** The packages on npm, in the order a reader meets them. */
export const npmPackages = [
  { name: '@accuard/sdk', what: 'The firewall in your agent’s process: check, sign and send.' },
  { name: '@accuard/mcp', what: 'MCP server for Claude Code, Codex, Cursor and other clients.' },
  { name: '@accuard/api', what: 'The server that holds the wallet, for agents in any language.' },
  { name: '@accuard/policy', what: 'Policy file, rules, decisions and the hash-chained log.' },
  { name: '@accuard/scanner', what: 'Finds prompt injections, including hidden encodings.' },
  { name: '@accuard/provenance', what: 'Tracks where every value came from.' },
  { name: '@accuard/simulator', what: 'Runs a transaction on a private copy of the chain first.' },
] as const;

export type NpmName = (typeof npmPackages)[number]['name'];

export const npmUrl = (name: string) => `https://www.npmjs.com/package/${name}`;

/** The npm wordmark, drawn in the text colour: on this site colour means a verdict. */
export function NpmLogo({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 18 7"
      width="36"
      height="14"
      role="img"
      aria-label="npm"
      focusable="false"
    >
      <path
        fill="currentColor"
        d="M0 0h18v6H9v1H5V6H0V0zm1 5h2V2h1v3h1V1H1v4zm5-4v5h2V5h2V1H6zm2 1h1v2H8V2zm3-1v4h2V2h1v3h1V2h1v3h1V1h-6z"
      />
    </svg>
  );
}

/** One package: a link to its npm page and the command that installs it. */
export function NpmPackage({ name, extra }: { name: NpmName; extra?: string }) {
  return (
    <section className="docs-npm" aria-label={`${name} on npm`}>
      <div className="docs-npm__head">
        <a className="docs-npm__link" href={npmUrl(name)} rel="noopener">
          <NpmLogo className="docs-npm__logo" />
          <span>{name}</span>
        </a>
        <span className="docs-npm__meta">Apache-2.0 · Node 24+</span>
      </div>
      <Code title="Install">{`npm install ${name}${extra ? ` ${extra}` : ''}`}</Code>
    </section>
  );
}

/** Every package, each with its npm link. */
export function NpmList() {
  return (
    <ul className="docs-npm-list">
      {npmPackages.map((p) => (
        <li key={p.name}>
          <a className="docs-npm__link" href={npmUrl(p.name)} rel="noopener">
            <NpmLogo className="docs-npm__logo" />
            <span>{p.name}</span>
          </a>
          <span>{p.what}</span>
        </li>
      ))}
    </ul>
  );
}
