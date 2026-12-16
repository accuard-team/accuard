/**
 * Start accuard-mcp the way an MCP client does (a child process speaking over stdio), list its
 * tools and make one check. Proves the server works as Claude Code, Codex or Cursor launch it.
 *
 *   node scripts/list-tools.ts                          # this checkout (node src/main.ts)
 *   node scripts/list-tools.ts path/to/bin/accuard-mcp  # an installed binary
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const here = fileURLToPath(new URL('..', import.meta.url));
const policy = JSON.parse(readFileSync(join(here, '../policy/policy.example.json'), 'utf8'));
policy.simulation.enabled = false;
const dir = mkdtempSync(join(tmpdir(), 'accuard-mcp-'));
const policyPath = join(dir, 'policy.json');
writeFileSync(policyPath, JSON.stringify(policy));

const bin = process.argv[2];
const transport = new StdioClientTransport({
  command: bin ?? process.execPath,
  args: bin ? [] : [join(here, 'src/main.ts')],
  env: { PATH: process.env['PATH'] ?? '', ACCUARD_POLICY: policyPath },
  stderr: 'pipe',
});
const client = new Client({ name: 'accuard-list-tools', version: '0' });
try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  const owner = policy.addressAllowlist.addresses[0].address as string;
  const usdc = policy.tokens.find((t: { symbol: string }) => t.symbol === 'USDC').address;
  const data =
    '0xa9059cbb' + owner.slice(2).padStart(64, '0') + (5_000_000).toString(16).padStart(64, '0');
  const r = (await client.callTool({
    name: 'check_transaction',
    arguments: { to: usdc, data, reason: 'Pay the owner 5 USDC' },
  })) as { content: { text: string }[] };
  const decision = JSON.parse(r.content[0]!.text).decision;
  if (decision !== 'allow') throw new Error(`check_transaction gave ${decision}`);
  console.log(
    `mcp over stdio: ok (${client.getServerVersion()?.name} ${client.getServerVersion()?.version}; tools: ${tools.map((t) => t.name).join(', ')}; 5 USDC to owner: ${decision})`,
  );
} finally {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
}
