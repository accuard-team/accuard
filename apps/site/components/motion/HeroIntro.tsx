'use client';

import { useRef, type ReactNode } from 'react';
import { MOTION_OK, gsap, useGSAP } from '@/lib/motion';

/**
 * The page's one load-time moment: the intent card fills in, then the verdict lands on it.
 * Rows start hidden only when JS is running and motion is allowed (see globals.css), so with
 * reduced motion or no JS the card is simply there.
 */
export function HeroIntro({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap
          .timeline({ delay: 0.25 })
          .fromTo(
            '[data-intent-row]',
            { autoAlpha: 0, y: 10 },
            { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.14, ease: 'power2.out' },
          )
          .fromTo(
            '[data-intent-verdict]',
            { autoAlpha: 0 },
            { autoAlpha: 1, duration: 0.01 },
            '+=0.35',
          )
          .fromTo(
            '[data-intent-verdict] > span',
            { scale: 1.35, rotate: -8, transformOrigin: '0% 50%' },
            { scale: 1, rotate: 0, duration: 0.45, ease: 'back.out(2.2)' },
            '<',
          )
          .fromTo(
            '[data-intent-verdict] > p',
            { autoAlpha: 0 },
            { autoAlpha: 1, duration: 0.4 },
            '-=0.1',
          );
      });
      return () => mm.revert();
    },
    { scope },
  );

  return <div ref={scope}>{children}</div>;
}
