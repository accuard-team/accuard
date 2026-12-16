import { Accuard, AccuardClient } from '@accuard/sdk';
import type { AccuardOptions } from '@accuard/sdk';
import type { IntentInput } from '@accuard/policy';

/**
 * What the MCP tools need from Accuard. Two ways to provide it:
 *
 * - `remote`: an Accuard HTTP API (apps/api) reached with an agent key. The wallet key and the
 *   approval key live on that server, not on the machine where the AI tool runs. Use this with
 *   Claude Code, Codex, Cursor and anything else that can run shell commands: an agent that can
 *   read files could otherwise read a local wallet key, or approve its own payments.
 * - `local`: the firewall runs inside the MCP server. Simple, for trying it out and for agents
 *   that cannot touch this machine's files.
 */
export interface Backend {
  readonly mode: 'remote' | 'local';
  info(): Promise<{ agentAddress: `0x${string}`; chainId: number }>;
  read(text: string, source: string): Promise<unknown>;
  check(intent: IntentInput): Promise<unknown>;
  send(intent: IntentInput): Promise<unknown>;
  sendApproved(seq: number): Promise<unknown>;
  logs(limit: number): Promise<unknown>;
  close(): void;
}

export function remoteBackend(options: { url: string; key: string }): Backend {
  const client = new AccuardClient(options);
  let info: Promise<{ agentAddress: `0x${string}`; chainId: number }> | undefined;
  return {
    mode: 'remote',
    info: () => (info ??= client.info()),
    read: (text, source) => client.read(text, source),
    check: (intent) => client.check(intent),
    send: (intent) => client.send(intent),
    sendApproved: (seq) => client.sendApproved(seq),
    logs: async (limit) => (await client.logs(limit))['entries'],
    close: () => {},
  };
}

const CHECK_ONLY =
  'Accuard is in check-only mode here: nothing is signed. Use check_transaction, or ask the owner to connect an Accuard server.';

export async function localBackend(options: Omit<AccuardOptions, 'account'>): Promise<Backend> {
  const accuard = await Accuard.create(options);
  return {
    mode: 'local',
    info: async () => ({
      agentAddress: accuard.agentAddress,
      chainId: accuard.engine.policy.chainIds[0]!,
    }),
    read: (text, source) => accuard.read(text, source),
    check: (intent) => accuard.check(intent),
    // Check-only: judge, never queue for an approval that no one here could give, never sign.
    send: async (intent) => ({
      status: 'failed',
      error: CHECK_ONLY,
      decision: await accuard.check(intent),
    }),
    sendApproved: async () => ({ status: 'failed', error: CHECK_ONLY }),
    logs: async (limit) => accuard.logs(limit),
    close: () => accuard.close(),
  };
}
