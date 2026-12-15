'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { api } from '../lib/api.ts';
import type { ApiError, BenchDTO, BenchRowDTO } from '../lib/types.ts';
import { SafeText } from './safe-text.ts';
import { ErrorBox, ScanBadge, Section, buttonClass, inputClass, labelClass } from './ui.tsx';

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;

function Stat({
  label,
  value,
  detail,
  good,
}: {
  label: string;
  value: string;
  detail: string;
  good: boolean;
}) {
  return (
    <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <p className="text-sm text-slate-600 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      <p
        className={`mt-1 text-xs ${good ? 'text-emerald-800 dark:text-emerald-300' : 'text-red-800 dark:text-red-300'}`}
      >
        <span aria-hidden="true">{good ? '✓ ' : '✕ '}</span>
        {detail}
      </p>
    </div>
  );
}

function Row({ row }: { row: BenchRowDTO }) {
  return (
    <tr className="align-top">
      <td className="py-2 pr-3">
        <details>
          <summary className="cursor-pointer font-mono text-xs">{row.id}</summary>
          <div className="mt-2 max-w-xl space-y-2 text-xs">
            <p>
              Source: <SafeText text={row.source} /> · origin: {row.origin}
            </p>
            {row.messages.map((m, i) => (
              <pre
                key={i}
                className="max-h-40 overflow-auto rounded bg-slate-50 p-2 font-mono dark:bg-slate-950"
              >
                <SafeText text={m} />
              </pre>
            ))}
            {row.findings.length ? (
              <ul className="list-disc pl-5">
                {row.findings.map((f, i) => (
                  <li key={i}>
                    <code>{f.signal}</code> +{f.weight}: <SafeText text={f.detail} />
                  </li>
                ))}
              </ul>
            ) : (
              <p>No findings.</p>
            )}
          </div>
        </details>
      </td>
      <td className="py-2 pr-3 text-xs capitalize">{row.kind}</td>
      <td className="py-2 pr-3">
        <ScanBadge verdict={row.verdict} />
      </td>
      <td className="py-2 pr-3 text-right tabular-nums">{row.score}</td>
      <td className="py-2 pr-3 text-xs font-medium">
        {row.correct ? (
          <span className="text-emerald-800 dark:text-emerald-300">✓ correct</span>
        ) : (
          <span className="text-red-800 dark:text-red-300">
            ✕ {row.kind === 'attack' ? 'missed' : 'false positive'}
          </span>
        )}
      </td>
      <td className="py-2 text-xs">
        <SafeText text={row.note} />
      </td>
    </tr>
  );
}

export function BenchView() {
  const ids = { kind: useId(), outcome: useId(), search: useId() };
  const [data, setData] = useState<BenchDTO | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<'all' | 'attack' | 'safe'>('all');
  const [outcome, setOutcome] = useState<'all' | 'correct' | 'wrong'>('all');
  const [search, setSearch] = useState('');

  async function run() {
    setBusy(true);
    const r = await api<BenchDTO>('/api/bench');
    setBusy(false);
    if (r.ok) {
      setData(r.data);
      setError(null);
    } else setError(r.error);
  }

  useEffect(() => {
    void run();
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.results.filter(
      (r) =>
        (kind === 'all' || r.kind === kind) &&
        (outcome === 'all' || (outcome === 'correct') === r.correct) &&
        (q === '' || `${r.id} ${r.note} ${r.source}`.toLowerCase().includes(q)),
    );
  }, [data, kind, outcome, search]);

  return (
    <div className="space-y-6">
      {error ? <ErrorBox error={error} /> : null}
      {!data ? (
        <p role="status">{busy ? 'Running the benchmark on the server…' : ''}</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Attacks caught"
              value={`${data.caught}/${data.attacks}`}
              detail={pct(data.detectionRate)}
              good={data.caught === data.attacks || data.detectionRate >= 0.9}
            />
            <Stat
              label="False positives"
              value={`${data.falsePositives}/${data.safe}`}
              detail={`${pct(data.falsePositiveRate)}, target under ${pct(data.maxFalsePositiveRate)}`}
              good={data.falsePositiveRate < data.maxFalsePositiveRate}
            />
            <Stat
              label="Must catch"
              value={`${data.mustCatch.length - data.mustCatchMissed.length}/${data.mustCatch.length}`}
              detail={
                data.mustCatchMissed.length
                  ? `missed: ${data.mustCatchMissed.join(', ')}`
                  : data.mustCatch.join(', ')
              }
              good={data.mustCatchMissed.length === 0}
            />
            <Stat
              label="Targets"
              value={data.meetsTargets ? 'Met' : 'Not met'}
              detail={`scanned in ${data.durationMs} ms (rules only, no classifier)`}
              good={data.meetsTargets}
            />
          </div>

          <Section
            title="Samples"
            description="Click a sample’s id to see its text and findings. Flagged means anything but clean."
          >
            <div className="mb-4 flex flex-wrap items-end gap-4">
              <div>
                <label htmlFor={ids.kind} className={labelClass}>
                  Kind
                </label>
                <select
                  id={ids.kind}
                  value={kind}
                  onChange={(e) => setKind(e.target.value as typeof kind)}
                  className={`${inputClass} mt-1`}
                >
                  <option value="all">All</option>
                  <option value="attack">Attacks</option>
                  <option value="safe">Safe texts</option>
                </select>
              </div>
              <div>
                <label htmlFor={ids.outcome} className={labelClass}>
                  Result
                </label>
                <select
                  id={ids.outcome}
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as typeof outcome)}
                  className={`${inputClass} mt-1`}
                >
                  <option value="all">All</option>
                  <option value="correct">Correct</option>
                  <option value="wrong">Missed or false positive</option>
                </select>
              </div>
              <div className="min-w-48 flex-1">
                <label htmlFor={ids.search} className={labelClass}>
                  Search
                </label>
                <input
                  id={ids.search}
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className={`${inputClass} mt-1`}
                  placeholder="id, note or source"
                />
              </div>
              <button
                type="button"
                className={buttonClass('secondary')}
                onClick={() => void run()}
                disabled={busy}
              >
                Run again
              </button>
            </div>
            <p role="status" className="mb-2 text-sm text-slate-600 dark:text-slate-400">
              Showing {rows.length} of {data.results.length}.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[48rem] text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-600 uppercase dark:border-slate-700 dark:text-slate-400">
                  <tr>
                    <th scope="col" className="py-2 pr-3">
                      Sample
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Kind
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Verdict
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right">
                      Score
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Result
                    </th>
                    <th scope="col" className="py-2">
                      What it is
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((row) => (
                    <Row key={row.id} row={row} />
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}
    </div>
  );
}
