import { CountUp } from '@/components/CountUp';
import { approvalCard } from '@/lib/content';

export function Approval() {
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
      </div>
    </section>
  );
}
