'use client';

import { useEffect, useId, useState } from 'react';
import { api } from '../lib/api.ts';
import type { ApiError, PackDTO, PacksDTO } from '../lib/types.ts';
import { ErrorBox, Notice, buttonClass, hintClass, labelClass, monoInputClass } from './ui.tsx';

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** One address a line; commas and spaces separate too. */
const split = (text: string): string[] => text.split(/[\s,]+/).filter((s) => s !== '');

/**
 * Beta packs: rules that are not in a released package yet. Everyone sees what they are; a
 * holder's workspace can turn them on. `holder` is the wallet connected above, so the panel
 * reads its state again when that changes.
 */
export function BetaPacks({ holder }: { holder: string | null }) {
  const [data, setData] = useState<PacksDTO | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    void api<PacksDTO>('/api/packs').then((r) => {
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
  }, [holder]);

  return (
    <section className="panel lg:col-span-2" aria-labelledby="holder-packs-title">
      <h2 id="holder-packs-title" className="panel__title">
        Beta packs
      </h2>
      <p className="panel__desc">
        New rules come here first, for holders, before they are in a released package. A pack adds a
        check to this workspace. It can only stop or hold a transaction, never let one through.
      </p>
      <div className="panel__content grid gap-5">
        {error ? <ErrorBox error={error} /> : null}
        {data?.packs.map((pack) => (
          <ThreatList key={pack.id} pack={pack} holder={data.holder} onSaved={setData} />
        ))}
      </div>
    </section>
  );
}

function ThreatList({
  pack,
  holder,
  onSaved,
}: {
  pack: PackDTO;
  holder: boolean;
  onSaved: (data: PacksDTO) => void;
}) {
  const ids = { list: useId(), on: useId() };
  const [text, setText] = useState(pack.addresses.join('\n'));
  const [on, setOn] = useState(pack.on);
  const [error, setError] = useState<ApiError | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // The server's copy wins when it changes: after a save, or when the wallet above changes.
  useEffect(() => {
    setText(pack.addresses.join('\n'));
    setOn(pack.on);
  }, [pack]);

  const addresses = split(text);
  const wrong = addresses.filter((a) => !ADDRESS.test(a));
  const tooMany = addresses.length > pack.max;

  async function save() {
    setError(null);
    setSaved(false);
    setBusy(true);
    const result = await api<PacksDTO>('/api/packs', { body: { id: pack.id, on, addresses } });
    setBusy(false);
    if (result.ok) {
      onSaved(result.data);
      setSaved(true);
    } else setError(result.error);
  }

  return (
    <div className="grid gap-4">
      <div>
        <h3 className="sub">{pack.title}</h3>
        <p>{pack.what}</p>
        <p className={hintClass}>{pack.stage}</p>
      </div>
      {holder ? (
        <>
          <div>
            <label htmlFor={ids.list} className={labelClass}>
              Addresses to block, one a line
            </label>
            <textarea
              id={ids.list}
              className={monoInputClass}
              rows={5}
              spellCheck={false}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setSaved(false);
              }}
            />
            <p className={hintClass}>
              {addresses.length} of {pack.max}. The list stays in this workspace and is sent nowhere
              else.
            </p>
          </div>
          <label htmlFor={ids.on} className="flex items-center gap-2">
            <input
              id={ids.on}
              type="checkbox"
              checked={on}
              onChange={(e) => {
                setOn(e.target.checked);
                setSaved(false);
              }}
            />
            Check every transaction in this workspace against the list
          </label>
          {wrong.length > 0 ? (
            <Notice tone="warn">
              Not an address: <code className="mono break-all">{wrong[0]}</code>
              {wrong.length > 1 ? ` and ${wrong.length - 1} more` : ''}. An address is 0x followed
              by 40 hex characters.
            </Notice>
          ) : null}
          {tooMany ? (
            <Notice tone="warn">The list holds at most {pack.max} addresses.</Notice>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className={buttonClass('primary')}
              disabled={busy || wrong.length > 0 || tooMany}
              onClick={() => void save()}
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
            {saved ? (
              <span role="status" className="mute">
                Saved. {on ? 'The rule is on.' : 'The rule is off.'}
              </span>
            ) : null}
          </div>
        </>
      ) : (
        <Notice>Connect a wallet that holds the token to turn this on.</Notice>
      )}
      {error ? <ErrorBox error={error} /> : null}
    </div>
  );
}
