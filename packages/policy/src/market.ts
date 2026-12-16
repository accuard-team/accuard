import type { Address, Hex } from './util.ts';

/**
 * What the firewall read from the chain about the tokens an intent touches, at one block.
 * Produced by @accuard/market before the engine runs (the engine stays synchronous), and bound
 * to the intent by hash like a simulation.
 */
export interface FeedReading {
  feed: Address;
  /** `latestRoundData().answer`; for stock tokens this already includes the multiplier. */
  answer: bigint;
  decimals: number;
  /** `latestRoundData().updatedAt`, seconds. */
  updatedAt: number;
}

export interface TokenReading {
  token: Address;
  symbol: string | null;
  name: string | null;
  decimals: number | null;
  /** ERC-8056 and Robinhood's pause flag. `null` when the token does not have them. */
  stock: {
    /** `null` when `oraclePaused()` could not be read. */
    oraclePaused: boolean | null;
    uiMultiplier: bigint;
    newUIMultiplier: bigint;
    /** Seconds. When `newUIMultiplier` takes over (or took over) from the old one. */
    effectiveAt: number;
  } | null;
  /** Timestamp (seconds) of the block that created the contract, when it was looked up. */
  createdAt: number | null;
}

export interface MarketOk {
  status: 'ok';
  intentHash: Hex;
  blockNumber: bigint;
  /** Seconds. All chain-time comparisons (feed age, multiplier timing) use this, not the wall clock. */
  blockTimestamp: number;
  tokens: TokenReading[];
  feeds: FeedReading[];
}

export interface MarketFailed {
  status: 'failed';
  intentHash: Hex;
  reason: 'timeout' | 'rpc-error' | 'unsupported';
  message: string;
}

export type MarketData = MarketOk | MarketFailed;

/** 18-decimal fixed point: 1e18 is a multiplier of 1.0. */
export const MULTIPLIER_ONE = 10n ** 18n;
