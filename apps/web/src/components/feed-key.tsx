'use client';

import { useState } from 'react';
import { getAddress, toHex } from 'viem';
import { FEED_KEY_DAYS, encodeFeedKey, feedKeyMessage } from '../lib/feed-key.ts';
import type { ApiError, HolderDTO } from '../lib/types.ts';
import { walletError, walletOf } from '../lib/wallet.ts';
import { ErrorBox, Notice, buttonClass, hintClass, labelClass } from './ui.tsx';

/**
 * The live threat feed for a holder's own agents. The key is the wallet's signature over a fixed
 * message. It is made in this browser and goes nowhere from here: not to this app's server, and
 * not into the workspace. `holder` is the wallet connected above.
 */
export function FeedKey({
  feed,
  holder,
  min,
}: {
  feed: HolderDTO['feed'];
  holder: string | null;
  min: string;
}) {
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<'key' | 'command' | null>(null);

  async function make() {
    const wallet = walletOf();
    if (!wallet || !holder) return;
    setError(null);
    setCopied(null);
    setBusy(true);
    try {
      const accounts = (await wallet.request({ method: 'eth_requestAccounts' })) as string[];
      const account = accounts[0];
      if (!account) throw Object.assign(new Error('no account'), { code: 4001 });
      if (account.toLowerCase() !== holder.toLowerCase()) {
        setError({
          error:
            'The wallet is on another account than the one connected above. Switch it back, or disconnect and connect this one.',
        });
        return;
      }
      const address = getAddress(account);
      const issuedAt = Math.floor(Date.now() / 1000);
      const signature = (await wallet.request({
        method: 'personal_sign',
        params: [toHex(feedKeyMessage(address, issuedAt)), account],
      })) as string;
      if (!/^0x[0-9a-fA-F]{130}$/.test(signature)) {
        setError({
          error:
            'This wallet signs in a form the feed cannot check. A key needs an ordinary account, not a contract wallet.',
        });
        return;
      }
      setKey(encodeFeedKey({ address, issuedAt, signature }));
    } catch (e) {
      setError(walletError(e));
    } finally {
      setBusy(false);
    }
  }

  async function copy(what: 'key' | 'command', text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      setCopied(null);
    }
  }

  const command = feed
    ? [
        'ACCUARD_TN_FEED_KEY=<your key> accuard-tn feed pull \\',
        `  --url ${feed.url}/live/v1/snapshot \\`,
        `  --url ${feed.url}/v1/snapshot \\`,
        `  --publisher ${feed.publisher} \\`,
        '  --out snapshot.json --state feed-state.json --watch',
      ].join('\n')
    : '';

  return (
    <section className="panel lg:col-span-2" aria-labelledby="holder-feed-title">
      <h2 id="holder-feed-title" className="panel__title">
        Live threat feed
      </h2>
      <p className="panel__desc">
        The threat network’s list of flagged addresses, for the firewall in front of your own
        agents. Everyone can download it an hour late. A wallet that holds {min} gets each update as
        it is published.
      </p>
      <div className="panel__content grid gap-5">
        {!feed ? (
          <Notice>
            The hosted feed is not open yet, so there is no key to make. The network and the
            firewall rule that reads it are built; you can run your own feed today.
          </Notice>
        ) : (
          <>
            {holder ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={buttonClass(key ? 'secondary' : 'primary')}
                  disabled={busy}
                  onClick={() => void make()}
                >
                  {busy
                    ? 'Sign the message in your wallet…'
                    : key
                      ? 'Make a new key'
                      : 'Make a feed key'}
                </button>
              </div>
            ) : (
              <Notice>Connect a wallet that holds {min} above to make a key.</Notice>
            )}
            {error ? <ErrorBox error={error} /> : null}
            {key ? (
              <div className="grid gap-2">
                <p className={labelClass} id="holder-feed-key-label">
                  Your key
                </p>
                <textarea
                  readOnly
                  rows={4}
                  className="input input--mono"
                  aria-labelledby="holder-feed-key-label"
                  value={key}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    className={buttonClass('secondary')}
                    onClick={() => void copy('key', key)}
                  >
                    Copy key
                  </button>
                  <span role="status" className={hintClass}>
                    {copied === 'key' ? 'Copied.' : ''}
                  </span>
                </div>
                <Notice tone="warn">
                  Copy it now: this page does not keep it, and it is gone when you leave. Treat it
                  like a password for the feed. It cannot move funds or sign anything.
                </Notice>
              </div>
            ) : null}
            <div className="grid gap-2">
              <p className={labelClass}>Give it to your firewall</p>
              <pre className="mono overflow-x-auto text-sm">
                <code>{command}</code>
              </pre>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className={buttonClass('secondary')}
                  onClick={() => void copy('command', command)}
                >
                  Copy command
                </button>
                <span role="status" className={hintClass}>
                  {copied === 'command' ? 'Copied.' : ''}
                </span>
              </div>
            </div>
            <p className={hintClass}>
              Signing is free: it sends no transaction and approves nothing. A key works for{' '}
              {FEED_KEY_DAYS} days, and only while the wallet holds {min}; the feed reads the
              balance itself. Below that, your firewall falls back to the public copy, an hour
              behind. Every copy is signed by the publisher and checked by your firewall, whichever
              channel it came from.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
