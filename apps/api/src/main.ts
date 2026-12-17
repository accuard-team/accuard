#!/usr/bin/env node
import { loadConfig } from './config.ts';
import { createApi } from './server.ts';

const path = process.argv[2] ?? process.env['ACCUARD_API_CONFIG'];
if (!path) {
  console.error('usage: node src/main.ts <config.json>   (or set ACCUARD_API_CONFIG)');
  process.exit(1);
}
const { listen, agents, keys } = await loadConfig(path).catch((error: unknown) => {
  console.error(`accuard-api: could not start: ${(error as Error).message}`);
  console.error('If the chain could not be copied, the RPC is slow or limiting you: use your own.');
  process.exit(1);
});
if (listen.host !== '127.0.0.1' && listen.host !== 'localhost' && listen.host !== '::1') {
  console.warn(
    `accuard-api: listening on ${listen.host}. Put TLS in front of it; keys travel in headers.`,
  );
}
const server = createApi({ agents, keys });
server.listen(listen.port, listen.host, () => {
  console.log(`accuard-api: ${agents.size} agent(s) on http://${listen.host}:${listen.port}`);
});
const stop = () => {
  server.close();
  for (const d of agents.values()) d.close();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
