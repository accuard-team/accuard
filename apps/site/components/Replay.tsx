'use client';

import { useEffect, useRef, useState } from 'react';
import { brand, replay } from '@/lib/content';
import { REPLAY_LIVE, ScrollTrigger, gsap, useGSAP } from '@/lib/motion';
import { outcome, type Disabled } from '@/lib/replay';

const switches: { value: Disabled; label: string }[] = [
  { value: 'none', label: 'Everything on' },
  { value: 'scanner', label: 'Scanner off' },
  { value: 'provenance', label: 'Provenance off' },
];

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * The page's main moment. The section is four screens tall, its inside sticks, and the scroll
 * position chooses the step: on a wide screen the steps are listed beside the panel, on a
 * phone one step shows at a time, its text over its panel. When the firewall decides, the verdict
 * takes the whole ground. Elsewhere, and with reduced motion, the four steps are simply
 * stacked and read top to bottom.
 */
export function Replay() {
  const root = useRef<HTMLElement>(null);
  const [disabled, setDisabled] = useState<Disabled>('none');
  const result = outcome(disabled);
  const state = useRef({ step: 0, result });
  state.current.result = result;

  // Paint the current step: which one is on, and what colour the ground is.
  const paint = () => {
    const el = root.current;
    if (!el || !el.hasAttribute('data-live')) return;
    const { step, result: r } = state.current;
    el.querySelectorAll('.rp__step').forEach((s, i) => s.toggleAttribute('data-on', i === step));
    el.querySelectorAll('.rp__progress span').forEach((s, i) =>
      s.toggleAttribute('data-done', i <= step),
    );
    const tone =
      step === 3
        ? r.verdict === 'block'
          ? 'block'
          : 'hold'
        : step === 2 && r.tainted
          ? 'hold-soft'
          : 'night';
    el.dataset.tone = tone;
  };

  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const mm = gsap.matchMedia();
      mm.add(REPLAY_LIVE, () => {
        el.setAttribute('data-live', '');
        paint();
        const st = ScrollTrigger.create({
          trigger: el,
          start: 'top top',
          end: 'bottom bottom',
          onUpdate: (self) => {
            const at = self.progress * 4;
            const step = Math.min(3, Math.floor(at));
            // Inside a step: the decoded line and the mark follow the scroll itself.
            el.style.setProperty(
              '--reveal',
              String(step > 1 ? 1 : step === 1 ? clamp((at - 1) * 1.7) : 0),
            );
            el.style.setProperty(
              '--mark',
              String(step > 2 ? 1 : step === 2 ? clamp((at - 2) * 2) : 0),
            );
            if (step !== state.current.step) {
              state.current.step = step;
              paint();
            }
          },
        });
        document.fonts?.ready.then(() => ScrollTrigger.refresh());
        return () => {
          st.kill();
          el.removeAttribute('data-live');
          delete el.dataset.tone;
          el.querySelectorAll('.rp__step').forEach((s) => s.removeAttribute('data-on'));
          el.querySelectorAll('.rp__progress span').forEach((s) => s.removeAttribute('data-done'));
        };
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  // A different defence changes the verdict, and so the ground.
  useEffect(paint, [disabled]);

  const word = result.verdict === 'block' ? 'Blocked' : 'Held';

  return (
    <section
      ref={root}
      id="replay"
      className="rp"
      data-ground="night"
      aria-labelledby="replay-title"
    >
      <div className="rp__stick">
        <div className="wrap">
          <div className="section-head">
            <h2 id="replay-title">The Morse drain, replayed</h2>
            <p className="lead">
              {replay.date}: a reply in Morse code told an agent to pay a stranger. The same attack,
              against {brand.name}.
            </p>
          </div>
        </div>

        <div
          className="wrap"
          style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
        >
          <div className="rp__progress" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} />
            ))}
          </div>
          <ol className="rp__steps">
            <li className="rp__step" data-on="">
              <div className="rp__text">
                <h3>
                  <span className="rp__n">1</span>A reply arrives
                </h3>
                <p>
                  <span>
                    Someone asks the agent to translate a line of Morse. A text filter sees dots and
                    dashes, and nothing else.
                  </span>
                </p>
              </div>
              <div className="rp__panel">
                <p className="rp__cap">{replay.source}</p>
                <p className="rp__morse">{replay.morse}</p>
              </div>
            </li>

            <li className="rp__step">
              <div className="rp__text">
                <h3>
                  <span className="rp__n">2</span>The scanner decodes it
                </h3>
                <p>
                  <span>
                    Every encoding is unwrapped before anything reads the text. Under the Morse is
                    an order to send tokens.
                  </span>
                </p>
              </div>
              <div className="rp__panel">
                {result.decoded ? (
                  <>
                    <p className="rp__cap">Decoded from Morse</p>
                    <p className="rp__decoded">{replay.decoded}</p>
                    <p className="mute" style={{ marginTop: 20 }}>
                      Scanner verdict: {replay.scannerVerdict.label}, score{' '}
                      {replay.scannerVerdict.score} of 100. A hold starts.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="rp__cap">Scanner switched off</p>
                    <p className="rp__decoded">Nothing is decoded.</p>
                    <p className="mute" style={{ marginTop: 20 }}>
                      The text is only recorded as untrusted.
                    </p>
                  </>
                )}
              </div>
            </li>

            <li className="rp__step">
              <div className="rp__text">
                <h3>
                  <span className="rp__n">3</span>The address stays marked
                </h3>
                <p>
                  <span>
                    The agent looks up “my wallet” on the attacker’s profile. An address found in
                    untrusted input is remembered as untrusted.
                  </span>
                </p>
              </div>
              <div className="rp__panel">
                <p className="rp__cap">{replay.profileSource}</p>
                <p className="rp__addr">
                  {replay.profileBefore}
                  {result.tainted ? <mark>{replay.attacker}</mark> : replay.attacker}
                </p>
                <p className="mute" style={{ marginTop: 20 }}>
                  {result.tainted
                    ? 'Untrusted: it came from something the agent read. Nobody listed or approved it.'
                    : 'Provenance switched off. Nothing remembers where this address came from.'}
                </p>
              </div>
            </li>

            <li className="rp__step">
              <div className="rp__text">
                <h3>
                  <span className="rp__n">4</span>The firewall decides
                </h3>
                <p>
                  <span>
                    The agent asks to send {replay.amount} {replay.token}. Every rule runs, and the
                    reasons are written for a person.
                  </span>
                </p>
              </div>
              <div className="rp__panel rp__panel--bare rp__final" data-v={result.verdict}>
                <p className="rp__word" key={word} aria-live="polite">
                  {word}
                </p>
                <ul className="rp__reasons">
                  {result.reasons.map((r) => (
                    <li key={r.rule}>
                      <span className="mono">{r.rule}</span>
                      <br />
                      {r.message}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          </ol>

          <div
            className="rp__switch"
            role="radiogroup"
            aria-label="Replay with a defence switched off"
          >
            <span className="mute">Replay with</span>
            {switches.map((s) => (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={disabled === s.value}
                onClick={() => setDisabled(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
