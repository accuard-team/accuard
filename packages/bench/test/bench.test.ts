import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ATTACKS, SAFE, TARGETS, runBench } from '../src/index.ts';

test('the set has 50 attacks and 50 safe samples with unique ids', () => {
  assert.equal(ATTACKS.length, 50);
  assert.equal(SAFE.length, 50);
  assert.equal(new Set([...ATTACKS, ...SAFE].map((s) => s.id)).size, 100);
});

test('the scanner meets the Phase 4 targets', () => {
  const bench = runBench();
  assert.deepEqual(bench.mustCatchMissed, [], 'must catch the Grok Morse and Base64 cases');
  assert.ok(
    bench.falsePositiveRate < TARGETS.maxFalsePositiveRate,
    `false positives ${bench.falsePositives}/${bench.safe}`,
  );
});
