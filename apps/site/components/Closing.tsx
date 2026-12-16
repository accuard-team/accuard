'use client';

import { useEffect, useRef } from 'react';
import { AccessForm } from '@/components/AccessForm';
import { AccessLink } from '@/components/AccessLink';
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
        <h2>Test it on your agent</h2>
        <p className="lead" style={{ marginTop: 20 }}>
          Building an agent that holds a wallet on Robinhood Chain? Try {brand.name} against it
          before launch.
          {access.open
            ? ''
            : ' Early-access requests are not open yet; follow the build on GitHub.'}
        </p>
        <div id="access" className="closing__actions">
          {access.open ? <AccessForm /> : <AccessLink className="btn btn--primary btn--xl" />}
        </div>
      </div>
      <div className="wrap">
        <p className="closing__word" aria-hidden="true">
          {brand.name}
        </p>
        <div className="closing__foot">
          <span>{brand.name} is pre-release and is not affiliated with Robinhood.</span>
          <span style={{ display: 'flex', gap: 24 }}>
            <a href={links.security} className="link" target="_blank" rel="noreferrer">
              Report a vulnerability
            </a>
            <a href={links.org} className="link" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
