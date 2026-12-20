'use client';

import { type FormEvent, useEffect, useId, useState } from 'react';
import { brand, token, tokenRule } from '@/lib/content';

/*
 * Reads the chain from the visitor's browser: what a wallet holds, and whether that is enough
 * for holder access. It is the same question the app and the feed ask, balanceOf(wallet) on the
 * token. The request goes to the chain's public RPC and nowhere else.
 */

type Result =
  | { kind: 'idle' }
  | { kind: 'reading' }
  | { kind: 'bad' }
  | { kind: 'failed' }
  | { kind: 'read'; whole: bigint; enough: boolean };

interface Channels {
  live: number | null;
  public: number | null;
}

const UNIT = 10n ** BigInt(tokenRule.decimals);
const MINIMUM = BigInt(tokenRule.minimum) * UNIT;
const number = new Intl.NumberFormat('en-US');

/** ERC-20 balanceOf(owner), as one JSON-RPC call. */
async function balanceOf(owner: string): Promise<bigint> {
  const response = await fetch(tokenRule.rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_call',
      params: [
        { to: token.address, data: `0x70a08231${owner.slice(2).toLowerCase().padStart(64, '0')}` },
        'latest',
      ],
    }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`rpc answered ${response.status}`);
  const answer = (await response.json()) as { result?: unknown };
  if (typeof answer.result !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(answer.result)) {
    throw new Error('rpc gave no balance');
  }
  return BigInt(answer.result);
}

export function Check() {
  const id = useId();
  const [address, setAddress] = useState('');
  const [result, setResult] = useState<Result>({ kind: 'idle' });
  const [channels, setChannels] = useState<Channels | null>(null);

  // The feed's own status, when it can be read. Without it the line is simply not shown.
  useEffect(() => {
    let gone = false;
    fetch(`${tokenRule.feed}/v1/health`, { signal: AbortSignal.timeout(8_000) })
      .then((response) => (response.ok ? response.json() : null))
      .then((health: { live?: unknown; public?: unknown } | null) => {
        if (gone || !health) return;
        const sequence = (value: unknown) => (typeof value === 'number' ? value : null);
        setChannels({ live: sequence(health.live), public: sequence(health.public) });
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, []);

  async function read(event: FormEvent) {
    event.preventDefault();
    const owner = address.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(owner)) {
      setResult({ kind: 'bad' });
      return;
    }
    setResult({ kind: 'reading' });
    try {
      const balance = await balanceOf(owner);
      setResult({ kind: 'read', whole: balance / UNIT, enough: balance >= MINIMUM });
    } catch {
      setResult({ kind: 'failed' });
    }
  }

  const minimum = number.format(tokenRule.minimum);

  return (
    <div className="tk-check">
      <form className="tk-check__form" onSubmit={read}>
        <label htmlFor={id}>Any wallet address on {token.chain}</label>
        <div className="tk-check__row">
          <input
            id={id}
            name="wallet"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="0x…"
            inputMode="text"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={42}
          />
          <button type="submit" disabled={result.kind === 'reading'}>
            {result.kind === 'reading' ? 'Reading…' : 'Read the chain'}
          </button>
        </div>
      </form>
      <p className="tk-check__out" role="status">
        {result.kind === 'idle' &&
          `Nothing to connect and nothing to sign. Your browser asks the chain’s public RPC, not ${brand.name}.`}
        {result.kind === 'bad' && 'That is not an address: it should be 0x and 40 more characters.'}
        {result.kind === 'failed' &&
          'The chain could not be read just now. The public RPC limits how often it may be asked: try again in a minute.'}
        {result.kind === 'read' &&
          (result.enough
            ? `This wallet holds ${number.format(result.whole)} ${token.symbol}. That is enough for holder access and the live feed.`
            : `This wallet holds ${number.format(result.whole)} ${token.symbol}. Holder access needs ${minimum}.`)}
      </p>
      {channels && (
        <p className="tk-check__feed">
          The feed right now: live channel{' '}
          {channels.live === null ? 'has no snapshot' : `at snapshot ${channels.live}`}, public
          channel{' '}
          {channels.public === null ? 'has none old enough yet' : `at snapshot ${channels.public}`}.
        </p>
      )}
    </div>
  );
}
