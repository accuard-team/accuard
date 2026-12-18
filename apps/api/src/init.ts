#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CHAINS, formatUnits, parsePolicy } from '@accuard/policy';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { hashKey } from './server.ts';

/**
 * Make a new agent: a fresh wallet, a cautious policy, API keys and a server config, all in one
 * folder only this user can read. Never overwrites, and never prints a private key or an API key.
 *
 *   accuard-api-init --dir ~/.accuard/testnet [--network testnet|mainnet] [--allow 0x...]
 */

const CAPS = {
  // Testnet coins are free, so the limits only have to be sensible.
  testnet: { maxPerTx: 10n ** 16n, dailyCap: 5n * 10n ** 16n },
  // Real money: start tiny. The owner raises these in policy.json when they trust the setup.
  mainnet: { maxPerTx: 10n ** 15n, dailyCap: 3n * 10n ** 15n },
} as const;

export interface InitOptions {
  dir: string;
  network: 'testnet' | 'mainnet';
  name?: string;
  allow?: string[];
  port?: number;
  rpcUrl?: string;
}

export function initAgent(options: InitOptions) {
  const dir = resolve(options.dir);
  const chain = options.network === 'mainnet' ? CHAINS.robinhoodMainnet : CHAINS.robinhoodTestnet;
  const rpcUrl = options.rpcUrl ?? chain.rpcUrl;
  const port = options.port ?? 8787;
  const agentId = options.name ?? `agent-${options.network}`;
  const caps = CAPS[options.network];
  if (existsSync(join(dir, 'wallet.env')) || existsSync(join(dir, 'config.json'))) {
    throw new Error(`${dir} already holds an agent. Pick another --dir; nothing was changed.`);
  }

  const privateKey = generatePrivateKey();
  const address = privateKeyToAccount(privateKey).address;
  const policy = {
    schemaVersion: 1,
    agentId,
    agentAddress: address,
    chainIds: [chain.id],
    mode: 'enforce',
    undeterminedAmount: 'block',
    tokens: [
      {
        address: 'native',
        symbol: 'ETH',
        decimals: 18,
        maxPerTx: caps.maxPerTx.toString(),
        dailyCap: caps.dailyCap.toString(),
        // What the owner may approve for an address nobody listed. Never sent without them.
        untrustedMaxPerTx: caps.maxPerTx.toString(),
      },
    ],
    // Off means "not listed needs the owner", not "anyone": newAddressDelay below asks first.
    addressAllowlist: {
      enabled: false,
      addresses: (options.allow ?? []).map((a) => ({ address: a, label: 'Allowed at setup' })),
    },
    contractAllowlist: { enabled: true, contracts: [] },
    noUnlimitedApprove: { enabled: true },
    rateLimit: { enabled: true, maxPerMinute: 5 },
    newAddressDelay: { enabled: true, delaySeconds: 3600 },
    provenance: { enabled: true, taintWindowSeconds: 604_800 },
    simulation: {
      enabled: true,
      onFailure: 'block',
      maxLossPercent: 25,
      unknownCallees: 'needs_approval',
      allowedCallees: [],
      resolvesUndetermined: true,
    },
    scanner: {
      enabled: true,
      holdSeconds: 600,
      holdOn: 'suspicious',
      action: 'needs_approval',
    },
  };
  parsePolicy(policy); // a bad --name or --allow fails here, before anything is written

  const agentKey = `ac_agt_${randomBytes(32).toString('base64url')}`;
  const ownerKey = `ac_own_${randomBytes(32).toString('base64url')}`;
  const url = `http://127.0.0.1:${port}`;
  const config = {
    listen: { host: '127.0.0.1', port },
    agents: [
      {
        policy: 'policy.json',
        store: 'accuard.db',
        rpcUrl,
        forkUrl: rpcUrl,
        accountKeyEnv: 'ACCUARD_WALLET_KEY',
      },
    ],
    keys: [
      { agentId, role: 'agent', sha256: hashKey(agentKey) },
      { agentId, role: 'owner', sha256: hashKey(ownerKey) },
    ],
  };

  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const write = (name: string, text: string) =>
    writeFileSync(join(dir, name), text, { mode: 0o600, flag: 'wx' }); // never overwrite
  write('wallet.env', `ACCUARD_WALLET_KEY=${privateKey}\n`);
  write('policy.json', `${JSON.stringify(policy, null, 2)}\n`);
  write('config.json', `${JSON.stringify(config, null, 2)}\n`);
  write('agent.env', `export ACCUARD_URL=${url}\nexport ACCUARD_KEY=${agentKey}\n`);
  write('owner.env', `export ACCUARD_URL=${url}\nexport ACCUARD_OWNER_KEY=${ownerKey}\n`);
  return { dir, address, agentId, chainId: chain.id, network: options.network, url, caps };
}

const USAGE = `usage: accuard-api-init --dir <folder> [options]

Makes a new agent in <folder>: a fresh wallet, a cautious policy, API keys for the agent and
the owner, and a server config. Never overwrites anything and never prints a key.

  --dir <folder>          where to put it (created, readable by you only)
  --network <name>        testnet (default) or mainnet
  --name <id>             the agent's id (default agent-<network>)
  --allow <address>       an address the agent may pay; repeat for more
  --port <n>              the server's port (default 8787)
  --rpc-url <url>         the chain RPC to use (default: the network's public RPC)
  --json                  print the result as JSON (the default when output is not a terminal)
  -h, --help              show this help`;

/** What to do next, for a person at a terminal. */
export function nextSteps(made: ReturnType<typeof initAgent>): string {
  const q = (p: string) => `'${p.replace(/'/g, "'\\''")}'`;
  const eth = (wei: bigint) => `${formatUnits(wei, 18)} ETH`;
  return [
    `Made agent ${made.agentId} in ${made.dir}`,
    `  wallet  ${made.address}  (${made.network}, chain ${made.chainId})`,
    `  limits  ${eth(made.caps.maxPerTx)} per payment, ${eth(made.caps.dailyCap)} per day (edit policy.json to change)`,
    '',
    'Next:',
    `  1. Send a little ETH to ${made.address} for payments and gas.`,
    `  2. Start the server:  set -a; . ${q(join(made.dir, 'wallet.env'))}; set +a; accuard-api ${q(join(made.dir, 'config.json'))}`,
    `  3. Give the agent:    source ${q(join(made.dir, 'agent.env'))}`,
    `  4. Keep for yourself: source ${q(join(made.dir, 'owner.env'))}  (this key approves payments; never give it to the agent)`,
    '',
    `The server will listen on ${made.url}.`,
  ].join('\n');
}

if (import.meta.main) {
  try {
    const { values } = parseArgs({
      options: {
        dir: { type: 'string' },
        network: { type: 'string', default: 'testnet' },
        name: { type: 'string' },
        allow: { type: 'string', multiple: true },
        port: { type: 'string' },
        'rpc-url': { type: 'string' },
        json: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
    if (values.help) {
      console.log(USAGE);
      process.exit(0);
    }
    if (!values.dir) throw new Error('--dir is required');
    if (values.network !== 'testnet' && values.network !== 'mainnet') {
      throw new Error('--network must be testnet or mainnet');
    }
    if (values.port !== undefined && !/^\d{1,5}$/.test(values.port)) {
      throw new Error('--port must be a number from 1 to 65535');
    }
    const made = initAgent({
      dir: values.dir,
      network: values.network,
      ...(values.name ? { name: values.name } : {}),
      ...(values.allow ? { allow: values.allow } : {}),
      ...(values.port ? { port: Number(values.port) } : {}),
      ...(values['rpc-url'] ? { rpcUrl: values['rpc-url'] } : {}),
    });
    // Programs (the Python client among them) read JSON; a person at a terminal reads steps.
    if (values.json || !process.stdout.isTTY) {
      console.log(JSON.stringify(made, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
    } else {
      console.log(nextSteps(made));
    }
  } catch (error) {
    const message = (error as Error).message;
    console.error(`accuard-api-init: ${message}`);
    if ((error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')) console.error(USAGE);
    process.exit(1);
  }
}
