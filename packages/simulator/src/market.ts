import type { Address, FeedReading, MarketData, MarketPlan, TokenReading } from '@accuard/policy';
import { createPublicClient, parseAbi } from 'viem';
import type { PublicClient } from 'viem';
import { rpcTransport } from './rpc.ts';
import type { RpcUrls } from './rpc.ts';

/**
 * Reads what the stock rules need from the chain, all at one block: token names and symbols,
 * the ERC-8056 multiplier views, Robinhood's `oraclePaused()`, Chainlink `latestRoundData()`, and
 * (for unlisted tokens being bought) when the token contract was created.
 *
 * Never throws: a failed read gives `status: 'failed'`, which the policy treats as it says.
 */

const tokenAbi = parseAbi([
  'function symbol() view returns (string)',
  'function name() view returns (string)',
  'function decimals() view returns (uint8)',
  'function oraclePaused() view returns (bool)',
  'function uiMultiplier() view returns (uint256)',
  'function newUIMultiplier() view returns (uint256)',
  'function effectiveAt() view returns (uint256)',
]);

const feedAbi = parseAbi([
  'function decimals() view returns (uint8)',
  'function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
]);

export interface MarketReaderOptions {
  /** One RPC, or several to try in order. */
  rpcUrl: RpcUrls;
  /** Whole reading, in milliseconds. Default 2000. */
  timeoutMs?: number;
}

/** Longest string we keep from a token's `symbol()` or `name()`; longer is someone's trick. */
const MAX_TEXT = 200;

export class MarketReader {
  #client: PublicClient;
  #timeoutMs: number;
  /** Creation times never change, so they are worth keeping. */
  #createdAt = new Map<Address, number>();

  constructor(options: MarketReaderOptions) {
    this.#timeoutMs = options.timeoutMs ?? 2000;
    this.#client = createPublicClient({
      transport: rpcTransport(options.rpcUrl, { timeout: this.#timeoutMs, retryCount: 0 }),
    }) as PublicClient;
  }

  async read(plan: MarketPlan): Promise<MarketData> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<MarketData>((resolve) => {
      timer = setTimeout(
        () =>
          resolve({
            status: 'failed',
            intentHash: plan.intentHash,
            reason: 'timeout',
            message: `no answer within ${this.#timeoutMs} ms`,
          }),
        this.#timeoutMs,
      );
    });
    try {
      return await Promise.race([this.#read(plan), timeout]);
    } catch (error) {
      return {
        status: 'failed',
        intentHash: plan.intentHash,
        reason: 'rpc-error',
        message: (error as Error).message.split('\n')[0] ?? 'unknown error',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async #read(plan: MarketPlan): Promise<MarketData> {
    const block = await this.#client.getBlock({ blockTag: 'latest' });
    const blockNumber = block.number;
    const [tokens, feeds] = await Promise.all([
      Promise.all(plan.tokens.map((t) => this.#token(t, blockNumber, plan.creation.includes(t)))),
      Promise.all(plan.feeds.map((f) => this.#feed(f, blockNumber))),
    ]);
    const missing = plan.feeds.filter((_, i) => feeds[i] === null);
    if (missing.length) {
      return {
        status: 'failed',
        intentHash: plan.intentHash,
        reason: 'rpc-error',
        message: `could not read price feed ${missing.join(', ')}`,
      };
    }
    return {
      status: 'ok',
      intentHash: plan.intentHash,
      blockNumber,
      blockTimestamp: Number(block.timestamp),
      tokens,
      feeds: feeds as FeedReading[],
    };
  }

  /** One view call; `null` if the contract does not have it or it reverts. */
  async #call<T>(
    address: Address,
    abi: typeof tokenAbi | typeof feedAbi,
    functionName: string,
    blockNumber: bigint,
  ) {
    try {
      return (await this.#client.readContract({
        address,
        abi,
        functionName,
        blockNumber,
      } as never)) as T;
    } catch {
      return null;
    }
  }

  async #token(token: Address, blockNumber: bigint, wantCreation: boolean): Promise<TokenReading> {
    const view = <T>(fn: string) => this.#call<T>(token, tokenAbi, fn, blockNumber);
    const [symbol, name, decimals, paused, multiplier, next, effectiveAt, createdAt] =
      await Promise.all([
        view<string>('symbol'),
        view<string>('name'),
        view<number>('decimals'),
        view<boolean>('oraclePaused'),
        view<bigint>('uiMultiplier'),
        view<bigint>('newUIMultiplier'),
        view<bigint>('effectiveAt'),
        wantCreation ? this.#creationTime(token, blockNumber) : Promise.resolve(null),
      ]);
    const isStock = multiplier !== null && next !== null && effectiveAt !== null;
    return {
      token,
      symbol: symbol === null ? null : symbol.slice(0, MAX_TEXT),
      name: name === null ? null : name.slice(0, MAX_TEXT),
      decimals,
      stock: isStock
        ? {
            oraclePaused: paused,
            uiMultiplier: multiplier,
            newUIMultiplier: next,
            effectiveAt: Number(
              effectiveAt > BigInt(Number.MAX_SAFE_INTEGER)
                ? BigInt(Number.MAX_SAFE_INTEGER)
                : effectiveAt,
            ),
          }
        : null,
      createdAt,
    };
  }

  async #feed(feed: Address, blockNumber: bigint): Promise<FeedReading | null> {
    const [decimals, round] = await Promise.all([
      this.#call<number>(feed, feedAbi, 'decimals', blockNumber),
      this.#call<readonly [bigint, bigint, bigint, bigint, bigint]>(
        feed,
        feedAbi,
        'latestRoundData',
        blockNumber,
      ),
    ]);
    if (decimals === null || round === null) return null;
    return { feed, answer: round[1], decimals, updatedAt: Number(round[3]) };
  }

  /**
   * Timestamp of the first block where `token` has code, by binary search over `eth_getCode`
   * (about 25 calls on a busy chain; cached). `null` if the node cannot answer historical
   * queries (not an archive node) or the search fails.
   */
  async #creationTime(token: Address, head: bigint): Promise<number | null> {
    const known = this.#createdAt.get(token);
    if (known !== undefined) return known;
    try {
      const hasCode = async (n: bigint) => {
        const code = await this.#client.getCode({ address: token, blockNumber: n });
        return code !== undefined && code !== '0x';
      };
      if (!(await hasCode(head))) return null;
      let lo = 0n;
      let hi = head;
      // Invariant: code at `hi`. Find the smallest such block.
      if (await hasCode(lo)) hi = lo;
      while (hi - lo > 1n) {
        const mid = (lo + hi) / 2n;
        if (await hasCode(mid)) hi = mid;
        else lo = mid;
      }
      const block = await this.#client.getBlock({ blockNumber: hi });
      const at = Number(block.timestamp);
      this.#createdAt.set(token, at);
      return at;
    } catch {
      return null;
    }
  }
}
