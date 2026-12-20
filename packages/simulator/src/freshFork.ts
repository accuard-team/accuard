import type { Address, Hex, Intent, Simulation } from '@accuard/policy';
import { startAnvil } from './anvil.ts';
import type { AnvilInstance } from './anvil.ts';
import { rpcList } from './rpc.ts';
import type { RpcUrls } from './rpc.ts';
import { AnvilSimulator } from './simulator.ts';

/** Anything that can run an intent on a copy of the chain. */
export interface Simulator {
  simulate(intent: Intent, intentHash: Hex, watchTokens?: Address[]): Promise<Simulation>;
}

export interface FreshForkOptions {
  /**
   * The chain to copy: one RPC, or several to try in order when one will not serve the copy.
   * Only state reads go there, never the transaction being considered.
   */
  forkUrl: RpcUrls;
  /** Replace the fork in the background once it is this old. Default 30 s. */
  refreshMs?: number;
  /** Never judge on a fork older than this: wait for a new one, or fail. Default 120 s. */
  maxAgeMs?: number;
  /** Time limit for one simulation. Default 15 s: a public RPC is slow on first reads. */
  timeoutMs?: number;
  /** The wallet, so its state is fetched before the first payment. */
  warmFor?: Address;
  /** Path to anvil. */
  binary?: string;
  /** Injectable clock for tests (ms). */
  clock?: () => number;
}

const ATTEMPTS = 3;

interface Fork {
  anvil: AnvilInstance;
  simulator: AnvilSimulator;
  bornAt: number;
  inFlight: number;
  retired: boolean;
}

/**
 * A simulator that keeps its private fork close to the real chain.
 *
 * An anvil fork is frozen at the block it started from. On a long-running server that means
 * judging today's payment against last week's contracts: a token that has since been switched to
 * "no selling" still looks fine. So a fork is replaced when it gets old, the new one is warmed
 * before it is used, and running simulations finish on the fork they started on.
 *
 * Forks are replaced only when there is something to simulate, so an idle server costs the RPC
 * nothing. If no new fork can be made and the old one is past `maxAgeMs`, the simulation fails,
 * and the policy's `onFailure` decides (block, by default).
 */
export class FreshForkSimulator implements Simulator {
  readonly #options: FreshForkOptions;
  readonly #refreshMs: number;
  readonly #maxAgeMs: number;
  readonly #clock: () => number;
  #current: Fork | null = null;
  #next: Promise<void> | null = null;
  #closed = false;

  private constructor(options: FreshForkOptions) {
    this.#options = options;
    this.#refreshMs = options.refreshMs ?? 30_000;
    this.#maxAgeMs = options.maxAgeMs ?? 120_000;
    this.#clock = options.clock ?? Date.now;
    if (this.#refreshMs > this.#maxAgeMs) throw new Error('refreshMs must not exceed maxAgeMs');
  }

  /** Start the first fork. Throws if the chain cannot be reached or anvil is missing. */
  static async start(options: FreshForkOptions): Promise<FreshForkSimulator> {
    const self = new FreshForkSimulator(options);
    await self.#refresh();
    return self;
  }

  async simulate(
    intent: Intent,
    intentHash: Hex,
    watchTokens: Address[] = [],
  ): Promise<Simulation> {
    const started = performance.now();
    let problem = 'no fork is running';
    if (this.#age() > this.#refreshMs) {
      const refresh = this.#refresh();
      if (this.#age() > this.#maxAgeMs) {
        await refresh.catch((error: unknown) => {
          problem = (error as Error).message.split('\n')[0]!;
        });
      } else {
        refresh.catch(() => undefined); // still fresh enough; the next call tries again
      }
    }
    const fork = this.#current;
    if (!fork || this.#closed || this.#age() > this.#maxAgeMs) {
      return {
        status: 'failed',
        intentHash,
        reason: 'rpc-error',
        message: `no up-to-date copy of the chain: ${problem}`,
        durationMs: Math.round(performance.now() - started),
      };
    }
    fork.inFlight++;
    try {
      return await fork.simulator.simulate(intent, intentHash, watchTokens);
    } finally {
      fork.inFlight--;
      if (fork.retired && fork.inFlight === 0) void fork.anvil.stop();
    }
  }

  async close(): Promise<void> {
    this.#closed = true;
    await this.#next?.catch(() => undefined);
    const fork = this.#current;
    this.#current = null;
    await fork?.anvil.stop();
  }

  #age(): number {
    return this.#current ? this.#clock() - this.#current.bornAt : Infinity;
  }

  /** Start one replacement at a time; callers share it. */
  #refresh(): Promise<void> {
    this.#next ??= this.#replace().finally(() => {
      this.#next = null;
    });
    return this.#next;
  }

  /** Public RPCs stall now and then, so a stuck start is dropped and tried again. */
  async #replace(): Promise<void> {
    const urls = rpcList(this.#options.forkUrl);
    for (let attempt = 1; ; attempt++) {
      let last: unknown;
      // Each try goes through the RPCs in order: the first that serves a copy is used.
      for (const url of urls) {
        if (this.#closed) break;
        try {
          return await this.#startFork(url);
        } catch (error) {
          last = error;
        }
      }
      if (attempt >= ATTEMPTS || this.#closed) {
        const why = last instanceof Error ? last.message.split('\n')[0] : 'closed';
        throw new Error(`could not copy the chain in ${attempt} tries: ${why}`);
      }
    }
  }

  async #startFork(forkUrl: string): Promise<void> {
    const bornAt = this.#clock(); // before starting: the fork's block is no older than this
    const anvil = await startAnvil({
      forkUrl,
      startTimeoutMs: 20_000,
      ...(this.#options.binary ? { binary: this.#options.binary } : {}),
    });
    const simulator = new AnvilSimulator({
      rpcUrl: anvil.url,
      timeoutMs: this.#options.timeoutMs ?? 15_000,
    });
    try {
      await simulator.warmUp(this.#options.warmFor);
    } catch (error) {
      await anvil.stop();
      throw error;
    }
    if (this.#closed) return anvil.stop();
    const old = this.#current;
    this.#current = { anvil, simulator, bornAt, inFlight: 0, retired: false };
    if (old) {
      old.retired = true;
      if (old.inFlight === 0) void old.anvil.stop();
    }
  }
}
