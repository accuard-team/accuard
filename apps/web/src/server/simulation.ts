import 'server-only';
import { AnvilSimulator, anvilInstalled, startAnvil } from '@drawlet/simulator';
import type { AnvilInstance } from '@drawlet/simulator';

/** Robinhood Chain testnet. The fork copies it; the simulator only ever talks to the fork. */
export const DEFAULT_FORK_URL = 'https://rpc.testnet.chain.robinhood.com';

const START_TIMEOUT_MS = 20_000;
const WARM_UP_TIMEOUT_MS = 30_000;
const SIMULATION_TIMEOUT_MS = 5_000;
const RETRY_AFTER_FAILURE_MS = 60_000;
const MAX_CONCURRENT = 2;

export interface SimulationStatus {
  available: boolean;
  /** Plain-language explanation for the UI. */
  reason: string;
}

export class SimulationUnavailable extends Error {}
export class SimulationBusy extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000} s`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * One private anvil fork per server process, started on first use and warmed up once.
 *
 * Off unless DRAWLET_WEB_SIMULATION=1 and anvil is installed. The fork listens on 127.0.0.1 only
 * (see startAnvil); the simulator never sends anything to the public RPC itself.
 */
export class SimulationManager {
  readonly #env: NodeJS.ProcessEnv;
  #starting: Promise<AnvilSimulator> | null = null;
  #anvil: AnvilInstance | null = null;
  #failedAt = 0;
  #lastError: string | null = null;
  #inFlight = 0;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.#env = env;
  }

  get forkUrl(): string {
    return this.#env['DRAWLET_WEB_FORK_URL'] || DEFAULT_FORK_URL;
  }

  status(): SimulationStatus {
    if (this.#env['DRAWLET_WEB_SIMULATION'] !== '1') {
      return {
        available: false,
        reason:
          'Simulation is switched off on this server (DRAWLET_WEB_SIMULATION is not 1). Decisions are made from the calldata alone.',
      };
    }
    if (!anvilInstalled()) {
      return {
        available: false,
        reason:
          'Simulation is enabled, but anvil (Foundry) was not found on the server ($ANVIL_PATH or ~/.foundry/bin). Decisions are made from the calldata alone.',
      };
    }
    let url: URL;
    try {
      url = new URL(this.forkUrl);
    } catch {
      return { available: false, reason: 'DRAWLET_WEB_FORK_URL is not a valid URL.' };
    }
    if (url.protocol !== 'https:') {
      return { available: false, reason: 'DRAWLET_WEB_FORK_URL must be an https URL.' };
    }
    if (this.#lastError && Date.now() - this.#failedAt < RETRY_AFTER_FAILURE_MS) {
      return {
        available: false,
        reason: `The private fork failed to start (${this.#lastError}). It will be retried shortly.`,
      };
    }
    return {
      available: true,
      reason: `Transactions can be run on a private anvil fork of Robinhood Chain testnet (${url.host}) before the rules judge them.`,
    };
  }

  /** The shared simulator, starting the fork on first use. */
  async simulator(): Promise<AnvilSimulator> {
    if (!this.status().available) throw new SimulationUnavailable(this.status().reason);
    if (!this.#starting) {
      this.#starting = this.#start().catch((error: unknown) => {
        this.#starting = null;
        this.#failedAt = Date.now();
        this.#lastError = error instanceof Error ? error.message.slice(0, 200) : 'unknown error';
        throw new SimulationUnavailable(
          `The private fork could not be started: ${this.#lastError}`,
        );
      });
    }
    return this.#starting;
  }

  /** Run `fn` with the simulator, at most MAX_CONCURRENT at a time across the process. */
  async run<T>(fn: (simulator: AnvilSimulator) => Promise<T>): Promise<T> {
    if (this.#inFlight >= MAX_CONCURRENT) {
      throw new SimulationBusy('The simulator is busy. Try again in a moment.');
    }
    this.#inFlight++;
    try {
      const simulator = await this.simulator();
      return await fn(simulator);
    } finally {
      this.#inFlight--;
    }
  }

  async #start(): Promise<AnvilSimulator> {
    const anvil = await startAnvil({ forkUrl: this.forkUrl, startTimeoutMs: START_TIMEOUT_MS });
    this.#anvil = anvil;
    try {
      const simulator = new AnvilSimulator({ rpcUrl: anvil.url, timeoutMs: SIMULATION_TIMEOUT_MS });
      await withTimeout(simulator.warmUp(), WARM_UP_TIMEOUT_MS, 'Warming up the fork');
      this.#lastError = null;
      return simulator;
    } catch (error) {
      await anvil.stop();
      this.#anvil = null;
      throw error;
    }
  }

  async stop(): Promise<void> {
    const anvil = this.#anvil;
    this.#anvil = null;
    this.#starting = null;
    await anvil?.stop();
  }
}
