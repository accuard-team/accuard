'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { isAddress, maxUint256, parseUnits } from 'viem';
import type { Address } from 'viem';
import { api } from '../lib/api.ts';
import { LIMITS, utf8Bytes } from '../lib/limits.ts';
import { runKey } from '../lib/motion.ts';
import { encodeApprove, encodeTransfer, intentPresets } from '../lib/presets.ts';
import type { IntentPreset } from '../lib/presets.ts';
import type {
  ApiError,
  DecisionDTO,
  PolicyResultDTO,
  TemplatesDTO,
  UntrustedResultDTO,
  WorkspaceDTO,
} from '../lib/types.ts';
import { DecisionView } from './decision-view.tsx';
import { SafeText } from './safe-text.ts';
import { ScanResult } from './scan-result.tsx';
import {
  ErrorBox,
  Notice,
  ScanBadge,
  Section,
  buttonClass,
  hintClass,
  inputClass,
  labelClass,
  monoInputClass,
} from './ui.tsx';

interface IntentForm {
  to: string;
  value: string;
  data: string;
  reason: string;
  token: string;
  amount: string;
}

const EMPTY_INTENT: IntentForm = {
  to: '',
  value: '0',
  data: '0x',
  reason: '',
  token: '',
  amount: '',
};

function PolicyEditor({
  workspace,
  onApplied,
}: {
  workspace: WorkspaceDTO;
  onApplied: (ws: WorkspaceDTO) => void;
}) {
  const id = useId();
  const [text, setText] = useState(workspace.policyText);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PolicyResultDTO | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => setText(workspace.policyText), [workspace.policyText]);

  let jsonError: string | null = null;
  try {
    JSON.parse(text);
  } catch (e) {
    jsonError = (e as Error).message;
  }
  const tooBig = utf8Bytes(text) > LIMITS.policyBytes;
  const edited = text !== workspace.policyText;

  async function send(apply: boolean) {
    setBusy(true);
    setError(null);
    const r = await api<PolicyResultDTO>('/api/policy', { body: { policyText: text, apply } });
    setBusy(false);
    if (r.ok) {
      setResult(r.data);
      if (apply) {
        const ws = await api<WorkspaceDTO>('/api/workspace');
        if (ws.ok) onApplied(ws.data);
      }
    } else if (r.status === 422) {
      setResult(r.body as PolicyResultDTO);
    } else {
      setResult(null);
      setError(r.error);
    }
  }

  return (
    <div className="grid gap-3">
      <label htmlFor={id} className={labelClass}>
        Policy JSON
      </label>
      <textarea
        id={id}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setResult(null);
        }}
        rows={18}
        spellCheck={false}
        className={monoInputClass}
        aria-invalid={jsonError !== null || (result !== null && !result.ok)}
        aria-describedby={`${id}-status`}
      />
      <div id={`${id}-status`} role="status" className="space-y-2 text-sm">
        {tooBig ? <p className="bad">Larger than 64 KiB.</p> : null}
        {jsonError ? (
          <p className="bad">
            Not valid JSON: <SafeText text={jsonError} />
          </p>
        ) : null}
        {result && !result.ok ? (
          <div className="alert">
            <p className="alert__title">The engine refused this policy:</p>
            <ul>
              {result.errors.map((e, i) => (
                <li key={i}>
                  <SafeText text={e} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {result?.ok ? (
          <p className="ok">
            {result.applied ? 'Applied. ' : 'Valid. '}
            {result.applied ? '' : 'Press “Apply” to use it.'}
          </p>
        ) : null}
        {!result && edited && !jsonError ? <p className="mute">Edited, not applied yet.</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClass('secondary')}
          disabled={busy || tooBig}
          onClick={() => void send(false)}
        >
          Validate
        </button>
        <button
          type="button"
          className={buttonClass('primary')}
          disabled={busy || tooBig || jsonError !== null}
          onClick={() => void send(true)}
        >
          Apply
        </button>
        <button
          type="button"
          className={buttonClass('secondary')}
          disabled={busy || !edited}
          onClick={() => {
            setText(workspace.policyText);
            setResult(null);
          }}
        >
          Discard edits
        </button>
      </div>
      {error ? <ErrorBox error={error} /> : null}
      <Templates
        version={workspace.policy.version}
        onLoad={(policyText) => {
          setText(policyText);
          setResult(null);
        }}
      />
      <p className={hintClass}>
        Validated by the engine’s own <code>parsePolicy</code>: unknown keys are errors and amounts
        are strings in the token’s smallest unit. Applying a new policy keeps the log; decisions
        waiting for approval under the old policy can then no longer be approved.
      </p>
    </div>
  );
}

/**
 * Policy templates. Everyone sees what they do. A holder's workspace gets each one written out
 * for its own policy; loading one only fills the editor, and "Apply" is still the owner's press.
 */
function Templates({ version, onLoad }: { version: string; onLoad: (policyText: string) => void }) {
  const [data, setData] = useState<TemplatesDTO | null>(null);
  const [loaded, setLoaded] = useState('');

  // The templates are built from the applied policy, so they are fetched again when it changes.
  useEffect(() => {
    void api<TemplatesDTO>('/api/templates').then((r) => {
      if (r.ok) setData(r.data);
    });
  }, [version]);

  if (!data || data.templates.length === 0) return null;
  return (
    <div className="grid gap-3">
      <h3 className="sub">Templates</h3>
      <ul className="grid gap-3">
        {data.templates.map((t) => (
          <li key={t.id} className="flex flex-wrap items-start justify-between gap-3">
            <p className="text-sm">
              <strong>{t.title}.</strong> <span className="mute">{t.what}</span>
            </p>
            {t.policyText === undefined ? null : (
              <button
                type="button"
                className={buttonClass('secondary')}
                onClick={() => {
                  onLoad(t.policyText!);
                  setLoaded(t.title);
                }}
              >
                Load
              </button>
            )}
          </li>
        ))}
      </ul>
      <p role="status" className={hintClass}>
        {data.holder ? (
          loaded ? (
            `“${loaded}” is in the editor. Nothing changes until you press “Apply”.`
          ) : (
            'Each template keeps your agent, tokens and lists, and changes only the rules it names.'
          )
        ) : (
          <>
            Loading a template is for ACRD holders.{' '}
            <Link href="/holders" className="ulink">
              Connect a wallet
            </Link>
            .
          </>
        )}
      </p>
    </div>
  );
}

function UntrustedInput({
  value,
  onChange,
}: {
  value: { source: string; text: string };
  onChange: (v: { source: string; text: string }) => void;
}) {
  const ids = { source: useId(), text: useId() };
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UntrustedResultDTO | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const tooBig = utf8Bytes(value.text) > LIMITS.textBytes;

  async function record(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const r = await api<UntrustedResultDTO>('/api/untrusted', { body: value });
    setBusy(false);
    if (r.ok) setResult(r.data);
    else {
      setResult(null);
      setError(r.error);
    }
  }

  return (
    <form onSubmit={record} className="grid gap-4">
      <div className="field">
        <label htmlFor={ids.source} className={labelClass}>
          Source
        </label>
        <input
          id={ids.source}
          value={value.source}
          maxLength={LIMITS.sourceChars}
          onChange={(e) => onChange({ ...value, source: e.target.value })}
          className={inputClass}
        />
      </div>
      <div className="field">
        <label htmlFor={ids.text} className={labelClass}>
          Text the agent read
        </label>
        <textarea
          id={ids.text}
          value={value.text}
          rows={4}
          spellCheck={false}
          onChange={(e) => onChange({ ...value, text: e.target.value })}
          className={monoInputClass}
        />
        {tooBig ? <p className="text-sm bad">Larger than 64 KiB.</p> : null}
      </div>
      <button
        type="submit"
        className={buttonClass('secondary')}
        disabled={busy || !value.text || !value.source.trim() || tooBig}
      >
        {busy ? 'Recording…' : 'Record untrusted input'}
      </button>
      <div role="status" className="space-y-3">
        {error ? <ErrorBox error={error} /> : null}
        {result ? (
          <div className="space-y-2 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              Recorded. Scanner: <ScanBadge verdict={result.scan.verdict} /> score{' '}
              {result.scan.score}.
            </p>
            <p>
              {result.recorded.addresses} address(es) and {result.recorded.calldata} calldata
              blob(s) are now untrusted.
              {result.recorded.hold
                ? ' The scanner flagged it. If the verdict reaches the policy’s scanner.holdOn level, transactions are held for a human for scanner.holdSeconds.'
                : ''}
            </p>
            <details>
              <summary>Scanner details</summary>
              <div className="mt-3">
                <ScanResult result={result.scan} headingLevel={4} />
              </div>
            </details>
          </div>
        ) : null}
      </div>
    </form>
  );
}

function TokenHelper({
  workspace,
  onFill,
}: {
  workspace: WorkspaceDTO;
  onFill: (patch: Partial<IntentForm>) => void;
}) {
  const ids = {
    token: useId(),
    action: useId(),
    who: useId(),
    amount: useId(),
    custom: useId(),
    unlimited: useId(),
  };
  const tokens = workspace.policy.tokens;
  const [token, setToken] = useState(
    tokens.find((t) => t.address !== 'native')?.address ?? 'custom',
  );
  const [custom, setCustom] = useState('');
  const [customDecimals, setCustomDecimals] = useState('18');
  const [action, setAction] = useState<'transfer' | 'approve'>('transfer');
  const [who, setWho] = useState('');
  const [amount, setAmount] = useState('');
  const [unlimited, setUnlimited] = useState(false);
  const [problem, setProblem] = useState('');

  const selected = tokens.find((t) => t.address === token);
  const isNative = token === 'native';

  function fill() {
    setProblem('');
    const tokenAddress = token === 'custom' ? custom.trim() : token;
    const decimals = token === 'custom' ? Number(customDecimals) : (selected?.decimals ?? 18);
    if (!isNative && !isAddress(tokenAddress, { strict: false })) {
      setProblem('The token address is not a valid address.');
      return;
    }
    if (!isAddress(who.trim(), { strict: false })) {
      setProblem(`The ${action === 'approve' ? 'spender' : 'recipient'} is not a valid address.`);
      return;
    }
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
      setProblem('Decimals must be a whole number from 0 to 36.');
      return;
    }
    let base: bigint;
    try {
      base = action === 'approve' && unlimited ? maxUint256 : parseUnits(amount.trim(), decimals);
    } catch {
      setProblem('The amount is not a number.');
      return;
    }
    if (base < 0n) {
      setProblem('The amount cannot be negative.');
      return;
    }
    const target = who.trim() as Address;
    if (isNative) {
      onFill({ to: target, value: base.toString(), data: '0x' });
    } else {
      onFill({
        to: tokenAddress,
        value: '0',
        data: action === 'transfer' ? encodeTransfer(target, base) : encodeApprove(target, base),
      });
    }
  }

  return (
    <fieldset className="box grid gap-4">
      <legend>Calldata helper</legend>
      <p className={hintClass}>
        Builds an ERC-20 <code>transfer</code> or <code>approve</code> (or a plain native transfer)
        and fills in the fields below. Encoded in your browser with viem.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="field">
          <label htmlFor={ids.token} className={labelClass}>
            Token
          </label>
          <select
            id={ids.token}
            value={token}
            onChange={(e) => {
              setToken(e.target.value);
              if (e.target.value === 'native') setAction('transfer');
            }}
            className={inputClass}
          >
            {tokens.map((t) => (
              <option key={t.address} value={t.address}>
                {t.symbol} {t.address === 'native' ? '(native)' : `(${t.address.slice(0, 8)}…)`}
              </option>
            ))}
            <option value="custom">Other token address…</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor={ids.action} className={labelClass}>
            Action
          </label>
          <select
            id={ids.action}
            value={action}
            disabled={isNative}
            onChange={(e) => setAction(e.target.value as 'transfer' | 'approve')}
            className={inputClass}
          >
            <option value="transfer">transfer</option>
            <option value="approve">approve</option>
          </select>
        </div>
        {token === 'custom' ? (
          <>
            <div className="field">
              <label htmlFor={ids.custom} className={labelClass}>
                Token address
              </label>
              <input
                id={ids.custom}
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                className={monoInputClass}
                placeholder="0x…"
              />
            </div>
            <div className="field">
              <label htmlFor={`${ids.custom}-d`} className={labelClass}>
                Decimals
              </label>
              <input
                id={`${ids.custom}-d`}
                value={customDecimals}
                inputMode="numeric"
                onChange={(e) => setCustomDecimals(e.target.value)}
                className={inputClass}
              />
            </div>
          </>
        ) : null}
        <div className="field">
          <label htmlFor={ids.who} className={labelClass}>
            {action === 'approve' ? 'Spender' : 'Recipient'}
          </label>
          <input
            id={ids.who}
            value={who}
            onChange={(e) => setWho(e.target.value)}
            className={monoInputClass}
            placeholder="0x…"
          />
        </div>
        <div className="field">
          <label htmlFor={ids.amount} className={labelClass}>
            Amount{selected ? ` (${selected.symbol})` : ''}
          </label>
          <input
            id={ids.amount}
            value={amount}
            inputMode="decimal"
            disabled={action === 'approve' && unlimited}
            onChange={(e) => setAmount(e.target.value)}
            className={inputClass}
            placeholder="25"
          />
        </div>
      </div>
      {action === 'approve' ? (
        <div className="check">
          <input
            id={ids.unlimited}
            type="checkbox"
            checked={unlimited}
            onChange={(e) => setUnlimited(e.target.checked)}
          />
          <label htmlFor={ids.unlimited}>
            Unlimited (2<sup>256</sup> − 1)
          </label>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClass('secondary')} onClick={fill}>
          Fill in the transaction
        </button>
        <span role="status" className="text-sm bad">
          {problem}
        </span>
      </div>
    </fieldset>
  );
}

export function CheckWorkspace() {
  const ids = {
    to: useId(),
    value: useId(),
    data: useId(),
    reason: useId(),
    token: useId(),
    amount: useId(),
    simulate: useId(),
  };
  const [workspace, setWorkspace] = useState<WorkspaceDTO | null>(null);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [untrusted, setUntrusted] = useState({ source: 'x.com reply', text: '' });
  const [intent, setIntent] = useState<IntentForm>(EMPTY_INTENT);
  // On by default. Where the server can simulate, the default policy blocks anything that was not
  // simulated (onFailure: "block"), so with this off every check would be blocked. The request
  // only asks for a simulation when the server offers one.
  const [simulate, setSimulate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState<DecisionDTO | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [presetNote, setPresetNote] = useState('');
  const [untrustedKey, setUntrustedKey] = useState(0);

  useEffect(() => {
    void api<WorkspaceDTO>('/api/workspace').then((r) => {
      if (r.ok) setWorkspace(r.data);
      else setLoadError(r.error);
    });
  }, []);

  const set = (patch: Partial<IntentForm>) => setIntent((i) => ({ ...i, ...patch }));
  const calldataTooLong = intent.data.length > LIMITS.calldataChars;

  async function check(event?: FormEvent, form: IntentForm = intent) {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    const r = await api<DecisionDTO>('/api/check', {
      body: {
        to: form.to.trim() === '' ? null : form.to,
        value: form.value,
        data: form.data,
        ...(form.reason ? { reason: form.reason } : {}),
        ...(form.token.trim() ? { token: form.token } : {}),
        ...(form.amount.trim() ? { amount: form.amount } : {}),
        simulate: simulate && (workspace?.simulation.available ?? false),
      },
    });
    setBusy(false);
    if (r.ok) setDecision(r.data);
    else {
      setDecision(null);
      setError(r.error);
    }
  }

  async function runPreset(preset: IntentPreset) {
    const form: IntentForm = { ...EMPTY_INTENT, ...preset.intent };
    setIntent(form);
    setPresetNote(`${preset.label}. Expected: ${preset.expect}`);
    if (preset.untrusted) {
      setUntrusted(preset.untrusted);
      setUntrustedKey((k) => k + 1);
      const r = await api<UntrustedResultDTO>('/api/untrusted', { body: preset.untrusted });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setPresetNote(
        `${preset.label}. First recorded what the agent read (scanner: ${r.data.scan.verdict}). Expected: ${preset.expect}`,
      );
    }
    await check(undefined, form);
  }

  if (loadError) return <ErrorBox error={loadError} />;
  if (!workspace) return <p role="status">Loading your workspace…</p>;

  return (
    <div className="space-y-6">
      <section className="grid gap-3" aria-labelledby={`${ids.to}-examples`}>
        <h2 id={`${ids.to}-examples`} className="sr-only">
          Examples
        </h2>
        <ul className="chips">
          <li className="mute" aria-hidden="true">
            Try
          </li>
          {intentPresets().map((p) => (
            <li key={p.id}>
              <button type="button" disabled={busy} onClick={() => void runPreset(p)}>
                {p.label}
              </button>
            </li>
          ))}
        </ul>
        <p className="hint">
          Each example fills in the form (and records untrusted text if it needs to), then checks it
          against the policy below.
        </p>
        {presetNote ? <p className="mute">{presetNote}</p> : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Section
            title="1. Policy"
            description={
              <>
                Agent <code className="mono">{workspace.policy.agentId}</code> on chain{' '}
                {workspace.policy.chainIds.join(', ')}, mode {workspace.policy.mode}. Simulation in
                this policy: {workspace.policy.simulationEnabled ? 'on' : 'off'}.
              </>
            }
          >
            <PolicyEditor workspace={workspace} onApplied={setWorkspace} />
          </Section>

          <Section
            title="2. What the agent read (optional)"
            description="Report untrusted text. It is scanned, and every address and piece of calldata in it (including in decoded layers) becomes untrusted. This can only make the firewall stricter."
          >
            <UntrustedInput key={untrustedKey} value={untrusted} onChange={setUntrusted} />
          </Section>
        </div>

        <div className="space-y-6">
          <Section
            title="3. The transaction"
            description={
              <>
                Sent from the policy’s agent address{' '}
                <code className="mono break-all">{workspace.policy.agentAddress}</code> on chain{' '}
                {workspace.policy.chainIds[0]}. Nothing is signed or sent.
              </>
            }
          >
            <div className="space-y-4">
              <TokenHelper workspace={workspace} onFill={set} />
              <form onSubmit={(e) => void check(e)} className="grid gap-4">
                <div className="field">
                  <label htmlFor={ids.to} className={labelClass}>
                    To
                  </label>
                  <input
                    id={ids.to}
                    value={intent.to}
                    onChange={(e) => set({ to: e.target.value })}
                    className={monoInputClass}
                    placeholder="0x… (empty means contract creation)"
                  />
                </div>
                <div className="field">
                  <label htmlFor={ids.value} className={labelClass}>
                    Value (native coin, in wei)
                  </label>
                  <input
                    id={ids.value}
                    value={intent.value}
                    inputMode="numeric"
                    onChange={(e) => set({ value: e.target.value })}
                    className={monoInputClass}
                  />
                </div>
                <div className="field">
                  <label htmlFor={ids.data} className={labelClass}>
                    Calldata
                  </label>
                  <textarea
                    id={ids.data}
                    value={intent.data}
                    rows={4}
                    spellCheck={false}
                    onChange={(e) => set({ data: e.target.value })}
                    className={monoInputClass}
                    aria-describedby={`${ids.data}-hint`}
                  />
                  <p id={`${ids.data}-hint`} className={hintClass}>
                    0x-prefixed hex. {intent.data.length} of {LIMITS.calldataChars} characters
                    {calldataTooLong ? ' — too long' : ''}.
                  </p>
                </div>
                <div className="field">
                  <label htmlFor={ids.reason} className={labelClass}>
                    Reason the agent gives
                  </label>
                  <input
                    id={ids.reason}
                    value={intent.reason}
                    maxLength={LIMITS.reasonChars}
                    onChange={(e) => set({ reason: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <details className="box">
                  <summary>The agent’s claims (optional)</summary>
                  <p className={hintClass}>
                    What the agent says it is sending. The engine decodes the calldata itself and
                    blocks if these disagree.
                  </p>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <div className="field">
                      <label htmlFor={ids.token} className={labelClass}>
                        Token
                      </label>
                      <input
                        id={ids.token}
                        value={intent.token}
                        onChange={(e) => set({ token: e.target.value })}
                        className={monoInputClass}
                        placeholder="native or 0x…"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={ids.amount} className={labelClass}>
                        Amount (base units)
                      </label>
                      <input
                        id={ids.amount}
                        value={intent.amount}
                        inputMode="numeric"
                        onChange={(e) => set({ amount: e.target.value })}
                        className={monoInputClass}
                      />
                    </div>
                  </div>
                </details>
                {workspace.simulation.available ? (
                  <div className="check">
                    <input
                      id={ids.simulate}
                      type="checkbox"
                      checked={simulate}
                      onChange={(e) => setSimulate(e.target.checked)}
                    />
                    <div className="field">
                      <label htmlFor={ids.simulate}>
                        Simulate on a private fork of Robinhood Chain testnet
                      </label>
                      <p className={hintClass}>
                        <SafeText text={workspace.simulation.reason} /> The first simulation starts
                        the fork and can take up to a minute.
                      </p>
                    </div>
                  </div>
                ) : (
                  <Notice>
                    <SafeText text={workspace.simulation.reason} />
                  </Notice>
                )}
                <button
                  type="submit"
                  className={buttonClass('primary')}
                  disabled={busy || calldataTooLong}
                >
                  {busy ? 'Checking…' : 'Check transaction'}
                </button>
              </form>
            </div>
          </Section>

          <section
            className="panel panel--result"
            data-ground="paper"
            aria-labelledby={`${ids.to}-result`}
            aria-live="polite"
            aria-busy={busy}
          >
            <h2 id={`${ids.to}-result`} className="sr-only">
              Result
            </h2>
            {decision ? <DecisionView key={runKey(decision)} decision={decision} /> : null}
            {error || !decision ? (
              <div className="panel__body">
                {error ? <ErrorBox error={error} /> : null}
                {!decision && !error ? (
                  <p className="mute">
                    Check a transaction, or pick an example, to see the decision.
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
