import Link from 'next/link';
import type { CardDTO, DecisionDTO, ReasonDTO, Verdict as V } from '../lib/types.ts';
import { SafeText } from './safe-text.ts';
import { Hash, Verdict } from './ui.tsx';

export function ReasonList({ reasons }: { reasons: ReasonDTO[] }) {
  if (reasons.length === 0) {
    return <p>No rule objected.</p>;
  }
  return (
    <ul className="reasons">
      {reasons.map((r, i) => (
        <li key={i}>
          <span className="reasons__rule">
            <Verdict v={r.outcome} />
            <span className="mono">{r.rule}</span>
            <span className="mono mute">{r.code}</span>
          </span>
          <span>
            <SafeText text={r.message} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The approval card: what the agent says next to what will happen, as on the site. */
export function ApprovalCard({ card, verdict }: { card: CardDTO; verdict: V }) {
  return (
    <div className="grid gap-5">
      <dl className="both">
        <div className="both__says">
          <dt>Agent says</dt>
          <dd>
            <SafeText text={card.agentSays} />
          </dd>
        </div>
        <div className="both__does" data-v={verdict}>
          <dt>Will happen</dt>
          <dd>
            <ul>
              {card.willHappen.map((line, i) => (
                <li key={i}>
                  <SafeText text={line} />
                </li>
              ))}
            </ul>
          </dd>
        </div>
      </dl>
      <dl className="facts">
        <dt>Calldata asks for</dt>
        <dd>
          <ul className="grid gap-1">
            {card.expected.map((line, i) => (
              <li key={i}>
                <SafeText text={line} />
              </li>
            ))}
          </ul>
        </dd>
        {card.warnings.length > 0 ? (
          <>
            <dt>
              <Verdict v="needs_approval" label="Warnings" />
            </dt>
            <dd>
              <ul className="grid gap-1">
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
    </div>
  );
}

/** A decision: the verdict owns the head of the result; the reasoning is read below it. */
export function DecisionView({ decision }: { decision: DecisionDTO }) {
  const blocks = decision.reasons.filter((r) => r.outcome === 'block').length;
  const holds = decision.reasons.length - blocks;
  return (
    <>
      <div className="vfield" data-v={decision.decision}>
        <p className="vfield__word">
          <Verdict v={decision.decision} />
        </p>
        <p className="vfield__note">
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
      <div className="panel__body">
        {decision.mode === 'shadow' ? (
          <p className="notice">
            Shadow mode: the caller is told to allow, but the rules concluded{' '}
            <Verdict v={decision.verdict} />.
          </p>
        ) : null}
        {decision.decision === 'needs_approval' ? (
          <p>
            It is waiting on the{' '}
            <Link className="ulink font-medium" href="/approvals">
              Approvals page
            </Link>
            . Approvals expire after 10 minutes.
          </p>
        ) : null}

        <div>
          <h3 className="sub">
            Reasons{' '}
            <strong>
              {blocks} block, {holds} needs approval
            </strong>
          </h3>
          <p className="hint">
            Every rule ran. One block blocks; otherwise one “needs approval” sends it to a human.
            Rules not listed had no objection.
          </p>
          <div className="mt-3">
            <ReasonList reasons={decision.reasons} />
          </div>
        </div>

        {decision.card ? (
          <div>
            <h3 className="sub">Approval card</h3>
            <p className="hint">What a person approving this would see.</p>
            <div className="mt-3">
              <ApprovalCard card={decision.card} verdict={decision.decision} />
            </div>
          </div>
        ) : null}

        <details className="text-sm">
          <summary>Details</summary>
          <dl className="facts mt-3">
            <dt>Log entry</dt>
            <dd>{decision.seq ?? 'not written'}</dd>
            <dt>Intent hash</dt>
            <dd>
              <Hash value={decision.intentHash} />
            </dd>
            <dt>Policy version</dt>
            <dd>
              <Hash value={decision.policyVersion} />
            </dd>
            <dt>Decoded action</dt>
            <dd>
              <pre className="code">
                <SafeText text={JSON.stringify(decision.action, null, 2) ?? 'null'} />
              </pre>
            </dd>
          </dl>
        </details>
      </div>
    </>
  );
}
