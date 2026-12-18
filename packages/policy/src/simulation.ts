import type { Intent } from './schema.ts';
import type { Address, Hex, TokenId } from './util.ts';
import { hashCanonical } from './util.ts';

/**
 * What a transaction did when run on a private fork of the chain.
 *
 * Produced by @accuard/simulator and passed to `PolicyEngine.evaluate`. Balances come from the
 * token contracts themselves (`balanceOf`, `allowance`) before and after; logs and the call trace
 * are used only to discover which tokens, spenders and recipients to look at.
 */
export interface SimulationOk {
  status: 'ok';
  /** Must equal the engine's hash of the intent, or the result is refused. */
  intentHash: Hex;
  reverted: boolean;
  revertReason: string | null;
  /** The fork block the transaction ran on top of. */
  blockNumber: bigint;
  gasUsed: bigint;
  native: {
    before: bigint;
    after: bigint;
    gasCost: bigint;
    /**
     * What the wallet really holds at `blockNumber`. `before` can be higher: a wallet that cannot
     * cover the worst-case gas is topped up inside the simulation so the transaction can run.
     * Left out by simulators that never top up; `before` is then the real balance.
     */
    balance?: bigint;
  };
  tokens: { token: Address; before: bigint; after: bigint }[];
  /** Value leaving the agent: ERC-20 `Transfer` logs, and native value in the call trace. */
  transfersOut: { token: TokenId; to: Address; amount: bigint }[];
  transfersIn: { token: TokenId; from: Address; amount: bigint }[];
  /** NFTs (ERC-721 `Transfer` with an indexed id) leaving the agent. */
  nftTransfersOut: { token: Address; to: Address; tokenId: bigint }[];
  approvals: {
    token: Address;
    spender: Address;
    before: bigint;
    after: bigint;
    kind: 'erc20' | 'permit2';
  }[];
  operatorApprovals: { token: Address; operator: Address; before: boolean; after: boolean }[];
  /**
   * Every contract that ran code as part of the transaction (CALL, DELEGATECALL, CALLCODE,
   * CREATE). Static calls are left out: they cannot change state. `null` if the node did not
   * return a call trace.
   */
  callees: Address[] | null;
  durationMs: number;
}

export interface SimulationFailed {
  status: 'failed';
  intentHash: Hex;
  reason: 'timeout' | 'rpc-error' | 'unsupported';
  message: string;
  durationMs: number;
}

export type Simulation = SimulationOk | SimulationFailed;

/** Hash of the fields that would be signed. Equal intents always give equal hashes. */
export function hashIntent(
  intent: Pick<Intent, 'chainId' | 'from' | 'to' | 'value' | 'data'>,
): Hex {
  return hashCanonical({
    chainId: intent.chainId,
    from: intent.from,
    to: intent.to,
    value: intent.value,
    data: intent.data,
  });
}

/** Net amount of each token the agent lost in the simulation. Native excludes gas. */
export function simulatedOutflows(sim: SimulationOk): Map<TokenId, bigint> {
  const out = new Map<TokenId, bigint>();
  const nativeLoss = sim.native.before - sim.native.after - sim.native.gasCost;
  if (nativeLoss > 0n) out.set('native', nativeLoss);
  for (const t of sim.tokens) if (t.before > t.after) out.set(t.token, t.before - t.after);
  return out;
}

/** Net amount of each token the agent gained in the simulation. */
export function simulatedInflows(sim: SimulationOk): Map<TokenId, bigint> {
  const out = new Map<TokenId, bigint>();
  const nativeGain = sim.native.after + sim.native.gasCost - sim.native.before;
  if (nativeGain > 0n) out.set('native', nativeGain);
  for (const t of sim.tokens) if (t.after > t.before) out.set(t.token, t.after - t.before);
  return out;
}
