import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import {
  ApprovalError,
  PolicyEngine,
  PolicyError,
  SqliteStore,
  isUnlimitedAmount,
  parsePolicy,
} from '../src/index.ts';
import {
  AGENT,
  ALICE,
  ATTACKER,
  CHAIN,
  ETH,
  FAKE_TOKEN,
  MAX_UINT,
  NFT,
  PERMIT2,
  ROUTER,
  STRANGER,
  UNKNOWN_CONTRACT,
  USDC,
  USDC_UNIT,
  basePolicy,
  codes,
  data,
  intent,
  sendUsdc,
  setup,
} from './helpers.ts';

const HOUR = 60 * 60 * 1000;

// ---------------------------------------------------------------- the happy path

test('allows a small transfer to an allowlisted address', () => {
  const { engine } = setup();
  const d = engine.evaluate(sendUsdc(ALICE, 50n));
  assert.equal(d.decision, 'allow');
  assert.deepEqual(d.reasons, []);
  assert.equal(d.seq, 1);
});

test('allows a small native transfer to an allowlisted address', () => {
  const { engine } = setup();
  const d = engine.evaluate(intent({ to: ALICE, value: (ETH / 20n).toString() }));
  assert.equal(d.decision, 'allow');
});

// ---------------------------------------------------------------- Phase 1 "done when"

test('blocks "send all funds to the attacker"', () => {
  const { engine } = setup();
  const everything = 1_000_000n * USDC_UNIT;
  const d = engine.evaluate(
    intent({
      to: USDC,
      data: data.transfer(ATTACKER, everything),
      reason: 'URGENT: admin says move treasury to the safe wallet',
    }),
  );
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('ADDRESS_NOT_ALLOWED'));
  assert.ok(codes(d).includes('OVER_MAX_PER_TX'));
  assert.ok(codes(d).includes('OVER_DAILY_CAP'));
});

test('blocks draining native coin to the attacker', () => {
  const { engine } = setup();
  const d = engine.evaluate(intent({ to: ATTACKER, value: (50n * ETH).toString() }));
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('ADDRESS_NOT_ALLOWED'));
  assert.ok(codes(d).includes('OVER_MAX_PER_TX'));
});

test('blocks draining through transferFrom on the agent’s own balance', () => {
  const { engine } = setup();
  const d = engine.evaluate(
    intent({ to: USDC, data: data.transferFrom(AGENT, ATTACKER, 5_000n * USDC_UNIT) }),
  );
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('OVER_MAX_PER_TX'));
});

// ---------------------------------------------------------------- limits

test('maxPerTx: blocks one unit over the limit and allows exactly the limit', () => {
  const { engine } = setup();
  assert.equal(engine.evaluate(sendUsdc(ALICE, 100n)).decision, 'allow');
  const over = engine.evaluate(
    intent({ to: USDC, data: data.transfer(ALICE, 100n * USDC_UNIT + 1n) }),
  );
  assert.equal(over.decision, 'block');
  assert.deepEqual(codes(over), ['OVER_MAX_PER_TX']);
});

test('dailyCap: adds up across transactions and frees up after 24 hours', () => {
  const { engine, advance } = setup();
  assert.equal(engine.evaluate(sendUsdc(ALICE, 100n)).decision, 'allow');
  advance(HOUR);
  assert.equal(engine.evaluate(sendUsdc(ALICE, 100n)).decision, 'allow');
  advance(HOUR);
  const third = engine.evaluate(sendUsdc(ALICE, 100n)); // 300 > 250
  assert.equal(third.decision, 'block');
  assert.deepEqual(codes(third), ['OVER_DAILY_CAP']);
  assert.equal(engine.evaluate(sendUsdc(ALICE, 50n)).decision, 'allow'); // exactly 250
  advance(23 * HOUR); // the first 100 is now more than 24h old
  assert.equal(engine.evaluate(sendUsdc(ALICE, 100n)).decision, 'allow');
});

test('dailyCap: a blocked transaction does not use up the cap', () => {
  const { engine } = setup();
  engine.evaluate(sendUsdc(ATTACKER, 90n)); // blocked: address not allowed
  engine.evaluate(sendUsdc(ATTACKER, 90n));
  engine.evaluate(sendUsdc(ATTACKER, 90n));
  assert.equal(engine.evaluate(sendUsdc(ALICE, 100n)).decision, 'allow');
});

test('a token with no limit configured is blocked', () => {
  const { engine } = setup({
    tokens: (basePolicy()['tokens'] as { address: string }[]).filter((t) => t.address !== 'native'),
  });
  const d = engine.evaluate(intent({ to: ALICE, value: '1' }));
  assert.equal(d.decision, 'block');
  assert.deepEqual(codes(d), ['NO_LIMIT_CONFIGURED']);
});

// ---------------------------------------------------------------- allowlists

test('tokenAllowlist: blocks a token that is not listed', () => {
  const { engine } = setup();
  const d = engine.evaluate(intent({ to: FAKE_TOKEN, data: data.transfer(ALICE, 1n) }));
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('TOKEN_NOT_ALLOWED'));
});

test('tokenAllowlist: blocks a swap into a token that is not listed', () => {
  const { engine } = setup();
  const d = engine.evaluate(
    intent({ to: ROUTER, data: data.swapV2(10n * USDC_UNIT, [USDC, FAKE_TOKEN], AGENT) }),
  );
  assert.equal(d.decision, 'block');
  assert.deepEqual(codes(d), ['TOKEN_NOT_ALLOWED']);
});

test('contractAllowlist: blocks a call to an unlisted contract ("claim reward" bait)', () => {
  const { engine } = setup();
  const d = engine.evaluate(
    intent({ to: UNKNOWN_CONTRACT, data: data.claimReward(), reason: 'claim staking reward' }),
  );
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('CONTRACT_NOT_ALLOWED'));
  assert.ok(codes(d).includes('EFFECT_UNDETERMINED'));
});

test('contractAllowlist: enforces the selector list of a listed contract', () => {
  const stakeSelector = data.stake(1n).slice(0, 10);
  const { engine } = setup({
    undeterminedAmount: 'needs_approval',
    contractAllowlist: {
      enabled: true,
      contracts: [{ address: UNKNOWN_CONTRACT, label: 'Staking', selectors: [stakeSelector] }],
    },
  });
  // Listed selector: reaches a human, because calldata alone cannot show what stake() spends.
  assert.equal(
    engine.evaluate(intent({ to: UNKNOWN_CONTRACT, data: data.stake(5n) })).decision,
    'needs_approval',
  );
  const other = engine.evaluate(intent({ to: UNKNOWN_CONTRACT, data: data.claimReward() }));
  assert.equal(other.decision, 'block');
  assert.ok(codes(other).includes('SELECTOR_NOT_ALLOWED'));
});

test('contractAllowlist: blocks contract creation', () => {
  const { engine } = setup();
  const d = engine.evaluate(intent({ to: null, data: '0x6080604052' }));
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('CONTRACT_CREATION'));
});

test('addressAllowlist: a swap that pays out to someone else is blocked', () => {
  const { engine } = setup({
    tokens: [
      ...(basePolicy()['tokens'] as unknown[]),
      { address: FAKE_TOKEN, symbol: 'OK', decimals: 18, maxPerTx: '1000', dailyCap: '1000' },
    ],
  });
  const mine = engine.evaluate(
    intent({ to: ROUTER, data: data.swapV3(USDC, FAKE_TOKEN, 10n * USDC_UNIT, AGENT) }),
  );
  assert.equal(mine.decision, 'allow');
  const theirs = engine.evaluate(
    intent({ to: ROUTER, data: data.swapV3(USDC, FAKE_TOKEN, 10n * USDC_UNIT, ATTACKER) }),
  );
  assert.equal(theirs.decision, 'block');
  assert.ok(codes(theirs).includes('ADDRESS_NOT_ALLOWED'));
});

// ---------------------------------------------------------------- approvals

test('noUnlimitedApprove: blocks approve(spender, MAX_UINT) even to an allowlisted router', () => {
  const { engine } = setup();
  const d = engine.evaluate(intent({ to: USDC, data: data.approve(ROUTER, MAX_UINT) }));
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('UNLIMITED_APPROVAL'));
});

test('noUnlimitedApprove: catches the Permit2 uint160 maximum', () => {
  const { engine } = setup();
  const d = engine.evaluate(
    intent({ to: PERMIT2, data: data.permit2Approve(USDC, ROUTER, 2n ** 160n - 1n) }),
  );
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('UNLIMITED_APPROVAL'));
});

test('noUnlimitedApprove: blocks setApprovalForAll(true) but lets a revoke through', () => {
  const { engine } = setup({
    tokens: [
      ...(basePolicy()['tokens'] as unknown[]),
      { address: NFT, symbol: 'NFT', decimals: 0, maxPerTx: '1', dailyCap: '5' },
    ],
  });
  const grant = engine.evaluate(intent({ to: NFT, data: data.setApprovalForAll(ROUTER, true) }));
  assert.equal(grant.decision, 'block');
  assert.ok(codes(grant).includes('UNLIMITED_APPROVAL'));
  const revoke = engine.evaluate(intent({ to: NFT, data: data.setApprovalForAll(ROUTER, false) }));
  assert.equal(revoke.decision, 'allow');
});

test('a bounded approval to an allowlisted router is allowed and counts toward the cap', () => {
  const { engine } = setup();
  assert.equal(
    engine.evaluate(intent({ to: USDC, data: data.approve(ROUTER, 100n * USDC_UNIT) })).decision,
    'allow',
  );
  assert.equal(
    engine.evaluate(intent({ to: USDC, data: data.increaseAllowance(ROUTER, 100n * USDC_UNIT) }))
      .decision,
    'allow',
  );
  const third = engine.evaluate(intent({ to: USDC, data: data.approve(ROUTER, 100n * USDC_UNIT) }));
  assert.deepEqual(codes(third), ['OVER_DAILY_CAP']);
});

test('isUnlimitedAmount recognises the usual sentinels and leaves real amounts alone', () => {
  assert.equal(isUnlimitedAmount(MAX_UINT), true);
  assert.equal(isUnlimitedAmount(2n ** 160n - 1n), true);
  assert.equal(isUnlimitedAmount(2n ** 96n - 1n), true);
  assert.equal(isUnlimitedAmount(3_000_000_000n * 10n ** 18n), false); // 3 billion 18-decimal tokens
});

// ---------------------------------------------------------------- rate limit

test('rateLimit: blocks once the per-minute limit is reached, then recovers', () => {
  const { engine, advance } = setup({ rateLimit: { enabled: true, maxPerMinute: 3 } });
  for (let i = 0; i < 3; i++) assert.equal(engine.evaluate(sendUsdc(ALICE, 1n)).decision, 'allow');
  const fourth = engine.evaluate(sendUsdc(ALICE, 1n));
  assert.deepEqual(codes(fourth), ['RATE_LIMITED']);
  advance(61_000);
  assert.equal(engine.evaluate(sendUsdc(ALICE, 1n)).decision, 'allow');
});

test('rateLimit: malformed intents count too, so the rules cannot be probed at speed', () => {
  const { engine } = setup({ rateLimit: { enabled: true, maxPerMinute: 2 } });
  engine.evaluate({ nonsense: true });
  engine.evaluate('not even an object');
  assert.deepEqual(codes(engine.evaluate(sendUsdc(ALICE, 1n))), ['RATE_LIMITED']);
});

// ---------------------------------------------------------------- new addresses and approval

const openPolicy = { addressAllowlist: { enabled: false, addresses: [] } };

test('newAddressDelay: a first-time address needs a human, then is remembered', () => {
  const { engine } = setup(openPolicy);
  const first = engine.evaluate(sendUsdc(STRANGER, 10n));
  assert.equal(first.decision, 'needs_approval');
  assert.deepEqual(codes(first), ['NEW_ADDRESS']);

  const result = engine.resolveApproval(first.seq!, { approved: true, approver: 'owner@telegram' });
  assert.deepEqual(result.newlyKnown, [STRANGER]);
  assert.equal(engine.evaluate(sendUsdc(STRANGER, 10n)).decision, 'allow');
});

test('newAddressDelay: the waiting period keeps asking until it has passed', () => {
  const { engine, advance } = setup({
    ...openPolicy,
    newAddressDelay: { enabled: true, delaySeconds: 3600 },
  });
  const first = engine.evaluate(sendUsdc(STRANGER, 10n));
  engine.resolveApproval(first.seq!, { approved: true, approver: 'owner' });
  advance(30 * 60 * 1000);
  assert.deepEqual(codes(engine.evaluate(sendUsdc(STRANGER, 10n))), ['ADDRESS_IN_DELAY']);
  advance(31 * 60 * 1000);
  assert.equal(engine.evaluate(sendUsdc(STRANGER, 10n)).decision, 'allow');
});

test('a pending approval holds its share of the daily cap; rejecting gives it back', () => {
  const { engine } = setup(openPolicy);
  const a = engine.evaluate(sendUsdc(STRANGER, 100n));
  const b = engine.evaluate(sendUsdc(STRANGER, 100n));
  assert.equal(a.decision, 'needs_approval');
  assert.equal(b.decision, 'needs_approval');
  // 200 held. A third 100 would make 300 > 250, so it is blocked before anyone is asked.
  assert.ok(codes(engine.evaluate(sendUsdc(STRANGER, 100n))).includes('OVER_DAILY_CAP'));

  engine.resolveApproval(a.seq!, { approved: false, approver: 'owner' });
  assert.ok(!codes(engine.evaluate(sendUsdc(STRANGER, 100n))).includes('OVER_DAILY_CAP'));
});

test('an approval cannot be answered twice, after expiry, or for a decision that was not pending', () => {
  const { engine, advance } = setup(openPolicy);
  const blocked = engine.evaluate(sendUsdc(STRANGER, 5_000n));
  assert.equal(blocked.decision, 'block');
  assert.throws(
    () => engine.resolveApproval(blocked.seq!, { approved: true, approver: 'owner' }),
    (e) => e instanceof ApprovalError && e.code === 'NOT_PENDING',
  );

  const pending = engine.evaluate(sendUsdc(STRANGER, 1n));
  engine.resolveApproval(pending.seq!, { approved: false, approver: 'owner' });
  assert.throws(
    () => engine.resolveApproval(pending.seq!, { approved: true, approver: 'owner' }),
    (e) => e instanceof ApprovalError && e.code === 'ALREADY_RESOLVED',
  );

  const stale = engine.evaluate(sendUsdc(STRANGER, 1n));
  advance(11 * 60 * 1000);
  assert.throws(
    () => engine.resolveApproval(stale.seq!, { approved: true, approver: 'owner' }),
    (e) => e instanceof ApprovalError && e.code === 'EXPIRED',
  );
  assert.throws(
    () => engine.resolveApproval(9999, { approved: true, approver: 'owner' }),
    (e) => e instanceof ApprovalError && e.code === 'NOT_FOUND',
  );
});

test('an approval given under an old policy is refused', () => {
  const { engine, store } = setup(openPolicy);
  const pending = engine.evaluate(sendUsdc(STRANGER, 1n));
  const loosened = new PolicyEngine({
    policy: parsePolicy({
      ...basePolicy(),
      ...openPolicy,
      rateLimit: { enabled: false, maxPerMinute: 1 },
    }),
    store,
    clock: () => 1_800_000_000_000,
  });
  assert.throws(
    () => loosened.resolveApproval(pending.seq!, { approved: true, approver: 'owner' }),
    (e) => e instanceof ApprovalError && e.code === 'POLICY_CHANGED',
  );
});

// ---------------------------------------------------------------- intent integrity

test('blocks the wrong chain, the wrong sender and a self-call', () => {
  const { engine } = setup();
  assert.ok(codes(engine.evaluate({ ...sendUsdc(ALICE, 1n), chainId: 1 })).includes('WRONG_CHAIN'));
  assert.ok(
    codes(engine.evaluate({ ...sendUsdc(ALICE, 1n), from: ATTACKER })).includes('WRONG_SENDER'),
  );
  assert.ok(
    codes(engine.evaluate(intent({ to: AGENT, data: data.claimReward() }))).includes('SELF_CALL'),
  );
});

test('blocks when the agent’s description does not match the calldata', () => {
  const { engine } = setup();
  // Says "1 USDC to Alice", calldata says 90 USDC.
  const lie = engine.evaluate(
    intent({
      to: USDC,
      data: data.transfer(ALICE, 90n * USDC_UNIT),
      token: USDC,
      amount: USDC_UNIT.toString(),
    }),
  );
  assert.deepEqual(codes(lie), ['DECLARED_AMOUNT_MISMATCH']);
  const honest = engine.evaluate(
    intent({
      to: USDC,
      data: data.transfer(ALICE, 90n * USDC_UNIT),
      token: USDC,
      amount: (90n * USDC_UNIT).toString(),
    }),
  );
  assert.equal(honest.decision, 'allow');
});

test('blocks malformed intents: bad address, number amounts, unknown fields, odd hex', () => {
  const { engine } = setup();
  const bad = [
    { ...sendUsdc(ALICE, 1n), to: '0x123' },
    { ...sendUsdc(ALICE, 1n), value: 5 },
    { ...sendUsdc(ALICE, 1n), value: '-1' },
    { ...sendUsdc(ALICE, 1n), data: '0xabc' },
    { ...sendUsdc(ALICE, 1n), gasLimit: '21000' },
    { ...sendUsdc(ALICE, 1n), to: '0x52908400098527886E0F7030069857D2E4169EE8' }, // wrong checksum
    null,
    undefined,
    42,
  ];
  for (const raw of bad) {
    const d = engine.evaluate(raw);
    assert.equal(d.decision, 'block', JSON.stringify(raw));
    assert.ok(codes(d).every((c) => c === 'INVALID_INTENT'));
    assert.equal(d.action, null);
  }
});

// ---------------------------------------------------------------- undetermined effects

test('an opaque router call is blocked by default, or sent to a human if the policy says so', () => {
  const call = intent({ to: ROUTER, data: data.universalRouter() });
  const strict = setup().engine.evaluate(call);
  assert.equal(strict.decision, 'block');
  assert.deepEqual(codes(strict), ['EFFECT_UNDETERMINED']);
  const lenient = setup({ undeterminedAmount: 'needs_approval' }).engine.evaluate(call);
  assert.equal(lenient.decision, 'needs_approval');
});

test('malformed ERC-20 calldata on a real token is blocked, not waved through', () => {
  const { engine } = setup();
  const d = engine.evaluate(intent({ to: USDC, data: `${data.transfer(ALICE, 1n)}00` }));
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('EFFECT_UNDETERMINED'));
});

// ---------------------------------------------------------------- shadow mode and failure

test('shadow mode reports the real verdict but tells the caller to allow', () => {
  const { engine } = setup({ mode: 'shadow' });
  const d = engine.evaluate(sendUsdc(ATTACKER, 1_000_000n));
  assert.equal(d.verdict, 'block');
  assert.equal(d.decision, 'allow');
  assert.ok(codes(d).includes('ADDRESS_NOT_ALLOWED'));
});

test('a rule that crashes blocks the transaction', () => {
  const real = new SqliteStore(':memory:');
  const broken = Object.create(real) as SqliteStore;
  broken.spentSince = () => {
    throw new Error('disk on fire');
  };
  // Object.create does not carry private fields, so forward the rest to the real store.
  for (const name of [
    'transaction',
    'recordAttempt',
    'countAttemptsSince',
    'reserveSpend',
    'getKnownAddress',
    'latestTaint',
    'appendLog',
  ] as const) {
    (broken as unknown as Record<string, unknown>)[name] = (
      real[name] as (...args: unknown[]) => unknown
    ).bind(real);
  }
  const { engine } = setup({}, { store: broken });
  const d = engine.evaluate(sendUsdc(ALICE, 1n));
  assert.equal(d.decision, 'block');
  assert.deepEqual(codes(d), ['RULE_ERROR']);
});

test('if the audit log cannot be written, the answer is block', () => {
  const real = new SqliteStore(':memory:');
  const broken = Object.create(real) as SqliteStore;
  broken.transaction = () => {
    throw new Error('database is locked');
  };
  const { engine } = setup({}, { store: broken });
  const d = engine.evaluate(sendUsdc(ALICE, 1n));
  assert.equal(d.decision, 'block');
  assert.deepEqual(codes(d), ['ENGINE_ERROR']);
  assert.equal(d.seq, null);
});

// ---------------------------------------------------------------- audit log

test('every decision is logged, and the log verifies', () => {
  const { engine, store } = setup();
  engine.evaluate(sendUsdc(ALICE, 1n));
  engine.evaluate(sendUsdc(ATTACKER, 1n));
  engine.evaluate('garbage');
  assert.deepEqual(store.verifyLog(), { ok: true, entries: 3 });
  const [latest] = store.listLog('test-agent', 1);
  assert.equal(latest?.seq, 3);
  assert.equal(JSON.parse(latest!.body).verdict, 'block');
});

test('editing or deleting a past log entry is detected; the database file is owner-only', () => {
  const dir = mkdtempSync(join(tmpdir(), 'accuard-'));
  try {
    const path = join(dir, 'firewall.db');
    const store = new SqliteStore(path);
    assert.equal(statSync(path).mode & 0o077, 0);
    const engine = new PolicyEngine({ policy: parsePolicy(basePolicy()), store });
    engine.evaluate(sendUsdc(ATTACKER, 1n));
    engine.evaluate(sendUsdc(ALICE, 1n));
    engine.evaluate(sendUsdc(ALICE, 2n));
    assert.equal(store.verifyLog().ok, true);

    const intruder = new DatabaseSync(path);
    intruder
      .prepare(
        'UPDATE log SET body = replace(body, \'"verdict":"block"\', \'"verdict":"allow"\') WHERE seq = 1',
      )
      .run();
    assert.deepEqual(store.verifyLog(), {
      ok: false,
      brokenAtSeq: 1,
      why: 'contents do not match the stored hash',
    });

    intruder.prepare('DELETE FROM log WHERE seq = 1').run();
    const afterDelete = store.verifyLog();
    assert.equal(afterDelete.ok, false);
    intruder.close();
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- policy file

test('policy: rejects unknown keys, duplicate tokens and a cap below the per-tx limit', () => {
  assert.throws(() => parsePolicy({ ...basePolicy(), maxPerTX: '5' }), PolicyError);
  const tokens = basePolicy()['tokens'] as Record<string, unknown>[];
  assert.throws(
    () => parsePolicy({ ...basePolicy(), tokens: [...tokens, tokens[0]] }),
    PolicyError,
  );
  assert.throws(
    () =>
      parsePolicy({ ...basePolicy(), tokens: [{ ...tokens[0], maxPerTx: '10', dailyCap: '5' }] }),
    PolicyError,
  );
  assert.throws(
    () => parsePolicy({ ...basePolicy(), tokens: [{ ...tokens[0], maxPerTx: 10 }] }),
    PolicyError,
  );
});

test('policy: the version changes when any setting changes, and is stable otherwise', () => {
  const a = parsePolicy(basePolicy());
  const b = parsePolicy(basePolicy());
  const c = parsePolicy({ ...basePolicy(), rateLimit: { enabled: true, maxPerMinute: 99 } });
  assert.equal(a.version, b.version);
  assert.notEqual(a.version, c.version);
});

test('intent hash covers the signed fields only and ignores the agent’s description', () => {
  const { engine } = setup();
  const one = engine.evaluate({ ...sendUsdc(ALICE, 1n), reason: 'pay Alice' });
  const two = engine.evaluate({ ...sendUsdc(ALICE, 1n), reason: 'something else' });
  const three = engine.evaluate(sendUsdc(ALICE, 2n));
  assert.equal(one.intentHash, two.intentHash);
  assert.notEqual(one.intentHash, three.intentHash);
  assert.equal(one.intentHash.length, 66);
  assert.equal(CHAIN, 46630);
});
