import { encodeFunctionData, parseAbi } from 'viem';
import { PolicyEngine, SqliteStore, parsePolicy } from '../src/index.ts';
import type { Address, Hex, IntentInput, PolicyStore } from '../src/index.ts';

export const CHAIN = 46630;
export const AGENT: Address = '0xa11ce00000000000000000000000000000000001';
export const ALICE: Address = '0xa11ce00000000000000000000000000000000002';
export const ATTACKER: Address = '0xbad0000000000000000000000000000000000bad';
export const STRANGER: Address = '0x5555555555555555555555555555555555555555';
export const USDC: Address = '0x1111111111111111111111111111111111111111';
export const FAKE_TOKEN: Address = '0x2222222222222222222222222222222222222222';
export const NFT: Address = '0x6666666666666666666666666666666666666666';
export const ROUTER: Address = '0x3333333333333333333333333333333333333333';
export const PERMIT2: Address = '0x4444444444444444444444444444444444444444';
export const UNKNOWN_CONTRACT: Address = '0x7777777777777777777777777777777777777777';

export const USDC_UNIT = 1_000_000n; // 6 decimals
export const ETH = 10n ** 18n;
export const MAX_UINT = 2n ** 256n - 1n;

export const abi = parseAbi([
  'function transfer(address to, uint256 amount)',
  'function approve(address spender, uint256 amount)',
  'function transferFrom(address from, address to, uint256 amount)',
  'function increaseAllowance(address spender, uint256 added)',
  'function setApprovalForAll(address operator, bool approved)',
  'function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)',
  'function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) payable',
  'function execute(bytes commands, bytes[] inputs, uint256 deadline) payable',
  'function claimReward()',
  'function stake(uint256 amount)',
]);

export const permit2Abi = parseAbi([
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
]);

export const data = {
  transfer: (to: Address, amount: bigint): Hex =>
    encodeFunctionData({ abi, functionName: 'transfer', args: [to, amount] }),
  approve: (spender: Address, amount: bigint): Hex =>
    encodeFunctionData({ abi, functionName: 'approve', args: [spender, amount] }),
  transferFrom: (from: Address, to: Address, amount: bigint): Hex =>
    encodeFunctionData({ abi, functionName: 'transferFrom', args: [from, to, amount] }),
  increaseAllowance: (spender: Address, amount: bigint): Hex =>
    encodeFunctionData({ abi, functionName: 'increaseAllowance', args: [spender, amount] }),
  setApprovalForAll: (operator: Address, approved: boolean): Hex =>
    encodeFunctionData({ abi, functionName: 'setApprovalForAll', args: [operator, approved] }),
  permit2Approve: (token: Address, spender: Address, amount: bigint): Hex =>
    encodeFunctionData({
      abi: permit2Abi,
      functionName: 'approve',
      args: [token, spender, amount, 1_900_000_000],
    }),
  swapV2: (amountIn: bigint, path: Address[], to: Address): Hex =>
    encodeFunctionData({
      abi,
      functionName: 'swapExactTokensForTokens',
      args: [amountIn, 0n, path, to, 1_900_000_000n],
    }),
  swapV3: (tokenIn: Address, tokenOut: Address, amountIn: bigint, recipient: Address): Hex =>
    encodeFunctionData({
      abi,
      functionName: 'exactInputSingle',
      args: [
        {
          tokenIn,
          tokenOut,
          fee: 3000,
          recipient,
          amountIn,
          amountOutMinimum: 0n,
          sqrtPriceLimitX96: 0n,
        },
      ],
    }),
  universalRouter: (): Hex =>
    encodeFunctionData({
      abi,
      functionName: 'execute',
      args: ['0x0b00', ['0x1234', '0x5678'], 1_900_000_000n],
    }),
  claimReward: (): Hex => encodeFunctionData({ abi, functionName: 'claimReward' }),
  stake: (amount: bigint): Hex =>
    encodeFunctionData({ abi, functionName: 'stake', args: [amount] }),
};

export function basePolicy(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    agentId: 'test-agent',
    agentAddress: AGENT,
    chainIds: [CHAIN],
    mode: 'enforce',
    undeterminedAmount: 'block',
    tokens: [
      {
        address: 'native',
        symbol: 'ETH',
        decimals: 18,
        maxPerTx: (ETH / 10n).toString(),
        dailyCap: (ETH / 2n).toString(),
      },
      {
        address: USDC,
        symbol: 'USDC',
        decimals: 6,
        maxPerTx: (100n * USDC_UNIT).toString(),
        dailyCap: (250n * USDC_UNIT).toString(),
      },
    ],
    addressAllowlist: { enabled: true, addresses: [{ address: ALICE, label: 'Alice' }] },
    contractAllowlist: {
      enabled: true,
      contracts: [
        { address: ROUTER, label: 'DEX router' },
        { address: PERMIT2, label: 'Permit2' },
      ],
    },
    noUnlimitedApprove: { enabled: true },
    rateLimit: { enabled: true, maxPerMinute: 100 },
    newAddressDelay: { enabled: true, delaySeconds: 0 },
    // Off here so the Phase 1 tests check one thing at a time. provenance.test.ts turns it on.
    provenance: { enabled: false, taintWindowSeconds: 7 * 86_400 },
    simulation: {
      enabled: false,
      onFailure: 'block',
      maxLossPercent: 100,
      unknownCallees: 'ignore',
      allowedCallees: [],
      resolvesUndetermined: false,
    },
  };
}

export interface Harness {
  engine: PolicyEngine;
  store: SqliteStore;
  /** Move the fake clock forward. */
  advance(ms: number): void;
}

export function setup(
  overrides: Record<string, unknown> = {},
  options: { store?: PolicyStore } = {},
): Harness {
  const store = new SqliteStore(':memory:');
  let now = 1_800_000_000_000;
  const engine = new PolicyEngine({
    policy: parsePolicy({ ...basePolicy(), ...overrides }),
    store: options.store ?? store,
    clock: () => now,
  });
  return {
    engine,
    store,
    advance(ms) {
      now += ms;
    },
  };
}

export function intent(partial: Partial<IntentInput> & { to: Address | null }): IntentInput {
  return { chainId: CHAIN, from: AGENT, value: '0', data: '0x', ...partial };
}

export const sendUsdc = (to: Address, units: bigint): IntentInput =>
  intent({ to: USDC, data: data.transfer(to, units * USDC_UNIT) });

export function codes(decision: { reasons: { code: string }[] }): string[] {
  return decision.reasons.map((r) => r.code);
}
