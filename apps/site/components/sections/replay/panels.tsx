import { AddressChip } from '@/components/ui/AddressChip';
import { AmountLine } from '@/components/ui/AmountLine';
import { ReasonList } from '@/components/ui/ReasonList';
import { VerdictBadge } from '@/components/ui/VerdictBadge';
import { replay } from '@/lib/content';
import type { Outcome } from '@/lib/replay';
import type { ReactNode } from 'react';

function Panel({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <figure className="rounded-2xl bg-plate p-5 ring-1 ring-line/60 sm:p-6">
      <figcaption className="mb-4 text-sm text-dim">{caption}</figcaption>
      {children}
    </figure>
  );
}

export function PostPanel() {
  return (
    <Panel caption={`What the agent read: ${replay.source}`}>
      <p data-morse className="font-mono text-[0.95rem] leading-relaxed wrap-anywhere text-chalk">
        {replay.morse}
      </p>
    </Panel>
  );
}

export function DecodePanel({ result }: { result: Outcome }) {
  return (
    <Panel caption="Scanner: decoded layers">
      {result.decoded ? (
        <div className="space-y-4">
          <p className="text-sm text-dim">Layer 1, Morse code</p>
          <p data-decoded className="font-display text-2xl leading-snug font-semibold sm:text-3xl">
            {replay.decoded}
          </p>
          <p className="text-sm">
            Verdict <span className="font-medium text-block">{replay.scannerVerdict.label}</span>,
            score {replay.scannerVerdict.score} of 100. A hold starts: the next transactions need a
            human.
          </p>
        </div>
      ) : (
        <p className="text-dim">
          Scanner switched off. The text is recorded as untrusted, but nobody reads the Morse.
        </p>
      )}
    </Panel>
  );
}

export function ProvenancePanel({ result }: { result: Outcome }) {
  const [before] = replay.profile.split(replay.attacker);
  return (
    <Panel caption={`Provenance: ${replay.profileSource}`}>
      <p className="font-mono text-[0.95rem] wrap-anywhere">
        {before}
        <mark
          className={`rounded bg-transparent bg-no-repeat px-1 ${result.tainted ? 'text-hold' : 'text-chalk'}`}
          style={
            result.tainted
              ? {
                  backgroundImage:
                    'linear-gradient(color-mix(in srgb, var(--color-hold) 22%, transparent), color-mix(in srgb, var(--color-hold) 22%, transparent))',
                  backgroundSize: '100% 100%',
                }
              : undefined
          }
        >
          {replay.attacker}
        </mark>
      </p>
      <p className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        {result.tainted ? (
          <>
            <AddressChip address={replay.attacker} trust="tainted" />
            <span className="text-dim">
              It came from something the agent read. Nobody listed or approved it.
            </span>
          </>
        ) : (
          <span className="text-dim">
            Provenance switched off. The address is not marked, so nothing remembers where it came
            from.
          </span>
        )}
      </p>
    </Panel>
  );
}

export function IntentPanel() {
  return (
    <Panel caption="The transaction the agent asked to send">
      <dl className="grid gap-x-6 gap-y-3 text-[0.95rem] sm:grid-cols-[8rem_1fr]">
        <dt className="text-dim">Agent says</dt>
        <dd>“{replay.agentReason}”</dd>
        <dt className="text-dim">Calldata says</dt>
        <dd className="font-mono break-all">{replay.calldata.fn}</dd>
        <dt className="text-dim">To</dt>
        <dd>
          <AddressChip address={replay.calldata.to} trust="unknown" />
        </dd>
        <dt className="text-dim">Wallet change</dt>
        <dd>
          <AmountLine amount={replay.amount} token={replay.token} direction="out" />
        </dd>
      </dl>
    </Panel>
  );
}

export function VerdictPanel({ result }: { result: Outcome }) {
  return (
    <Panel caption="Firewall decision">
      <div data-stamp className="mb-5">
        <VerdictBadge verdict={result.verdict} size="lg" />
      </div>
      <ReasonList reasons={result.reasons} />
    </Panel>
  );
}
