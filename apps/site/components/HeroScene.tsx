'use client';

import { useEffect, useRef } from 'react';
import { Logo } from '@/components/Logo';

/**
 * The hero's 3D scene (lib/hero-scene.ts). The canvas fills the first screen; the mark is
 * drawn where `.hero__orb` sits in the layout. three.js loads after the page is up, and until
 * it has, or where there is no WebGL, the flat mark shows in the same place. Decorative.
 */
export function HeroScene({ scroll = true }: { scroll?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const anchor = host.current?.parentElement?.querySelector<HTMLElement>('.hero__orb');
    if (!host.current || !canvas.current || !anchor) return;
    let stop = () => {};
    let gone = false;
    import('../lib/hero-scene.ts').then(({ mountHeroScene }) => {
      if (!gone) stop = mountHeroScene(host.current!, canvas.current!, anchor, { scroll });
    });
    return () => {
      gone = true;
      stop();
    };
  }, [scroll]);

  return (
    <div ref={host} className="hero3d" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}

/** Where the mark sits. Holds the flat mark until the scene is drawing. */
export function HeroOrb() {
  return (
    <div className="hero__orb" aria-hidden="true">
      <Logo size={150} />
    </div>
  );
}
