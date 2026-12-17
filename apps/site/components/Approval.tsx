'use client';

import { useState } from 'react';
import { CountUp } from '@/components/CountUp';
import { Verdict } from '@/components/Verdict';
import { approvalCard, approvalFlow } from '@/lib/content';

/**
 * The approval request as the owner meets it: the agent's story, what the transaction will do,
 * the rule that held it, and the two answers. The buttons work, so a visitor can make the call.
 */
export function Approval() {
  const [answer, setAnswer] = useState<'approved' | 'rejected' | null>(null);

  return (
    <section id="approval" data-ground="night" aria-labelledby="approval-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="approval-title">An approval shows both stories</h2>
          <p className="lead">
            When a transaction is unusual but not clearly hostile, you decide. You see the agent’s
            claim next to what the transaction will do.
          </p>
        </div>

        <div className="ask">
          <div className="ask__bar">
            <Verdict v="needs_approval" />
            <span className="mute">Held for the owner</span>
          </div>
          <dl className="both">
            <div className="both__says">
              <dt>Agent says</dt>
              <dd>{approvalCard.says}</dd>
            </div>
            <div className="both__does">
              <dt>Will happen</dt>
              <dd>
                {approvalCard.happens
                  .split(/(\d[\d,]*)/)
                  .map((part, i) =>
                    i % 2 ? <CountUp key={i} value={Number(part.replace(/,/g, ''))} /> : part,
                  )}
                <small className="mono">{approvalCard.to}</small>
              </dd>
            </div>
          </dl>
          <div className="ask__foot">
            <p className="ask__why">
              <span className="mono">{approvalFlow.rule}</span>
              <span className="mute">{approvalFlow.reason}</span>
            </p>
            <div className="ask__act" aria-live="polite">
              {answer ? (
                <>
                  <p className="ask__done" data-a={answer}>
                    {approvalFlow[answer]}
                  </p>
                  <button
                    type="button"
                    className="btn btn--quiet btn--sm"
                    onClick={() => setAnswer(null)}
                  >
                    Ask again
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn--quiet btn--sm"
                    onClick={() => setAnswer('approved')}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => setAnswer('rejected')}
                  >
                    Reject
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
