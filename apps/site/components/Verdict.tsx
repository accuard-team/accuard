import { verdictLabel, type Verdict as V } from '@/lib/content';

const glyph: Record<V, string> = {
  allow: 'M4.5 12.5l5 5L19.5 7',
  needs_approval: 'M12 5v9M12 18.5v.5',
  block: 'M6 6l12 12M18 6L6 18',
};

/** A verdict as a shape and a word. Colour comes from the ground it sits on. */
export function Verdict({ v, label }: { v: V; label?: string | false }) {
  return (
    <span className="verdict" data-v={v}>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={glyph[v]} />
      </svg>
      {label === false ? (
        <span className="sr-only">{verdictLabel[v]}</span>
      ) : (
        (label ?? verdictLabel[v])
      )}
    </span>
  );
}
