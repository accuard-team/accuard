import 'server-only';
import type { BenchDTO } from '../lib/types.ts';
import { idleMinutes, intFromEnv } from './config.ts';
import { defaultPolicyText } from './defaultPolicy.ts';
import { Holders, rpcReader, tokenConfig } from './holder.ts';
import type { ChainReader } from './holder.ts';
import { RateLimiter } from './rateLimit.ts';
import { SimulationManager } from './simulation.ts';
import { WorkspaceRegistry } from './workspace.ts';

export interface AppConfig {
  maxSessions: number;
  idleMs: number;
  maxOpsPerWorkspace: number;
  /** The same cap for a workspace whose wallet holds the token. */
  maxOpsPerHolder: number;
  secureCookies: boolean;
}

/** Everything the server keeps in memory: workspaces, rate limits, the shared fork. */
export interface App {
  config: AppConfig;
  env: NodeJS.ProcessEnv;
  registry: WorkspaceRegistry;
  simulation: SimulationManager;
  holders: Holders;
  limits: {
    /** Per client address (only meaningful behind a trusted proxy). */
    perClient: RateLimiter;
    /** All clients together. */
    global: RateLimiter;
    perSession: RateLimiter;
    /** A holder's workspace draws from this bucket instead: four times the room. */
    perHolder: RateLimiter;
    /** New workspaces, per client address and overall, so nobody can churn others out. */
    newSessionPerClient: RateLimiter;
    newSessionGlobal: RateLimiter;
  };
  benchCache: BenchDTO | null;
}

export function createApp(
  env: NodeJS.ProcessEnv = process.env,
  clock: () => number = Date.now,
  chain?: ChainReader,
): App {
  const simulation = new SimulationManager(env);
  const config: AppConfig = {
    maxSessions: intFromEnv(env, 'ACCUARD_WEB_MAX_SESSIONS', 200, 1, 100_000),
    idleMs: idleMinutes(env) * 60_000,
    maxOpsPerWorkspace: 2000,
    maxOpsPerHolder: 20_000,
    secureCookies:
      env['ACCUARD_WEB_COOKIE_SECURE'] === '0'
        ? false
        : env['ACCUARD_WEB_COOKIE_SECURE'] === '1' || env['NODE_ENV'] === 'production',
  };
  const token = tokenConfig(env);
  const holders = new Holders(token, chain ?? rpcReader(token), clock);
  return {
    config,
    env,
    registry: new WorkspaceRegistry({
      maxSessions: config.maxSessions,
      idleMs: config.idleMs,
      // Decided when each workspace is made, so a fork that failed to start is reflected.
      initialPolicyText: () => defaultPolicyText(simulation.status().available),
      packsActive: (ws) => holders.current(ws.access) !== null,
      clock,
    }),
    simulation,
    holders,
    limits: {
      perClient: new RateLimiter({ capacity: 120, refillPerSecond: 2, clock }),
      global: new RateLimiter({ capacity: 600, refillPerSecond: 20, clock }),
      perSession: new RateLimiter({ capacity: 60, refillPerSecond: 1, clock }),
      perHolder: new RateLimiter({ capacity: 240, refillPerSecond: 4, clock }),
      newSessionPerClient: new RateLimiter({ capacity: 20, refillPerSecond: 1 / 30, clock }),
      newSessionGlobal: new RateLimiter({ capacity: 100, refillPerSecond: 1, clock }),
    },
    benchCache: null,
  };
}

const KEY = Symbol.for('accuard.web.app');

/**
 * The process-wide app. Kept on globalThis so that every route bundle (and development hot
 * reloads) share one set of workspaces instead of each getting its own copy.
 */
export function getApp(): App {
  const holder = globalThis as unknown as Record<symbol, App | undefined>;
  holder[KEY] ??= createApp();
  return holder[KEY];
}
