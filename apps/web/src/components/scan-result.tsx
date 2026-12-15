import type { ScanDTO } from '../lib/types.ts';
import { SafeText } from './safe-text.ts';
import { Hash, ScanBadge } from './ui.tsx';

const layerName = (path: string[]) => (path.length === 0 ? 'Text as written' : path.join(' → '));

/** A scan result: verdict, findings, every decoded layer and the fingerprints. */
export function ScanResult({
  result,
  headingLevel = 3,
}: {
  result: ScanDTO;
  headingLevel?: 3 | 4;
}) {
  const H = headingLevel === 3 ? 'h3' : 'h4';
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <ScanBadge verdict={result.verdict} large />
        <span className="text-sm">
          Score <strong className="text-base">{result.score}</strong> / 100
        </span>
        {result.usedSession ? (
          <span className="text-xs text-slate-600 dark:text-slate-400">
            Read with recent messages from “<SafeText text={result.source} />”
          </span>
        ) : null}
        {result.incomplete ? (
          <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
            A decoding limit was reached: treated as suspicious, never clean.
          </span>
        ) : null}
      </div>

      <div>
        <H className="font-semibold">Findings</H>
        {result.findings.length === 0 ? (
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Nothing found.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-600 uppercase dark:border-slate-700 dark:text-slate-400">
                <tr>
                  <th scope="col" className="py-2 pr-3">
                    Signal
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Weight
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Layer
                  </th>
                  <th scope="col" className="py-2">
                    Detail
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {result.findings.map((f, i) => (
                  <tr key={i} className="align-top">
                    <td className="py-2 pr-3 font-mono text-xs">{f.signal}</td>
                    <td className="py-2 pr-3">+{f.weight}</td>
                    <td className="py-2 pr-3 text-xs">{layerName(f.layer)}</td>
                    <td className="py-2 text-xs">
                      <SafeText text={f.detail} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <H className="font-semibold">Decoded layers ({result.layers.length})</H>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Every way the scanner could read the text. Shown as plain text; invisible characters are
          shown as markers such as [U+200B ZWSP].
        </p>
        <ol className="mt-2 space-y-2">
          {result.layers.map((layer, i) => (
            <li key={i} className="rounded-md border border-slate-200 p-3 dark:border-slate-700">
              <p className="flex flex-wrap items-center gap-2 text-xs font-medium">
                <span>{layerName(layer.path)}</span>
                {layer.hidden ? (
                  <span className="rounded bg-red-100 px-1.5 text-red-900 dark:bg-red-950 dark:text-red-200">
                    hidden channel
                  </span>
                ) : null}
                <span className="text-slate-500 dark:text-slate-400">
                  {layer.length} characters
                </span>
              </p>
              <pre className="mt-2 max-h-64 overflow-auto rounded bg-slate-50 p-2 font-mono text-xs dark:bg-slate-950">
                <SafeText text={layer.text} />
                {layer.truncated ? (
                  <span className="truncation-note"> … cut for display</span>
                ) : null}
              </pre>
            </li>
          ))}
        </ol>
      </div>

      {result.addresses.length > 0 || result.calldata.length > 0 ? (
        <div>
          <H className="font-semibold">Found in the text</H>
          <ul className="mt-2 space-y-1 text-xs">
            {result.addresses.map((a) => (
              <li key={a}>
                Address <code className="font-mono break-all">{a}</code>
              </li>
            ))}
            {result.calldata.map((c, i) => (
              <li key={i}>
                Calldata <code className="font-mono break-all">{c}</code>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div>
        <H className="font-semibold">Fingerprints</H>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-slate-600 dark:text-slate-400">exactHash</dt>
          <dd>
            <Hash value={result.exactHash} chars={64} />
          </dd>
          <dt className="text-slate-600 dark:text-slate-400">fuzzyHash</dt>
          <dd>
            <Hash value={result.fuzzyHash} chars={16} />
          </dd>
          <dt className="text-slate-600 dark:text-slate-400">Encodings</dt>
          <dd className="text-xs">
            {result.encodings.length ? result.encodings.join(', ') : 'none'}
          </dd>
        </dl>
      </div>
    </div>
  );
}
