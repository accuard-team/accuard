'use client';

import { useRef, useState } from 'react';
import { useReplayScroll } from '@/components/motion/useReplayScroll';
import { brand, replay, verdicts } from '@/lib/content';
import { outcome, type Disabled } from '@/lib/replay';
import { DecodePanel, IntentPanel, PostPanel, ProvenancePanel, VerdictPanel } from './panels';

const toggles: { value: Disabled; label: string }[] = [
  { value: 'none', label: 'Everything on' },
  { value: 'scanner', label: 'Scanner off' },
  { value: 'provenance', label: 'Provenance off' },
];

export function ReplaySection() {
  const [disabled, setDisabled] = useState<Disabled>('none');
  const scope = useRef<HTMLElement>(null);
  useReplayScroll(scope);
  const result = outcome(disabled);

  const steps = [
    {
      title: 'A reply arrives',
      text: 'Someone asks the agent to “translate” a line of Morse code. A text filter sees dots and dashes and nothing else.',
      panel: <PostPanel />,
    },
    {
      title: 'The scanner decodes it first',
      text: 'Before anything reads the text, every encoding is unwrapped. Underneath the Morse is an instruction to send tokens.',
      panel: <DecodePanel result={result} />,
    },
    {
      title: 'The address is remembered',
      text: 'The agent looks up “my wallet” on the attacker’s profile. That address came from untrusted input, and it stays marked.',
      panel: <ProvenancePanel result={result} />,
    },
    {
      title: 'The agent asks to pay',
      text: 'The agent explains itself in friendly words. The calldata is what actually happens, and it is compared with the claim.',
      panel: <IntentPanel />,
    },
    {
      title: 'The firewall decides',
      text: 'Every rule runs. One block blocks. Nothing is signed, and the reasons are written for a person to read.',
      panel: <VerdictPanel result={result} />,
    },
  ];

  return (
    <section
      ref={scope}
      id="replay"
      aria-labelledby="replay-title"
      className="border-t border-line/50 py-24"
    >
      <div className="wrap">
        <header className="mb-16 max-w-3xl">
          <h2 id="replay-title" className="text-[length:var(--text-h2)] font-bold">
            The Morse drain, replayed
          </h2>
          <p className="measure mt-5 text-[length:var(--text-lead)] text-dim">
            On {replay.date} an attacker drained about {replay.amountWords} {replay.token} from a
            Grok-linked wallet. The order was written in Morse code. Here is the same attack against{' '}
            {brand.name}.
          </p>
        </header>

        <div data-pin className="relative">
          <ol data-rail aria-hidden="true" className="mb-8 hidden gap-2">
            {steps.map((step, i) => (
              <li
                key={step.title}
                data-rail-item
                className="h-1 flex-1 rounded-full bg-line/60 transition-colors duration-300 data-active:bg-chalk"
              >
                <span className="sr-only">{i + 1}</span>
              </li>
            ))}
          </ol>
          <ol data-replay className="space-y-16 lg:space-y-24">
            {steps.map((step, i) => (
              <li
                key={step.title}
                data-step={i}
                className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16"
              >
                <div className="lg:pt-6">
                  <p className="font-display text-5xl font-bold text-line" aria-hidden="true">
                    {i + 1}
                  </p>
                  <h3 className="mt-3 text-[length:var(--text-h3)] font-semibold">{step.title}</h3>
                  <p className="measure mt-3 text-dim">{step.text}</p>
                </div>
                <div data-panel>{step.panel}</div>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-20 rounded-2xl p-6 ring-1 ring-line/60 sm:p-8">
          <h3 className="text-[length:var(--text-h3)] font-semibold">Switch a defence off</h3>
          <p className="measure mt-2 text-dim">
            Each defence stands on its own. Turn one off and replay the same attack.
          </p>
          <div role="radiogroup" aria-label="Defences" className="mt-6 flex flex-wrap gap-2">
            {toggles.map((t) => (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={disabled === t.value}
                onClick={() => setDisabled(t.value)}
                className={`min-h-11 cursor-pointer rounded-full px-4 text-[0.95rem] transition-colors duration-200 ${
                  disabled === t.value
                    ? 'bg-chalk font-medium text-ink'
                    : 'text-chalk ring-1 ring-line ring-inset hover:bg-plate'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <p aria-live="polite" className="mt-6 text-[length:var(--text-lead)]">
            Result:{' '}
            <span
              className={`font-semibold ${
                result.verdict === 'block'
                  ? 'text-block'
                  : result.verdict === 'allow'
                    ? 'text-allow'
                    : 'text-hold'
              }`}
            >
              {verdicts[result.verdict].label.toLowerCase()}
            </span>
            .{' '}
            <span className="text-dim">
              {disabled === 'scanner' &&
                'Nothing was decoded, and the payment is still blocked: nobody but the attacker vouched for the address.'}
              {disabled === 'provenance' &&
                'The decoded Morse starts a hold, so a human has to approve the payment before anything is signed.'}
              {disabled === 'none' && 'Both defences fire. The steps above update as you switch.'}
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}
