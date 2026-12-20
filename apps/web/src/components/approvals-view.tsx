'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { api } from '../lib/api.ts';
import type {
  ApiError,
  ApprovalsDTO,
  LogEntryDTO,
  PendingDTO,
  ResolveDTO,
  Verdict as V,
  LogExportDTO,
  VerifyDTO,
} from '../lib/types.ts';
import { ApprovalCard, ReasonList } from './decision-view.tsx';
import { SafeText } from './safe-text.ts';
import { ErrorBox, Hash, Notice, Verdict, buttonClass } from './ui.tsx';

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
  execution: 'Execution',
};

function summary(entry: LogEntryDTO): string {
  try {
    const body = JSON.parse(entry.body) as Record<string, unknown>;
    if (entry.kind === 'decision') return `verdict: ${String(body['verdict'])}`;
    if (entry.kind === 'approval') {
      return `decision ${String(body['decisionSeq'])} ${String(body['status'])} by ${String(body['approver'])}`;
    }
    if (entry.kind === 'execution') {
      return body['txHash']
        ? `decision ${String(body['decisionSeq'])} sent: ${String(body['txHash'])}`
        : `decision ${String(body['decisionSeq'])} not sent: ${String(body['error'])}`;
    }
    const scan = body['scan'] as { verdict?: string } | null;
    return `from ${String(body['source'])}${scan?.verdict ? `, scanner: ${scan.verdict}` : ''}`;
  } catch {
    return '';
  }
}

/** The verdict a log entry carries, if it is a decision; approvals read as allow or block. */
function entryVerdict(entry: LogEntryDTO): V | null {
  try {
    const body = JSON.parse(entry.body) as Record<string, unknown>;
    if (entry.kind === 'decision') {
      const v = body['verdict'];
      return v === 'allow' || v === 'block' || v === 'needs_approval' ? v : null;
    }
    if (entry.kind === 'approval') {
      return body['status'] === 'approved'
        ? 'allow'
        : body['status'] === 'rejected'
          ? 'block'
          : null;
    }
  } catch {
    // Shown without a mark.
  }
  return null;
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
  const titleId = `pending-${item.seq}`;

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
    <li>
      <article className="panel panel--result" data-ground="paper" aria-labelledby={titleId}>
        <div className="vfield" data-v="needs_approval">
          <h3 id={titleId} className="vfield__word">
            <Verdict v="needs_approval" />
            <span className="vfield__score">Decision {item.seq}</span>
          </h3>
          <p className="vfield__note">
            {time(item.ts)} · intent <Hash value={item.intentHash} />
          </p>
        </div>
        <div className="panel__body">
          {item.expired || item.policyChanged ? (
            <Notice tone="warn">
              {item.expired ? 'Older than 10 minutes: approving will be refused. ' : ''}
              {item.policyChanged
                ? 'Made under a different policy: approving will be refused. Check the transaction again.'
                : ''}
            </Notice>
          ) : null}
          {item.card ? <ApprovalCard card={item.card} verdict="needs_approval" /> : null}
          <dl className="facts">
            <dt>To</dt>
            <dd className="mono">{item.intent.to ?? '(contract creation)'}</dd>
            <dt>Value</dt>
            <dd className="mono">{item.intent.value}</dd>
            <dt>Calldata</dt>
            <dd className="mono">
              <SafeText text={item.intent.data} />
            </dd>
          </dl>
          <div>
            <h4 className="sub">Why it is held</h4>
            <div className="mt-3">
              <ReasonList reasons={item.reasons} />
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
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
        </div>
      </article>
    </li>
  );
}

/** The audit log as the site shows it: a list of entries, and the open one beside it. */
function AuditLog({ log }: { log: LogEntryDTO[] }) {
  const [openSeq, setOpenSeq] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const entry = log.find((e) => e.seq === openSeq) ?? log[0];

  if (!entry) return <p className="open mute">The log is empty.</p>;

  // A listbox: arrows, Home and End move the selection, and the row follows the focus.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const at = log.findIndex((x) => x.seq === entry!.seq);
    const to =
      e.key === 'ArrowDown'
        ? Math.min(log.length - 1, at + 1)
        : e.key === 'ArrowUp'
          ? Math.max(0, at - 1)
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? log.length - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    setOpenSeq(log[to]!.seq);
    list.current?.querySelectorAll<HTMLButtonElement>('.log__row')[to]?.focus();
  }

  const v = entryVerdict(entry);
  return (
    <div className="frame__body">
      <div
        ref={list}
        className="log"
        role="listbox"
        aria-label="Log entries, newest first"
        onKeyDown={onKeyDown}
      >
        {log.map((e) => {
          const ev = entryVerdict(e);
          return (
            <button
              key={e.seq}
              type="button"
              role="option"
              aria-selected={e.seq === entry.seq}
              tabIndex={e.seq === entry.seq ? 0 : -1}
              className="log__row"
              onClick={() => setOpenSeq(e.seq)}
            >
              <span className="mono mute">#{e.seq}</span>
              {ev ? (
                <Verdict v={ev} label={false} />
              ) : (
                <span className="log__glyph" aria-hidden="true">
                  ·
                </span>
              )}
              <span className="log__title">
                {KIND_LABEL[e.kind]}{' '}
                <span className="mute">
                  <SafeText text={summary(e)} maxChars={120} />
                </span>
              </span>
              <span className="mute">{time(e.ts)}</span>
            </button>
          );
        })}
      </div>

      <div className="open" key={entry.seq} aria-live="polite">
        <h3>
          {KIND_LABEL[entry.kind]} <span className="mono mute">#{entry.seq}</span>
        </h3>
        {v ? (
          <p className="text-2xl">
            <Verdict v={v} />
          </p>
        ) : null}
        <p className="mute">
          <SafeText text={summary(entry)} maxChars={200} />
        </p>
        <dl className="facts">
          <dt>Time</dt>
          <dd>{time(entry.ts)}</dd>
          <dt>Entry hash</dt>
          <dd>
            <Hash value={entry.entryHash} chars={66} />
          </dd>
          <dt>Previous hash</dt>
          <dd>
            <Hash value={entry.prevHash} chars={66} />
          </dd>
          <dt>Intent hash</dt>
          <dd>
            <Hash value={entry.intentHash} chars={66} />
          </dd>
        </dl>
        <pre className="code">
          <SafeText text={prettyBody(entry.body)} />
          {entry.bodyTruncated ? <span className="truncation-note"> … cut for display</span> : null}
        </pre>
      </div>
    </div>
  );
}

export function ApprovalsView() {
  const [data, setData] = useState<ApprovalsDTO | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [message, setMessage] = useState('');
  const [verify, setVerify] = useState<VerifyDTO | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [exportError, setExportError] = useState<ApiError | null>(null);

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

  /** A holder's copy of the whole log, as a file. Anyone else is told who it is for. */
  async function exportLog() {
    setExportError(null);
    const r = await api<LogExportDTO>('/api/log/export');
    if (!r.ok) {
      setExportError(r.error);
      return;
    }
    const file = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = `accuard-audit-log-${r.data.agentId}-${r.data.exportedAt.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function runVerify() {
    setVerifying(true);
    const r = await api<VerifyDTO>('/api/log/verify', { body: {} });
    setVerifying(false);
    if (r.ok) setVerify(r.data);
    else setError(r.error);
  }

  if (error && !data) {
    return (
      <section data-ground="night" className="band band--flush">
        <div className="wrap">
          <ErrorBox error={error} />
        </div>
      </section>
    );
  }
  if (!data) {
    return (
      <section data-ground="night" className="band band--flush">
        <p role="status" className="wrap">
          Loading…
        </p>
      </section>
    );
  }

  return (
    <>
      <section data-ground="night" className="band band--flush" aria-labelledby="pending-title">
        <div className="wrap grid gap-6">
          <div className="section-head">
            <h2 id="pending-title">Waiting for approval ({data.pending.length})</h2>
            <p className="lead">
              Transactions a rule sent to a human. Approving makes the recipient a known address;
              rejecting gives back the share of the daily cap it was holding.
            </p>
          </div>
          <p role="status" className="ok">
            <SafeText text={message} />
          </p>
          {error ? <ErrorBox error={error} /> : null}
          {data.pending.length === 0 ? (
            <p className="mute">
              Nothing is waiting. Try “Payment right after a flagged input” on the{' '}
              <Link href="/check" className="ulink">
                Check a transaction
              </Link>{' '}
              page.
            </p>
          ) : (
            <ul className="grid gap-6">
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
        </div>
      </section>

      <section data-ground="night" className="band" aria-labelledby="log-title">
        <div className="wrap grid gap-6">
          <div className="section-head">
            <h2 id="log-title">Audit log</h2>
            <p className="lead">
              Every decision, approval and untrusted input in your workspace, newest first. Each
              entry’s hash covers the one before it, so an edited, deleted or reordered entry breaks
              the chain.
            </p>
          </div>
          <div className="frame">
            <div className="frame__bar">
              <span>
                <strong>Audit log</strong> · agent <span className="mono">{data.agentId}</span> ·{' '}
                {data.log.length} entries
              </span>
              <div className="frame__tools">
                <span role="status">
                  {verify === null ? null : verify.ok ? (
                    <Verdict v="allow" label={`Chain intact: ${verify.entries} entries verified`} />
                  ) : (
                    <Verdict
                      v="block"
                      label={`Chain broken at entry ${verify.brokenAtSeq}: ${verify.why}`}
                    />
                  )}
                </span>
                <button
                  type="button"
                  className={buttonClass('primary')}
                  disabled={verifying}
                  onClick={() => void runVerify()}
                >
                  {verifying ? 'Verifying…' : 'Verify hash chain'}
                </button>
                <button
                  type="button"
                  className={buttonClass('secondary')}
                  onClick={() => void load()}
                >
                  Refresh
                </button>
                <button
                  type="button"
                  className={buttonClass('secondary')}
                  onClick={() => void exportLog()}
                >
                  Export log
                </button>
              </div>
            </div>
            {exportError ? (
              <div className="grid gap-2">
                <ErrorBox error={exportError} />
                <p className="hint">
                  <Link href="/holders" className="ulink">
                    Connect a wallet on the Holders page
                  </Link>
                  .
                </p>
              </div>
            ) : null}
            <AuditLog log={data.log} />
          </div>
        </div>
      </section>
    </>
  );
}
