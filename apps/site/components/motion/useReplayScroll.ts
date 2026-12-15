'use client';

import type { RefObject } from 'react';
import { DESKTOP_MOTION, MOBILE_MOTION, ScrollTrigger, gsap, useGSAP } from '@/lib/motion';

/**
 * The signature moment. On wide screens with motion allowed, the five steps stack in one place
 * and the scrollbar moves the story: each step hands over to the next, the Morse is decoded,
 * the address is marked, and the verdict is stamped.
 *
 * Steps are faded with opacity only (never visibility), so a screen reader still reads all five
 * in order. On narrow screens nothing is pinned; only the final stamp lands as it comes in.
 */
export function useReplayScroll(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      const root = scope.current;
      if (!root) return;
      const list = root.querySelector<HTMLElement>('[data-replay]');
      const steps = gsap.utils.toArray<HTMLElement>('[data-step]', root);
      const pinEl = root.querySelector<HTMLElement>('[data-pin]') ?? list;
      if (!list || steps.length === 0) return;

      const mm = gsap.matchMedia();

      mm.add(DESKTOP_MOTION, () => {
        list.dataset.mode = 'scrub';
        const rail = gsap.utils.toArray<HTMLElement>('[data-rail-item]', root);
        const setActive = (i: number) =>
          rail.forEach((r, j) => r.toggleAttribute('data-active', j === i));
        setActive(0);

        gsap.set(steps.slice(1), { opacity: 0, y: 32 });
        gsap.set(steps, { pointerEvents: 'none' });
        gsap.set(steps[0]!, { pointerEvents: 'auto' });

        const tl = gsap.timeline({
          defaults: { ease: 'power2.inOut', duration: 1 },
          onUpdate: () => {
            // A step counts as current once its hand-over is mostly done.
            const t = tl.time() + 0.35;
            let active = 0;
            steps.forEach((_, i) => {
              const at = tl.labels[`step${i}`];
              if (at !== undefined && t >= at) active = i;
            });
            setActive(active);
          },

          scrollTrigger: {
            trigger: pinEl,
            start: 'top top+=88',
            end: `+=${steps.length * 90}%`,
            pin: pinEl,
            scrub: 0.8,
            // No snapping: the scrollbar stays the person's, and the story follows it.
          },
        });

        tl.addLabel('step0');
        steps.forEach((step, i) => {
          if (i === 0) return;
          const prev = steps[i - 1]!;
          tl.to(prev, { opacity: 0, y: -32, pointerEvents: 'none' })
            .to(step, { opacity: 1, y: 0, pointerEvents: 'auto' }, '<0.3')
            .addLabel(`step${i}`);

          // What happens inside each step once it is on screen.
          const decoded = step.querySelector('[data-decoded]');
          if (decoded) {
            tl.fromTo(
              decoded,
              { clipPath: 'inset(0 100% 0 0)' },
              { clipPath: 'inset(0 0% 0 0)', ease: 'none', duration: 1.2 },
              '<0.2',
            );
          }
          const mark = step.querySelector('mark');
          if (mark) {
            tl.fromTo(
              mark,
              { backgroundSize: '0% 100%' },
              { backgroundSize: '100% 100%', ease: 'none', duration: 0.8 },
              '<0.3',
            );
          }
          const stamp = step.querySelector('[data-stamp] > span');
          if (stamp) {
            tl.fromTo(
              stamp,
              { scale: 1.6, rotate: -10, opacity: 0, transformOrigin: '0% 50%' },
              { scale: 1, rotate: 0, opacity: 1, ease: 'back.out(2)', duration: 0.6 },
              '<0.4',
            );
          }
        });
        // A short hold on the verdict before the pin releases.
        tl.to({}, { duration: 0.6 });

        document.fonts?.ready.then(() => ScrollTrigger.refresh());

        return () => {
          delete list.dataset.mode;
        };
      });

      mm.add(MOBILE_MOTION, () => {
        const stamp = root.querySelector('[data-step]:last-child [data-stamp] > span');
        if (!stamp) return;
        gsap.fromTo(
          stamp,
          { scale: 1.5, rotate: -8, transformOrigin: '0% 50%' },
          {
            scale: 1,
            rotate: 0,
            ease: 'back.out(2)',
            duration: 0.5,
            scrollTrigger: { trigger: stamp, start: 'top 80%', once: true },
          },
        );
      });

      return () => mm.revert();
    },
    { scope },
  );
}
