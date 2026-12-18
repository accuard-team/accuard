'use client';

import { useEffect, useRef, useState } from 'react';
import { Logo } from '@/components/Logo';
import { Verdict } from '@/components/Verdict';
import { auditLog, auditLogMeta, checks, outcomes } from '@/lib/content';

/**
 * The product on the first screen: one request from the agent goes through the four checks
 * and comes out as a verdict. The cases are rows of the policy demo's audit log, unchanged.
 * It plays through them by itself while on screen, and stops while it is pointed at or
 * focused, when the tab is hidden and when the visitor prefers reduced motion.
 */
const ids = ['lie', 'owner', 'hold', 'all-funds', 'approve', 'readme'];
const cases = ids.flatMap((id) => auditLog.find((e) => e.id === id) ?? []);
const STEP = 6000;

export function Gate() {
  const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const seen = useRef(false);
  const entry = cases[at] ?? cases[0]!;
  const then = outcomes.find((o) => o.verdict === entry.verdict)?.then;

  useEffect(() => {
    const el = root.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(([e]) => (seen.current = !!e?.isIntersecting), {
      threshold: 0.35,
    });
    io.observe(el);
    const timer = setInterval(() => {
      if (seen.current && !held.current && !document.hidden) setAt((a) => (a + 1) % cases.length);
    }, STEP);
    return () => {
      io.disconnect();
      clearInterval(timer);
    };
  }, []);

  return (
    <div
      ref={root}
      className="gate"
      data-v={entry.verdict}
      onPointerEnter={() => (held.current = true)}
      onPointerLeave={() => (held.current = false)}
      onFocus={() => (held.current = true)}
      onBlur={() => (held.current = false)}
    >
      <div className="gate__bar">
        <span>
          <span className="gate__lights" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <strong>Policy demo</strong> · case {at + 1} of {cases.length}
        </span>
        <Verdict v="allow" label={auditLogMeta} />
      </div>

      <div className="gate__body" key={entry.id}>
        <div className="gate__req">
          <p className="gate__label">The agent asks</p>
          <h3>{entry.title}</h3>
          <dl>
            {entry.says && (
              <div>
                <dt>Agent says</dt>
                <dd>“{entry.says}”</dd>
              </div>
            )}
            {entry.asks && (
              <div>
                <dt>Transaction asks</dt>
                <dd className="mono">{entry.asks}</dd>
              </div>
            )}
          </dl>
        </div>

        <div className="gate__mid" aria-hidden="true">
          <span className="gate__wire gate__wire--in" />
          <span className="gate__wire gate__wire--out" />
          <div className="gate__core">
            <Logo size={46} />
          </div>
          <ol className="gate__checks">
            {checks.map((c, i) => (
              <li key={c.name} style={{ ['--i' as string]: i }}>
                {c.name}
              </li>
            ))}
          </ol>
        </div>

        <div className="gate__out">
          <p className="gate__label">Accuard answers</p>
          <p className="gate__verdict">
            <Verdict v={entry.verdict} />
          </p>
          {then && <p className="gate__then">{then}</p>}
          <ul className="gate__reasons">
            {entry.reasons.slice(0, 2).map((r) => (
              <li key={r.rule}>
                <span className="mono">{r.rule}</span>
                <span>{r.message}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="gate__tabs" role="tablist" aria-label="Cases from the policy demo">
        {cases.map((c, i) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={i === at}
            onClick={() => setAt(i)}
          >
            <Verdict v={c.verdict} label={false} />
            {c.title}
          </button>
        ))}
      </div>
    </div>
  );
}
