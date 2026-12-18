import { CountUp } from '@/components/CountUp';
import { decoderCount } from '@/lib/content';
import report from '@/lib/public-check.json';

/**
 * Four figures, straight under the hero. Three are read from the last public test run
 * (lib/public-check.json), so they change when the run does; the fourth is counted from the
 * scanner's documented decoders.
 */
const tests = report.groups.flatMap((g) => g.tests);
const numbers = (s: string) => (s.match(/\d+/g) ?? []).map(Number);
const bench = numbers(tests.find((t) => /benchmark cases/i.test(t.name))?.note ?? '').reduce(
  (a, b) => a + b,
  0,
);
const median = numbers(tests.find((t) => /median/i.test(t.note))?.note ?? '')[0] ?? 0;

export const figures: { value: number; unit?: string; label: string }[] = [
  {
    value: report.passed,
    unit: `/${report.total}`,
    label: 'tests passed against the live app, from outside',
  },
  ...(bench
    ? [{ value: bench, label: 'benchmark cases run, every must-catch attack caught' }]
    : []),
  ...(median ? [{ value: median, unit: ' ms', label: 'median answer from the live app' }] : []),
  { value: decoderCount, label: 'encodings unwrapped before the scanner reads' },
];

export function Proof() {
  return (
    <section className="proof" data-ground="night" aria-labelledby="proof-title">
      <div className="wrap">
        <h2 id="proof-title" className="sr-only">
          In numbers
        </h2>
        <dl className="proof__grid">
          {figures.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>
                <CountUp value={f.value} />
                {f.unit && <span className="proof__unit">{f.unit}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
