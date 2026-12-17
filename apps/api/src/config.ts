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

export async function loadConfig(path: string, env: NodeJS.ProcessEnv = process.env) {
  const base = dirname(resolve(path));
  const config = configSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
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
