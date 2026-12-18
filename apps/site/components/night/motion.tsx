'use client';

import { animate, motion, useInView, useReducedMotion } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

/** The page's one curve: quick to start, long to settle. */
export const EASE = [0.22, 1, 0.36, 1] as const;

/** Rises into place, once, the first time it is seen. */
export function Reveal({
  children,
  delay = 0,
  y = 28,
  className,
  as = 'div',
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  as?: 'div' | 'li' | 'section';
}) {
  const still = useReducedMotion();
  const Tag = motion[as];
  return (
    <Tag
      className={className}
      initial={still ? false : { opacity: 0, y, filter: 'blur(10px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '0px 0px -12% 0px' }}
      transition={{ duration: 0.9, delay, ease: EASE }}
    >
      {children}
    </Tag>
  );
}

/** A heading that arrives a word at a time. A `\n` in the text starts a new line. */
export function Words({ text, delay = 0 }: { text: string; delay?: number }) {
  const still = useReducedMotion();
  let n = 0;
  return (
    <>
      <span className="sr-only">{text.replace(/\n/g, ' ')}</span>
      <span aria-hidden="true">
        {text.split('\n').map((line, i) => (
          <span key={i} className="n-line">
            {line.split(' ').map((word, j) => {
              const at = n++;
              return (
                <motion.span
                  key={j}
                  className="n-word"
                  initial={still ? false : { opacity: 0.12, y: 10, filter: 'blur(6px)' }}
                  whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  viewport={{ once: true, margin: '0px 0px -14% 0px' }}
                  transition={{ duration: 0.8, delay: delay + at * 0.055, ease: EASE }}
                >
                  {word}{' '}
                </motion.span>
              );
            })}
          </span>
        ))}
      </span>
    </>
  );
}

/** A number that counts up to its value the first time it is seen. */
export function Count({ to, digits = 0 }: { to: number; digits?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, margin: '0px 0px -10% 0px' });
  const still = useReducedMotion();
  const [shown, setShown] = useState(still ? to : 0);
  useEffect(() => {
    if (!seen || still) return;
    const run = animate(0, to, { duration: 1.6, ease: EASE, onUpdate: setShown });
    return () => run.stop();
  }, [seen, still, to]);
  return (
    <span ref={ref} className="n-num">
      {shown.toFixed(digits)}
    </span>
  );
}

/** The small label over a section, with a light that travels round its edge. */
export function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="n-pill">
      <span className="n-pill__in">{children}</span>
    </span>
  );
}

const Arrow = () => (
  <span className="n-btn__ico" aria-hidden="true">
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none">
      <path className="n-btn__stem" d="M2.5 8h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M8 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>
);

/** A button. It gives a little under the finger and springs back. */
export function Btn({
  href,
  children,
  kind = 'primary',
  size,
  arrow = true,
}: {
  href: string;
  children: ReactNode;
  kind?: 'primary' | 'dark' | 'ghost';
  size?: 'lg';
  arrow?: boolean;
}) {
  const still = useReducedMotion();
  return (
    <motion.a
      href={href}
      className={`n-btn n-btn--${kind}${size ? ` n-btn--${size}` : ''}`}
      whileHover={still ? undefined : { y: -1 }}
      whileTap={still ? undefined : { scale: 0.955 }}
      transition={{ type: 'spring', stiffness: 520, damping: 26, mass: 0.7 }}
    >
      <span>{children}</span>
      {arrow && kind !== 'ghost' && <Arrow />}
    </motion.a>
  );
}
