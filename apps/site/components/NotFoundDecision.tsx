'use client';

import { useEffect, useState } from 'react';
import { Verdict } from '@/components/Verdict';
import { docHref, docPages } from '@/lib/docs/nav';

/** Every page the site has, for "did you mean". */
const known: { href: string; title: string }[] = [
  { href: '/', title: 'Home' },
  ...docPages.map((p) => ({ href: docHref(p.slug), title: p.slug ? `Docs: ${p.title}` : 'Docs' })),
];

/** Edit distance, for a handful of short paths. */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length]!;
}

/** The closest real page, if it is close enough to be what was meant. */
function suggest(path: string) {
  const p =
    path
      .toLowerCase()
      .replace(/\.html$/, '')
      .replace(/\/+$/, '') || '/';
  let best: (typeof known)[number] | undefined;
  let bestD = Infinity;
  for (const k of known) {
    if (k.href === '/') continue;
    // A page name typed without /docs in front ("/policy") still finds its page.
    const d = Math.min(distance(p, k.href), distance(p, k.href.replace(/^\/docs/, '')));
    if (d < bestD) [best, bestD] = [k, d];
  }
  return best && bestD <= Math.max(2, Math.floor(p.length / 4)) ? best : undefined;
}

/**
 * A 404, told the way the firewall tells everything: as a decision. The path is the visitor's
 * own; it is read in the browser, because the page is the same static file for every address.
 */
export function NotFoundDecision() {
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => setPath(decodeURI(window.location.pathname)), []);
  const hint = path ? suggest(path) : undefined;

  return (
    <div className="frame nf__card" data-ui>
      <div className="frame__bar">
        <span>
          <strong>Decision</strong> <span className="mono">#404</span>
        </span>
        <Verdict v="block" />
      </div>
      <div className="nf__body">
        <dl className="nf__facts">
          <dt>Request</dt>
          <dd className="mono nf__path">GET {path ?? '…'}</dd>
          <dt>Rule</dt>
          <dd className="mono">knownPages</dd>
          <dt>Reason</dt>
          <dd>No page lives at this address. It is not on the list, so it went no further.</dd>
          <dt>Effect</dt>
          <dd>Nothing loaded. Nothing signed.</dd>
        </dl>
        {hint && (
          <p className="nf__hint">
            Did you mean{' '}
            <a href={hint.href} className="link">
              {hint.title}
            </a>
            ?
          </p>
        )}
      </div>
    </div>
  );
}
