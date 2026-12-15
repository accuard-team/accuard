import Link from 'next/link';
import type { CardDTO, DecisionDTO, ReasonDTO } from '../lib/types.ts';
import { SafeText } from './safe-text.ts';
import { DecisionBadge, Hash } from './ui.tsx';

export function ReasonList({ reasons }: { reasons: ReasonDTO[] }) {
  if (reasons.length === 0) {
    return <p className="text-sm">No rule objected.</p>;
  }
  return (
    <ul className="space-y-2">
      {reasons.map((r, i) => (
        <li
          key={i}
          className={`rounded-md border-l-4 bg-slate-50 p-3 text-sm dark:bg-slate-950 ${
            r.outcome === 'block' ? 'border-red-600' : 'border-amber-500'
          }`}
        >
          <p className="flex flex-wrap items-center gap-2">
            <DecisionBadge verdict={r.outcome} />
            <code className="font-mono text-xs font-semibold">{r.rule}</code>
            <code className="font-mono text-xs text-slate-500 dark:text-slate-400">{r.code}</code>
          </p>
          <p className="mt-1.5">
            <SafeText text={r.message} />
          </p>
        </li>
      ))}
    </ul>
  );
}

/** The approval card: what the agent says next to what will happen. */
export function ApprovalCard({ card }: { card: CardDTO }) {
  return (
    <dl className="grid gap-3 rounded-md border border-slate-200 p-4 text-sm sm:grid-cols-[10rem_1fr] dark:border-slate-700">
      <dt className="font-medium text-slate-600 dark:text-slate-400">Agent says</dt>
      <dd>
        <SafeText text={card.agentSays} />
      </dd>
      <dt className="font-medium text-slate-600 dark:text-slate-400">Calldata asks for</dt>
      <dd>
        <ul className="space-y-0.5">
          {card.expected.map((line, i) => (
            <li key={i}>
              <SafeText text={line} />
            </li>
          ))}
        </ul>
      </dd>
      <dt className="font-medium text-slate-600 dark:text-slate-400">Will happen</dt>
      <dd>
        <ul className="space-y-0.5">
          {card.willHappen.map((line, i) => (
            <li key={i}>
              <SafeText text={line} />
            </li>
          ))}
        </ul>
      </dd>
      {card.warnings.length > 0 ? (
        <>
          <dt className="font-medium text-amber-800 dark:text-amber-300">Warnings</dt>
          <dd>
            <ul className="space-y-0.5">
              {card.warnings.map((line, i) => (
                <li key={i}>
                  <SafeText text={line} />
                </li>
              ))}
            </ul>
          </dd>
        </>
      ) : null}
    </dl>
  );
}

export function DecisionView({ decision }: { decision: DecisionDTO }) {
  const blocks = decision.reasons.filter((r) => r.outcome === 'block').length;
  const holds = decision.reasons.length - blocks;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <DecisionBadge verdict={decision.decision} large />
        <p className="text-sm text-slate-700 dark:text-slate-300">
          {decision.decision === 'allow' && decision.mode === 'enforce'
            ? 'Every rule passed. The wallet could sign this.'
            : decision.decision === 'needs_approval'
              ? 'A human must approve this before it can be signed.'
              : decision.decision === 'block'
                ? 'This transaction must not be signed.'
                : null}
          {decision.simulated ? ' Simulated on the private fork.' : ' Not simulated.'}
        </p>
      </div>
      {decision.mode === 'shadow' ? (
        <p className="rounded-md bg-slate-100 p-3 text-sm dark:bg-slate-800">
          Shadow mode: the caller is told to allow, but the rules concluded{' '}
          <DecisionBadge verdict={decision.verdict} />.
        </p>
      ) : null}
      {decision.decision === 'needs_approval' ? (
        <p className="text-sm">
          It is waiting on the{' '}
          <Link className="font-medium underline" href="/approvals">
            Approvals page
          </Link>
          . Approvals expire after 10 minutes.
        </p>
      ) : null}

      <div>
        <h3 className="font-semibold">
          Reasons{' '}
          <span className="text-sm font-normal text-slate-600 dark:text-slate-400">
            ({blocks} block, {holds} needs approval)
          </span>
        </h3>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Every rule ran. One block blocks; otherwise one “needs approval” sends it to a human.
          Rules not listed had no objection.
        </p>
        <div className="mt-2">
          <ReasonList reasons={decision.reasons} />
        </div>
      </div>

      {decision.card ? (
        <div>
          <h3 className="font-semibold">Approval card</h3>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            What a person approving this would see.
          </p>
          <div className="mt-2">
            <ApprovalCard card={decision.card} />
          </div>
        </div>
      ) : null}

      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Details</summary>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-slate-600 dark:text-slate-400">Log entry</dt>
          <dd>{decision.seq ?? 'not written'}</dd>
          <dt className="text-slate-600 dark:text-slate-400">Intent hash</dt>
          <dd>
            <Hash value={decision.intentHash} />
          </dd>
          <dt className="text-slate-600 dark:text-slate-400">Policy version</dt>
          <dd>
            <Hash value={decision.policyVersion} />
          </dd>
          <dt className="text-slate-600 dark:text-slate-400">Decoded action</dt>
          <dd>
            <pre className="overflow-auto rounded bg-slate-50 p-2 font-mono text-xs dark:bg-slate-950">
              <SafeText text={JSON.stringify(decision.action, null, 2) ?? 'null'} />
            </pre>
          </dd>
        </dl>
      </details>
    </div>
  );
}
