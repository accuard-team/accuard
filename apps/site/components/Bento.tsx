'use client';

import { shots } from '@/components/Checks';
import { HeroOrb, HeroScene } from '@/components/HeroScene';
import { auditLog, checkDocs, checks, decoderCount } from '@/lib/content';

/**
 * The four checks as a grid of live previews, with the gate itself, in three dimensions, as
 * the wide card. Each preview is drawn from the demo's own cases (components/Checks.tsx).
 */
const head: Record<(typeof checks)[number]['name'], string> = {
  Scanner: `${decoderCount} encodings unwrapped`,
  Provenance: 'Every address has a source',
  Simulation: 'Run twice on a private fork',
  Policy: 'Denied by default',
};
const sub: Record<(typeof checks)[number]['name'], string> = {
  Scanner: 'Hidden text is read before the agent acts',
  Provenance: 'Untrusted until you say otherwise',
  Simulation: 'What really happens, beside what was claimed',
  Policy: 'Limits and allowlists; one block blocks',
};
const policy = checks.find((c) => c.name === 'Policy')!;
const rest = checks.filter((c) => c.name !== 'Policy');

function Card({ name, wide }: { name: (typeof checks)[number]['name']; wide?: boolean }) {
  return (
    <li className={`x-card${wide ? ' x-card--mid' : ''}`}>
      <div className="x-card__view" data-ground="night" aria-hidden="true">
        {shots[name]}
      </div>
      <div className="x-card__foot">
        <div>
          <h3>{head[name]}</h3>
          <p>{sub[name]}</p>
        </div>
        <a href={checkDocs[name]}>
          {name} <span aria-hidden="true">→</span>
        </a>
      </div>
    </li>
  );
}

export function Bento() {
  return (
    <section id="checks" className="x-bento" data-ground="night" aria-labelledby="bento-title">
      <div className="wrap">
        <h2 id="bento-title" className="sr-only">
          Four checks on every transaction
        </h2>
        <ul className="x-grid">
          <li className="x-card x-card--wide">
            <div className="x-card__view x-card__view--scene" aria-hidden="true">
              <HeroScene scroll={false} />
              <HeroOrb />
            </div>
            <div className="x-card__foot">
              <div>
                <h3>{auditLog.length} demo cases, one gate</h3>
                <p>Every transaction meets all four checks before anything is signed</p>
              </div>
              <a href="#how">
                How it works <span aria-hidden="true">→</span>
              </a>
            </div>
          </li>
          <Card name={policy.name} wide />
          {rest.map((c) => (
            <Card key={c.name} name={c.name} />
          ))}
        </ul>
      </div>
    </section>
  );
}
