import { VerdictBadge } from '@/components/ui/VerdictBadge';
import { verdicts, type Verdict } from '@/lib/content';

const order: Verdict[] = ['allow', 'needs_approval', 'block'];

export function Verdicts() {
  return (
    <section aria-labelledby="verdicts-title" className="border-t border-line/50 py-24">
      <div className="wrap">
        <h2 id="verdicts-title" className="max-w-3xl text-[length:var(--text-h2)] font-bold">
          Three answers, always with reasons
        </h2>
        <dl className="mt-14 grid gap-x-10 gap-y-10 md:grid-cols-3">
          {order.map((v) => (
            <div key={v} className="border-t border-line/70 pt-6">
              <dt>
                <VerdictBadge verdict={v} />
              </dt>
              <dd className="mt-4 text-dim">{verdicts[v].meaning}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
