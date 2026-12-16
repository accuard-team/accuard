'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * A real figure that counts up the first time it comes into view, and from the old value to
 * the new one when it changes. The page is rendered with the figure itself, so it reads right
 * without JavaScript and with reduced motion; screen readers get the figure once, never the
 * moving digits.
 */
export function CountUp({ value, ms = 1100 }: { value: number; ms?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      seen.current = value;
      setShown(value);
      return;
    }
    let raf = 0;
    const run = (from: number) => {
      const t0 = performance.now();
      const tick = (now: number) => {
        const k = Math.min(1, (now - t0) / ms);
        setShown(Math.round(from + (value - from) * (1 - Math.pow(1 - k, 4))));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    if (seen.current !== null) {
      const from = seen.current;
      seen.current = value;
      if (from !== value) run(from);
      return () => cancelAnimationFrame(raf);
    }
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      seen.current = value;
      run(0);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value, ms]);

  return (
    <span ref={ref} className="count">
      <span aria-hidden="true">{shown.toLocaleString('en-US')}</span>
      <span className="sr-only">{value.toLocaleString('en-US')}</span>
    </span>
  );
}
