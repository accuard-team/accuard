import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Accuard } from '@accuard/sdk';
import { privateKeyToAccount } from 'viem/accounts';
import { z } from 'zod';
import type { ApiKey } from './server.ts';

/**
 * Server config (JSON). Paths are relative to the config file. Private keys are never in the
 * file: each agent names the environment variable that holds its key.
 */
export const configSchema = z.strictObject({
  listen: z.strictObject({
    host: z.string().default('127.0.0.1'),
    port: z.number().int().min(0).max(65_535).default(8787),
  }),
  agents: z
    .array(
      z.strictObject({
        policy: z.string(),
        store: z.string(),
        rpcUrl: z.string().url(),
        /** A private fork you run yourself. It stays at its first block, so restart it often. */
        forkRpcUrl: z.string().url().optional(),
        /** Or: the chain to copy, and Accuard runs the fork and keeps it fresh. Needs anvil. */
        forkUrl: z.string().url().optional(),
        simulationTimeoutMs: z.number().int().min(100).max(60_000).optional(),
        marketRpcUrl: z.string().url().optional(),
        stockRegistry: z.string().optional(),
        /** Name of the environment variable holding the agent's private key. Omit for check-only. */
        accountKeyEnv: z
          .string()
          .regex(/^[A-Z][A-Z0-9_]{0,63}$/)
          .optional(),
      }),
    )
    .min(1)
    .max(100),
  keys: z
    .array(
      z.strictObject({
        agentId: z.string().min(1).max(100),
        role: z.enum(['agent', 'owner']),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
      }),
    )
    .min(1),
});

export type ServerConfig = z.infer<typeof configSchema>;

/** Read and check the config file, with errors a person can act on. Starts nothing. */
export function readConfig(path: string): ServerConfig {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    throw new Error(
      code === 'ENOENT'
        ? `there is no config file at ${path}`
        : `could not read ${path}: ${(error as Error).message}`,
    );
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${(error as Error).message}`);
  }
  const parsed = configSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '(top)'}: ${i.message}`);
    throw new Error(`${path} is not a valid server config:\n  - ${issues.join('\n  - ')}`);
  }
  return parsed.data;
}

export interface LoadOptions {
  /** Progress for a person watching startup, such as "Copying the chain from ...". */
  log?: (line: string) => void;
}

export async function loadConfig(
  path: string,
  env: NodeJS.ProcessEnv = process.env,
  options: LoadOptions = {},
) {
  const base = dirname(resolve(path));
  const config = readConfig(path);
  const at = (p: string) => resolve(base, p);
  const agents = new Map<string, Accuard>();
  for (const a of config.agents) {
    let account;
    if (a.accountKeyEnv) {
      const key = env[a.accountKeyEnv];
      if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
        throw new Error(`environment variable ${a.accountKeyEnv} does not hold a private key`);
      }
      account = privateKeyToAccount(key as `0x${string}`);
    }
    if (a.forkUrl) options.log?.(`Copying the chain from ${redactUrl(a.forkUrl)} for simulation…`);
    const accuard = await Accuard.create({
      policy: at(a.policy),
      store: a.store === ':memory:' ? a.store : at(a.store),
      rpcUrl: a.rpcUrl,
      ...(a.forkRpcUrl ? { forkRpcUrl: a.forkRpcUrl } : {}),
      ...(a.forkUrl ? { forkUrl: a.forkUrl } : {}),
      ...(a.simulationTimeoutMs ? { simulationTimeoutMs: a.simulationTimeoutMs } : {}),
      ...(a.marketRpcUrl ? { marketRpcUrl: a.marketRpcUrl } : {}),
      ...(a.stockRegistry ? { stockRegistry: at(a.stockRegistry) } : {}),
      ...(account ? { account } : {}),
    });
    const id = accuard.engine.policy.agentId;
    if (agents.has(id)) throw new Error(`two agents share the id ${id}`);
    agents.set(id, accuard);
  }
  return { listen: config.listen, agents, keys: config.keys as ApiKey[] };
}

/**
 * A URL safe to print: no user, password or query, and long path parts (often API keys) cut
 * short. `https://x.alchemy.com/v2/abcdef0123456789abcdef` -> `https://x.alchemy.com/v2/abcd…`.
 */
export function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname
      .split('/')
      .map((part) => (part.length > 16 ? `${part.slice(0, 4)}…` : part))
      .join('/');
    return `${u.protocol}//${u.host}${path === '/' ? '' : path}`;
  } catch {
    return '(not a URL)';
  }
}
