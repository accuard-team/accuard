'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import { NpmLogo, npmPackages, npmUrl } from '@/components/docs/Npm';
import { quick, samples } from '@/lib/content';

function useCopy(text: string) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // No clipboard: the text can still be selected.
    }
  }
  return { copied, copy };
}

export function CopyButton({ text }: { text: string }) {
  const { copied, copy } = useCopy(text);
  return (
    <button type="button" className="quick__copy" onClick={copy}>
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

/**
 * The code, second on the page: what goes in the agent, in the shapes people use. No syntax
 * colours (on this site colour means a verdict); comments are set back, and that is all.
 */
export function Quick() {
  const [at, setAt] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const sample = samples[at]!;

  function onKey(e: KeyboardEvent) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (at + step + samples.length) % samples.length;
    setAt(next);
    tabs.current[next]?.focus();
  }

  return (
    <section id="install" className="quick" data-ground="night" aria-labelledby="install-title">
      <div className="wrap">
        <div className="quick__grid">
          <div className="quick__say">
            <h2 id="install-title">
              {quick.title.split(', ')[0]}, <em>{quick.title.split(', ')[1]}</em>
            </h2>
            <p className="lead">{quick.lead}</p>
            <div className="quick__cmd">
              <code>
                <span aria-hidden="true" className="mute">
                  ${' '}
                </span>
                {quick.install}
              </code>
              <CopyButton text={quick.install} />
            </div>
            <p className="quick__more">
              <a href="/docs/quickstart" className="link">
                Read the quickstart →
              </a>
            </p>
          </div>

          <div className="code">
            <div className="code__bar">
              <div
                role="tablist"
                aria-label="Where it runs"
                className="code__tabs"
                onKeyDown={onKey}
              >
                {samples.map((s, i) => (
                  <button
                    key={s.id}
                    ref={(el) => {
                      tabs.current[i] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`tab-${s.id}`}
                    aria-selected={i === at}
                    aria-controls="code-panel"
                    tabIndex={i === at ? 0 : -1}
                    onClick={() => setAt(i)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <span className="code__file mono">{sample.file}</span>
              <CopyButton text={sample.code} />
            </div>
            <pre
              key={sample.id}
              id="code-panel"
              role="tabpanel"
              aria-labelledby={`tab-${sample.id}`}
              tabIndex={0}
            >
              <code>
                {sample.code.split('\n').map((line, i) => (
                  <span
                    key={i}
                    className="code__line"
                    data-note={line.trimStart().startsWith('//') ? '' : undefined}
                  >
                    {line || ' '}
                    {'\n'}
                  </span>
                ))}
              </code>
            </pre>
          </div>
        </div>

        <ul className="pkgs">
          {npmPackages.map((p) => (
            <li key={p.name}>
              <a href={npmUrl(p.name)} rel="noopener" className="pkgs__name">
                <NpmLogo />
                <span className="mono">{p.name}</span>
              </a>
              <span className="mute">{p.what}</span>
            </li>
          ))}
        </ul>
        <p className="pkgs__note mute">
          Seven open-source packages, Apache-2.0, for Node 24 or later. For Python:{' '}
          <a href="/python" className="link">
            pip install accuard
          </a>
          .
        </p>
      </div>
    </section>
  );
}
