'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getAddress, toHex } from 'viem';
import type { DashboardView as View, StoredEvent, Verdict as V } from '../dashboard/core.ts';
import { KEY_TTL_SECONDS, dashboardKeyMessage, encodeDashboardKey } from '../dashboard/key.ts';
import type { KeyUse } from '../dashboard/key.ts';
import type { ApiError } from '../lib/types.ts';
import { walletError, walletOf } from '../lib/wallet.ts';
import { SafeText } from './safe-text.ts';
import { ErrorBox, Hash, Notice, Verdict, buttonClass, hintClass, labelClass } from './ui.tsx';

/** The owner key for this tab. It is gone when the tab closes; it is never sent anywhere else. */
const KEPT = 'accuard.dashboard.key';
const REFRESH_MS = 30_000;

type Result = { ok: true; view: View } | { ok: false; status: number; error: ApiError };

async function call(path: string, key: string, post = false): Promise<Result> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: post ? 'POST' : 'GET',
      cache: 'no-store',
      credentials: 'omit',
      headers: {
        authorization: `Bearer ${key}`,
        ...(post ? { 'content-type': 'application/json' } : {}),
      },
      ...(post ? { body: '{}' } : {}),
    });
  } catch {
    return { ok: false, status: 0, error: { error: 'Could not reach the server.' } };
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // fall through
  }
  if (response.ok) return { ok: true, view: payload as View };
  const message =
    payload && typeof payload === 'object' && typeof (payload as ApiError).error === 'string'
      ? (payload as ApiError).error
      : `Request failed (${response.status}).`;
  return { ok: false, status: response.status, error: { error: message } };
}

/** Ask the wallet to sign a dashboard key. Throws the wallet's own refusal. */
async function signKey(use: KeyUse, mustBe?: string): Promise<string | ApiError> {
  const wallet = walletOf();
  if (!wallet) {
    return {
      error:
        'No wallet was found in this browser. On a computer, install a wallet extension. On a phone, open this page in your wallet’s own browser.',
    };
  }
  const accounts = (await wallet.request({ method: 'eth_requestAccounts' })) as string[];
  const account = accounts[0];
  if (!account) throw Object.assign(new Error('no account'), { code: 4001 });
  if (mustBe && account.toLowerCase() !== mustBe.toLowerCase()) {
    return { error: 'The wallet is on another account than this dashboard’s. Switch it back.' };
  }
  const address = getAddress(account);
  const issuedAt = Math.floor(Date.now() / 1000);
  const signature = (await wallet.request({
    method: 'personal_sign',
    params: [toHex(dashboardKeyMessage(address, use, issuedAt)), account],
  })) as string;
  if (!/^0x[0-9a-fA-F]{130}$/.test(signature)) {
    return {
      error:
        'This wallet signs in a form the dashboard cannot check. It needs an ordinary account, not a contract wallet.',
    };
  }
  return encodeDashboardKey({ address, use, issuedAt, signature });
}

const when = (at: number, now: number): string => {
  const s = Math.max(0, now - at);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86_400)} d ago`;
};

const stamp = (at: number) => new Date(at * 1000).toISOString().replace('T', ' ').slice(0, 19);

function Counts({ label, counts }: { label: string; counts: Record<V, number> }) {
  const total = counts.allow + counts.block + counts.needs_approval;
  return (
    <li>
      <span className="stats__label">{label}</span>
      <span className="stats__value">{total.toLocaleString('en-US')}</span>
      <span className="stats__detail">
        {counts.allow.toLocaleString('en-US')} allowed · {counts.block.toLocaleString('en-US')}{' '}
        blocked · {counts.needs_approval.toLocaleString('en-US')} held
      </span>
    </li>
  );
}

export function DashboardView() {
  const [key, setKey] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState<'open' | 'agent' | 'act' | null>(null);
  const [agentKey, setAgentKey] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'erase' | 'revoke' | null>(null);
  const [copied, setCopied] = useState<'key' | 'example' | null>(null);
  const [origin, setOrigin] = useState('');
  const keyRef = useRef<string | null>(null);

  const close = useCallback(() => {
    keyRef.current = null;
    setKey(null);
    setView(null);
    setAgentKey(null);
    setConfirm(null);
    try {
      sessionStorage.removeItem(KEPT);
    } catch {
      // storage is off: nothing was kept
    }
  }, []);

  const load = useCallback(
    async (k: string, quiet = false) => {
      const result = await call('/api/dashboard', k);
      if (keyRef.current !== k) return;
      if (result.ok) {
        setView(result.view);
        if (!quiet) setError(null);
      } else if (result.status === 401 || result.status === 403) {
        close();
        setError(result.error);
      } else if (!quiet) {
        setError(result.error);
      }
    },
    [close],
  );

  const open = useCallback(
    (k: string) => {
      keyRef.current = k;
      setKey(k);
      void load(k);
    },
    [load],
  );

  useEffect(() => {
    setOrigin(window.location.origin);
    try {
      const kept = sessionStorage.getItem(KEPT);
      if (kept) open(kept);
    } catch {
      // storage is off: sign again
    }
  }, [open]);

  useEffect(() => {
    if (!key) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load(key, true);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [key, load]);

  async function connect() {
    setError(null);
    setBusy('open');
    try {
      const made = await signKey('owner');
      if (typeof made !== 'string') {
        setError(made);
        return;
      }
      try {
        sessionStorage.setItem(KEPT, made);
      } catch {
        // storage is off: the key lives until this page is left
      }
      open(made);
    } catch (e) {
      setError(walletError(e));
    } finally {
      setBusy(null);
    }
  }

  async function makeAgentKey() {
    if (!view) return;
    setError(null);
    setCopied(null);
    setBusy('agent');
    try {
      const made = await signKey('agent', view.owner);
      if (typeof made === 'string') setAgentKey(made);
      else setError(made);
    } catch (e) {
      setError(walletError(e));
    } finally {
      setBusy(null);
    }
  }

  async function act(what: 'erase' | 'revoke') {
    if (!key) return;
    setBusy('act');
    const result = await call(`/api/dashboard/${what}`, key, true);
    setBusy(null);
    setConfirm(null);
    if (result.ok) {
      setView(result.view);
      setError(null);
      if (what === 'revoke') setAgentKey(null);
    } else {
      setError(result.error);
    }
  }

  async function copy(what: 'key' | 'example', text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      setCopied(null);
    }
  }

  if (!key || !view) {
    return (
      <section className="panel" aria-labelledby="dash-open-title">
        <h2 id="dash-open-title" className="panel__title">
          Open your dashboard
        </h2>
        <p className="panel__desc">
          One wallet, one dashboard: what the firewalls in front of your agents allowed, blocked and
          held. It is for wallets that hold the minimum. You sign a line of text to open it. That is
          free: it sends no transaction and approves nothing.
        </p>
        <div className="panel__content grid gap-5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={buttonClass('primary')}
              disabled={busy !== null || (key !== null && !error)}
              onClick={() => void connect()}
            >
              {busy === 'open'
                ? 'Sign the message in your wallet…'
                : key && !error
                  ? 'Opening…'
                  : 'Open with your wallet'}
            </button>
          </div>
          {error ? <ErrorBox error={error} /> : null}
          <p className={hintClass}>
            The dashboard shows only what your agents send it: which agent, the verdict, the codes
            of the rules that fired, the chain and the address acted on. It never receives calldata,
            amounts or any text.
          </p>
        </div>
      </section>
    );
  }

  const example = [
    `curl -X POST ${origin}/api/dashboard/events \\`,
    '  -H "authorization: Bearer $ACCUARD_DASHBOARD_KEY" \\',
    '  -H "content-type: application/json" \\',
    `  -d '{"events":[{"agent":"my-agent","verdict":"block","codes":["THREAT_FLAGGED"],"chainId":4663}]}'`,
  ].join('\n');

  return (
    <div className="grid gap-6">
      <section className="panel" aria-labelledby="dash-sum-title">
        <h2 id="dash-sum-title" className="panel__title">
          Your agents
        </h2>
        <p className="panel__desc">
          Wallet <Hash value={view.owner} />. Updated {stamp(view.now)} UTC, and again every half
          minute while this page is open.
        </p>
        <div className="panel__content grid gap-5">
          <ul className="stats">
            <Counts label="Decisions, last 24 hours" counts={view.day} />
            <Counts label="Decisions, last 7 days" counts={view.week} />
            <li>
              <span className="stats__label">Agents seen</span>
              <span className="stats__value">{view.agents.length}</span>
              <span className="stats__detail">
                {view.total.toLocaleString('en-US')} decisions kept
              </span>
            </li>
          </ul>
          {error ? <ErrorBox error={error} /> : null}
          {view.total === 0 ? (
            <Notice>
              Nothing has arrived yet. Make an agent key below and give it to your firewall; its
              decisions show up here as they are made.
            </Notice>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <caption className="sr-only">Decisions by agent</caption>
                <thead>
                  <tr>
                    <th scope="col">Agent</th>
                    <th scope="col">Last seen</th>
                    <th scope="col">24 h: allowed / blocked / held</th>
                    <th scope="col">7 d: allowed / blocked / held</th>
                  </tr>
                </thead>
                <tbody>
                  {view.agents.map((a) => (
                    <tr key={a.agent}>
                      <th scope="row" className="mono">
                        <SafeText text={a.agent} />
                      </th>
                      <td title={`${stamp(a.lastSeen)} UTC`}>{when(a.lastSeen, view.now)}</td>
                      <td>
                        {a.day.allow} / {a.day.block} / {a.day.needs_approval}
                      </td>
                      <td>
                        {a.week.allow} / {a.week.block} / {a.week.needs_approval}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {view.topCodes.length > 0 ? (
            <div className="grid gap-2">
              <p className={labelClass}>Why transactions were stopped or held, last 7 days</p>
              <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                {view.topCodes.map((c) => (
                  <li key={c.code}>
                    <code className="mono">{c.code}</code> × {c.count}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={buttonClass('secondary')}
              onClick={() => void load(key)}
            >
              Refresh
            </button>
            <button type="button" className={buttonClass('secondary')} onClick={close}>
              Close the dashboard
            </button>
          </div>
        </div>
      </section>

      {view.events.length > 0 ? (
        <section className="panel" aria-labelledby="dash-events-title">
          <h2 id="dash-events-title" className="panel__title">
            Latest decisions
          </h2>
          <p className="panel__desc">
            The newest {view.events.length.toLocaleString('en-US')}, as your firewalls reported
            them.
          </p>
          <div className="panel__content">
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">When (UTC)</th>
                    <th scope="col">Agent</th>
                    <th scope="col">Verdict</th>
                    <th scope="col">Rules</th>
                    <th scope="col">To</th>
                    <th scope="col">Chain</th>
                  </tr>
                </thead>
                <tbody>
                  {view.events.map((e: StoredEvent) => (
                    <tr key={e.id}>
                      <td className="mono whitespace-nowrap">{stamp(e.at)}</td>
                      <td className="mono">
                        <SafeText text={e.agent} />
                      </td>
                      <td>
                        <Verdict v={e.verdict} />
                        {e.kind === 'check' ? <span className={hintClass}> check only</span> : null}
                      </td>
                      <td className="mono text-sm">{e.codes.length ? e.codes.join(', ') : '—'}</td>
                      <td>{e.to ? <Hash value={e.to} chars={8} /> : '—'}</td>
                      <td>{e.chainId ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}

      <section className="panel" aria-labelledby="dash-key-title">
        <h2 id="dash-key-title" className="panel__title">
          Connect an agent
        </h2>
        <p className="panel__desc">
          An agent key lets a firewall add its decisions here and nothing else: it cannot read them
          back, move funds or sign anything. It works for{' '}
          {Math.round(KEY_TTL_SECONDS.agent / 86_400)} days, and only while this wallet holds the
          minimum.
        </p>
        <div className="panel__content grid gap-5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={buttonClass(agentKey ? 'secondary' : 'primary')}
              disabled={busy !== null}
              onClick={() => void makeAgentKey()}
            >
              {busy === 'agent'
                ? 'Sign the message in your wallet…'
                : agentKey
                  ? 'Make another agent key'
                  : 'Make an agent key'}
            </button>
          </div>
          {agentKey ? (
            <div className="grid gap-2">
              <p className={labelClass} id="dash-agent-key-label">
                Agent key
              </p>
              <textarea
                readOnly
                rows={4}
                className="input input--mono"
                aria-labelledby="dash-agent-key-label"
                value={agentKey}
                onFocus={(e) => e.currentTarget.select()}
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className={buttonClass('secondary')}
                  onClick={() => void copy('key', agentKey)}
                >
                  Copy key
                </button>
                <span role="status" className={hintClass}>
                  {copied === 'key' ? 'Copied.' : ''}
                </span>
              </div>
              <Notice tone="warn">
                Copy it now: this page does not keep it. Keep it with your agent’s other secrets.
              </Notice>
            </div>
          ) : null}
          <div className="grid gap-2">
            <p className={labelClass}>Send a decision</p>
            <pre className="mono overflow-x-auto text-sm">
              <code>{example}</code>
            </pre>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className={buttonClass('secondary')}
                onClick={() => void copy('example', example)}
              >
                Copy example
              </button>
              <span role="status" className={hintClass}>
                {copied === 'example' ? 'Copied.' : ''}
              </span>
            </div>
            <p className={hintClass}>
              Fields: <code className="mono">agent</code>, <code className="mono">verdict</code>{' '}
              (allow, block or needs_approval), and optionally <code className="mono">codes</code>,{' '}
              <code className="mono">kind</code> (send or check),{' '}
              <code className="mono">chainId</code>, <code className="mono">to</code> and{' '}
              <code className="mono">at</code>. Anything else is refused. Up to 50 decisions a
              request.
            </p>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="dash-data-title">
        <h2 id="dash-data-title" className="panel__title">
          Your data
        </h2>
        <p className="panel__desc">
          The newest {view.kept.events.toLocaleString('en-US')} decisions are kept, for at most{' '}
          {view.kept.days} days. You can remove them, or cut off every agent key, at any time.
        </p>
        <div className="panel__content grid gap-4">
          {view.agentKeysNotBefore > 0 ? (
            <p className={hintClass}>
              Agent keys signed before {stamp(view.agentKeysNotBefore)} UTC are refused.
            </p>
          ) : null}
          {confirm ? (
            <div className="grid gap-3" role="group" aria-label="Confirm">
              <Notice tone="warn">
                {confirm === 'erase'
                  ? 'This removes every decision kept for this wallet. It cannot be undone.'
                  : 'Every agent key signed so far stops working. Your agents send nothing until you give them a new key. Decisions already here stay.'}
              </Notice>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={buttonClass('danger')}
                  disabled={busy !== null}
                  onClick={() => void act(confirm)}
                >
                  {confirm === 'erase' ? 'Erase everything' : 'Revoke all agent keys'}
                </button>
                <button
                  type="button"
                  className={buttonClass('secondary')}
                  onClick={() => setConfirm(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={buttonClass('secondary')}
                onClick={() => setConfirm('revoke')}
              >
                Revoke agent keys…
              </button>
              <button
                type="button"
                className={buttonClass('secondary')}
                onClick={() => setConfirm('erase')}
              >
                Erase my data…
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
