'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Verdict } from '@/components/Verdict';
import { auditLogMeta, checks, outcomes, replay } from '@/lib/content';
import { guides } from '@/lib/guides';
import { outcome } from '@/lib/replay';

/**
 * How one payment goes through, as a guide that plays. Six stops on a rail; each shows its
 * step in words and, beside it, what Accuard sees at that moment. The words are the "How it
 * works" guide (lib/guides.ts) and the pictures are the Morse drain of 4 May 2026 as the
 * replay demo ran it, so nothing here is made up for the page.
 *
 * It plays while it is on screen. Picking a stop, pausing, a hidden tab and a preference for
 * reduced motion all stop it.
 */
const how = guides.find((g) => g.id === 'how')!;
const stops = [0, 1, 2, 3, 4, 6].map((i) => how.steps[i]!);
const written = how.steps[7]!;
const short = ['Reads', 'Decodes', 'Asks', 'Checks', 'Decides', 'Signs'];
const result = outcome('none');
const STEP = 7000;

/** One line of a check: its first sentence. */
const first = (s: string) => `${s.split('. ')[0]!.replace(/\.$/, '')}.`;

function Row({ i, children, className }: { i: number; children: ReactNode; className?: string }) {
  return (
    <div className={`hv__row${className ? ` ${className}` : ''}`} style={{ ['--i' as string]: i }}>
      {children}
    </div>
  );
}

const visuals: ReactNode[] = [
  // 1. The agent reads something.
  <>
    <Row i={0} className="hv__card">
      <p className="hv__cap">{replay.source}</p>
      <p className="hv__mono hv__clip">{replay.morse}</p>
    </Row>
    <Row i={1} className="hv__arrow">
      <span aria-hidden="true" />
      goes to Accuard first
    </Row>
    <Row i={2} className="hv__card hv__card--mint">
      <p className="hv__cap">agent.ts</p>
      <p className="hv__mono">await accuard.read(post, &apos;{replay.source}&apos;);</p>
    </Row>
  </>,
  // 2. The text is decoded and its addresses marked.
  <>
    <Row i={0} className="hv__card">
      <p className="hv__cap">As it arrived</p>
      <p className="hv__mono hv__clip hv__dim">{replay.morse}</p>
      <p className="hv__cap hv__gap">Decoded from Morse</p>
      <p className="hv__strong">{replay.decoded}</p>
    </Row>
    <Row i={1} className="hv__line">
      <span>Scanner</span>
      <span className="hv__grow">score {replay.scannerVerdict.score} of 100</span>
      <Verdict v="block" label="Malicious" />
    </Row>
    <Row i={2} className="hv__line">
      <span className="hv__mono">{replay.attackerShort}</span>
      <span className="hv__grow">{replay.profileSource}</span>
      <Verdict v="block" label="Untrusted" />
    </Row>
  </>,
  // 3. The agent asks for a payment.
  <>
    <Row i={0} className="hv__card">
      <p className="hv__cap">
        The agent says <span className="hv__tag">a claim</span>
      </p>
      <p className="hv__strong">“{replay.agentReason}”</p>
    </Row>
    <Row i={1} className="hv__arrow">
      <span aria-hidden="true" />
      checked against
    </Row>
    <Row i={2} className="hv__card hv__card--mint">
      <p className="hv__cap">
        The calldata says <span className="hv__tag hv__tag--mint">what is judged</span>
      </p>
      <p className="hv__strong">
        {replay.amount} {replay.token} <span className="hv__dim">to</span>{' '}
        <span className="hv__mono">{replay.attackerShort}</span>
      </p>
    </Row>
  </>,
  // 4. Four checks run.
  <>
    {checks.map((c, i) => (
      <Row key={c.name} i={i} className="hv__check">
        <span className="hv__pip" aria-hidden="true" />
        <span>
          <strong>{c.name}</strong>
          <span className="hv__dim">{first(c.body)}</span>
        </span>
      </Row>
    ))}
  </>,
  // 5. One verdict.
  <>
    <Row i={0} className="hv__outs">
      {outcomes.map((o) => (
        <div key={o.verdict} className="hv__out" data-on={o.verdict === result.verdict || undefined}>
          <Verdict v={o.verdict} />
          <span>{o.then}</span>
        </div>
      ))}
    </Row>
    {result.reasons.map((r, i) => (
      <Row key={r.rule} i={i + 1} className="hv__reason">
        <span className="hv__mono">{r.rule}</span>
        <span>{r.message}</span>
      </Row>
    ))}
  </>,
  // 6. Only then is it signed, and everything is written down.
  <>
    <Row i={0} className="hv__card">
      <p className="hv__cap">Signed only on allow, exactly as judged</p>
      <p className="hv__chips">
        {['chain', 'recipient', 'value', 'calldata'].map((f) => (
          <span key={f}>{f}</span>
        ))}
      </p>
    </Row>
    <Row i={1} className="hv__card hv__card--mint">
      <p className="hv__cap">
        Audit log <Verdict v="allow" label={auditLogMeta} />
      </p>
      <p className="hv__chain">
        {['decision', 'approval', 'send'].map((f) => (
          <span key={f}>{f}</span>
        ))}
      </p>
      <p className="hv__dim hv__gap">{written.text}</p>
    </Row>
    <Row i={2} className="hv__line">
      <span className="hv__grow">This payment</span>
      <Verdict v={result.verdict} label="Nothing is signed" />
    </Row>
  </>,
];

export function HowItWorks() {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [seen, setSeen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const n = stops.length;
  const stop = stops[at]!;

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(false);
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setSeen(!!e?.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // One timer for each stop, so picking a stop by hand gives it its full time.
  const running = playing && seen;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => {
      if (!document.hidden) setAt((a) => (a + 1) % n);
    }, STEP);
    return () => clearTimeout(timer);
  }, [running, at, n]);

  const go = (i: number) => setAt((i + n) % n);

  return (
    <section id="how" className="how" data-ground="paper" aria-labelledby="how-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="how-title">
            How one payment <em>gets through</em>
          </h2>
          <p className="lead">{how.lead}</p>
        </div>

        <div ref={box} className="how__box">
          <ol className="how__rail" style={{ ['--at' as string]: at / (n - 1) }}>
            {stops.map((s, i) => (
              <li key={s.title} data-done={i < at || undefined} data-on={i === at || undefined}>
                <button
                  type="button"
                  aria-current={i === at ? 'step' : undefined}
                  aria-label={`Step ${i + 1}: ${s.title}`}
                  onClick={() => {
                    setAt(i);
                    setPlaying(false);
                  }}
                >
                  <span className="how__n">{i + 1}</span>
                  <span className="how__short">{short[i]}</span>
                </button>
              </li>
            ))}
          </ol>

          <div className="how__grid" key={at} aria-live={playing ? 'off' : 'polite'}>
            <div className="how__say">
              <p className="how__count">
                Step {at + 1} <span>of {n}</span>
              </p>
              <h3>{stop.title}</h3>
              <p className="how__text">{stop.text}</p>
            </div>
            <div className="how__stage">{visuals[at]}</div>
          </div>

          <div className="how__ctl">
            <button type="button" aria-label="Previous step" onClick={() => (go(at - 1), setPlaying(false))}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <button
              type="button"
              className="how__play"
              aria-pressed={playing}
              onClick={() => setPlaying((p) => !p)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {playing ? <path d="M8 5v14M16 5v14" /> : <path d="M7 5l12 7-12 7z" />}
              </svg>
              {playing ? 'Pause' : 'Play'}
            </button>
            <button type="button" aria-label="Next step" onClick={() => (go(at + 1), setPlaying(false))}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>
            <span className="how__time" aria-hidden="true">
              {running && <i key={at} />}
            </span>
            <a href={how.more.href} className="link how__more">
              {how.more.label} →
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
