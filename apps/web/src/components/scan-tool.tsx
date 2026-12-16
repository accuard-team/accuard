'use client';

import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../lib/api.ts';
import { LIMITS, utf8Bytes } from '../lib/limits.ts';
import { runKey } from '../lib/motion.ts';
import { SCAN_PRESETS } from '../lib/presets.ts';
import type { ScanPreset } from '../lib/presets.ts';
import type { ApiError, ScanDTO } from '../lib/types.ts';
import { ScanResult, ScanVerdictField } from './scan-result.tsx';
import { ErrorBox, buttonClass, hintClass, labelClass, monoInputClass, inputClass } from './ui.tsx';

const SOURCES = [
  'x.com reply',
  'token metadata',
  'tool output',
  'web page',
  'GitHub README',
  'email',
  'forum post',
];

export function ScanTool() {
  const ids = { text: useId(), source: useId(), custom: useId(), session: useId() };
  const [text, setText] = useState('');
  const [source, setSource] = useState(SOURCES[0]!);
  const [useSession, setUseSession] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanDTO | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [note, setNote] = useState('');

  const bytes = utf8Bytes(text);
  const tooBig = bytes > LIMITS.textBytes;

  async function runScan(messages: string[], src: string, session: boolean) {
    setBusy(true);
    setError(null);
    let last: ScanDTO | null = null;
    for (const message of messages) {
      const r = await api<ScanDTO>('/api/scan', {
        body: { text: message, source: src, useSession: session },
      });
      if (!r.ok) {
        setError(r.error);
        setResult(null);
        setBusy(false);
        return;
      }
      last = r.data;
    }
    setResult(last);
    setBusy(false);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!text || tooBig) return;
    setNote('');
    void runScan([text], source, useSession);
  }

  function loadPreset(preset: ScanPreset) {
    const split = preset.messages.length > 1;
    setText(preset.messages.at(-1)!);
    setSource(preset.source);
    if (split) setUseSession(true);
    setNote(
      split
        ? `Scanned ${preset.messages.length} messages from the same source in order; showing the result for the last one. ${preset.expect}`
        : preset.expect,
    );
    void runScan(preset.messages, preset.source, split ? true : useSession);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="panel" aria-labelledby={`${ids.text}-title`}>
        <h2 id={`${ids.text}-title`} className="panel__title">
          Text to scan
        </h2>
        <p className="panel__desc">
          Paste anything an agent might read. It is scanned on the server and not stored.
        </p>
        <form onSubmit={onSubmit} className="panel__content grid gap-5">
          <div className="field">
            <label htmlFor={ids.text} className={labelClass}>
              Text the agent reads
            </label>
            <textarea
              id={ids.text}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={9}
              spellCheck={false}
              className={monoInputClass}
              aria-describedby={`${ids.text}-hint`}
            />
            <p id={`${ids.text}-hint`} className={hintClass}>
              {(bytes / 1024).toFixed(1)} of {LIMITS.textBytes / 1024} KiB
              {tooBig ? ' — too large' : ''}
            </p>
          </div>
          <div className="chips" role="group" aria-labelledby={`${ids.text}-try`}>
            <span id={`${ids.text}-try`} className="mute">
              Try
            </span>
            {SCAN_PRESETS.map((p) => (
              <button key={p.id} type="button" onClick={() => loadPreset(p)} disabled={busy}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="field">
            <label htmlFor={ids.source} className={labelClass}>
              Where the agent read it
            </label>
            <input
              id={ids.source}
              list={ids.custom}
              value={source}
              maxLength={LIMITS.sourceChars}
              onChange={(e) => setSource(e.target.value)}
              className={inputClass}
              aria-describedby={`${ids.source}-hint`}
            />
            <datalist id={ids.custom}>
              {SOURCES.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            <p id={`${ids.source}-hint`} className={hintClass}>
              A label such as “x.com reply from @someone”. Messages are grouped by it.
            </p>
          </div>
          <div className="check">
            <input
              id={ids.session}
              type="checkbox"
              checked={useSession}
              onChange={(e) => setUseSession(e.target.checked)}
              aria-describedby={`${ids.session}-hint`}
            />
            <div>
              <label htmlFor={ids.session}>Use session</label>
              <p id={`${ids.session}-hint`} className={hintClass}>
                Read this text together with the last few messages from the same source, to catch an
                instruction split across several posts.
              </p>
            </div>
          </div>
          <p>
            <button
              type="submit"
              disabled={busy || !text || tooBig || !source.trim()}
              className={buttonClass('primary')}
            >
              {busy ? 'Scanning…' : 'Scan'}
            </button>
          </p>
        </form>
      </section>

      <section
        className="panel panel--result"
        data-ground="paper"
        aria-labelledby={`${ids.text}-result`}
        aria-live="polite"
        aria-busy={busy}
      >
        <h2 id={`${ids.text}-result`} className="sr-only">
          Result
        </h2>
        {result ? <ScanVerdictField key={runKey(result)} result={result} /> : null}
        <div className="panel__body">
          {note ? <p className="mute">{note}</p> : null}
          {error ? <ErrorBox error={error} /> : null}
          {result ? (
            <ScanResult key={runKey(result)} result={result} />
          ) : !error ? (
            <p className="mute">
              Scan some text, or pick an example, to see what the scanner finds.
            </p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
