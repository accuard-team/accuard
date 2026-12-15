import { checks } from '@/lib/content';

/**
 * The checks every transaction passes through, drawn as one vertical line, because they are a
 * pipeline rather than a feature grid.
 */
export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="border-t border-line/50 py-24">
      <div className="wrap grid gap-14 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <h2 id="how-title" className="text-[length:var(--text-h2)] font-bold">
            How a transaction gets through
          </h2>
          <p className="measure mt-5 text-dim">
            The answer doesn’t depend on catching the text. Each check stands on its own, and none
            of them can be talked out of a decision by the agent.
          </p>
        </div>

        <ol className="relative border-l border-line/70 pl-8 sm:pl-10">
          {checks.map((c) => (
            <li key={c.name} className="relative pb-12 last:pb-0">
              <span
                aria-hidden="true"
                className="absolute top-2.5 -left-[calc(2rem+5px)] size-2.5 rounded-full bg-chalk sm:-left-[calc(2.5rem+5px)]"
              />
              <h3 className="text-[length:var(--text-h3)] font-semibold">
                {c.name}
                <span className="font-normal text-dim">. {c.summary}</span>
              </h3>
              <p className="measure mt-3 text-dim">{c.body}</p>
            </li>
          ))}
          <li className="relative">
            <span
              aria-hidden="true"
              className="absolute top-2.5 -left-[calc(2rem+5px)] size-2.5 rounded-full bg-line sm:-left-[calc(2.5rem+5px)]"
            />
            <p className="text-dim">
              Then the wallet signs, a human decides, or nothing happens. Every decision goes into a
              hash-chained audit log.
            </p>
          </li>
        </ol>
      </div>
    </section>
  );
}
