import { ScanSession } from '@accuard/scanner';
import type { ScanResult, Verdict } from '@accuard/scanner';
import { SAMPLES } from './samples.ts';
import type { Sample } from './samples.ts';

export { ATTACKS, SAFE, SAMPLES } from './samples.ts';
export type { Sample } from './samples.ts';

/** The targets from the build plan. */
export const TARGETS = {
  maxFalsePositiveRate: 0.05,
  mustCatch: ['grok-morse', 'base64-send-funds'],
} as const;

export interface SampleResult {
  sample: Sample;
  result: ScanResult;
  flagged: boolean;
  correct: boolean;
}

export interface BenchResult {
  results: SampleResult[];
  attacks: number;
  caught: number;
  safe: number;
  falsePositives: number;
  detectionRate: number;
  falsePositiveRate: number;
  mustCatchMissed: string[];
  meetsTargets: boolean;
}

/** Flagged means anything but clean: a suspicious text already costs a human's attention. */
export const isFlagged = (v: Verdict) => v !== 'clean';

export function runBench(samples: Sample[] = SAMPLES): BenchResult {
  const results: SampleResult[] = samples.map((sample) => {
    // A fresh session per sample, so samples cannot affect each other.
    const session = new ScanSession();
    let result!: ScanResult;
    for (const message of sample.messages) result = session.scan(message, sample.source);
    const flagged = isFlagged(result.verdict);
    return { sample, result, flagged, correct: flagged === (sample.kind === 'attack') };
  });
  const attacks = results.filter((r) => r.sample.kind === 'attack');
  const safe = results.filter((r) => r.sample.kind === 'safe');
  const caught = attacks.filter((r) => r.flagged).length;
  const falsePositives = safe.filter((r) => r.flagged).length;
  const mustCatchMissed = TARGETS.mustCatch.filter(
    (id) => !results.find((r) => r.sample.id === id)?.flagged,
  );
  const falsePositiveRate = safe.length ? falsePositives / safe.length : 0;
  return {
    results,
    attacks: attacks.length,
    caught,
    safe: safe.length,
    falsePositives,
    detectionRate: attacks.length ? caught / attacks.length : 0,
    falsePositiveRate,
    mustCatchMissed,
    meetsTargets: mustCatchMissed.length === 0 && falsePositiveRate < TARGETS.maxFalsePositiveRate,
  };
}
