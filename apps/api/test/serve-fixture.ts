/**
 * Starts the real API on a local anvil chain and prints one JSON line with what a client needs.
 * The Python package's end-to-end tests run against this, so they exercise the same server an
 * agent would use. It stops when stdin closes.
 *
 *   node apps/api/test/serve-fixture.ts
 */
import type { AddressInfo } from 'node:net';
import { Accuard } from '@accuard/sdk';
import { privateKeyToAccount } from 'viem/accounts';
import {
  ALICE,
  ATTACKER,
  CAN_RUN,
  CHAIN_ID,
  SKIP_REASON,
  buildWorld,
  policyFor,
} from '../../../packages/simulator/test/fixture.ts';
import { createApi, hashKey } from '../src/index.ts';

// Anvil's well-known test account #1. It only ever holds test tokens on a throwaway chain.
const AGENT_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d';
const AGENT_API_KEY = 'ac_agt_test-key-for-the-agent-0001';
const OWNER_API_KEY = 'ac_own_test-key-for-the-owner-0001';

if (!CAN_RUN) {
  console.log(JSON.stringify({ skip: SKIP_REASON }));
  process.exit(0);
}

const world = await buildWorld();
const accuard = await Accuard.create({
  policy: policyFor(world),
  store: ':memory:',
  rpcUrl: world.rpcUrl,
  forkRpcUrl: world.rpcUrl,
  simulationTimeoutMs: 5000,
  account: privateKeyToAccount(AGENT_KEY),
});
const id = accuard.engine.policy.agentId;
const server = createApi({
  agents: new Map([[id, accuard]]),
  keys: [
    { agentId: id, role: 'agent', sha256: hashKey(AGENT_API_KEY) },
    { agentId: id, role: 'owner', sha256: hashKey(OWNER_API_KEY) },
  ],
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));

console.log(
  JSON.stringify({
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    agentKey: AGENT_API_KEY,
    ownerKey: OWNER_API_KEY,
    agentAddress: accuard.agentAddress,
    chainId: CHAIN_ID,
    usdc: world.usdc,
    alice: ALICE,
    attacker: ATTACKER,
  }),
);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  server.close();
  accuard.close();
  await world.anvil.stop();
  process.exit(0);
}
process.stdin.on('end', () => void stop());
process.stdin.on('close', () => void stop());
process.stdin.resume();
process.on('SIGTERM', () => void stop());
process.on('SIGINT', () => void stop());
