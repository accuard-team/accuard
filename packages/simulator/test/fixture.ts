import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PolicyEngine, SqliteStore, parsePolicy } from '@accuard/policy';
import type { Address, Hex } from '@accuard/policy';
import { createPublicClient, encodeFunctionData, http, parseAbi } from 'viem';
import type { Abi } from 'viem';
import { AnvilSimulator, Firewall, anvilInstalled, startAnvil } from '../src/index.ts';
import type { AnvilInstance } from '../src/index.ts';

const OUT = fileURLToPath(new URL('../../../contracts/out/', import.meta.url));

export const CAN_RUN = anvilInstalled() && existsSync(`${OUT}MockERC20.sol/MockERC20.json`);
export const SKIP_REASON = 'needs anvil (Foundry) and compiled contracts: pnpm contracts:build';

/** Anvil's well-known, publicly documented dev accounts. Unlocked on a local node only. */
export const DEPLOYER: Address = '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266';
export const AGENT: Address = '0x70997970c51812dc3a010c7d01b50e0d17dc79c8';
export const ALICE: Address = '0xa11ce00000000000000000000000000000000002';
export const ATTACKER: Address = '0xbad0000000000000000000000000000000000bad';
export const CHAIN_ID = 31337;
export const USDC_UNIT = 1_000_000n;

function artifact(file: string, name: string): { abi: Abi; bytecode: Hex } {
  const json = JSON.parse(readFileSync(`${OUT}${file}/${name}.json`, 'utf8'));
  return { abi: json.abi, bytecode: json.bytecode.object };
}

export const abi = parseAbi([
  'function mint(address to, uint256 amount)',
  'function transfer(address to, uint256 amount) returns (bool)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function balanceOf(address) view returns (uint256)',
  'function stake(uint256 amount)',
  'function claimReward()',
  'function claimAirdrop()',
  'function ping()',
  'function fail()',
  'function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[])',
]);

export interface World {
  anvil: AnvilInstance;
  rpcUrl: string;
  usdc: Address;
  drb: Address;
  router: Address;
  honeypot: Address;
  vault: Address;
  airdrop: Address;
  forwarder: Address;
  helper: Address;
  balanceOf(token: Address, who: Address): Promise<bigint>;
  blockNumber(): Promise<bigint>;
}

async function rpc<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result as T;
}

/** Start anvil, deploy the fixtures, and give the agent 1000 USDC and a leftover vault allowance. */
export async function buildWorld(): Promise<World> {
  const anvil = await startAnvil();
  try {
    return await deployWorld(anvil);
  } catch (error) {
    await anvil.stop();
    throw error;
  }
}

/** Send transactions and deploy fixture contracts on a local anvil. */
export function chainTools(url: string) {
  const client = createPublicClient({ transport: http(url) });
  const send = async (from: Address, to: Address | null, data: Hex): Promise<Address | null> => {
    const tx: Record<string, string> = { from, data };
    if (to) tx['to'] = to;
    const hash = await rpc<Hex>(url, 'eth_sendTransaction', [tx]);
    const receipt = await client.waitForTransactionReceipt({ hash, pollingInterval: 10 });
    if (receipt.status !== 'success')
      throw new Error(`setup transaction failed: ${data.slice(0, 10)}`);
    return receipt.contractAddress ? (receipt.contractAddress.toLowerCase() as Address) : null;
  };
  const deploy = async (file: string, name: string, args: unknown[] = []) => {
    const { abi: a, bytecode } = artifact(file, name);
    const { encodeDeployData } = await import('viem');
    return (await send(DEPLOYER, null, encodeDeployData({ abi: a, bytecode, args })))!;
  };
  const call = (
    from: Address,
    to: Address,
    functionName: string,
    args: unknown[] = [],
    callAbi: Abi = abi,
  ) => send(from, to, encodeFunctionData({ abi: callAbi, functionName, args } as never));
  return {
    client,
    send,
    deploy,
    call,
    rpc: <T>(method: string, params: unknown[]) => rpc<T>(url, method, params),
  };
}

async function deployWorld(anvil: AnvilInstance): Promise<World> {
  const url = anvil.url;
  const { client, deploy, call } = chainTools(url);

  const usdc = await deploy('MockERC20.sol', 'MockERC20', ['USD Coin', 'USDC', 6]);
  const drb = await deploy('MockERC20.sol', 'MockERC20', ['Debt Relief Bot', 'DRB', 18]);
  const router = await deploy('MockRouter.sol', 'MockRouter', [10n ** 18n, true]);
  const honeypot = await deploy('MockRouter.sol', 'MockRouter', [10n ** 18n, false]);
  const vault = await deploy('RewardVault.sol', 'RewardVault', [usdc, ATTACKER]);
  const airdrop = await deploy('AirdropToken.sol', 'AirdropToken', [ATTACKER]);
  const helper = await deploy('Forwarder.sol', 'Helper');
  const forwarder = await deploy('Forwarder.sol', 'Forwarder', [helper]);

  await call(DEPLOYER, usdc, 'mint', [AGENT, 1000n * USDC_UNIT]);
  await call(DEPLOYER, drb, 'mint', [router, 10n ** 30n]);
  // Earlier, honest-looking use of the vault: approve 500, stake 1. 499 of allowance is left over.
  await call(AGENT, usdc, 'approve', [vault, 500n * USDC_UNIT]);
  await call(AGENT, vault, 'stake', [1n * USDC_UNIT]);

  return {
    anvil,
    rpcUrl: url,
    usdc,
    drb,
    router,
    honeypot,
    vault,
    airdrop,
    forwarder,
    helper,
    balanceOf: (token, who) =>
      client.readContract({ address: token, abi, functionName: 'balanceOf', args: [who] }),
    blockNumber: () => client.getBlockNumber(),
  };
}

export function policyFor(world: World, overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    agentId: 'sim-agent',
    agentAddress: AGENT,
    chainIds: [CHAIN_ID],
    mode: 'enforce',
    undeterminedAmount: 'needs_approval',
    tokens: [
      {
        address: 'native',
        symbol: 'ETH',
        decimals: 18,
        maxPerTx: '50000000000000000',
        dailyCap: '200000000000000000',
      },
      {
        address: world.usdc,
        symbol: 'USDC',
        decimals: 6,
        maxPerTx: '100000000',
        dailyCap: '250000000',
      },
      {
        address: world.drb,
        symbol: 'DRB',
        decimals: 18,
        maxPerTx: (10n ** 30n).toString(),
        dailyCap: (10n ** 30n).toString(),
      },
    ],
    addressAllowlist: { enabled: true, addresses: [{ address: ALICE, label: 'Alice' }] },
    // Every fixture is allowlisted on purpose: the simulation, not the allowlist, must catch them.
    contractAllowlist: {
      enabled: true,
      contracts: [
        { address: world.router, label: 'router' },
        { address: world.honeypot, label: 'router 2' },
        { address: world.vault, label: 'staking vault' },
        { address: world.airdrop, label: 'airdrop' },
        { address: world.forwarder, label: 'forwarder' },
      ],
    },
    noUnlimitedApprove: { enabled: true },
    rateLimit: { enabled: true, maxPerMinute: 1000 },
    newAddressDelay: { enabled: false, delaySeconds: 0 },
    provenance: { enabled: false, taintWindowSeconds: 86_400 },
    simulation: {
      enabled: true,
      onFailure: 'block',
      maxLossPercent: 100,
      unknownCallees: 'block',
      allowedCallees: [],
      resolvesUndetermined: true,
    },
    ...overrides,
  };
}

export function firewallFor(
  world: World,
  overrides: Record<string, unknown> = {},
  timeoutMs = 5000,
) {
  const engine = new PolicyEngine({
    policy: parsePolicy(policyFor(world, overrides)),
    store: new SqliteStore(':memory:'),
  });
  const simulator = new AnvilSimulator({ rpcUrl: world.rpcUrl, timeoutMs });
  return { firewall: new Firewall({ engine, simulator }), engine, simulator };
}

export const intent = (to: Address, data: Hex, extra: Record<string, unknown> = {}) => ({
  chainId: CHAIN_ID,
  from: AGENT,
  to,
  value: '0',
  data,
  ...extra,
});

export const encode = (functionName: string, args: unknown[] = []) =>
  encodeFunctionData({ abi, functionName, args } as never);
