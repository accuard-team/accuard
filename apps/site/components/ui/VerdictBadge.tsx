import type { Verdict } from '@/lib/content';
import { verdicts } from '@/lib/content';

const tone: Record<Verdict, string> = {
  allow: 'text-allow ring-allow/50 bg-allow/10',
  needs_approval: 'text-hold ring-hold/50 bg-hold/10',
  block: 'text-block ring-block/50 bg-block/10',
};

const glyph: Record<Verdict, string> = {
  allow: 'M5 12.5l4.5 4.5L19 7.5',
  needs_approval: 'M12 7v6M12 16.5v.5',
  block: 'M7 7l10 10M17 7L7 17',
};

/** The verdict in words and shape as well as colour, so colour is never the only signal. */
export function VerdictBadge({
  verdict,
  size = 'md',
  className = '',
}: {
  verdict: Verdict;
  size?: 'md' | 'lg';
  className?: string;
}) {
  const sizing = size === 'lg' ? 'text-xl px-4 py-2 gap-2.5' : 'text-sm px-3 py-1 gap-1.5';
  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold ring-1 ring-inset ${tone[verdict]} ${sizing} ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className={size === 'lg' ? 'size-5' : 'size-4'}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      >
        <path d={glyph[verdict]} />
      </svg>
      {verdicts[verdict].label}
    </span>
  );
}
