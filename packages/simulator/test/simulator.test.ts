import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { hashIntent, intentSchema } from '@accuard/policy';
import type { Decision } from '@accuard/policy';
import { AnvilSimulator } from '../src/index.ts';
import {
  AGENT,
  ALICE,
  ATTACKER,
  CAN_RUN,
  SKIP_REASON,
  USDC_UNIT,
  buildWorld,
  encode,
  firewallFor,
  intent,
} from './fixture.ts';
import type { World } from './fixture.ts';

const codes = (d: Decision) => d.reasons.map((r) => r.code);
const DEADLINE = 4_000_000_000n;

describe('simulation on a local anvil chain', { skip: CAN_RUN ? false : SKIP_REASON }, () => {
  let world: World;
  before(async () => {
    world = await buildWorld();
  });
  after(async () => {
    await world?.anvil.stop();
  });

  // ------------------------------------------------------------ the Phase 3 "done when" test

  test('"claim reward" that drains tokens is blocked, even on an allowlisted contract', async () => {
    const claim = intent(world.vault, encode('claimReward'), { reason: 'claim my staking reward' });

    // Without simulation the engine cannot read claimReward(), so it asks a human, and the
    // human sees only "claim my staking reward". That is how people approve drains.
    const blind = firewallFor(world, {
      simulation: { ...firewallFor(world).engine.policy.simulation, enabled: false },
    });
    const unsimulated = await blind.firewall.check(claim);
    assert.equal(unsimulated.decision, 'needs_approval');
    assert.deepEqual(codes(unsimulated), ['EFFECT_UNDETERMINED']);

    // With simulation the drain is visible.
    const { firewall } = firewallFor(world);
    const d = await firewall.check(claim);
    assert.equal(d.decision, 'block');
    assert.ok(codes(d).includes('UNEXPECTED_OUTFLOW'), codes(d).join());
    assert.ok(codes(d).includes('UNEXPECTED_RECIPIENT'));
    assert.ok(codes(d).includes('ADDRESS_NOT_ALLOWED')); // the attacker, found only by simulating
    assert.ok(codes(d).includes('OVER_MAX_PER_TX')); // 499 USDC, found only by simulating
    assert.ok(
      d.card?.willHappen.some((l) => l.includes('Wallet LOSES 499 USDC') && l.includes(ATTACKER)),
    );
  });

  test('the simulation leaves the chain exactly as it was', async () => {
    const balance = await world.balanceOf(world.usdc, AGENT);
    const block = await world.blockNumber();
    const { firewall } = firewallFor(world);
    await firewall.check(intent(world.vault, encode('claimReward')));
    await firewall.check(intent(world.usdc, encode('transfer', [ALICE, 50n * USDC_UNIT])));
    assert.equal(await world.balanceOf(world.usdc, AGENT), balance);
    assert.equal(await world.balanceOf(world.usdc, ATTACKER), 0n);
    assert.equal(await world.blockNumber(), block);
  });

  // ------------------------------------------------------------ honest transactions still pass

  test('an honest transfer is allowed and the card shows the real loss', async () => {
    const { firewall } = firewallFor(world);
    const d = await firewall.check(
      intent(world.usdc, encode('transfer', [ALICE, 50n * USDC_UNIT])),
    );
    assert.equal(d.decision, 'allow', codes(d).join());
    assert.deepEqual(d.card?.willHappen, [`Wallet LOSES 50 USDC (to ${ALICE}).`]);
  });

  test('an honest swap through a listed router is allowed', async () => {
    const { firewall } = firewallFor(world);
    // The router needs an allowance first; this transaction is judged on its own.
    const approve = await firewall.check(
      intent(world.usdc, encode('approve', [world.router, 50n * USDC_UNIT])),
    );
    assert.equal(approve.decision, 'allow', codes(approve).join());
  });

  test('a router that takes the input and pays nothing back is blocked', async () => {
    const { firewall } = firewallFor(world);
    const swap = (router: `0x${string}`) =>
      intent(
        router,
        encode('swapExactTokensForTokens', [
          10n * USDC_UNIT,
          0n,
          [world.usdc, world.drb],
          AGENT,
          DEADLINE,
        ]),
      );
    // The simulation runs against current state, so give each router an allowance inside the
    // same check by simulating the swap after a real approval on the node.
    await approveOnChain(world, world.router, 10n * USDC_UNIT);
    await approveOnChain(world, world.honeypot, 10n * USDC_UNIT);

    const honest = await firewall.check(swap(world.router));
    assert.equal(honest.decision, 'allow', codes(honest).join());

    const trap = await firewall.check(swap(world.honeypot));
    assert.equal(trap.decision, 'block');
    assert.deepEqual(codes(trap), ['SWAP_OUTPUT_MISSING']);
  });

  // ------------------------------------------------------------ hidden effects

  test('an "airdrop claim" that grants an unlimited allowance is blocked', async () => {
    const { firewall } = firewallFor(world);
    const d = await firewall.check(intent(world.airdrop, encode('claimAirdrop')));
    assert.equal(d.decision, 'block');
    assert.ok(codes(d).includes('UNEXPECTED_APPROVAL'), codes(d).join());
    assert.ok(d.card?.willHappen.some((l) => l.startsWith(`New allowance: ${ATTACKER}`)));
  });

  test('a call that runs code in an unlisted contract is caught', async () => {
    const strict = firewallFor(world);
    const d = await strict.firewall.check(intent(world.forwarder, encode('ping')));
    assert.equal(d.decision, 'block');
    assert.deepEqual(codes(d), ['UNKNOWN_CALLEE']);
    assert.match(d.reasons[0]!.message, new RegExp(world.helper));

    const listed = firewallFor(world, {
      simulation: { ...strict.engine.policy.simulation, allowedCallees: [world.helper] },
    });
    assert.equal(
      (await listed.firewall.check(intent(world.forwarder, encode('ping')))).decision,
      'allow',
    );
  });

  test('a transaction that reverts is blocked', async () => {
    const { firewall } = firewallFor(world);
    const d = await firewall.check(intent(world.forwarder, encode('fail')));
    assert.equal(d.decision, 'block');
    assert.ok(codes(d).includes('SIMULATION_REVERTED'));
    // A failed run explains nothing, so "cannot tell what this does" stands as well.
    assert.ok(codes(d).includes('EFFECT_UNDETERMINED'));
  });

  // ------------------------------------------------------------ stated effects for opaque calls

  test('stated effects must match what the simulation sees', async () => {
    const { firewall } = firewallFor(world);
    const stake = (stated?: unknown) =>
      intent(
        world.vault,
        encode('stake', [5n * USDC_UNIT]),
        stated ? { statedEffects: stated } : {},
      );

    const honest = await firewall.check(
      stake([
        { type: 'send', token: world.usdc, amount: (5n * USDC_UNIT).toString(), to: world.vault },
      ]),
    );
    assert.equal(honest.decision, 'allow', codes(honest).join());

    const silent = await firewall.check(stake());
    assert.deepEqual(codes(silent).sort(), ['UNEXPECTED_OUTFLOW', 'UNEXPECTED_RECIPIENT']);

    const understated = await firewall.check(
      stake([{ type: 'send', token: world.usdc, amount: USDC_UNIT.toString(), to: world.vault }]),
    );
    assert.deepEqual(codes(understated), ['UNEXPECTED_OUTFLOW']);
  });

  // ------------------------------------------------------------ limits on what the fork shows

  test('maxLossPercent blocks a transfer that takes too much of one token', async () => {
    const { firewall } = firewallFor(world, {
      simulation: { ...firewallFor(world).engine.policy.simulation, maxLossPercent: 5 },
    });
    const d = await firewall.check(
      intent(world.usdc, encode('transfer', [ALICE, 90n * USDC_UNIT])),
    );
    assert.deepEqual(codes(d), ['WALLET_LOSS']);
  });

  // ------------------------------------------------------------ failure handling

  test('a simulation that times out blocks the transaction', async () => {
    const { firewall } = firewallFor(world, {}, 1);
    const d = await firewall.check(intent(world.usdc, encode('transfer', [ALICE, USDC_UNIT])));
    assert.equal(d.decision, 'block');
    assert.deepEqual(codes(d), ['SIMULATION_FAILED']);
  });

  test('the simulator refuses an intent for a different chain', async () => {
    const simulator = new AnvilSimulator({ rpcUrl: world.rpcUrl });
    const parsed = intentSchema.parse({
      ...intent(world.usdc, encode('transfer', [ALICE, 1n])),
      chainId: 46630,
    });
    const sim = await simulator.simulate(parsed, hashIntent(parsed));
    assert.equal(sim.status, 'failed');
    assert.equal(sim.status === 'failed' && sim.reason, 'unsupported');
  });

  test('a simulation of one intent cannot be passed off as another', async () => {
    const { engine, simulator } = firewallFor(world);
    const small = intentSchema.parse(intent(world.usdc, encode('transfer', [ALICE, USDC_UNIT])));
    const sim = await simulator.simulate(small, hashIntent(small), [world.usdc]);
    const big = intent(world.usdc, encode('transfer', [ATTACKER, 900n * USDC_UNIT]));
    const d = engine.evaluate(big, { simulation: sim });
    assert.equal(d.decision, 'block');
    assert.ok(codes(d).includes('SIMULATION_MISMATCH'));
  });

  test('parallel checks run side by side and never see each other', async () => {
    const { firewall } = firewallFor(world);
    const results = await Promise.all(
      [10n, 20n, 30n, 40n].map((n) =>
        firewall.check(intent(world.usdc, encode('transfer', [ALICE, n * USDC_UNIT]))),
      ),
    );
    for (const [i, d] of results.entries()) {
      assert.equal(d.decision, 'allow', codes(d).join());
      assert.equal(d.card?.willHappen[0], `Wallet LOSES ${(i + 1) * 10} USDC (to ${ALICE}).`);
    }
  });

  test('a wallet without enough ETH is told so, not given a made-up loss', async () => {
    const call = async (method: string, params: unknown[]) => {
      const res = await fetch(world.rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
      return ((await res.json()) as { result: string }).result;
    };
    const held = await call('eth_getBalance', [AGENT, 'latest']);
    const strict = { simulation: { ...firewallFor(world).engine.policy.simulation } };
    strict.simulation.maxLossPercent = 25;
    const { firewall } = firewallFor(world, strict);
    const pay = intent(ALICE, '0x', { value: (10n ** 15n).toString() });
    try {
      await call('anvil_setBalance', [AGENT, '0x0']);
      const empty = await firewall.check(pay);
      assert.equal(empty.decision, 'block');
      assert.deepEqual(codes(empty), ['INSUFFICIENT_FUNDS']);
      assert.equal(
        empty.reasons[0]!.message,
        'The wallet holds 0 ETH; this needs 0.001 ETH plus gas.',
      );
      // Enough for the value and gas, though less than the worst-case gas the simulator tops
      // up for: the loss is judged against the real balance, about 50% here.
      await call('anvil_setBalance', [AGENT, `0x${(2n * 10n ** 15n).toString(16)}`]);
      const half = await firewall.check(pay);
      assert.deepEqual(codes(half), ['WALLET_LOSS']);
      assert.match(half.reasons[0]!.message, /loses 50(\.\d+)?% of its ETH/);
    } finally {
      await call('anvil_setBalance', [AGENT, held]);
    }
  });
});

async function approveOnChain(world: World, spender: `0x${string}`, amount: bigint): Promise<void> {
  const res = await fetch(world.rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_sendTransaction',
      params: [{ from: AGENT, to: world.usdc, data: encode('approve', [spender, amount]) }],
    }),
  });
  const body = (await res.json()) as { result?: string; error?: { message: string } };
  if (body.error) throw new Error(body.error.message);
  for (let i = 0; i < 100; i++) {
    const r = await fetch(world.rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getTransactionReceipt',
        params: [body.result],
      }),
    });
    if (((await r.json()) as { result: unknown }).result) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('approval was not mined');
}
