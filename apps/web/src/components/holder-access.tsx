'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toHex } from 'viem';
import { api } from '../lib/api.ts';
import type { ApiError, ChallengeDTO, HolderDTO } from '../lib/types.ts';
import { BetaPacks } from './beta-packs.tsx';
import { ErrorBox, Hash, Notice, Verdict, buttonClass, hintClass } from './ui.tsx';

/** The part of a browser wallet this page uses: ask for the account, and sign plain text. */
interface Wallet {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

const walletOf = (): Wallet | null =>
  (globalThis as unknown as { ethereum?: Wallet }).ethereum ?? null;

/** A wallet's own refusal ("User rejected the request") in words for the page. */
function walletError(error: unknown): ApiError {
  const code = (error as { code?: number } | null)?.code;
  if (code === 4001) return { error: 'You declined in the wallet. Nothing was signed.' };
  if (code === -32002) return { error: 'The wallet already has a request open. Answer it there.' };
  return { error: 'The wallet did not answer. Open it and try again.' };
}

const number = (n: number) => n.toLocaleString('en-US');

/** Connect a wallet, see whether it counts as a holder, and what a holder gets. */
export function HolderAccess() {
  const [data, setData] = useState<HolderDTO | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [step, setStep] = useState<'idle' | 'account' | 'sign' | 'check'>('idle');
  const [hasWallet, setHasWallet] = useState(true);

  useEffect(() => {
    setHasWallet(walletOf() !== null);
    void api<HolderDTO>('/api/holder').then((r) => {
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
  }, []);

  async function connect() {
    const wallet = walletOf();
    if (!wallet) {
      setHasWallet(false);
      return;
    }
    setError(null);
    try {
      setStep('account');
      const accounts = (await wallet.request({ method: 'eth_requestAccounts' })) as string[];
      const address = accounts[0];
      if (!address) throw Object.assign(new Error('no account'), { code: 4001 });

      const challenge = await api<ChallengeDTO>('/api/holder/challenge', { body: { address } });
      if (!challenge.ok) {
        setError(challenge.error);
        return;
      }
      setStep('sign');
      const signature = (await wallet.request({
        method: 'personal_sign',
        params: [toHex(challenge.data.message), address],
      })) as string;

      setStep('check');
      const result = await api<HolderDTO>('/api/holder', { body: { address, signature } });
      if (result.ok) setData(result.data);
      else setError(result.error);
    } catch (e) {
      setError(walletError(e));
    } finally {
      setStep('idle');
    }
  }

  async function leave() {
    setError(null);
    const result = await api<HolderDTO>('/api/holder/leave', { body: {} });
    if (result.ok) setData(result.data);
    else setError(result.error);
  }

  if (!data) return error ? <ErrorBox error={error} /> : <p className="mute">Loading…</p>;

  const { token, holder, limits } = data;
  const busy = step !== 'idle';
  const rows: [string, string, string][] = [
    ['Requests a minute', number(limits.free.perMinute), number(limits.holder.perMinute)],
    ['Actions in a workspace', number(limits.free.actions), number(limits.holder.actions)],
    ['Audit log export, with its hash chain checked', 'No', 'Yes'],
    ['Policy templates, written for your policy', 'Listed', 'Ready to load'],
    ['Beta packs: new rules before their release', 'Listed', 'Can be turned on'],
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="panel" aria-labelledby="holder-wallet-title">
        <h2 id="holder-wallet-title" className="panel__title">
          Your wallet
        </h2>
        <p className="panel__desc">
          Holder access starts at {token.min}, read from {token.chainName}. You sign a line of text
          to show the wallet is yours. That is free: it sends no transaction and approves nothing,
          and this app never asks for either.
        </p>
        <div className="panel__content grid gap-5">
          {holder ? (
            <>
              <p role="status">
                <Verdict v="allow" label="Holder access is on" />
              </p>
              <dl className="grid gap-3 text-sm">
                <div>
                  <dt className="mute">Wallet</dt>
                  <dd>
                    <Hash value={holder.address} />
                  </dd>
                </div>
                <div>
                  <dt className="mute">Holds</dt>
                  <dd>{holder.balance}</dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={buttonClass('secondary')}
                  onClick={() => void leave()}
                >
                  Disconnect
                </button>
              </div>
              <p className={hintClass}>
                The balance is read again every ten minutes. A wallet that drops below {token.min}{' '}
                goes back to the free limits. Access lasts as long as this workspace does.
              </p>
            </>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={buttonClass('primary')}
                  disabled={busy}
                  onClick={() => void connect()}
                >
                  {step === 'account'
                    ? 'Choose the account in your wallet…'
                    : step === 'sign'
                      ? 'Sign the message in your wallet…'
                      : step === 'check'
                        ? 'Reading the balance…'
                        : 'Connect wallet'}
                </button>
              </div>
              {hasWallet ? null : (
                <Notice tone="warn">
                  No wallet was found in this browser. On a computer, install a wallet extension. On
                  a phone, open this page in your wallet’s own browser.
                </Notice>
              )}
            </>
          )}
          {error ? <ErrorBox error={error} /> : null}
          <p className={hintClass}>
            {token.symbol} on {token.chainName} (chain {token.chainId}):{' '}
            <code className="mono break-all">{token.address}</code>
          </p>
        </div>
      </section>

      <section className="panel" aria-labelledby="holder-gets-title">
        <h2 id="holder-gets-title" className="panel__title">
          What a holder gets here
        </h2>
        <p className="panel__desc">
          Holding {token.symbol} never changes a verdict. Every check, the scanner and the audit log
          work the same for everyone; a holder gets more room, two extras and the beta packs.
        </p>
        <div className="panel__content grid gap-5">
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">In this app</th>
                  <th scope="col">Everyone</th>
                  <th scope="col">Holders</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([what, free, held]) => (
                  <tr key={what}>
                    <th scope="row">{what}</th>
                    <td>{free}</td>
                    <td>{held}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={hintClass}>
            The export is on the{' '}
            <Link href="/approvals" className="ulink">
              Approvals &amp; audit log
            </Link>{' '}
            page, and the templates are in the policy editor on{' '}
            <Link href="/check" className="ulink">
              Check a transaction
            </Link>
            .
          </p>
        </div>
      </section>

      <BetaPacks holder={holder?.address ?? null} />
    </div>
  );
}
