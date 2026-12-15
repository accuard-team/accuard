import type { ReactNode } from 'react';
import type { ApiError, ScanVerdict, Verdict } from '../lib/types.ts';
import { SafeText } from './safe-text.ts';

export function Section({
  title,
  description,
  children,
  id,
  level = 2,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  id?: string;
  level?: 2 | 3;
}) {
  const Heading = level === 2 ? 'h2' : 'h3';
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <Heading id={headingId} className="text-lg font-semibold">
        {title}
      </Heading>
      {description ? (
        <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">{description}</div>
      ) : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const BUTTON = {
  primary:
    'bg-slate-900 text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white',
  secondary:
    'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700',
  danger: 'bg-red-700 text-white hover:bg-red-600',
  success: 'bg-emerald-700 text-white hover:bg-emerald-600',
} as const;

export function buttonClass(variant: keyof typeof BUTTON = 'primary'): string {
  return `inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON[variant]}`;
}

export const inputClass =
  'block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100';

export const labelClass = 'block text-sm font-medium text-slate-800 dark:text-slate-200';

export const hintClass = 'mt-1 text-xs text-slate-600 dark:text-slate-400';

const VERDICT = {
  allow: {
    text: 'Allow',
    symbol: '✓',
    cls: 'bg-emerald-100 text-emerald-900 ring-emerald-700/30 dark:bg-emerald-950 dark:text-emerald-200',
  },
  needs_approval: {
    text: 'Needs approval',
    symbol: '!',
    cls: 'bg-amber-100 text-amber-900 ring-amber-700/30 dark:bg-amber-950 dark:text-amber-200',
  },
  block: {
    text: 'Block',
    symbol: '✕',
    cls: 'bg-red-100 text-red-900 ring-red-700/30 dark:bg-red-950 dark:text-red-200',
  },
} as const;

export function DecisionBadge({ verdict, large }: { verdict: Verdict; large?: boolean }) {
  const v = VERDICT[verdict];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold ring-1 ring-inset ${v.cls} ${large ? 'px-4 py-1.5 text-base' : 'px-2.5 py-0.5 text-xs'}`}
    >
      <span aria-hidden="true">{v.symbol}</span>
      {v.text}
    </span>
  );
}

const SCAN = {
  clean: { cls: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200' },
  suspicious: { cls: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' },
  malicious: { cls: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200' },
} as const;

export function ScanBadge({ verdict, large }: { verdict: ScanVerdict; large?: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold capitalize ${SCAN[verdict].cls} ${large ? 'px-4 py-1.5 text-base' : 'px-2.5 py-0.5 text-xs'}`}
    >
      {verdict}
    </span>
  );
}

export function ErrorBox({ error }: { error: ApiError }) {
  return (
    <div
      role="alert"
      className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
    >
      <p className="font-medium">
        <SafeText text={error.error} />
      </p>
      {error.details?.length ? (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {error.details.map((d, i) => (
            <li key={i}>
              <SafeText text={d} />
            </li>
          ))}
        </ul>
      ) : null}
      {error.requestId ? <p className="mt-2 text-xs">Reference: {error.requestId}</p> : null}
    </div>
  );
}

/** A long hex value, shortened for display, with the full value available to copy. */
export function Hash({ value, chars = 10 }: { value: string; chars?: number }) {
  const short =
    value.length > chars * 2 + 3 ? `${value.slice(0, chars)}…${value.slice(-6)}` : value;
  return (
    <code className="font-mono text-xs break-all" title={value}>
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
  const cls =
    tone === 'warn'
      ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100'
      : 'border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-100';
  return <div className={`rounded-md border p-3 text-sm ${cls}`}>{children}</div>;
}
