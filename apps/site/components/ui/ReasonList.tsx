import type { Verdict } from '@/lib/content';

const dot: Record<Verdict, string> = {
  allow: 'bg-allow',
  needs_approval: 'bg-hold',
  block: 'bg-block',
};

/** The engine's reasons, one per failed rule, in the words it writes them. */
export function ReasonList({
  reasons,
}: {
  reasons: { rule: string; verdict: Verdict; message: string }[];
}) {
  return (
    <ul className="space-y-3">
      {reasons.map((r) => (
        <li key={r.rule} className="flex gap-3">
          <span
            aria-hidden="true"
            className={`mt-2.5 size-2 shrink-0 rounded-full ${dot[r.verdict]}`}
          />
          <p>
            <span className="font-medium text-chalk">{r.rule}</span>
            <span className="text-dim"> {r.message}</span>
          </p>
        </li>
      ))}
    </ul>
  );
}
