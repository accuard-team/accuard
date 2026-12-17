import { Code } from '@/components/docs/Code';
import { C, DocLink, DocPage, H2, Note, Table, docMeta } from '@/components/docs/parts';
import { brand } from '@/lib/content';

export const metadata = docMeta('http-api');

export default function Page() {
  return (
    <DocPage slug="http-api">
      <p>
        The HTTP API is {brand.name} as a small server, for agents that run in another process or
        are written in another language. It does what the <DocLink slug="sdk">SDK</DocLink> does,
        over JSON.
      </p>

      <H2 id="run">Run it</H2>
      <Steps3 />
      <Note kind="warn" title="Before exposing it">
        <p>
          The server listens on <C>127.0.0.1</C> by default. Put TLS in front of it before anyone
          reaches it over a network: keys travel in a header.
        </p>
      </Note>

      <H2 id="keys">Keys and roles</H2>
      <p>Every request carries a key:</p>
      <Code title="Header">{`Authorization: Bearer <key>`}</Code>
      <ul>
        <li>
          Each key belongs to one agent and has a role: <C>agent</C> or <C>owner</C>.
        </li>
        <li>
          <strong>The agent’s key can never approve.</strong> A hijacked agent must not be able to
          approve its own payments.
        </li>
        <li>The owner’s key approves and reads the log, but cannot send.</li>
        <li>Only SHA-256 hashes of keys are stored, and they are compared in constant time.</li>
      </ul>

      <H2 id="endpoints">Endpoints</H2>
      <Table>
        <thead>
          <tr>
            <th>Endpoint</th>
            <th>Key</th>
            <th>Body</th>
            <th>Does</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <C>POST /v1/scan</C>
            </td>
            <td>agent</td>
            <td>
              <C>{'{ text, source }'}</C>
            </td>
            <td>
              Report text the agent read (<C>read</C>)
            </td>
          </tr>
          <tr>
            <td>
              <C>POST /v1/check</C>
            </td>
            <td>agent</td>
            <td>
              <C>{'{ intent }'}</C>
            </td>
            <td>Judge a transaction without sending it</td>
          </tr>
          <tr>
            <td>
              <C>POST /v1/send</C>
            </td>
            <td>agent</td>
            <td>
              <C>{'{ intent }'}</C>
            </td>
            <td>Judge, and send if allowed</td>
          </tr>
          <tr>
            <td>
              <C>POST /v1/execute/:seq</C>
            </td>
            <td>agent</td>
            <td>none</td>
            <td>Send an approved transaction, once</td>
          </tr>
          <tr>
            <td>
              <C>POST /v1/approvals/:seq</C>
            </td>
            <td>owner</td>
            <td>
              <C>{'{ approved, approver }'}</C>
            </td>
            <td>Approve or reject a held transaction</td>
          </tr>
          <tr>
            <td>
              <C>GET /v1/logs?limit=50</C>
            </td>
            <td>agent or owner</td>
            <td>none</td>
            <td>Read the audit log</td>
          </tr>
          <tr>
            <td>
              <C>GET /v1/agent</C>
            </td>
            <td>agent or owner</td>
            <td>none</td>
            <td>The wallet address and chain this key acts for</td>
          </tr>
          <tr>
            <td>
              <C>GET /v1/health</C>
            </td>
            <td>none</td>
            <td>none</td>
            <td>Is the server up</td>
          </tr>
        </tbody>
      </Table>
      <p>
        Bodies are JSON, at most 1 MiB. Big integers travel as strings. Results have the same shape
        as the SDK’s.
      </p>

      <H2 id="example">Example</H2>
      <Code title="Terminal">{`curl -s http://127.0.0.1:8787/v1/send \\
  -H "Authorization: Bearer $AGENT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"intent":{"chainId":46630,"from":"0x…","to":"0x…","value":"0","data":"0x…"}}'`}</Code>
      <p>
        If the answer is <C>needs_approval</C>, the owner approves with their own key, then the
        agent executes it:
      </p>
      <Code title="Terminal">{`curl -s -X POST http://127.0.0.1:8787/v1/approvals/42 \\
  -H "Authorization: Bearer $OWNER_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"approved":true,"approver":"owner"}'

curl -s -X POST http://127.0.0.1:8787/v1/execute/42 \\
  -H "Authorization: Bearer $AGENT_API_KEY"`}</Code>

      <Note title="Claude Code, Codex and Cursor">
        <p>
          Give an AI coding tool the agent key through the MCP server, and keep the server on
          another machine. See <DocLink slug="mcp">Claude Code, Codex and Cursor</DocLink>.
        </p>
      </Note>

      <H2 id="python">From Python</H2>
      <p>
        <C>pip install accuard</C> gives you a client and a command that sets this server up for
        you. See <DocLink slug="python">Python</DocLink>.
      </p>

      <H2 id="client">From TypeScript</H2>
      <Code title="client.ts">{`import { AccuardClient } from '@accuard/sdk';

const accuard = new AccuardClient({ url: 'https://accuard.internal', key: process.env.ACCUARD_KEY });
await accuard.read(post, 'x.com/@someone');
const result = await accuard.send(intent);`}</Code>
      <p>
        The client refuses a plain <C>http</C> URL for anything but the local machine, because the
        key travels in a header.
      </p>

      <H2 id="errors">Errors</H2>
      <Table>
        <thead>
          <tr>
            <th>Status</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>401</td>
            <td>No key, or an unknown key.</td>
          </tr>
          <tr>
            <td>403</td>
            <td>The key’s role cannot do this (an agent approving, an owner sending).</td>
          </tr>
          <tr>
            <td>404</td>
            <td>No such endpoint, or no decision with that number.</td>
          </tr>
          <tr>
            <td>409</td>
            <td>
              An approval or execution was refused, for example <C>ALREADY_RESOLVED</C>. See{' '}
              <DocLink slug="verdicts" hash="execute-once">
                Each decision runs once
              </DocLink>
              .
            </td>
          </tr>
          <tr>
            <td>400, 413, 415</td>
            <td>Bad JSON, a body over 1 MiB, or not JSON.</td>
          </tr>
        </tbody>
      </Table>
    </DocPage>
  );
}

function Steps3() {
  return (
    <ol className="docs-steps">
      <li>
        <strong>Write a config</strong>
        <p>
          Start from <C>apps/api/config.example.json</C>. Each agent gets its policy, database, RPC,
          fork and the <em>name</em> of the environment variable holding its private key. The key
          itself never goes in the file.
        </p>
        <Code title="config.json">{`{
  "listen": { "host": "127.0.0.1", "port": 8787 },
  "agents": [{
    "policy": "policy.json",
    "store": "accuard.db",
    "rpcUrl": "https://rpc.testnet.chain.robinhood.com",
    "forkRpcUrl": "http://127.0.0.1:8545",
    "accountKeyEnv": "ACCUARD_AGENT_KEY"
  }],
  "keys": []
}`}</Code>
      </li>
      <li>
        <strong>Make an agent key and an owner key</strong>
        <p>
          Each command prints the key once (give it to the agent or the owner) and a line for the
          config’s <C>keys</C> list, which holds only its hash. Agent keys start <C>ac_agt_</C>,
          owner keys <C>ac_own_</C>.
        </p>
        <Code title="Terminal">{`pnpm --filter @accuard/api key my-agent agent
pnpm --filter @accuard/api key my-agent owner`}</Code>
      </li>
      <li>
        <strong>Start the server</strong>
        <p>
          Give the config’s full path: the server runs from <C>apps/api</C>, so a relative path is
          read from there. Paths inside the config are relative to the config file.
        </p>
        <Code title="Terminal">{`ACCUARD_AGENT_KEY=0x… pnpm api "$PWD/config.json"`}</Code>
      </li>
    </ol>
  );
}
