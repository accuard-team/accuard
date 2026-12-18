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

      <H2 id="signed-approvals">Signed approvals and the approval app</H2>
      <p>
        An owner key is a bearer secret: whoever holds it approves. From server 0.3.0 you can name
        approvers instead, and a held payment is then answered with their wallet signatures. Add{' '}
        <C>approvals</C> to the agent in <C>config.json</C>, and <C>publicUrl</C>, the address
        approvers will open:
      </p>
      <Code title="config.json">{`{
  "publicUrl": "https://approve.example.com",
  "agents": [{
    "policy": "policy.json",
    "store": "accuard.db",
    "rpcUrl": "https://rpc.mainnet.chain.robinhood.com",
    "approvals": {
      "threshold": 2,
      "approvers": [
        { "name": "Asha", "address": "0x…" },
        { "name": "Bo", "address": "0x…" },
        { "name": "Cy", "address": "0x…" }
      ]
    }
  }],
  "notify": [
    { "type": "webhook", "url": "https://hooks.example.com/accuard", "secretEnv": "HOOK_SECRET" },
    { "type": "telegram", "botTokenEnv": "TELEGRAM_BOT_TOKEN", "chatId": "-1001234567890" }
  ]
}`}</Code>
      <ul>
        <li>
          <strong>The app.</strong> Approvers open <C>{'<publicUrl>/app'}</C> and sign in with their
          wallet. Each held payment is a card: what the agent says beside what will happen, the
          warnings, why it was held, and a countdown. The server serves the page itself.
        </li>
        <li>
          <strong>An answer is a signature.</strong> Approve or reject signs EIP-712 typed data that
          names one decision. Signing in only shows the queue, so a stolen session approves nothing.
        </li>
        <li>
          <strong>m of n.</strong> <C>threshold</C> approvers must approve; one rejection rejects.
          The agent’s own address can never be an approver.
        </li>
        <li>
          <strong>The owner key stops approving</strong> for that agent, unless you set{' '}
          <C>allowOwnerKey</C>.
        </li>
        <li>
          <strong>Proof in the log.</strong> The signatures are written into the audit log, and{' '}
          <C>verifyApprovalEvidence</C> from <C>@accuard/api</C> checks them without trusting the
          server.
        </li>
        <li>
          <strong>Notifications.</strong> A webhook (signed with HMAC-SHA256) or a Telegram chat
          hears when a payment starts waiting and when it is answered. Secrets come from environment
          variables, never the file.
        </li>
      </ul>
      <Table>
        <thead>
          <tr>
            <th>Endpoint</th>
            <th>Needs</th>
            <th>Does</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <C>GET /app</C>
            </td>
            <td>nothing</td>
            <td>The approval app</td>
          </tr>
          <tr>
            <td>
              <C>POST /v1/approver/challenge</C>
            </td>
            <td>nothing</td>
            <td>The sign-in message for an approver</td>
          </tr>
          <tr>
            <td>
              <C>POST /v1/approver/session</C>
            </td>
            <td>signature</td>
            <td>Opens a session, for 12 hours</td>
          </tr>
          <tr>
            <td>
              <C>GET /v1/approver/pending</C>
            </td>
            <td>session</td>
            <td>Held payments, votes and recent answers</td>
          </tr>
          <tr>
            <td>
              <C>POST /v1/approver/decisions/:agentId/:seq</C>
            </td>
            <td>signature</td>
            <td>One approver’s signed answer</td>
          </tr>
        </tbody>
      </Table>
      <Note kind="warn" title="Limits">
        <p>
          Approvers must be plain accounts: a Safe or another contract wallet cannot sign in yet.
          Approvals below the threshold are kept in memory and lost on restart. The app needs a
          browser wallet; on a phone, open it in the wallet’s own browser.
        </p>
      </Note>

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
