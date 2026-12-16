'use client';

import { useCountUp } from '../lib/motion.ts';

/**
 * A number that counts up when it arrives. Screen readers get the final figure once; the
 * moving digits are hidden from them.
 */
export function CountUp({ value, ms }: { value: number; ms?: number }) {
  const shown = useCountUp(value, ms);
  return (
    <span className="count">
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{value}</span>
    </span>
  );
}
