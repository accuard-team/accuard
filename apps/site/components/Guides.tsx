'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Verdict } from '@/components/Verdict';
import { CodeFrame } from '@/components/python/CodeFrame';
import { checks, outcomes } from '@/lib/content';
import { guides, type Guide } from '@/lib/guides';
import './guides.css';

/**
 * Step-by-step guides: how one payment goes through, and one guide for each way to install.
 * One guide shows at a time. The guide shown follows the address (#guide-python and so on), so
 * a guide can be linked to; picking one changes the address without moving the page.
 */

const HASH = 'guide-';
const fromHash = (hash: string) => {
  const id = hash.replace(/^#/, '');
  if (!id.startsWith(HASH)) return -1;
  return guides.findIndex((g) => g.id === id.slice(HASH.length));
};

/** Text with `code` spans set in the mono face. */
function Text({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/).map((part, i) =>
        part.startsWith('`') && part.endsWith('`') ? (
          <span key={i} className="mono">
            {part.slice(1, -1)}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

function Panel({ guide }: { guide: Guide }) {
  const external = guide.more.href.startsWith('http');
  return (
    <div
      id={`${HASH}${guide.id}`}
      role="tabpanel"
      aria-labelledby={`guide-tab-${guide.id}`}
      className="guide"
      tabIndex={-1}
    >
      <div className="guide__head">
        <h3 className="guide__title">{guide.title}</h3>
        <p className="guide__lead">
          <Text text={guide.lead} />
        </p>
      </div>

      {guide.needs && (
        <div className="guide__needs">
          <h4>What you need</h4>
          <ul>
            {guide.needs.map((n) => (
              <li key={n}>
                <Text text={n} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <ol className="guide__steps">
        {guide.steps.map((s, i) => (
          <li key={s.title} className="guide__step">
            <div className="guide__say">
              <span className="guide__n mono" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <h4>{s.title}</h4>
              <p>
                <Text text={s.text} />
              </p>
            </div>
            {s.code && (
              <div className="guide__code">
                <CodeFrame title={s.code.title} code={s.code.code} term={s.code.term} />
              </div>
            )}
            {s.checks && (
              <ul className="guide__checks">
                {checks.map((c) => (
                  <li key={c.name}>
                    <strong>{c.name}</strong>
                    <span>{c.body}</span>
                  </li>
                ))}
              </ul>
            )}
            {s.verdicts && (
              <ul className="guide__verdicts">
                {outcomes.map((o) => (
                  <li key={o.verdict}>
                    <Verdict v={o.verdict} />
                    <span>{o.then}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>

      {guide.last && (
        <p className="guide__last">
          <Text text={guide.last} />
        </p>
      )}
      <p className="guide__more">
        <a href={guide.more.href} className="link" {...(external ? { rel: 'noopener' } : {})}>
          {guide.more.label} →
        </a>
      </p>
    </div>
  );
}

export function Guides() {
  const [at, setAt] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const top = useRef<HTMLElement>(null);

  // Follow the address: on load, and when a link elsewhere on the page points at a guide.
  useEffect(() => {
    const follow = (scroll: boolean) => {
      const i = fromHash(window.location.hash);
      if (i < 0) return;
      setAt(i);
      // On a phone the tabs are one row that scrolls sideways: bring the open one into it.
      const tab = tabs.current[i];
      const row = tab?.parentElement;
      if (tab && row)
        row.scrollLeft += tab.getBoundingClientRect().left - row.getBoundingClientRect().left - 24;
      if (scroll) top.current?.scrollIntoView({ block: 'start' });
    };
    follow(true);
    const onHash = () => follow(true);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const pick = useCallback((i: number) => {
    setAt(i);
    // replaceState changes the address without a jump and without a hashchange event.
    window.history.replaceState(null, '', `#${HASH}${guides[i]!.id}`);
    tabs.current[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, []);

  function onKey(e: KeyboardEvent) {
    const n = guides.length;
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? (at + 1) % n
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? (at - 1 + n) % n
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? n - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    pick(next);
    tabs.current[next]?.focus();
  }

  return (
    <section
      id="guides"
      ref={top}
      className="guides"
      data-ground="paper"
      aria-labelledby="guides-title"
    >
      <div className="wrap">
        <div className="section-head">
          <h2 id="guides-title">Step-by-step guides</h2>
          <p className="lead">
            How one payment goes through, and how to install it for your agent, one step at a time.
            Pick a guide.
          </p>
        </div>

        <div className="guides__grid">
          <div
            role="tablist"
            aria-label="Guides"
            aria-orientation="vertical"
            className="guides__tabs"
            onKeyDown={onKey}
          >
            {guides.map((g, i) => (
              <button
                key={g.id}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`guide-tab-${g.id}`}
                aria-selected={i === at}
                aria-controls={`${HASH}${g.id}`}
                tabIndex={i === at ? 0 : -1}
                onClick={() => pick(i)}
              >
                <span className="guides__tab">{g.tab}</span>
                <span className="guides__hint">{g.hint}</span>
              </button>
            ))}
          </div>

          <Panel key={guides[at]!.id} guide={guides[at]!} />
        </div>
      </div>
    </section>
  );
}
