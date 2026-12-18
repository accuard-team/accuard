'use client';

import { useEffect, useRef, useState } from 'react';

const runs = new WeakMap<object, number>();
let lastRun = 0;

/**
 * A key that changes whenever a new result object arrives, even one equal to the last. Used as
 * a React key, it remounts the result so its entrance (stamp, reasons in turn) plays again.
 */
export function runKey(value: object): number {
  let k = runs.get(value);
  if (k === undefined) {
    k = ++lastRun;
    runs.set(value, k);
  }
  return k;
}

const calm = () =>
  typeof window === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Counts from the previous value (or zero) up to `target` over `ms`. With reduced motion, and
 * on the server, the number is simply the target. Meant for figures that arrive after the
 * page has loaded (a scan, a benchmark run), never for server-rendered ones.
 */
export function useCountUp(target: number, ms = 900): number {
  const [shown, setShown] = useState(() => (calm() ? target : 0));
  const from = useRef<number | null>(null);

  useEffect(() => {
    if (calm()) {
      setShown(target);
      from.current = target;
      return;
    }
    const start = from.current ?? 0;
    from.current = target;
    if (start === target) {
      setShown(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const eased = 1 - Math.pow(1 - k, 4);
      setShown(Math.round(start + (target - start) * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);

  return shown;
}
