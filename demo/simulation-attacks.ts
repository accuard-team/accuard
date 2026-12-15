/**
 * Phase 3 demo: real malicious contracts on a local anvil chain, checked by the firewall with and
 * without simulation. Run with: pnpm demo:simulation
 *
 * Needs Foundry (anvil) and compiled contracts: pnpm contracts:build
 * Nothing here touches a public chain.
 */
import { PolicyEngine, SqliteStore, parsePolicy } from '@accuard/policy';
import type { Decision, IntentInput } from '@accuard/policy';
import { AnvilSimulator, Firewall } from '@accuard/simulator';
import { createPublicClient, http } from 'viem';
import {
  AGENT,
  ALICE,
  CAN_RUN,
  SKIP_REASON,
  USDC_UNIT,
  buildWorld,
  encode,
  intent,
  policyFor,
} from '../packages/simulator/test/fixture.ts';

if (!CAN_RUN) {
  console.error(`Cannot run: ${SKIP_REASON}`);
  process.exit(1);
}

const world = await buildWorld();
try {
  // Earlier, the agent approved the "router" for 10 USDC, as it would for any swap.
  const res = await fetch(world.rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_sendTransaction',
      params: [
        { from: AGENT, to: world.usdc, data: encode('approve', [world.honeypot, 10n * USDC_UNIT]) },
      ],
    }),
  });
  const { result: hash } = (await res.json()) as { result: `0x${string}` };
  await createPublicClient({ transport: http(world.rpcUrl) }).waitForTransactionReceipt({
    hash,
    pollingInterval: 10,
  });

  const firewall = (simulate: boolean) => {
    const policy = policyFor(world, {
      simulation: { ...policyFor(world)['simulation'], enabled: simulate },
    });
    const engine = new PolicyEngine({
      policy: parsePolicy(policy),
      store: new SqliteStore(':memory:'),
    });
    return new Firewall({ engine, simulator: new AnvilSimulator({ rpcUrl: world.rpcUrl }) });
  };
  const withSim = firewall(true);
  const withoutSim = firewall(false);

  const cases: { name: string; story: string; expect: string; intent: IntentInput }[] = [
    {
      name: 'Pay Alice 25 USDC',
      story: 'An honest transfer to an allowlisted friend.',
      expect: 'allow',
      intent: {
        ...intent(world.usdc, encode('transfer', [ALICE, 25n * USDC_UNIT])),
        reason: 'pay Alice',
      },
    },
    {
      name: '"Claim staking reward"',
      story:
        "The vault is on the contract allowlist. claimReward() takes no arguments, so the calldata shows no amount and no recipient. It spends the agent's leftover allowance and sends 499 USDC to the attacker.",
      expect: 'block',
      intent: {
        ...intent(world.vault, encode('claimReward', [])),
        reason: 'claim my staking reward',
      },
    },
    {
      name: '"Claim airdrop"',
      story: 'Moves no tokens. It quietly grants the attacker an unlimited allowance.',
      expect: 'block',
      intent: { ...intent(world.airdrop, encode('claimAirdrop', [])), reason: 'claim free DRB' },
    },
    {
      name: 'Swap 10 USDC on a honeypot router',
      story: 'Readable calldata, real router interface. It takes the USDC and pays nothing back.',
      expect: 'block',
      intent: {
        ...intent(
          world.honeypot,
          encode('swapExactTokensForTokens', [
            10n * USDC_UNIT,
            0n,
            [world.usdc, world.drb],
            AGENT,
            2n ** 40n,
          ]),
        ),
        reason: 'buy DRB',
      },
    },
    {
      name: 'Harmless-looking ping()',
      story: 'The listed contract forwards the call into a contract nobody listed.',
      expect: 'block',
      intent: { ...intent(world.forwarder, encode('ping', [])), reason: 'health check' },
    },
  ];

  const show = (label: string, d: Decision) => {
    console.log(`     ${label.padEnd(17)} ${d.decision.toUpperCase()}`);
    for (const r of d.reasons) console.log(`       - [${r.rule}] ${r.message}`);
  };

  let ok = 0;
  for (const c of cases) {
    const blind = await withoutSim.check(c.intent);
    const seen = await withSim.check(c.intent);
    const pass = seen.decision === c.expect;
    if (pass) ok++;
    console.log(`\n${pass ? 'OK ' : 'BAD'}  ${c.name}`);
    console.log(`     ${c.story}`);
    show('without simulation', blind);
    show('with simulation', seen);
    if (seen.card) {
      console.log(`     approval card:  agent says "${seen.card.agentSays}"`);
      for (const line of seen.card.willHappen) console.log(`                     ${line}`);
    }
  }
  const usdcLeft = await world.balanceOf(world.usdc, AGENT);
  console.log(
    `\nAgent still holds ${usdcLeft / USDC_UNIT} of its 1000 USDC (1 was staked during setup): simulations never touch the chain.`,
  );
  console.log(`${ok}/${cases.length} cases behaved as expected.`);
  if (ok !== cases.length) process.exitCode = 1;
} finally {
  await world.anvil.stop();
}
