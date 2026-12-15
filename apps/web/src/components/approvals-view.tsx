'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import type {
  ApiError,
  ApprovalsDTO,
  LogEntryDTO,
  PendingDTO,
  ResolveDTO,
  VerifyDTO,
} from '../lib/types.ts';
import { ApprovalCard, ReasonList } from './decision-view.tsx';
import { SafeText } from './safe-text.ts';
import { ErrorBox, Hash, Notice, Section, buttonClass } from './ui.tsx';

const time = (ts: number) => new Date(ts).toLocaleTimeString();

function prettyBody(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

const KIND_LABEL: Record<LogEntryDTO['kind'], string> = {
  decision: 'Decision',
  approval: 'Approval',
  'untrusted-input': 'Untrusted input',
};

function summary(entry: LogEntryDTO): string {
  try {
    const body = JSON.parse(entry.body) as Record<string, unknown>;
    if (entry.kind === 'decision') return `verdict: ${String(body['verdict'])}`;
    if (entry.kind === 'approval') {
      return `decision ${String(body['decisionSeq'])} ${String(body['status'])} by ${String(body['approver'])}`;
    }
    const scan = body['scan'] as { verdict?: string } | null;
    return `from ${String(body['source'])}${scan?.verdict ? `, scanner: ${scan.verdict}` : ''}`;
  } catch {
    return '';
  }
}

function PendingItem({
  item,
  onResolved,
}: {
  item: PendingDTO;
  onResolved: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function resolve(approved: boolean) {
    setBusy(true);
    setError(null);
    const r = await api<ResolveDTO>('/api/approvals', { body: { seq: item.seq, approved } });
    setBusy(false);
    if (r.ok) {
      onResolved(
        `Decision ${item.seq} ${r.data.status}.${
          r.data.newlyKnown.length
            ? ` Now known: ${r.data.newlyKnown.join(', ')} (still subject to the new-address waiting period).`
            : ''
        }`,
      );
    } else {
      setError(r.error);
    }
  }

  return (
    <li className="space-y-4 rounded-lg border border-amber-300 p-4 dark:border-amber-800">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">Decision {item.seq}</h3>
        <span className="text-xs text-slate-600 dark:text-slate-400">
          {time(item.ts)} · intent <Hash value={item.intentHash} />
        </span>
      </div>
      {item.expired || item.policyChanged ? (
        <Notice tone="warn">
          {item.expired ? 'Older than 10 minutes: approving will be refused. ' : ''}
          {item.policyChanged
            ? 'Made under a different policy: approving will be refused. Check the transaction again.'
            : ''}
        </Notice>
      ) : null}
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[6rem_1fr]">
        <dt className="text-slate-600 dark:text-slate-400">To</dt>
        <dd>
          <code className="font-mono text-xs break-all">
            {item.intent.to ?? '(contract creation)'}
          </code>
        </dd>
        <dt className="text-slate-600 dark:text-slate-400">Value</dt>
        <dd className="font-mono text-xs">{item.intent.value}</dd>
        <dt className="text-slate-600 dark:text-slate-400">Calldata</dt>
        <dd>
          <code className="font-mono text-xs break-all">
            <SafeText text={item.intent.data} />
          </code>
        </dd>
      </dl>
      {item.card ? <ApprovalCard card={item.card} /> : null}
      <div>
        <h4 className="text-sm font-semibold">Why it is held</h4>
        <div className="mt-2">
          <ReasonList reasons={item.reasons} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClass('success')}
          disabled={busy}
          onClick={() => void resolve(true)}
        >
          Approve
        </button>
        <button
          type="button"
          className={buttonClass('danger')}
          disabled={busy}
          onClick={() => void resolve(false)}
        >
          Reject
        </button>
      </div>
      {error ? <ErrorBox error={error} /> : null}
    </li>
  );
}

export function ApprovalsView() {
  const [data, setData] = useState<ApprovalsDTO | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [message, setMessage] = useState('');
  const [verify, setVerify] = useState<VerifyDTO | null>(null);
  const [verifying, setVerifying] = useState(false);

  const load = useCallback(async () => {
    const r = await api<ApprovalsDTO>('/api/approvals');
    if (r.ok) {
      setData(r.data);
      setError(null);
    } else setError(r.error);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function runVerify() {
    setVerifying(true);
    const r = await api<VerifyDTO>('/api/log/verify', { body: {} });
    setVerifying(false);
    if (r.ok) setVerify(r.data);
    else setError(r.error);
  }

  if (error && !data) return <ErrorBox error={error} />;
  if (!data) return <p role="status">Loading…</p>;

  return (
    <div className="space-y-6">
      <Section
        title={`Waiting for approval (${data.pending.length})`}
        description="Transactions a rule sent to a human. Approving makes the recipient a known address; rejecting gives back the share of the daily cap it was holding."
      >
        <p role="status" className="mb-3 text-sm text-emerald-800 dark:text-emerald-300">
          <SafeText text={message} />
        </p>
        {error ? <ErrorBox error={error} /> : null}
        {data.pending.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Nothing is waiting. Try “Payment right after a flagged input” on the{' '}
            <Link href="/check" className="underline">
              Check a transaction
            </Link>{' '}
            page.
          </p>
        ) : (
          <ul className="space-y-4">
            {data.pending.map((item) => (
              <PendingItem
                key={item.seq}
                item={item}
                onResolved={(m) => {
                  setMessage(m);
                  setVerify(null);
                  void load();
                }}
              />
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Audit log"
        description={
          <>
            Every decision, approval and untrusted input in your workspace, newest first (agent{' '}
            <code className="font-mono text-xs">{data.agentId}</code>). Each entry’s hash covers the
            one before it, so an edited, deleted or reordered entry breaks the chain.
          </>
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={buttonClass('primary')}
            disabled={verifying}
            onClick={() => void runVerify()}
          >
            {verifying ? 'Verifying…' : 'Verify hash chain'}
          </button>
          <button type="button" className={buttonClass('secondary')} onClick={() => void load()}>
            Refresh
          </button>
          <span role="status" className="text-sm">
            {verify === null ? null : verify.ok ? (
              <span className="font-medium text-emerald-800 dark:text-emerald-300">
                ✓ Chain intact: {verify.entries} entries verified.
              </span>
            ) : (
              <span className="font-medium text-red-800 dark:text-red-300">
                ✕ Chain broken at entry {verify.brokenAtSeq}: {verify.why}.
              </span>
            )}
          </span>
        </div>
        {data.log.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">The log is empty.</p>
        ) : (
          <ol className="space-y-2">
            {data.log.map((entry) => (
              <li
                key={entry.seq}
                className="rounded-md border border-slate-200 dark:border-slate-700"
              >
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
                    <span className="font-mono text-xs text-slate-500">#{entry.seq}</span>
                    <span className="font-medium">{KIND_LABEL[entry.kind]}</span>
                    <span className="text-slate-600 dark:text-slate-400">
                      <SafeText text={summary(entry)} maxChars={200} />
                    </span>
                    <span className="ml-auto text-xs text-slate-500">{time(entry.ts)}</span>
                  </summary>
                  <div className="space-y-2 border-t border-slate-200 p-3 text-xs dark:border-slate-700">
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                      <dt className="text-slate-600 dark:text-slate-400">Entry hash</dt>
                      <dd>
                        <Hash value={entry.entryHash} chars={66} />
                      </dd>
                      <dt className="text-slate-600 dark:text-slate-400">Previous hash</dt>
                      <dd>
                        <Hash value={entry.prevHash} chars={66} />
                      </dd>
                      <dt className="text-slate-600 dark:text-slate-400">Intent hash</dt>
                      <dd>
                        <Hash value={entry.intentHash} chars={66} />
                      </dd>
                    </dl>
                    <pre className="max-h-80 overflow-auto rounded bg-slate-50 p-2 font-mono dark:bg-slate-950">
                      <SafeText text={prettyBody(entry.body)} />
                      {entry.bodyTruncated ? (
                        <span className="truncation-note"> … cut for display</span>
                      ) : null}
                    </pre>
                  </div>
                </details>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}
