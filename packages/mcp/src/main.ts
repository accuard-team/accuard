#!/usr/bin/env node
/**
 * accuard-mcp: Accuard as an MCP server over stdio, for Claude Code, Codex, Cursor, Claude
 * Desktop and other MCP clients.
 *
 * Remote mode (recommended): the firewall, the wallet key and the owner's approvals live on an
 * Accuard API server; this process holds only an agent key, which cannot approve anything.
 *   ACCUARD_URL=https://accuard.example.com  ACCUARD_KEY=ac_agt_...
 *
 * Local mode, check-only: the firewall runs here, with no wallet key. The agent can scan text and
 * check transactions, but nothing is ever signed. AI coding tools can read local files and
 * environment variables, so a wallet key never belongs on the same machine as the agent.
 *   ACCUARD_POLICY=./policy.json  [ACCUARD_STORE=./accuard.db]  [ACCUARD_RPC_URL=...]
 *   [ACCUARD_FORK_RPC_URL=...]
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { Backend } from './backend.ts';
import { ROBINHOOD_RPC, backendFromEnv } from './config.ts';
import { VERSION, createServer } from './server.ts';

const HELP = `accuard-mcp ${VERSION}: Accuard firewall as an MCP server (stdio)

Remote mode (recommended):
  ACCUARD_URL   URL of your Accuard API server
  ACCUARD_KEY   the agent key for it (ac_agt_...). Never the owner key.

Local mode, check-only (no wallet key, nothing is signed):
  ACCUARD_POLICY        path of the policy JSON file
  ACCUARD_STORE         SQLite file for limits and the audit log (default :memory:)
  ACCUARD_RPC_URL       chain RPC, or several separated by commas, tried in order
                        (default ${ROBINHOOD_RPC})
  ACCUARD_FORK_RPC_URL  private fork for simulation (needed if the policy enables it)

Setup for Claude Code, Codex and Cursor: https://accuard.sh/docs/mcp`;

async function main() {
  const arg = process.argv[2];
  if (arg === '--help' || arg === '-h') return void console.log(HELP);
  if (arg === '--version' || arg === '-v') return void console.log(VERSION);

  let backend: Backend;
  try {
    backend = await backendFromEnv(process.env);
  } catch (error) {
    // stdout belongs to the MCP protocol: everything human goes to stderr.
    console.error(`accuard-mcp: ${(error as Error).message}\n\n${HELP}`);
    process.exit(1);
  }
  const server = createServer(backend);
  await server.connect(new StdioServerTransport());
  console.error(`accuard-mcp ${VERSION}: ready (${backend.mode} mode)`);

  const stop = async () => {
    await server.close().catch(() => {});
    backend.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.stdin.on('close', stop);
}

await main();
