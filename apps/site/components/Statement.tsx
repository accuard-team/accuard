'use client';

import { useRef } from 'react';
import { statement } from '@/lib/content';
import { MOTION_OK, ScrollTrigger, gsap, useGSAP } from '@/lib/motion';

/** The principle, read word by word as it passes: the second and last scroll moment. */
export function Statement() {
  const root = useRef<HTMLElement>(null);
  const [plain, strong = ''] = statement.replace(/\*\*$/, '').split('**');
  const words = [
    ...plain!
      .trim()
      .split(' ')
      .map((w) => ({ w, strong: false })),
    ...strong
      .trim()
      .split(' ')
      .map((w) => ({ w, strong: true })),
  ];

  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const spans = Array.from(el.querySelectorAll<HTMLElement>('[data-word]'));
        el.setAttribute('data-live', '');
        const st = ScrollTrigger.create({
          trigger: el,
          start: 'top 72%',
          end: 'top 8%',
          onUpdate: (self) => {
            const n = Math.round(self.progress * spans.length);
            spans.forEach((s, i) => s.toggleAttribute('data-on', i < n));
          },
        });
        return () => {
          st.kill();
          el.removeAttribute('data-live');
        };
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} className="say" data-ground="paper" aria-labelledby="say-title">
      <div className="wrap">
        <h2 id="say-title" className="sr-only">
          The principle
        </h2>
        <p className="say__text">
          {words.map(({ w, strong: s }, i) => {
            const span = (
              <span key={i} data-word>
                {w}{' '}
              </span>
            );
            return s ? <strong key={i}>{span}</strong> : span;
          })}
        </p>
      </div>
    </section>
  );
}
