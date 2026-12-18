'use client';

import { useEffect, useRef } from 'react';

/**
 * The hero line, decoded: each letter runs through other letters before it settles, left to
 * right, the way the scanner unwraps an encoded message. The real text is in the markup from
 * the start, so it reads without JavaScript and to assistive technology; the effect only
 * swaps what is drawn, and does not run when reduced motion is asked for.
 */
const POOL = 'ABCDEFGHKLMNPRSTUVXYZ0123456789';

export function Scramble({ text, className }: { text: string; className?: string }) {
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const spans = [...el.querySelectorAll<HTMLElement>('[data-ch]')];
    const start = performance.now() + 250;
    let raf = 0;
    const tick = (now: number) => {
      let done = true;
      spans.forEach((s, i) => {
        const settle = 350 + i * 75;
        const at = now - start;
        if (at >= settle) s.textContent = s.dataset.ch!;
        else {
          done = false;
          if (at > i * 30 && Math.floor(now / 45) % 1 === 0)
            s.textContent = POOL[Math.floor(Math.random() * POOL.length)]!;
        }
      });
      if (!done) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      spans.forEach((s) => (s.textContent = s.dataset.ch!));
    };
  }, []);

  return (
    <span ref={root} className={className} aria-hidden="true">
      {text.split(' ').map((word, w) => (
        <span key={w} className="scr__w">
          {[...word].map((ch, i) => (
            // The banner's small capitals: a long word opens with a full-height letter.
            <span key={i} data-ch={ch} className={word.length > 3 && i === 0 ? 'scr__cap' : 'scr__lc'}>
              {ch}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}
