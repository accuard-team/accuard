import { roadmap, status } from '@/lib/content';

export function Status() {
  return (
    <section id="status" data-ground="paper" aria-labelledby="status-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="status-title">The build, <em>phase by phase</em></h2>
          <p className="lead">{status.text}</p>
        </div>
        <ol className="track">
          {roadmap.map((r) => (
            <li key={r.phase} data-done={r.done ? '' : undefined}>
              <span className="track__dot" aria-hidden="true" />
              <span className="track__phase mono">Phase {r.phase}</span>
              <span className="track__title">{r.title}</span>
              <span className="track__state">{r.done ? 'Built and tested' : 'Planned'}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
