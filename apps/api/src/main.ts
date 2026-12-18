#!/usr/bin/env node
import { createServer } from 'node:net';
import { ForkError } from '@accuard/sdk';
import { loadConfig, readConfig, redactUrl } from './config.ts';
import { createApi } from './server.ts';

const USAGE = `usage: accuard-api <config.json>

Runs the Accuard server: it holds the agent's wallet, checks every payment against the
owner's policy, and signs only what passes.

  <config.json>   the server config made by accuard-api-init (or set ACCUARD_API_CONFIG)
  -h, --help      show this help

Each agent's private key is read from the environment variable its config names
(accountKeyEnv), never from a file.`;

const args = process.argv.slice(2);
if (args.includes('-h') || args.includes('--help')) {
  console.log(USAGE);
  process.exit(0);
}
const unknown = args.find((a) => a.startsWith('-'));
if (unknown || args.length > 1) {
  console.error(
    unknown ? `accuard-api: unknown option ${unknown}` : 'accuard-api: one config file only',
  );
  console.error(USAGE);
  process.exit(2);
}
const path = args[0] ?? process.env['ACCUARD_API_CONFIG'];
if (!path) {
  console.error(USAGE);
  process.exit(2);
}

function fail(message: string): never {
  console.error(`accuard-api: could not start: ${message}`);
  process.exit(1);
}

function portInUse(port: number, host: string): string {
  return `Port ${port} on ${host} is in use: is the server already running? Pick another port in ${path}.`;
}

/** Whether `port` can be listened on. Checked before the slow part: copying the chain. */
function checkPort(port: number, host: string): Promise<void> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') fail(portInUse(port, host));
      if (error.code === 'EACCES') fail(`not allowed to listen on port ${port} on ${host}.`);
      fail(`cannot listen on ${host}:${port}: ${error.message}`);
    });
    probe.listen(port, host, () => probe.close(() => resolve()));
  });
}

let config;
try {
  config = readConfig(path);
} catch (error) {
  fail((error as Error).message);
}
if (config.listen.port !== 0) await checkPort(config.listen.port, config.listen.host);

const { listen, agents, keys, desk, notifier } = await loadConfig(path, process.env, {
  log: (line) => console.log(line),
}).catch((error: unknown) => {
  if (error instanceof ForkError) {
    // "could not copy the chain in 3 tries: ..." from the fork, with the URL put in.
    const rest = error.message.replace(/^could not copy the chain (?=in )/, '');
    console.error(
      `accuard-api: could not copy the chain from ${redactUrl(error.forkUrl)}${rest === error.message ? ': ' : ' '}${rest}`,
    );
    if (error.kind === 'rpc') {
      console.error(
        `That RPC did not answer, or is slow or limiting you: put your own in forkUrl and rpcUrl in ${path}.`,
      );
    }
    process.exit(1);
  }
  fail((error as Error).message);
});
if (listen.host !== '127.0.0.1' && listen.host !== 'localhost' && listen.host !== '::1') {
  console.warn(
    `accuard-api: listening on ${listen.host}. Put TLS in front of it; keys travel in headers.`,
  );
}
const stop = () => {
  server.close();
  for (const d of agents.values()) d.close();
};
const server = createApi({
  agents,
  keys,
  ...(desk ? { desk } : {}),
  ...(notifier ? { notifier } : {}),
});
server.once('error', (error: NodeJS.ErrnoException) => {
  // Someone took the port while the chain was being copied.
  console.error(
    `accuard-api: ${error.code === 'EADDRINUSE' ? portInUse(listen.port, listen.host) : error.message}`,
  );
  stop();
  process.exit(1);
});
server.listen(listen.port, listen.host, () => {
  const address = server.address();
  const port = address && typeof address === 'object' ? address.port : listen.port;
  const names = [...agents.keys()].join(', ');
  console.log(
    `Ready on http://${listen.host}:${port} (agent${agents.size === 1 ? '' : 's'} ${names}).`,
  );
  if (desk) console.log(`Approvers sign in at ${desk.origin}/app`);
  else if (notifier) {
    console.warn('accuard-api: notify is set but no agent has approvers; nothing will be sent.');
  }
});
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
