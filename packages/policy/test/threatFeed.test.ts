import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApprovalError, PolicyEngine, SqliteStore, parsePolicy } from '../src/index.ts';
import type { ThreatFeed, ThreatHit } from '../src/index.ts';
import { ALICE, ATTACKER, CHAIN, STRANGER, basePolicy, codes, sendUsdc, setup } from './helpers.ts';

const openPolicy = { addressAllowlist: { enabled: false, addresses: [] } };

function engineWith(feed: ThreatFeed) {
  return new PolicyEngine({
    policy: parsePolicy({ ...basePolicy(), ...openPolicy }),
    store: new SqliteStore(':memory:'),
    clock: () => 1_800_000_000_000,
    threatFeed: feed,
  });
}

function feedOf(flags: Record<string, ThreatHit[]>): ThreatFeed & { asked: [string, number][] } {
  const asked: [string, number][] = [];
  return {
    asked,
    checkAddress(address, chainId) {
      asked.push([address, chainId]);
      const hits = flags[address] ?? [];
      return { flagged: hits.length > 0, hits };
    },
  };
}

const exact: ThreatHit = {
  type: 'bad-address',
  severity: 'critical',
  disputed: false,
  certainty: 'exact',
};

test('threatFeed: a certain match on the recipient blocks, whatever else passes', () => {
  const feed = feedOf({ [ATTACKER]: [exact] });
  const engine = engineWith(feed);
  const d = engine.evaluate(sendUsdc(ATTACKER, 1n));
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('THREAT_FLAGGED'));
  const reason = d.reasons.find((r) => r.code === 'THREAT_FLAGGED')!;
  assert.equal(reason.rule, 'threatFeed');
  assert.match(
    reason.message,
    new RegExp(`${ATTACKER} is flagged in the threat feed \\(bad-address\\)`),
  );
  // The recipient is inside the calldata, not in `to`; both were looked up, on the right chain.
  assert.ok(feed.asked.some(([a, c]) => a === ATTACKER && c === CHAIN));
});

test('threatFeed: an uncertain or disputed match asks a human', () => {
  for (const hit of [
    { ...exact, certainty: 'probable' as const },
    { ...exact, disputed: true },
  ]) {
    const d = engineWith(feedOf({ [STRANGER]: [hit] })).evaluate(sendUsdc(STRANGER, 1n));
    assert.equal(d.decision, 'needs_approval');
    assert.ok(codes(d).includes('THREAT_SUSPECTED'));
    assert.ok(!codes(d).includes('THREAT_FLAGGED'));
  }
});

test('threatFeed: no feed and no match change nothing', () => {
  const plain = setup().engine.evaluate(sendUsdc(ALICE, 1n));
  const withFeed = new PolicyEngine({
    policy: parsePolicy(basePolicy()),
    store: new SqliteStore(':memory:'),
    clock: () => 1_800_000_000_000,
    threatFeed: feedOf({ [ATTACKER]: [exact] }),
  }).evaluate(sendUsdc(ALICE, 1n));
  assert.equal(plain.decision, 'allow');
  assert.equal(withFeed.decision, 'allow');
  assert.deepEqual(withFeed.reasons, []);
  assert.equal(withFeed.policyVersion, plain.policyVersion, 'a feed is not part of the policy');
});

test('threatFeed: a feed that throws blocks instead of letting the payment through', () => {
  const d = engineWith({
    checkAddress() {
      throw new Error('snapshot unreadable');
    },
  }).evaluate(sendUsdc(ALICE, 1n));
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('RULE_ERROR'));
});

test('approval evidence is written into the log entry, and bounded', () => {
  const { engine, store } = setup(openPolicy);
  const held = engine.evaluate(sendUsdc(STRANGER, 10n));
  assert.equal(held.decision, 'needs_approval');
  assert.throws(
    () =>
      engine.resolveApproval(held.seq!, {
        approved: true,
        approver: 'owner',
        evidence: { blob: 'x'.repeat(17 * 1024) },
      }),
    (e: ApprovalError) => e.code === 'BAD_EVIDENCE',
  );
  const evidence = { scheme: 'test', signatures: [{ approver: ALICE, signature: '0xabc' }] };
  engine.resolveApproval(held.seq!, { approved: true, approver: 'owner', evidence });
  const entry = store.listLog(engine.policy.agentId, 5).find((e) => e.kind === 'approval')!;
  assert.deepEqual((JSON.parse(entry.body) as { evidence: unknown }).evidence, evidence);

  // Without evidence the entry has the form it always had.
  const other = engine.evaluate(sendUsdc(ATTACKER, 10n));
  engine.resolveApproval(other.seq!, { approved: false, approver: 'owner' });
  const last = store.listLog(engine.policy.agentId, 1)[0]!;
  assert.deepEqual(Object.keys(JSON.parse(last.body) as object).sort(), [
    'approver',
    'decisionSeq',
    'newlyKnown',
    'status',
  ]);
});
