import assert from 'node:assert/strict';
import { test } from 'node:test';
import { combine, fromOwner, provenanceOf, untrusted } from '../src/index.ts';

test('combining values takes the worst label', () => {
  const amount = fromOwner(100n, 'policy');
  const recipient = untrusted('0xbad', 'tweet 123');
  const mixed = combine({ amount, recipient }, [amount, recipient]);
  assert.equal(mixed.label, 'untrusted');
  assert.equal(mixed.source, 'tweet 123');
});

test('a value built from nothing labelled is untrusted', () => {
  assert.equal(combine('x', []).label, 'untrusted');
});

test('provenanceOf records labels, and marks plain values untrusted', () => {
  const p = provenanceOf({
    recipient: untrusted('0xbad', 'tweet 123'),
    token: fromOwner('0x1111'),
    amount: 5n,
  });
  assert.deepEqual(p, {
    recipient: { label: 'untrusted', source: 'tweet 123' },
    token: { label: 'owner' },
    amount: { label: 'untrusted', source: 'unlabelled value' },
  });
});

test('labelled values cannot be changed after creation', () => {
  const v = untrusted('0xbad', 'tweet');
  assert.throws(() => {
    (v as { label: string }).label = 'owner';
  }, TypeError);
});
