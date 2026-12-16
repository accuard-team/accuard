'use client';

import { useState } from 'react';
import { NpmLogo, npmPackages, npmUrl } from '@/components/docs/Npm';

const commands = [
  { label: 'In your agent', cmd: 'npm install @accuard/sdk viem' },
  { label: 'Claude Code, Codex, Cursor', cmd: 'npx -y @accuard/mcp' },
];

function Command({ label, cmd }: { label: string; cmd: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // No clipboard: the command can still be selected.
    }
  }
  return (
    <div className="install__cmd">
      <div className="install__bar">
        <span>{label}</span>
        <button type="button" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre tabIndex={0}>
        <code>
          <span aria-hidden="true" className="mute">
            ${' '}
          </span>
          {cmd}
        </code>
      </pre>
    </div>
  );
}

/** The packages on npm: the two commands most people need, then every package. */
export function Install() {
  return (
    <section id="install" data-ground="night" aria-labelledby="install-title">
      <div className="wrap">
        <h2 id="install-title">Install it from npm</h2>
        <p className="lead" style={{ marginTop: 20 }}>
          Six open-source packages, Apache-2.0, for Node 24 or later. Most agents need only the SDK,
          or the MCP server for a coding tool.
        </p>
        <div className="install__cmds">
          {commands.map((c) => (
            <Command key={c.cmd} {...c} />
          ))}
        </div>
        <ul className="install__pkgs">
          {npmPackages.map((p) => (
            <li key={p.name}>
              <a href={npmUrl(p.name)} rel="noopener" className="install__pkg">
                <NpmLogo className="install__logo" />
                <span className="mono">{p.name}</span>
              </a>
              <span className="mute">{p.what}</span>
            </li>
          ))}
        </ul>
        <p style={{ marginTop: 32 }}>
          <a href="/docs/quickstart" className="link">
            Read the quickstart →
          </a>
        </p>
      </div>
    </section>
  );
}
