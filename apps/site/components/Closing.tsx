'use client';

import { useEffect, useRef } from 'react';
import { AccessForm } from '@/components/AccessForm';
import { NpmLogo } from '@/components/docs/Npm';
import { Logo } from '@/components/Logo';
import { access, brand, links } from '@/lib/content';

type Fx = {
  mount: (
    el: HTMLElement,
    id: string,
    opts: { seed: number; params: Record<string, number> },
  ) => Promise<{ destroy: () => void }>;
};

/**
 * The close and the footer are one screen: the ask, then the name set across the page on a
 * ground of engraved lines, the kind printed on a banknote. The ground is a shader (the
 * page's other one is the hero's gate field); it is still, stops when off screen, and falls
 * back to a CSS picture without WebGL.
 */
type FooterLink = { label: string; href: string; npm?: boolean };

const footer: { title: string; items: FooterLink[] }[] = [
  {
    title: 'Product',
    items: [
      ...(links.app ? [{ label: 'Open the app', href: links.app }] : []),
      { label: 'How it works', href: '/docs/how-it-works' },
      { label: 'Attack lab', href: '/#lab' },
      { label: 'Status', href: '/#status' },
    ],
  },
  {
    title: 'Docs',
    items: [
      { label: 'Quickstart', href: '/docs/quickstart' },
      { label: 'SDK', href: '/docs/sdk' },
      { label: 'Python', href: '/python' },
      { label: 'Claude Code, Codex, Cursor', href: '/docs/mcp' },
      { label: 'Policy file', href: '/docs/policy' },
    ],
  },
  {
    title: 'Packages',
    items: [
      { label: '@accuard/sdk', href: 'https://www.npmjs.com/package/@accuard/sdk', npm: true },
      { label: '@accuard/mcp', href: 'https://www.npmjs.com/package/@accuard/mcp', npm: true },
      { label: 'All packages', href: 'https://www.npmjs.com/org/accuard', npm: true },
    ],
  },
  {
    title: 'Security',
    items: [
      { label: 'Security policy', href: links.security },
      { label: 'Report a vulnerability', href: links.report },
      { label: 'security.txt', href: '/.well-known/security.txt' },
      { label: 'GitHub', href: links.org },
    ],
  },
];

export function Closing() {
  const ground = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ground.current;
    if (!el) return;
    let live: { destroy: () => void } | undefined;
    let gone = false;
    // The effect files are plain modules in public/, loaded at run time, not bundled.
    const url = '/assets/effects/fx.js';
    import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)
      .then((m: { default: Fx }) =>
        m.default.mount(el, 'line-engraving', { seed: 11, params: { calmX: 0.25, calmY: 0.3 } }),
      )
      .then((c) => {
        if (gone) c.destroy();
        else live = c;
      })
      .catch(() => {
        /* The flat ground underneath is the fallback. */
      });
    return () => {
      gone = true;
      live?.destroy();
    };
  }, []);

  return (
    <footer className="closing" data-ground="night">
      <div ref={ground} className="closing__fx" aria-hidden="true" />
      <div className="wrap">
        <h2>Test it on <em>your agent</em></h2>
        <p className="lead" style={{ marginTop: 20 }}>
          Building an agent that holds a wallet on Robinhood Chain? Try {brand.name} against it
          before launch: the app is open, and the SDK is on npm.
        </p>
        <div id="access" className="closing__actions">
          {access.open ? (
            <AccessForm />
          ) : (
            <>
              {links.app && (
                <a href={links.app} className="btn btn--primary btn--xl">
                  Open the app
                </a>
              )}
              <a href="/docs/quickstart" className="btn btn--quiet btn--xl">
                Read the quickstart
              </a>
            </>
          )}
        </div>
      </div>
      <div className="wrap">
        <p className="closing__word" aria-hidden="true">
          {brand.name}
        </p>
        <nav className="closing__links" aria-label="Footer">
          {footer.map((group) => (
            <div key={group.title}>
              <h3>{group.title}</h3>
              <ul>
                {group.items.map((item) => (
                  <li key={item.label}>
                    <a
                      href={item.href}
                      className="link"
                      {...(item.href.startsWith('http')
                        ? { target: '_blank', rel: 'noreferrer' }
                        : {})}
                    >
                      {item.npm && <NpmLogo />}
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="closing__foot">
          <span className="closing__brand">
            <Logo size={22} />
            {brand.name} is pre-release and is not affiliated with Robinhood.
          </span>
          <span>Apache-2.0</span>
        </div>
      </div>
    </footer>
  );
}
