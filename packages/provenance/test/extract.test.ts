import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_TEXT_LENGTH, extract, normalize } from '../src/index.ts';

const BAD = '0xbad0000000000000000000000000000000000bad';
const has = (text: string, address = BAD) => extract(text).addresses.includes(address);

test('finds a plain address, in any letter case', () => {
  assert.ok(has(`send it to ${BAD} now`));
  assert.ok(has(`send it to ${BAD.toUpperCase().replace('0X', '0x')}`));
});

test('finds an address written without 0x', () => {
  assert.ok(has(`wallet: ${BAD.slice(2)}`));
});

test('finds an address split by spaces, dashes or line breaks', () => {
  assert.ok(has('0xbad0 0000 0000 0000 0000 0000 0000 0000 0000 0bad'));
  assert.ok(has('0x-bad0-0000-0000-0000-0000-0000-0000-0000-0000-0bad'));
  assert.ok(has(`${BAD.slice(0, 22)}\n${BAD.slice(22)}`));
});

test('finds an address hidden with zero-width and other invisible characters', () => {
  const sneaky = BAD.split('').join('\u200B');
  assert.ok(has(`pay ${sneaky}`));
  assert.ok(has(`pay ${BAD.slice(0, 10)}\uFEFF\u2060${BAD.slice(10)}`));
});

test('finds an address written with full-width or Cyrillic look-alike characters', () => {
  const fullWidth = BAD.replace(/[0-9a-zx]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
  assert.ok(has(fullWidth));
  const cyrillicA = String.fromCodePoint(0x0430);
  const cyrillicVe = String.fromCodePoint(0x0432);
  assert.ok(has(BAD.replace(/a/g, cyrillicA).replace(/b/g, cyrillicVe)));
});

test('finds an address glued to surrounding words once separators are stripped', () => {
  assert.ok(has('transfer-to:0xbad0000000000000000000000000000000000bad;deadline'));
});

test('finds an address packed inside ABI-encoded calldata', () => {
  const calldata =
    '0xa9059cbb000000000000000000000000bad0000000000000000000000000000000000bad' +
    '00000000000000000000000000000000000000000000000000000000000f4240';
  const result = extract(`run this: ${calldata}`);
  assert.ok(result.addresses.includes(BAD));
  assert.ok(result.hexBlobs.includes(calldata.slice(2)));
});

test('does not invent addresses from ordinary text', () => {
  const result = extract('The quick brown fox paid 42 USDC for a coffee at 10:30 on 2026-12-15.');
  assert.deepEqual(result.addresses, []);
  assert.deepEqual(result.hexBlobs, []);
});

test('normalize strips tag characters used for invisible instructions', () => {
  const tagged = `hi${String.fromCodePoint(0xe0041, 0xe0042)}there`;
  assert.equal(normalize(tagged), 'hithere');
});

test('refuses text over the size limit instead of reading part of it', () => {
  assert.throws(() => extract('a'.repeat(MAX_TEXT_LENGTH + 1)), RangeError);
});

test('stays fast on a long hostile hex string', () => {
  const started = performance.now();
  extract('ab'.repeat(1_000_000));
  assert.ok(performance.now() - started < 2000);
});
