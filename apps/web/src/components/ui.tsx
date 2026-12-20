import type { ReactNode } from 'react';
import type { ApiError, ScanVerdict, Verdict as V } from '../lib/types.ts';
import { SafeText } from './safe-text.ts';

/** The top of a page: title and what the page is for, on the night ground. */
export function PageHead({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section data-ground="night" className="band band--head" aria-labelledby="page-title">
      <div className="wrap section-head">
        <h1 id="page-title">{title}</h1>
        <div className="lead">{children}</div>
      </div>
    </section>
  );
}

/** A panel: one surface with a title, an optional description and its content. */
export function Section({
  title,
  description,
  children,
  id,
  level = 2,
  ground,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  id?: string;
  level?: 2 | 3;
  ground?: 'night' | 'paper';
}) {
  const Heading = level === 2 ? 'h2' : 'h3';
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section aria-labelledby={headingId} className="panel" data-ground={ground}>
      <Heading id={headingId} className="panel__title">
        {title}
      </Heading>
      {description ? <div className="panel__desc">{description}</div> : null}
      <div className="panel__content">{children}</div>
    </section>
  );
}

const BUTTON = {
  primary: 'btn--primary',
  secondary: 'btn--quiet',
  danger: 'btn--block',
  success: 'btn--allow',
} as const;

export function buttonClass(variant: keyof typeof BUTTON = 'primary'): string {
  return `btn btn--sm ${BUTTON[variant]}`;
}

export const inputClass = 'input';
export const monoInputClass = 'input input--mono';
export const labelClass = 'label';
export const hintClass = 'hint';

export const verdictLabel: Record<V, string> = {
  allow: 'Allow',
  needs_approval: 'Needs approval',
  block: 'Block',
};

const glyph: Record<V, string> = {
  allow: 'M4.5 12.5l5 5L19.5 7',
  needs_approval: 'M12 5v9M12 18.5v.5',
  block: 'M6 6l12 12M18 6L6 18',
};

/** A verdict as a shape and a word, never colour alone. Colour comes from the ground. */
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

export function DecisionBadge({ verdict }: { verdict: V }) {
  return <Verdict v={verdict} />;
}

/** A scanner verdict speaks in the firewall's three colours. */
export const scanTone: Record<ScanVerdict, { v: V; word: string }> = {
  clean: { v: 'allow', word: 'Clean' },
  suspicious: { v: 'needs_approval', word: 'Suspicious' },
  malicious: { v: 'block', word: 'Malicious' },
};

export function ScanBadge({ verdict }: { verdict: ScanVerdict }) {
  return <Verdict v={scanTone[verdict].v} label={scanTone[verdict].word} />;
}

export function ErrorBox({ error }: { error: ApiError }) {
  return (
    <div role="alert" className="alert">
      <p className="alert__title">
        <SafeText text={error.error} />
      </p>
      {error.details?.length ? (
        <ul>
          {error.details.map((d, i) => (
            <li key={i}>
              <SafeText text={d} />
            </li>
          ))}
        </ul>
      ) : null}
      {error.requestId ? (
        <p className="hint mt-2">
          Reference: <span className="mono">{error.requestId}</span>
        </p>
      ) : null}
    </div>
  );
}

/** A long hex value, shortened for display, with the full value available to copy. */
export function Hash({ value, chars = 10 }: { value: string; chars?: number }) {
  const short =
    value.length > chars * 2 + 3 ? `${value.slice(0, chars)}…${value.slice(-6)}` : value;
  return (
    <code className="mono break-all" title={value}>
      {short}
    </code>
  );
}

export function Notice({
  children,
  tone = 'info',
}: {
  children: ReactNode;
  tone?: 'info' | 'warn';
}) {
  return <div className={tone === 'warn' ? 'notice notice--warn' : 'notice'}>{children}</div>;
}
