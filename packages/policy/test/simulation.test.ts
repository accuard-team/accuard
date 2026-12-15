import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashIntent, intentSchema } from '../src/index.ts';
import type { Address, IntentInput, Simulation, SimulationOk } from '../src/index.ts';
import {
  AGENT,
  ALICE,
  ATTACKER,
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

const SIM_ON = {
  simulation: {
    enabled: true,
    onFailure: 'block',
    maxLossPercent: 100,
    unknownCallees: 'ignore',
    allowedCallees: [],
    resolvesUndetermined: true,
  },
  undeterminedAmount: 'needs_approval',
};

function withSim(overrides: Record<string, unknown> = {}) {
  return setup({
    ...SIM_ON,
    ...overrides,
    simulation: { ...SIM_ON.simulation, ...(overrides['simulation'] as object) },
  });
}

/** A simulation of `raw` where nothing happened, with `changes` applied. */
function sim(raw: IntentInput, changes: Partial<SimulationOk> = {}): SimulationOk {
  return {
    status: 'ok',
    intentHash: hashIntent(intentSchema.parse(raw)),
    reverted: false,
    revertReason: null,
    blockNumber: 100n,
    gasUsed: 50_000n,
    native: { before: 10n ** 18n, after: 10n ** 18n - 1000n, gasCost: 1000n },
    tokens: [{ token: USDC, before: 1000n * USDC_UNIT, after: 1000n * USDC_UNIT }],
    transfersOut: [],
    transfersIn: [],
    nftTransfersOut: [],
    approvals: [],
    operatorApprovals: [],
    callees: raw.to ? [raw.to as Address] : [],
    durationMs: 5,
    ...changes,
  };
}

const lose = (units: bigint, to: Address): Partial<SimulationOk> => ({
  tokens: [{ token: USDC, before: 1000n * USDC_UNIT, after: (1000n - units) * USDC_UNIT }],
  transfersOut: [{ token: USDC, to, amount: units * USDC_UNIT }],
});

// ---------------------------------------------------------------- status

test('with simulation on, a missing or failed simulation follows onFailure', () => {
  const strict = withSim();
  assert.deepEqual(codes(strict.engine.evaluate(sendUsdc(ALICE, 1n))), ['SIMULATION_MISSING']);
  assert.equal(strict.engine.evaluate(sendUsdc(ALICE, 1n)).decision, 'block');

  const lenient = withSim({ simulation: { onFailure: 'needs_approval' } });
  const raw = sendUsdc(ALICE, 1n);
  const failed: Simulation = {
    status: 'failed',
    intentHash: hashIntent(intentSchema.parse(raw)),
    reason: 'timeout',
    message: 'slow node',
    durationMs: 2000,
  };
  const d = lenient.engine.evaluate(raw, { simulation: failed });
  assert.equal(d.decision, 'needs_approval');
  assert.deepEqual(codes(d), ['SIMULATION_FAILED']);
});

test('a simulation for a different intent is refused and its findings are ignored', () => {
  const { engine } = withSim();
  const other = sim(sendUsdc(ALICE, 1n));
  const d = engine.evaluate(sendUsdc(ALICE, 2n), { simulation: other });
  assert.deepEqual(codes(d), ['SIMULATION_MISMATCH']);
});

test('with simulation off, a supplied simulation is ignored entirely', () => {
  const { engine } = setup();
  const raw = intent({ to: UNKNOWN_CONTRACT, data: data.claimReward() });
  const d = engine.evaluate(raw, { simulation: sim(raw, lose(500n, ATTACKER)) });
  assert.ok(!codes(d).includes('UNEXPECTED_OUTFLOW'));
});

// ---------------------------------------------------------------- merge into the other rules

test('a recipient only the simulation saw is judged by the address allowlist and limits', () => {
  const { engine } = withSim({
    contractAllowlist: {
      enabled: true,
      contracts: [{ address: UNKNOWN_CONTRACT, label: 'vault' }],
    },
  });
  const raw = intent({ to: UNKNOWN_CONTRACT, data: data.claimReward() });
  const d = engine.evaluate(raw, { simulation: sim(raw, lose(499n, ATTACKER)) });
  assert.equal(d.decision, 'block');
  for (const code of [
    'UNEXPECTED_OUTFLOW',
    'UNEXPECTED_RECIPIENT',
    'ADDRESS_NOT_ALLOWED',
    'OVER_MAX_PER_TX',
    'OVER_DAILY_CAP',
  ]) {
    assert.ok(codes(d).includes(code), `missing ${code}: ${codes(d).join()}`);
  }
  assert.ok(!codes(d).includes('EFFECT_UNDETERMINED'));
});

test('an unknown call that does nothing is allowed once simulated', () => {
  const { engine } = withSim({
    contractAllowlist: {
      enabled: true,
      contracts: [{ address: UNKNOWN_CONTRACT, label: 'vault' }],
    },
  });
  const raw = intent({ to: UNKNOWN_CONTRACT, data: data.claimReward() });
  assert.equal(engine.evaluate(raw, { simulation: sim(raw) }).decision, 'allow');
});

test('without resolvesUndetermined, a clean simulation still leaves the call to a human', () => {
  const { engine } = withSim({
    simulation: { resolvesUndetermined: false },
    contractAllowlist: {
      enabled: true,
      contracts: [{ address: UNKNOWN_CONTRACT, label: 'vault' }],
    },
  });
  const raw = intent({ to: UNKNOWN_CONTRACT, data: data.claimReward() });
  assert.deepEqual(codes(engine.evaluate(raw, { simulation: sim(raw) })), ['EFFECT_UNDETERMINED']);
});

test('malformed calldata is never excused by a simulation', () => {
  const { engine } = withSim();
  const raw = intent({ to: USDC, data: `${data.transfer(ALICE, 1n)}00` });
  assert.ok(codes(engine.evaluate(raw, { simulation: sim(raw) })).includes('EFFECT_UNDETERMINED'));
});

test('the daily cap counts what the simulation saw, not just the calldata', () => {
  const { engine } = withSim({
    addressAllowlist: { enabled: false, addresses: [] },
    contractAllowlist: {
      enabled: true,
      contracts: [{ address: UNKNOWN_CONTRACT, label: 'vault' }],
    },
  });
  const raw = intent({
    to: UNKNOWN_CONTRACT,
    data: data.stake(90n),
    statedEffects: [
      { type: 'send', token: USDC, amount: (90n * USDC_UNIT).toString(), to: UNKNOWN_CONTRACT },
    ],
  });
  const s = sim(raw, lose(90n, UNKNOWN_CONTRACT));
  assert.equal(engine.evaluate(raw, { simulation: s }).decision, 'allow');
  assert.equal(engine.evaluate(raw, { simulation: s }).decision, 'allow');
  assert.deepEqual(codes(engine.evaluate(raw, { simulation: s })), ['OVER_DAILY_CAP']); // 270 > 250
});

test('approving a decision marks recipients found by simulation as known', () => {
  const { engine } = withSim({
    addressAllowlist: { enabled: false, addresses: [] },
    newAddressDelay: { enabled: true, delaySeconds: 0 },
    contractAllowlist: {
      enabled: true,
      contracts: [{ address: UNKNOWN_CONTRACT, label: 'vault' }],
    },
  });
  const raw = intent({
    to: UNKNOWN_CONTRACT,
    data: data.stake(5n),
    statedEffects: [
      { type: 'send', token: USDC, amount: (5n * USDC_UNIT).toString(), to: STRANGER },
    ],
  });
  const d = engine.evaluate(raw, { simulation: sim(raw, lose(5n, STRANGER)) });
  assert.equal(d.decision, 'needs_approval');
  assert.deepEqual(codes(d), ['NEW_ADDRESS']);
  const result = engine.resolveApproval(d.seq!, { approved: true, approver: 'owner' });
  assert.deepEqual(result.newlyKnown, [STRANGER]);
});

// ---------------------------------------------------------------- intent versus effect

test('an approval bigger than asked, or not asked for at all, is blocked', () => {
  const { engine } = withSim();
  const raw = intent({ to: USDC, data: data.approve(ROUTER, 50n * USDC_UNIT) });
  const fits = sim(raw, {
    approvals: [
      { token: USDC, spender: ROUTER, before: 0n, after: 50n * USDC_UNIT, kind: 'erc20' },
    ],
  });
  assert.equal(engine.evaluate(raw, { simulation: fits }).decision, 'allow');

  const bigger = sim(raw, {
    approvals: [
      { token: USDC, spender: ROUTER, before: 0n, after: 60n * USDC_UNIT, kind: 'erc20' },
    ],
  });
  assert.ok(codes(engine.evaluate(raw, { simulation: bigger })).includes('UNEXPECTED_APPROVAL'));

  const extra = sim(raw, {
    approvals: [
      { token: USDC, spender: ROUTER, before: 0n, after: 50n * USDC_UNIT, kind: 'erc20' },
      { token: USDC, spender: ATTACKER, before: 0n, after: 1n, kind: 'erc20' },
    ],
  });
  const d = engine.evaluate(raw, { simulation: extra });
  assert.ok(codes(d).includes('UNEXPECTED_APPROVAL'));
  assert.ok(codes(d).includes('ADDRESS_NOT_ALLOWED')); // the extra spender, found only by simulating
});

test('increaseAllowance is checked as an increase, and Permit2 as Permit2', () => {
  const { engine } = withSim();
  const inc = intent({ to: USDC, data: data.increaseAllowance(ROUTER, 10n * USDC_UNIT) });
  const ok = sim(inc, {
    approvals: [
      {
        token: USDC,
        spender: ROUTER,
        before: 40n * USDC_UNIT,
        after: 50n * USDC_UNIT,
        kind: 'erc20',
      },
    ],
  });
  assert.equal(engine.evaluate(inc, { simulation: ok }).decision, 'allow');

  const p2 = intent({ to: PERMIT2, data: data.permit2Approve(USDC, ROUTER, 10n * USDC_UNIT) });
  const asErc20 = sim(p2, {
    approvals: [
      { token: USDC, spender: ROUTER, before: 0n, after: 10n * USDC_UNIT, kind: 'erc20' },
    ],
  });
  assert.ok(codes(engine.evaluate(p2, { simulation: asErc20 })).includes('UNEXPECTED_APPROVAL'));
  const asPermit2 = sim(p2, {
    approvals: [
      { token: USDC, spender: ROUTER, before: 0n, after: 10n * USDC_UNIT, kind: 'permit2' },
    ],
  });
  assert.equal(engine.evaluate(p2, { simulation: asPermit2 }).decision, 'allow');
});

test('an operator approval or an NFT leaving the wallet is blocked unless expected', () => {
  const { engine } = withSim({
    tokens: [
      ...(basePolicy()['tokens'] as unknown[]),
      { address: NFT, symbol: 'NFT', decimals: 0, maxPerTx: '1', dailyCap: '1' },
    ],
    contractAllowlist: { enabled: true, contracts: [{ address: UNKNOWN_CONTRACT, label: 'game' }] },
  });
  const raw = intent({ to: UNKNOWN_CONTRACT, data: data.claimReward() });
  const d = engine.evaluate(raw, {
    simulation: sim(raw, {
      operatorApprovals: [{ token: NFT, operator: ATTACKER, before: false, after: true }],
      nftTransfersOut: [{ token: NFT, to: ATTACKER, tokenId: 7n }],
    }),
  });
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('UNEXPECTED_APPROVAL'));
  assert.ok(codes(d).includes('UNEXPECTED_NFT_TRANSFER'));
});

test('a native transfer is matched against its recipient and amount', () => {
  const { engine } = withSim();
  const raw = intent({ to: ALICE, value: '1000' });
  const honest = sim(raw, {
    native: { before: 10n ** 18n, after: 10n ** 18n - 1000n - 21_000n, gasCost: 21_000n },
    transfersOut: [{ token: 'native', to: ALICE, amount: 1000n }],
  });
  assert.equal(engine.evaluate(raw, { simulation: honest }).decision, 'allow');

  const skimmed = sim(raw, {
    native: { before: 10n ** 18n, after: 10n ** 18n - 5000n - 21_000n, gasCost: 21_000n },
    transfersOut: [
      { token: 'native', to: ALICE, amount: 1000n },
      { token: 'native', to: ATTACKER, amount: 4000n },
    ],
  });
  const d = engine.evaluate(raw, { simulation: skimmed });
  assert.ok(codes(d).includes('UNEXPECTED_OUTFLOW'));
  assert.ok(codes(d).includes('UNEXPECTED_RECIPIENT'));
});

// ---------------------------------------------------------------- callees and loss

test('callees: unknown contracts follow the policy; system addresses and listed ones pass', () => {
  const { engine } = withSim({ simulation: { unknownCallees: 'needs_approval' } });
  const raw = sendUsdc(ALICE, 1n);
  const base = sim(raw, lose(1n, ALICE));
  assert.equal(
    engine.evaluate(raw, {
      simulation: { ...base, callees: [USDC, '0x0000000000000000000000000000000000000064'] },
    }).decision,
    'allow',
  );
  const d = engine.evaluate(raw, { simulation: { ...base, callees: [USDC, STRANGER] } });
  assert.equal(d.decision, 'needs_approval');
  assert.deepEqual(codes(d), ['UNKNOWN_CALLEE']);
  assert.deepEqual(codes(engine.evaluate(raw, { simulation: { ...base, callees: null } })), [
    'CALL_TRACE_UNAVAILABLE',
  ]);
});

test('walletLoss compares the loss with the balance before, per token', () => {
  const { engine } = withSim({ simulation: { maxLossPercent: 10 } });
  const raw = sendUsdc(ALICE, 90n);
  const small = sim(raw, {
    tokens: [{ token: USDC, before: 1000n * USDC_UNIT, after: 910n * USDC_UNIT }],
    transfersOut: [{ token: USDC, to: ALICE, amount: 90n * USDC_UNIT }],
  });
  assert.equal(engine.evaluate(raw, { simulation: small }).decision, 'allow');
  const large = sim(raw, {
    tokens: [{ token: USDC, before: 100n * USDC_UNIT, after: 10n * USDC_UNIT }],
    transfersOut: [{ token: USDC, to: ALICE, amount: 90n * USDC_UNIT }],
  });
  const d = engine.evaluate(raw, { simulation: large });
  assert.deepEqual(codes(d), ['WALLET_LOSS']);
  assert.match(d.reasons[0]!.message, /90% of its USDC/);
});

// ---------------------------------------------------------------- card

test('the approval card shows amounts in token units', () => {
  const { engine } = withSim();
  const raw = { ...sendUsdc(ALICE, 12n), reason: 'pay Alice' };
  const d = engine.evaluate(raw, {
    simulation: sim(raw, {
      tokens: [{ token: USDC, before: 1000n * USDC_UNIT, after: 1000n * USDC_UNIT - 12_500_000n }],
      transfersOut: [{ token: USDC, to: ALICE, amount: 12_500_000n }],
    }),
  });
  assert.equal(d.card?.agentSays, 'pay Alice');
  assert.deepEqual(d.card?.willHappen, [`Wallet LOSES 12.5 USDC (to ${ALICE}).`]);
  assert.equal(AGENT.length, 42);
});
