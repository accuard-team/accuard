'use client';

import { useEffect, useRef } from 'react';
import type React from 'react';
import { Verdict } from '@/components/Verdict';
import { approvalCard, auditLog, checkDocs, checks, outcomes, replay } from '@/lib/content';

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

/**
 * What each check sees, drawn from the same cases the rest of the page uses: the Morse reply,
 * the attacker's address, the approval card and the "send all funds" row of the audit log.
 */
const drain = auditLog.find((e) => e.id === 'all-funds')!;

export const shots: Record<(typeof checks)[number]['name'], React.ReactNode> = {
  Scanner: (
    <div className="shot">
      <p className="shot__cap">{replay.source}</p>
      <p className="shot__mono shot__fade">{replay.morse}</p>
      <p className="shot__cap">Decoded from Morse</p>
      <p className="shot__strong">{replay.decoded}</p>
      <p className="shot__foot">
        <Verdict v="block" label="Malicious" />
        <span className="mute">score {replay.scannerVerdict.score} of 100</span>
      </p>
    </div>
  ),
  Provenance: (
    <div className="shot">
      <p className="shot__cap">Where each address came from</p>
      <ul className="shot__rows">
        <li>
          <span className="shot__mono">owner wallet</span>
          <span className="mute">your allowlist</span>
          <Verdict v="allow" label="Trusted" />
        </li>
        <li>
          <span className="shot__mono">{replay.attackerShort}</span>
          <span className="mute">{replay.profileSource}</span>
          <Verdict v="block" label="Untrusted" />
        </li>
      </ul>
    </div>
  ),
  Simulation: (
    <div className="shot">
      <ul className="shot__rows shot__rows--two">
        <li>
          <span className="mute">Agent says</span>
          <span className="shot__strong">{approvalCard.says}</span>
        </li>
        <li>
          <span className="mute">On the fork</span>
          <span className="shot__strong shot__bad">
            {approvalCard.happens} <span className="shot__mono">{approvalCard.to}</span>
          </span>
        </li>
      </ul>
      <p className="shot__foot">
        <Verdict v="needs_approval" />
        <span className="mute">the two do not match</span>
      </p>
    </div>
  ),
  Policy: (
    <div className="shot">
      <p className="shot__cap">{drain.asks}</p>
      <ul className="shot__rows">
        {drain.reasons.map((r) => (
          <li key={r.rule}>
            <span className="shot__mono">{r.rule}</span>
            <Verdict v="block" label={false} />
          </li>
        ))}
      </ul>
      <p className="shot__foot">
        <Verdict v="block" />
        <span className="mute">one block blocks</span>
      </p>
    </div>
  ),
};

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
          <h2 id="checks-title">Four checks on <em>every transaction</em></h2>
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

        <ul className="bento">
          {checks.map((c) => (
            <li key={c.name} className="bento__card">
              <div className="bento__shot" data-ground="night" aria-hidden="true">
                {shots[c.name]}
              </div>
              <div className="bento__cap">
                <h3>{c.name}</h3>
                <p>{c.body}</p>
                <a
                  href={checkDocs[c.name]}
                  className="bento__go"
                  aria-label={`${c.name}: read the docs`}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
                    <path
                      d="M5 12h14M13 6l6 6-6 6"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </a>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
