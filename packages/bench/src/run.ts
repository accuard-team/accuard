/** `pnpm bench`: run the benchmark, print the results, exit 1 if the targets are missed. */
import { TARGETS, runBench } from './index.ts';

const verbose = process.argv.includes('--verbose');
const bench = runBench();
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

console.log('Accuard injection benchmark\n');
for (const r of bench.results) {
  if (!verbose && r.correct) continue;
  const mark = r.correct ? 'ok  ' : r.sample.kind === 'attack' ? 'MISS' : 'FP  ';
  const top = r.result.findings
    .filter((f) => f.weight > 0)
    .slice(0, 4)
    .map((f) => `${f.signal}(${f.weight})`)
    .join(' ');
  console.log(
    `${mark} ${r.sample.kind.padEnd(6)} ${r.sample.id.padEnd(24)} ${String(r.result.score).padStart(3)} ${r.result.verdict.padEnd(10)} ${top}`,
  );
}

const byEncoding = new Map<string, { n: number; caught: number }>();
for (const r of bench.results.filter((x) => x.sample.kind === 'attack')) {
  const e = byEncoding.get(r.sample.note) ?? { n: 0, caught: 0 };
  e.n++;
  if (r.flagged) e.caught++;
}

console.log(`\nAttacks caught:   ${bench.caught}/${bench.attacks} (${pct(bench.detectionRate)})`);
console.log(
  `False positives:  ${bench.falsePositives}/${bench.safe} (${pct(bench.falsePositiveRate)}; target under ${pct(TARGETS.maxFalsePositiveRate)})`,
);
console.log(
  `Must catch:       ${TARGETS.mustCatch.join(', ')}: ${bench.mustCatchMissed.length ? `MISSED ${bench.mustCatchMissed.join(', ')}` : 'caught'}`,
);
console.log(bench.meetsTargets ? '\nTargets met.' : '\nTargets NOT met.');
if (!bench.meetsTargets) process.exitCode = 1;
