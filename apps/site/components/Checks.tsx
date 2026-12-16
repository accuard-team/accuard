'use client';

import { useEffect, useRef } from 'react';
import { Verdict } from '@/components/Verdict';
import { checks, outcomes } from '@/lib/content';

const ys = [15, 50, 85];

/** Three wires between one point and three, with a signal running along each. */
function Wires({ dir, delay }: { dir: 'out' | 'in'; delay: number }) {
  return (
    <svg className="pipe__wire" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {ys.map((y) => {
        const d = dir === 'out' ? `M0,50 C55,50 45,${y} 100,${y}` : `M0,${y} C55,${y} 45,50 100,50`;
        return (
          <g key={y}>
            <path d={d} pathLength={100} />
            <path
              className="pulse"
              d={d}
              pathLength={100}
              style={{ ['--d' as string]: `${delay}s` }}
            />
          </g>
        );
      })}
    </svg>
  );
}

export function Checks() {
  const pipe = useRef<HTMLDivElement>(null);

  // The signal runs only while the diagram is on screen.
  useEffect(() => {
    const el = pipe.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => el.toggleAttribute('data-run', !!e?.isIntersecting),
      {
        threshold: 0.3,
      },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section id="checks" data-ground="paper" aria-labelledby="checks-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="checks-title">Four checks on every transaction</h2>
          <p className="lead">Each one stands alone. The agent cannot talk any of them round.</p>
        </div>

        <div ref={pipe} className="pipe" aria-hidden="true">
          <div className="pipe__col">
            <div className="pipe__node">
              Transaction <small>from the agent</small>
            </div>
          </div>
          <Wires dir="out" delay={0} />
          <div className="pipe__col pipe__col--3">
            {checks.slice(0, 3).map((c) => (
              <div key={c.name} className="pipe__node">
                {c.name}
              </div>
            ))}
          </div>
          <Wires dir="in" delay={0.85} />
          <div className="pipe__col">
            <div className="pipe__node pipe__node--main">Policy</div>
          </div>
          <Wires dir="out" delay={1.7} />
          <div className="pipe__col pipe__col--3">
            {outcomes.map((o) => (
              <div key={o.verdict} className="pipe__node">
                <Verdict v={o.verdict} />
                <small>{o.then}</small>
              </div>
            ))}
          </div>
        </div>

        <ul className="checks">
          {checks.map((c) => (
            <li key={c.name}>
              <h3>{c.name}</h3>
              <p>{c.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
