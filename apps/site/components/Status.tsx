import { roadmap, status } from '@/lib/content';

export function Status() {
  return (
    <section id="status" data-ground="paper" aria-labelledby="status-title">
      <div className="wrap">
        <h2 id="status-title">The build, phase by phase</h2>
        <div className="road">
          <p className="lead">{status.text}</p>
          <ol className="road__rows">
            {roadmap.map((r) => (
              <li key={r.phase}>
                <span className="mono mute">{r.phase}</span>
                <span>{r.title}</span>
                <span className="road__state" data-done={r.done ? '' : undefined}>
                  {r.done ? 'Built and tested' : 'Planned'}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
