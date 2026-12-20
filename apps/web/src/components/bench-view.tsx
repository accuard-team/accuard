'use client';

import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api.ts';
import type { ApiError, BenchDTO, BenchRowDTO } from '../lib/types.ts';
import { CountUp } from './count-up.tsx';
import { SafeText } from './safe-text.ts';
import { ErrorBox, ScanBadge, Verdict, buttonClass, inputClass, labelClass } from './ui.tsx';

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;

function Stat({
  label,
  value,
  detail,
  good,
}: {
  label: string;
  value: ReactNode;
  detail: string;
  good: boolean;
}) {
  return (
    <li>
      <span className="stats__label">{label}</span>
      <span className="stats__value">{value}</span>
      <span className="stats__detail">
        <Verdict v={good ? 'allow' : 'block'} label={false} /> {detail}
      </span>
    </li>
  );
}

function Row({ row }: { row: BenchRowDTO }) {
  return (
    <tr>
      <td>
        <details>
          <summary className="mono">{row.id}</summary>
          <div className="mt-3 grid max-w-xl gap-3">
            <p>
              Source: <SafeText text={row.source} /> · origin: {row.origin}
            </p>
            {row.messages.map((m, i) => (
              <pre key={i} className="code max-h-40">
                <SafeText text={m} />
              </pre>
            ))}
            {row.findings.length ? (
              <ul className="grid gap-1">
                {row.findings.map((f, i) => (
                  <li key={i}>
                    <code className="mono">{f.signal}</code> +{f.weight}:{' '}
                    <SafeText text={f.detail} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mute">No findings.</p>
            )}
          </div>
        </details>
      </td>
      <td className="capitalize">{row.kind}</td>
      <td>
        <ScanBadge verdict={row.verdict} />
      </td>
      <td className="num">{row.score}</td>
      <td>
        {row.correct ? (
          <Verdict v="allow" label="correct" />
        ) : (
          <Verdict v="block" label={row.kind === 'attack' ? 'missed' : 'false positive'} />
        )}
      </td>
      <td>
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
    <>
      <section data-ground="night" className="band band--flush" aria-labelledby="figures-title">
        <div className="wrap grid gap-6">
          <h2 id="figures-title" className="sr-only">
            Figures
          </h2>
          {error ? <ErrorBox error={error} /> : null}
          {!data ? (
            <p role="status">{busy ? 'Running the benchmark on the server…' : ''}</p>
          ) : (
            <ul className="stats">
              <Stat
                label="Attacks caught"
                value={
                  <>
                    <CountUp value={data.caught} />/{data.attacks}
                  </>
                }
                detail={pct(data.detectionRate)}
                good={data.caught === data.attacks || data.detectionRate >= 0.9}
              />
              <Stat
                label="False positives"
                value={
                  <>
                    <CountUp value={data.falsePositives} />/{data.safe}
                  </>
                }
                detail={`${pct(data.falsePositiveRate)}, target under ${pct(data.maxFalsePositiveRate)}`}
                good={data.falsePositiveRate < data.maxFalsePositiveRate}
              />
              <Stat
                label="Must catch"
                value={
                  <>
                    <CountUp value={data.mustCatch.length - data.mustCatchMissed.length} />/
                    {data.mustCatch.length}
                  </>
                }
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
            </ul>
          )}
        </div>
      </section>

      {data ? (
        <section data-ground="paper" className="band" aria-labelledby="samples-title">
          <div className="wrap grid gap-6">
            <div className="section-head">
              <h2 id="samples-title">Samples</h2>
              <p className="lead">
                Open a sample’s id to see its text and findings. Flagged means anything but clean.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-4">
              <div className="field">
                <label htmlFor={ids.kind} className={labelClass}>
                  Kind
                </label>
                <select
                  id={ids.kind}
                  value={kind}
                  onChange={(e) => setKind(e.target.value as typeof kind)}
                  className={inputClass}
                >
                  <option value="all">All</option>
                  <option value="attack">Attacks</option>
                  <option value="safe">Safe texts</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor={ids.outcome} className={labelClass}>
                  Result
                </label>
                <select
                  id={ids.outcome}
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as typeof outcome)}
                  className={inputClass}
                >
                  <option value="all">All</option>
                  <option value="correct">Correct</option>
                  <option value="wrong">Missed or false positive</option>
                </select>
              </div>
              <div className="field min-w-48 flex-1">
                <label htmlFor={ids.search} className={labelClass}>
                  Search
                </label>
                <input
                  id={ids.search}
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className={inputClass}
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
            <p role="status" className="mute text-sm">
              Showing {rows.length} of {data.results.length}.
            </p>
            <div className="table-scroll">
              <table className="table min-w-[48rem]">
                <thead>
                  <tr>
                    <th scope="col">Sample</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Verdict</th>
                    <th scope="col" className="num">
                      Score
                    </th>
                    <th scope="col">Result</th>
                    <th scope="col">What it is</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <Row key={row.id} row={row} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
