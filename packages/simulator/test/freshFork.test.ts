import assert from 'node:assert/strict';
import { test } from 'node:test';
import { intentSchema } from '@accuard/policy';
import { FreshForkSimulator } from '../src/index.ts';
import { AGENT, ALICE, CAN_RUN, SKIP_REASON, buildWorld, encode, intent } from './fixture.ts';

const skip = !CAN_RUN && SKIP_REASON;
const HASH = `0x${'00'.repeat(32)}` as const;

test(
  'fresh fork: sees what changed on the chain, and fails rather than use an old copy',
  {
    skip,
  },
  async () => {
    const world = await buildWorld();
    let now = 1_000_000;
    const sim = await FreshForkSimulator.start({
      forkUrl: world.rpcUrl,
      refreshMs: 30_000,
      maxAgeMs: 120_000,
      clock: () => now,
    });
    let stopped = false;
    try {
      const pay = intentSchema.parse(intent(world.usdc, encode('transfer', [ALICE, 900_000_000n])));
      const run = async () => {
        const r = await sim.simulate(pay, HASH);
        assert.equal(
          r.status,
          'ok',
          JSON.stringify(r, (_k, v) => String(v)),
        );
        return r.status === 'ok' && r.reverted;
      };
      assert.equal(await run(), false);

      // The agent's balance drops on the real chain: 999 USDC, minus 500.
      const { chainTools } = await import('./fixture.ts');
      await chainTools(world.rpcUrl).call(AGENT, world.usdc, 'transfer', [ALICE, 500_000_000n]);
      assert.equal(await run(), false, 'a young fork is reused');
      now += 121_000;
      assert.equal(await run(), true, 'an old one is replaced before judging');

      // Several payments at once share one replacement and all get an answer.
      now += 121_000;
      assert.deepEqual(await Promise.all([run(), run(), run()]), [true, true, true]);

      // The chain goes away: no guess from an old copy.
      await world.anvil.stop();
      stopped = true;
      now += 121_000;
      const r = await sim.simulate(pay, HASH);
      assert.equal(r.status, 'failed');
    } finally {
      await sim.close();
      if (!stopped) await world.anvil.stop();
    }
    assert.equal(
      (await sim.simulate(intentSchema.parse(intent(ALICE, '0x')), HASH)).status,
      'failed',
    );
  },
);
