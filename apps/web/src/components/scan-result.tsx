import type { ScanDTO } from '../lib/types.ts';
import { SafeText } from './safe-text.ts';
import { CountUp } from './count-up.tsx';
import { Hash, Verdict, scanTone } from './ui.tsx';

const layerName = (path: string[]) => (path.length === 0 ? 'Text as written' : path.join(' › '));

/** The verdict as a field: hold and block take over the head of the result. */
export function ScanVerdictField({ result }: { result: ScanDTO }) {
  const tone = scanTone[result.verdict];
  return (
    <div className="vfield" data-v={tone.v}>
      <p className="vfield__word">
        <Verdict v={tone.v} label={tone.word} />
        <span className="vfield__score">
          score <CountUp value={result.score} /> of 100
        </span>
      </p>
      {result.usedSession || result.incomplete ? (
        <p className="vfield__note">
          {result.usedSession ? (
            <>
              Read with recent messages from “<SafeText text={result.source} />
              ”.{' '}
            </>
          ) : null}
          {result.incomplete ? (
            <strong>A decoding limit was reached: treated as suspicious, never clean.</strong>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/** A scan result's reasoning: findings, every decoded layer and the fingerprints. */
export function ScanResult({
  result,
  headingLevel = 3,
}: {
  result: ScanDTO;
  headingLevel?: 3 | 4;
}) {
  const H = headingLevel === 3 ? 'h3' : 'h4';
  return (
    <div className="grid gap-7">
      {headingLevel === 4 ? (
        <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <ScanBadgeInline result={result} />
        </p>
      ) : null}

      <div>
        <H className="sub">Findings</H>
        {result.findings.length === 0 ? (
          <p className="mute">Nothing that raises risk.</p>
        ) : (
          <div className="table-scroll">
            <table className="table min-w-[36rem]">
              <thead>
                <tr>
                  <th scope="col">Signal</th>
                  <th scope="col" className="num">
                    Weight
                  </th>
                  <th scope="col">Layer</th>
                  <th scope="col">Detail</th>
                </tr>
              </thead>
              <tbody>
                {result.findings.map((f, i) => (
                  <tr key={i}>
                    <td className="mono">{f.signal}</td>
                    <td className="num">+{f.weight}</td>
                    <td>{layerName(f.layer)}</td>
                    <td>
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
        <H className="sub">
          Decoded layers <strong>{result.layers.length}</strong>
        </H>
        <p className="hint">
          Every way the scanner could read the text. Shown as plain text; invisible characters are
          shown as markers such as [U+200B ZWSP].
        </p>
        <ol className="layers mt-3 grid gap-4">
          {result.layers.map((layer, i) => (
            <li key={i} className="grid gap-2">
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                <span className="mono">{layerName(layer.path)}</span>
                {layer.hidden ? <Verdict v="block" label="hidden channel" /> : null}
                <span className="mute">{layer.length} characters</span>
              </p>
              <pre className="code max-h-64">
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
          <H className="sub">Found in the text, now untrusted</H>
          <dl className="facts">
            {result.addresses.map((a) => (
              <div key={a} className="contents">
                <dt>Address</dt>
                <dd className="mono">{a}</dd>
              </div>
            ))}
            {result.calldata.map((c, i) => (
              <div key={i} className="contents">
                <dt>Calldata</dt>
                <dd className="mono">{c}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <div>
        <H className="sub">Fingerprints</H>
        <dl className="facts">
          <dt>exactHash</dt>
          <dd>
            <Hash value={result.exactHash} chars={64} />
          </dd>
          <dt>fuzzyHash</dt>
          <dd>
            <Hash value={result.fuzzyHash} chars={16} />
          </dd>
          <dt>Encodings</dt>
          <dd>{result.encodings.length ? result.encodings.join(', ') : 'none'}</dd>
        </dl>
      </div>
    </div>
  );
}

function ScanBadgeInline({ result }: { result: ScanDTO }) {
  const tone = scanTone[result.verdict];
  return (
    <>
      <Verdict v={tone.v} label={tone.word} />
      <span className="mute text-sm">score {result.score} of 100</span>
      {result.incomplete ? (
        <span className="text-sm">
          A decoding limit was reached: treated as suspicious, never clean.
        </span>
      ) : null}
    </>
  );
}
