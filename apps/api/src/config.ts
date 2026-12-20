import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Accuard } from '@accuard/sdk';
import { privateKeyToAccount } from 'viem/accounts';
import { z } from 'zod';
import { ApprovalDesk } from './approvals.ts';
import type { AgentApprovals } from './approvals.ts';
import { Notifier } from './notify.ts';
import type { NotifyTarget } from './notify.ts';
import type { ApiKey } from './server.ts';

const envName = z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/);
const rpcUrls = z.union([z.string().url(), z.array(z.string().url()).min(1).max(8)]);

/** A URL a secret or a card may be sent to: https, or plain http on this machine only. */
const safeUrl = z
  .string()
  .url()
  .refine((value) => {
    const u = new URL(value);
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  }, 'use https (plain http is accepted for localhost only)');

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
        /** One RPC, or several to try in order when one fails or refuses. */
        rpcUrl: rpcUrls,
        /** A private fork you run yourself. It stays at its first block, so restart it often. */
        forkRpcUrl: z.string().url().optional(),
        /** Or: the chain to copy, and Accuard runs the fork and keeps it fresh. Needs anvil. */
        forkUrl: rpcUrls.optional(),
        simulationTimeoutMs: z.number().int().min(100).max(60_000).optional(),
        marketRpcUrl: rpcUrls.optional(),
        stockRegistry: z.string().optional(),
        /** Path to the signed project registry snapshot (accuard-registry). */
        projectRegistry: z.string().optional(),
        /** Name of the environment variable holding the agent's private key. Omit for check-only. */
        accountKeyEnv: envName.optional(),
        /**
         * Signed approvals: the people who may answer this agent's held payments, each with
         * the address of the wallet they sign with. With this set, the owner API key can no
         * longer approve or reject unless `allowOwnerKey` is true.
         */
        approvals: z
          .strictObject({
            approvers: z
              .array(
                z.strictObject({
                  name: z.string().regex(/^[\w@.+ -]{1,60}$/),
                  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
                }),
              )
              .min(1)
              .max(20),
            /** How many approvers must approve. One rejection always rejects. Default 1. */
            threshold: z.number().int().min(1).max(20).default(1),
            allowOwnerKey: z.boolean().default(false),
          })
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
  /**
   * The address approvers open in a browser, such as `https://approve.example.com`. The
   * sign-in message names it and wallets compare it with the page, so it must be exact.
   * Default: `http://<listen.host>:<listen.port>`, which only works on this machine.
   */
  publicUrl: safeUrl.optional(),
  /** Where to announce a payment waiting for approval. Secrets come from the environment. */
  notify: z
    .array(
      z.discriminatedUnion('type', [
        z.strictObject({
          type: z.literal('webhook'),
          url: safeUrl,
          /** Environment variable with the HMAC secret that signs each request. */
          secretEnv: envName.optional(),
        }),
        z.strictObject({
          type: z.literal('telegram'),
          botTokenEnv: envName,
          chatId: z.string().regex(/^-?\d{1,20}$|^@\w{5,32}$/),
        }),
      ]),
    )
    .max(10)
    .optional(),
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
  const approvals = new Map<string, AgentApprovals>();
  for (const a of config.agents) {
    let account;
    if (a.accountKeyEnv) {
      const key = env[a.accountKeyEnv];
      if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
        throw new Error(`environment variable ${a.accountKeyEnv} does not hold a private key`);
      }
      account = privateKeyToAccount(key as `0x${string}`);
    }
    if (a.forkUrl) {
      const from = [a.forkUrl].flat().map(redactUrl).join(', then ');
      options.log?.(`Copying the chain from ${from} for simulation…`);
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
      ...(a.projectRegistry ? { projectRegistry: at(a.projectRegistry) } : {}),
      ...(account ? { account } : {}),
    });
    const id = accuard.engine.policy.agentId;
    if (agents.has(id)) throw new Error(`two agents share the id ${id}`);
    agents.set(id, accuard);
    if (a.approvals) {
      approvals.set(id, {
        approvers: a.approvals.approvers.map((p) => ({
          name: p.name,
          address: p.address.toLowerCase() as `0x${string}`,
        })),
        threshold: a.approvals.threshold,
        allowOwnerKey: a.approvals.allowOwnerKey,
      });
    }
  }

  const secret = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`environment variable ${name} is not set`);
    return value;
  };
  const targets: NotifyTarget[] = (config.notify ?? []).map((n) =>
    n.type === 'webhook'
      ? { type: 'webhook', url: n.url, ...(n.secretEnv ? { secret: secret(n.secretEnv) } : {}) }
      : { type: 'telegram', botToken: secret(n.botTokenEnv), chatId: n.chatId },
  );
  if (config.listen.port === 0 && approvals.size > 0 && !config.publicUrl) {
    throw new Error('signed approvals with port 0 need publicUrl');
  }
  const host = config.listen.host.includes(':') ? `[${config.listen.host}]` : config.listen.host;
  const desk =
    approvals.size > 0
      ? new ApprovalDesk({
          agents,
          approvals,
          publicUrl: config.publicUrl ?? `http://${host}:${config.listen.port}`,
        })
      : undefined;
  return {
    listen: config.listen,
    agents,
    keys: config.keys as ApiKey[],
    ...(desk ? { desk } : {}),
    ...(targets.length > 0 ? { notifier: new Notifier(targets) } : {}),
  };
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
