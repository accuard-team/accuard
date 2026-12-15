import { VerdictBadge } from '@/components/ui/VerdictBadge';
import { approvalCard } from '@/lib/content';

export function ApprovalCardSection() {
  return (
    <section aria-labelledby="approval-title" className="border-t border-line/50 py-24">
      <div className="wrap grid items-center gap-14 lg:grid-cols-2">
        <div>
          <h2 id="approval-title" className="text-[length:var(--text-h2)] font-bold">
            When it’s unclear, you decide with the facts
          </h2>
          <p className="measure mt-5 text-dim">
            An approval request never shows only the agent’s story. It puts what the agent says next
            to what the transaction will actually do, so a lie is visible at a glance.
          </p>
        </div>

        <figure
          data-approval
          className="rounded-2xl bg-plate p-6 ring-1 ring-line/60 sm:p-8"
          aria-label="Example approval request"
        >
          <div className="flex items-center justify-between gap-4">
            <figcaption className="text-sm text-dim">Approval request</figcaption>
            <VerdictBadge verdict="needs_approval" />
          </div>
          <dl className="mt-6 grid gap-5">
            <div>
              <dt className="text-sm text-dim">Agent says</dt>
              <dd className="mt-1 font-display text-2xl font-semibold">{approvalCard.says}</dd>
            </div>
            <div className="rounded-xl bg-block/10 p-4 ring-1 ring-block/40 ring-inset">
              <dt className="text-sm text-block">Will happen</dt>
              <dd className="mt-1 font-display text-2xl font-semibold text-block">
                {approvalCard.happens}
              </dd>
            </div>
          </dl>
          <div className="mt-6 flex gap-3" aria-hidden="true">
            <span className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full text-[0.95rem] ring-1 ring-line ring-inset">
              Reject
            </span>
            <span className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full text-[0.95rem] text-dim ring-1 ring-line/50 ring-inset">
              Approve
            </span>
          </div>
        </figure>
      </div>
    </section>
  );
}
