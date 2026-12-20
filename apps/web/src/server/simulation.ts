import 'server-only';
import { AnvilSimulator, anvilInstalled, startAnvil } from '@accuard/simulator';
import type { AnvilInstance, Simulator } from '@accuard/simulator';

/** Robinhood Chain (4663). The fork copies it; the simulator only ever talks to the fork. */
export const DEFAULT_FORK_URL = 'https://rpc.mainnet.chain.robinhood.com';
/** The chain the fork is expected to be: a new workspace's policy is for this one. */
export const FORK_CHAIN_ID = 4663;

/**
 * A fork URL from a provider carries a key, in its path or its query. Anvil and the RPC name
 * the URL in their errors, and errors are shown to visitors: this takes every part of the URL
 * that could be the key out of a text.
 */
export function redactor(forkUrl: string): (text: string) => string {
  const secrets = new Set<string>([forkUrl]);
  try {
    const url = new URL(forkUrl);
    secrets.add(url.href);
    for (const part of [
      ...url.pathname.split('/'),
      ...url.searchParams.values(),
      url.search.slice(1),
      url.username,
      url.password,
    ]) {
      if (part.length >= 8) secrets.add(part);
    }
  } catch {
    // Not a URL: the whole text is still taken out.
  }
  const longestFirst = [...secrets].filter(Boolean).sort((a, b) => b.length - a.length);
  return (text) => longestFirst.reduce((out, secret) => out.split(secret).join('[redacted]'), text);
}

/** `value` with every string in it passed through `redact`. */
function redacted<T>(value: T, redact: (text: string) => string): T {
  if (typeof value === 'string') return redact(value) as T;
  if (Array.isArray(value)) return value.map((item) => redacted(item, redact)) as T;
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redacted(item, redact)]),
    ) as T;
  }
  return value;
}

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
 * Off unless ACCUARD_WEB_SIMULATION=1 and anvil is installed. The fork listens on 127.0.0.1 only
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
    return this.#env['ACCUARD_WEB_FORK_URL'] || DEFAULT_FORK_URL;
  }

  status(): SimulationStatus {
    if (this.#env['ACCUARD_WEB_SIMULATION'] !== '1') {
      return {
        available: false,
        reason:
          'Simulation is switched off on this server (ACCUARD_WEB_SIMULATION is not 1). Decisions are made from the calldata alone.',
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
      return { available: false, reason: 'ACCUARD_WEB_FORK_URL is not a valid URL.' };
    }
    if (url.protocol !== 'https:') {
      return { available: false, reason: 'ACCUARD_WEB_FORK_URL must be an https URL.' };
    }
    if (this.#lastError && Date.now() - this.#failedAt < RETRY_AFTER_FAILURE_MS) {
      return {
        available: false,
        reason: `The private fork failed to start (${this.#lastError}). It will be retried shortly.`,
      };
    }
    return {
      available: true,
      reason: `Transactions can be run on a private anvil fork of Robinhood Chain (${url.host}) before the rules judge them.`,
    };
  }

  /** The shared simulator, starting the fork on first use. */
  async simulator(): Promise<AnvilSimulator> {
    if (!this.status().available) throw new SimulationUnavailable(this.status().reason);
    if (!this.#starting) {
      this.#starting = this.#start().catch((error: unknown) => {
        this.#starting = null;
        this.#failedAt = Date.now();
        this.#lastError = redactor(this.forkUrl)(
          error instanceof Error ? error.message : 'unknown error',
        ).slice(0, 200);
        throw new SimulationUnavailable(
          `The private fork could not be started: ${this.#lastError}`,
        );
      });
    }
    return this.#starting;
  }

  /** Run `fn` with the simulator, at most MAX_CONCURRENT at a time across the process. */
  async run<T>(fn: (simulator: Simulator) => Promise<T>): Promise<T> {
    if (this.#inFlight >= MAX_CONCURRENT) {
      throw new SimulationBusy('The simulator is busy. Try again in a moment.');
    }
    this.#inFlight++;
    try {
      const simulator = await this.simulator();
      // What a simulation says ends up in the decision and the audit log, which visitors read.
      const redact = redactor(this.forkUrl);
      return await fn({
        simulate: async (...args) => redacted(await simulator.simulate(...args), redact),
      });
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
