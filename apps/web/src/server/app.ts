import 'server-only';
import type { BenchDTO } from '../lib/types.ts';
import { feedConfig, idleMinutes, intFromEnv } from './config.ts';
import type { FeedConfig } from './config.ts';
import { MemoryDashboardStore, createDashboard } from '../dashboard/core.ts';
import { defaultPolicyText } from './defaultPolicy.ts';
import { Holders, rpcReader, tokenConfig } from './holder.ts';
import type { ChainReader } from './holder.ts';
import { RateLimiter } from './rateLimit.ts';
import { AgentRegistry } from './registry.ts';
import { SimulationManager } from './simulation.ts';
import { WorkspaceRegistry } from './workspace.ts';

export interface AppConfig {
  maxSessions: number;
  idleMs: number;
  maxOpsPerWorkspace: number;
  /** The same cap for a workspace whose wallet holds the token. */
  maxOpsPerHolder: number;
  /** The hosted threat feed holders can make a key for, or null while none is set. */
  feed: FeedConfig | null;
  secureCookies: boolean;
}

/** Everything the server keeps in memory: workspaces, rate limits, the shared fork. */
export interface App {
  config: AppConfig;
  env: NodeJS.ProcessEnv;
  registry: WorkspaceRegistry;
  simulation: SimulationManager;
  holders: Holders;
  /** Reads the token from the chain. */
  chain: ChainReader;
  agents: AgentRegistry;
  /**
   * The holder dashboard, kept in this process's memory. The hosted app's Worker answers
   * /api/dashboard itself, from storage that outlives a restart; this one serves development
   * and an app run on its own.
   */
  dashboard: { fetch(request: Request): Promise<Response> };
  /**
   * The secret of the state endpoints (ACCUARD_WEB_INTERNAL_TOKEN), which let whatever runs this
   * server keep the registry across restarts. Null: those endpoints do not exist.
   */
  internalToken: string | null;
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
    feed: feedConfig(env),
    secureCookies:
      env['ACCUARD_WEB_COOKIE_SECURE'] === '0'
        ? false
        : env['ACCUARD_WEB_COOKIE_SECURE'] === '1' || env['NODE_ENV'] === 'production',
  };
  const token = tokenConfig(env);
  const reader = chain ?? rpcReader(token);
  const holders = new Holders(token, reader, clock);
  const internalToken = env['ACCUARD_WEB_INTERNAL_TOKEN'] || null;
  if (internalToken !== null && internalToken.length < 32) {
    throw new Error('ACCUARD_WEB_INTERNAL_TOKEN must be at least 32 characters');
  }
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
    chain: reader,
    agents: new AgentRegistry(
      token,
      reader,
      { maxPerOwner: 5, maxListings: 2000, kept: internalToken !== null },
      clock,
    ),
    internalToken,
    dashboard: createDashboard({
      store: new MemoryDashboardStore(),
      minBalance: token.minBalance,
      balanceOf: (owner) => reader.balanceOf(owner),
      clock: () => Math.floor(clock() / 1000),
    }),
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
