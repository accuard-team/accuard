import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encodeFeedKey, feedKeyMessage } from '../../src/lib/feed-key.ts';

/*
 * The same vector is checked by the feed's edge (the threat network's packages/edge). If either
 * side changes the message or the packing, keys made here stop working there.
 */
const VECTOR = {
  address: '0xA1195BfaF6fc3122c213ec1cD7d2564E909f3543',
  issuedAt: 1_800_000_000,
  message:
    'Accuard threat feed key\n\nWallet: 0xA1195BfaF6fc3122c213ec1cD7d2564E909f3543\nIssued: 2027-01-15T08:00:00.000Z\n\nThis key lets your agents download the live threat feed.\nSigning this is free. It sends no transaction and approves nothing.',
  signature:
    '0x6eba3912f0e147bc8289a791db4b0164a7ad6b4d09450ec0f3bb07bd7a224581522e0607673a8613502cb6ffcc47baae92673864a7dbfb491eb267307e654bed1b',
  key: 'acf1.eyJhIjoiMHhBMTE5NUJmYUY2ZmMzMTIyYzIxM2VjMWNEN2QyNTY0RTkwOWYzNTQzIiwidCI6MTgwMDAwMDAwMCwicyI6IjB4NmViYTM5MTJmMGUxNDdiYzgyODlhNzkxZGI0YjAxNjRhN2FkNmI0ZDA5NDUwZWMwZjNiYjA3YmQ3YTIyNDU4MTUyMmUwNjA3NjczYTg2MTM1MDJjYjZmZmNjNDdiYWFlOTI2NzM4NjRhN2RiZmI0OTFlYjI2NzMwN2U2NTRiZWQxYiJ9',
} as const;

describe('feed key', () => {
  it('builds the message the feed expects, to the character', () => {
    assert.equal(feedKeyMessage(VECTOR.address, VECTOR.issuedAt), VECTOR.message);
  });

  it('packs a key the feed can read', () => {
    assert.equal(encodeFeedKey(VECTOR), VECTOR.key);
    assert.doesNotMatch(VECTOR.key, /[+/=]/);
  });
});
