'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { toHex } from 'viem';
import { api } from '../lib/api.ts';
import type { ApiError, ChallengeDTO, ListingDTO, RegistryDTO } from '../lib/types.ts';
import { walletError, walletOf } from '../lib/wallet.ts';
import { SafeText } from './safe-text.ts';
import {
  ErrorBox,
  Hash,
  Notice,
  Verdict,
  buttonClass,
  hintClass,
  inputClass,
  labelClass,
  monoInputClass,
} from './ui.tsx';

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const day = (ts: number) => new Date(ts).toISOString().slice(0, 10);

function Status({ listing }: { listing: ListingDTO }) {
  if (listing.status === 'listed') return <Verdict v="allow" label="Owner holds the token" />;
  if (listing.status === 'lapsed') {
    return <Verdict v="needs_approval" label="Lapsed: owner holds too little" />;
  }
  return <span className="mute">Reading the balance…</span>;
}

/** The public list, a lookup by address, and for a holder the form to list an agent. */
export function RegistryView() {
  const ids = { find: useId(), agent: useId(), name: useId() };
  const [data, setData] = useState<RegistryDTO | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ agent: string; listing: ListingDTO | null } | null>(null);
  const [findError, setFindError] = useState<ApiError | null>(null);

  const [agent, setAgent] = useState('');
  const [name, setName] = useState('');
  const [step, setStep] = useState<'idle' | 'sign' | 'save'>('idle');
  const [formError, setFormError] = useState<ApiError | null>(null);

  useEffect(() => {
    void api<RegistryDTO>('/api/registry').then((r) => {
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
  }, []);

  async function find() {
    setFindError(null);
    setFound(null);
    const address = query.trim();
    if (!ADDRESS.test(address)) {
      setFindError({ error: 'An address is 0x followed by 40 hex characters.' });
      return;
    }
    const result = await api<RegistryDTO>(`/api/registry?agent=${address}`);
    if (result.ok) setFound({ agent: address, listing: result.data.listings[0] ?? null });
    else setFindError(result.error);
  }

  async function add() {
    setFormError(null);
    const wallet = walletOf();
    if (!wallet || !data?.owner) return;
    try {
      const challenge = await api<ChallengeDTO>('/api/registry/challenge', {
        body: { agent: agent.trim(), name: name.trim() },
      });
      if (!challenge.ok) {
        setFormError(challenge.error);
        return;
      }
      setStep('sign');
      const signature = (await wallet.request({
        method: 'personal_sign',
        params: [toHex(challenge.data.message), data.owner],
      })) as string;
      setStep('save');
      const result = await api<RegistryDTO>('/api/registry', { body: { signature } });
      if (result.ok) {
        setData(result.data);
        setAgent('');
        setName('');
      } else setFormError(result.error);
    } catch (e) {
      setFormError(walletError(e));
    } finally {
      setStep('idle');
    }
  }

  async function remove(address: string) {
    setFormError(null);
    const result = await api<RegistryDTO>('/api/registry/remove', { body: { agent: address } });
    if (result.ok) setData(result.data);
    else setFormError(result.error);
  }

  if (!data) return error ? <ErrorBox error={error} /> : <p className="mute">Loading…</p>;

  const { token, owner, listings } = data;
  const mine = owner ? listings.filter((l) => l.owner === owner) : [];
  const busy = step !== 'idle';

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="panel" aria-labelledby="registry-find-title">
        <h2 id="registry-find-title" className="panel__title">
          Look up an agent
        </h2>
        <p className="panel__desc">
          Paste an agent’s address to see whether its owner listed it, and the message the owner
          signed.
        </p>
        <div className="panel__content grid gap-4">
          <div>
            <label htmlFor={ids.find} className={labelClass}>
              Agent address
            </label>
            <input
              id={ids.find}
              className={monoInputClass}
              spellCheck={false}
              autoComplete="off"
              placeholder="0x…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div>
            <button type="button" className={buttonClass('primary')} onClick={() => void find()}>
              Look up
            </button>
          </div>
          {findError ? <ErrorBox error={findError} /> : null}
          {found ? (
            found.listing ? (
              <div role="status" className="grid gap-3 text-sm">
                <p>
                  <Status listing={found.listing} />
                </p>
                <dl className="grid gap-3">
                  <div>
                    <dt className="mute">Name, in the owner’s words</dt>
                    <dd>
                      <SafeText text={found.listing.name} />
                    </dd>
                  </div>
                  <div>
                    <dt className="mute">Owner wallet</dt>
                    <dd>
                      <code className="mono break-all">{found.listing.owner}</code>
                    </dd>
                  </div>
                  <div>
                    <dt className="mute">Listed</dt>
                    <dd>{day(found.listing.listedAt)}</dd>
                  </div>
                </dl>
                {found.listing.proof ? (
                  <details>
                    <summary>What the owner signed</summary>
                    <pre className="mono break-all whitespace-pre-wrap">
                      <SafeText text={found.listing.proof.message} />
                    </pre>
                    <p className={hintClass}>
                      Signature:{' '}
                      <code className="mono break-all">{found.listing.proof.signature}</code>
                    </p>
                  </details>
                ) : null}
              </div>
            ) : (
              <Notice tone="warn">
                <span role="status">This address is not in the registry.</span>
              </Notice>
            )
          ) : null}
          <p className={hintClass}>
            A listing is the owner’s own statement. Accuard does not check the agent’s code, its
            policy or where its keys are kept, and a listing is not advice to trust an agent.
          </p>
        </div>
      </section>

      <section className="panel" aria-labelledby="registry-add-title">
        <h2 id="registry-add-title" className="panel__title">
          List your agent
        </h2>
        <p className="panel__desc">
          For wallets that hold {token.min} or more on {token.chainName}. You sign a line of text
          naming the agent. That is free: it sends no transaction, approves nothing and locks no
          tokens. One wallet can list {data.maxPerOwner} agents.
        </p>
        <div className="panel__content grid gap-4">
          {owner ? (
            <>
              <p className="text-sm">
                Listing as <Hash value={owner} />
              </p>
              <div>
                <label htmlFor={ids.agent} className={labelClass}>
                  Agent address
                </label>
                <input
                  id={ids.agent}
                  className={monoInputClass}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="0x…"
                  value={agent}
                  onChange={(e) => setAgent(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor={ids.name} className={labelClass}>
                  Name
                </label>
                <input
                  id={ids.name}
                  className={inputClass}
                  maxLength={60}
                  autoComplete="off"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <p className={hintClass}>
                  Up to 60 letters, digits, spaces and plain punctuation. Everyone will see it.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  className={buttonClass('primary')}
                  disabled={busy || !ADDRESS.test(agent.trim()) || name.trim() === ''}
                  onClick={() => void add()}
                >
                  {step === 'sign'
                    ? 'Sign the message in your wallet…'
                    : step === 'save'
                      ? 'Checking the signature…'
                      : 'Sign and list'}
                </button>
              </div>
              {mine.length > 0 ? (
                <ul className="grid gap-2 text-sm">
                  {mine.map((l) => (
                    <li key={l.agent} className="flex flex-wrap items-center gap-3">
                      <span>
                        <SafeText text={l.name} /> <Hash value={l.agent} />
                      </span>
                      <button
                        type="button"
                        className={buttonClass('secondary')}
                        onClick={() => void remove(l.agent)}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            <Notice>
              <Link href="/holders" className="ulink">
                Connect a wallet
              </Link>{' '}
              that holds {token.min} or more, then come back to list an agent.
            </Notice>
          )}
          {formError ? <ErrorBox error={formError} /> : null}
        </div>
      </section>

      <section className="panel lg:col-span-2" aria-labelledby="registry-list-title">
        <h2 id="registry-list-title" className="panel__title">
          Listed agents
        </h2>
        <p className="panel__desc">
          {data.total === 0
            ? 'No agent is listed yet.'
            : `${data.total} listed, newest first. A listing lapses while its owner holds less than ${token.min}.`}
        </p>
        {listings.length > 0 ? (
          <div className="panel__content">
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Agent</th>
                    <th scope="col">Owner</th>
                    <th scope="col">Listed</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {listings.map((l) => (
                    <tr key={l.agent}>
                      <th scope="row">
                        <SafeText text={l.name} />
                      </th>
                      <td>
                        <Hash value={l.agent} />
                      </td>
                      <td>
                        <Hash value={l.owner} />
                      </td>
                      <td>{day(l.listedAt)}</td>
                      <td>
                        <Status listing={l} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
