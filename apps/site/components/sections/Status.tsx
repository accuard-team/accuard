import { roadmap, status } from '@/lib/content';

export function Status() {
  return (
    <section id="status" aria-labelledby="status-title" className="border-t border-line/50 py-24">
      <div className="wrap grid gap-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <h2 id="status-title" className="text-[length:var(--text-h2)] font-bold">
            Where it stands
          </h2>
          <p className="measure mt-5 text-dim">{status.text}</p>
        </div>
        <ol className="space-y-px overflow-hidden rounded-2xl ring-1 ring-line/60">
          {roadmap.map((r) => (
            <li key={r.phase} className="flex items-baseline gap-5 bg-plate px-5 py-4 sm:px-6">
              <span className="w-12 shrink-0 font-display text-lg font-semibold text-dim">
                {r.phase}
              </span>
              <span className="flex-1">{r.title}</span>
              <span className={`shrink-0 text-sm ${r.done ? 'text-allow' : 'text-dim'}`}>
                {r.done ? 'Built and tested' : 'Planned'}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
