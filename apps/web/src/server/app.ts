import 'server-only';
import type { BenchDTO } from '../lib/types.ts';
import { idleMinutes, intFromEnv } from './config.ts';
import { defaultPolicyText } from './defaultPolicy.ts';
import { RateLimiter } from './rateLimit.ts';
import { SimulationManager } from './simulation.ts';
import { WorkspaceRegistry } from './workspace.ts';

export interface AppConfig {
  maxSessions: number;
  idleMs: number;
  maxOpsPerWorkspace: number;
  secureCookies: boolean;
}

/** Everything the server keeps in memory: workspaces, rate limits, the shared fork. */
export interface App {
  config: AppConfig;
  env: NodeJS.ProcessEnv;
  registry: WorkspaceRegistry;
  simulation: SimulationManager;
  limits: {
    /** Per client address (only meaningful behind a trusted proxy). */
    perClient: RateLimiter;
    /** All clients together. */
    global: RateLimiter;
    perSession: RateLimiter;
    /** New workspaces, per client address and overall, so nobody can churn others out. */
    newSessionPerClient: RateLimiter;
    newSessionGlobal: RateLimiter;
  };
  benchCache: BenchDTO | null;
}

export function createApp(
  env: NodeJS.ProcessEnv = process.env,
  clock: () => number = Date.now,
): App {
  const simulation = new SimulationManager(env);
  const config: AppConfig = {
    maxSessions: intFromEnv(env, 'DRAWLET_WEB_MAX_SESSIONS', 200, 1, 100_000),
    idleMs: idleMinutes(env) * 60_000,
    maxOpsPerWorkspace: 2000,
    secureCookies:
      env['DRAWLET_WEB_COOKIE_SECURE'] === '0'
        ? false
        : env['DRAWLET_WEB_COOKIE_SECURE'] === '1' || env['NODE_ENV'] === 'production',
  };
  return {
    config,
    env,
    registry: new WorkspaceRegistry({
      maxSessions: config.maxSessions,
      idleMs: config.idleMs,
      // Decided when each workspace is made, so a fork that failed to start is reflected.
      initialPolicyText: () => defaultPolicyText(simulation.status().available),
      clock,
    }),
    simulation,
    limits: {
      perClient: new RateLimiter({ capacity: 120, refillPerSecond: 2, clock }),
      global: new RateLimiter({ capacity: 600, refillPerSecond: 20, clock }),
      perSession: new RateLimiter({ capacity: 60, refillPerSecond: 1, clock }),
      newSessionPerClient: new RateLimiter({ capacity: 20, refillPerSecond: 1 / 30, clock }),
      newSessionGlobal: new RateLimiter({ capacity: 100, refillPerSecond: 1, clock }),
    },
    benchCache: null,
  };
}

const KEY = Symbol.for('drawlet.web.app');

/**
 * The process-wide app. Kept on globalThis so that every route bundle (and development hot
 * reloads) share one set of workspaces instead of each getting its own copy.
 */
export function getApp(): App {
  const holder = globalThis as unknown as Record<symbol, App | undefined>;
  holder[KEY] ??= createApp();
  return holder[KEY];
}
