'use client';

import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Ca } from '@/components/night/Ca';
import { Console } from '@/components/night/Console';
import { Btn, EASE } from '@/components/night/motion';
import { hero, links } from '@/lib/content';

/** What the firewall stands in front of. The last word of the headline turns through these. */
const things = ['payment.', 'transfer.', 'approval.'];

export function Hero() {
  const still = useReducedMotion();
  const [at, setAt] = useState(0);
  const root = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: root, offset: ['start start', 'end start'] });
  const lift = useTransform(scrollYProgress, [0, 1], [0, -90]);
  const tilt = useTransform(scrollYProgress, [0, 0.45], [7, 0]);
  const grow = useTransform(scrollYProgress, [0, 0.45], [0.955, 1]);

  useEffect(() => {
    if (still) return;
    const t = setInterval(() => setAt((i) => (i + 1) % things.length), 2600);
    return () => clearInterval(t);
  }, [still]);

  const rise = (delay: number) => ({
    initial: still ? false : ({ opacity: 0, y: 26, filter: 'blur(12px)' } as const),
    animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
    transition: { duration: 1, delay, ease: EASE },
  });

  return (
    <section id="top" ref={root} className="n-hero" aria-labelledby="hero-title">
      <div className="n-hero__aura" aria-hidden="true">
        <i />
        <i />
      </div>
      <div className="n-hero__glow" aria-hidden="true" />

      <div className="n-wrap n-hero__in">
        <motion.h1 id="hero-title" className="n-hero__title" {...rise(0.1)}>
          <span className="sr-only">One firewall. For every payment, transfer and approval.</span>
          <span aria-hidden="true">
            <span className="n-line">One firewall.</span>
            <span className="n-line">
              For every{' '}
              <span className="n-turn">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={things[at]}
                    className="n-turn__word"
                    initial={{ opacity: 0, y: '0.5em', filter: 'blur(10px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: '-0.45em', filter: 'blur(10px)' }}
                    transition={{ duration: 0.7, ease: EASE }}
                  >
                    {things[at]}
                  </motion.span>
                </AnimatePresence>
              </span>
            </span>
          </span>
        </motion.h1>
        <motion.p className="n-hero__lead" {...rise(0.22)}>
          {hero.sub} {hero.lead}
        </motion.p>
        <motion.div className="n-hero__actions" {...rise(0.34)}>
          {links.app && (
            <Btn href={links.app} size="lg">
              Open the app
            </Btn>
          )}
          <Btn href="#how" kind="ghost" size="lg">
            See how it works
          </Btn>
        </motion.div>
        <motion.div className="n-hero__ca" {...rise(0.42)}>
          <Ca />
        </motion.div>
      </div>

      <motion.div
        className="n-wrap n-hero__stage"
        initial={still ? false : { opacity: 0, y: 80 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1.3, delay: 0.45, ease: EASE }}
      >
        <motion.div className="n-bezel" style={still ? undefined : { y: lift, rotateX: tilt, scale: grow }}>
          <Console />
        </motion.div>
      </motion.div>
    </section>
  );
}
