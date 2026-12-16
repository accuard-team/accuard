import { Code } from '@/components/docs/Code';
import { C, DocLink, DocPage, H2, H3, Note, Table, V, docMeta } from '@/components/docs/parts';
import { brand } from '@/lib/content';

export const metadata = docMeta('mcp');

const URL_EXAMPLE = 'https://accuard.example.com';

export default function Page() {
  return (
    <DocPage slug="mcp">
      <p>
        Claude Code, Codex, Cursor and Claude Desktop all take tools from MCP servers.{' '}
        <C>@accuard/mcp</C> is {brand.name} as an MCP server: once it is connected, the agent pays
        through the firewall’s tools, and every payment is checked, simulated and decided before
        anything is signed.
      </p>

      <H2 id="tools">What the agent gets</H2>
      <Table>
        <thead>
          <tr>
            <th>Tool</th>
            <th>Does</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <C>send_transaction</C>
            </td>
            <td>
              Checks and simulates the transaction, and sends it only on <V v="allow" />. On{' '}
              <V v="needs_approval" /> the agent gets <C>waiting_for_owner</C> and a <C>seq</C>.
            </td>
          </tr>
          <tr>
            <td>
              <C>check_transaction</C>
            </td>
            <td>The decision and its reasons. Nothing is sent.</td>
          </tr>
          <tr>
            <td>
              <C>send_approved</C>
            </td>
            <td>
              Sends a held payment once the owner has approved it, by its <C>seq</C>.
            </td>
          </tr>
          <tr>
            <td>
              <C>read_untrusted</C>
            </td>
            <td>
              Scans text from outside for hidden orders. Addresses in it become untrusted. See{' '}
              <DocLink slug="scanner">Injection scanner</DocLink>.
            </td>
          </tr>
          <tr>
            <td>
              <C>wallet_info</C>
            </td>
            <td>The wallet address and the chain.</td>
          </tr>
          <tr>
            <td>
              <C>recent_decisions</C>
            </td>
            <td>The latest entries of the audit log.</td>
          </tr>
        </tbody>
      </Table>
      <p>
        <strong>There is no tool to approve, reject, change the policy or see a key.</strong>{' '}
        Approval stays with the owner, outside the model. The server also tells the agent how to
        behave: pay only through <C>send_transaction</C>, never retry a refused payment, never look
        for another way.
      </p>

      <H2 id="modes">Two ways to run it</H2>
      <H3 id="remote">Remote: the one to use</H3>
      <p>
        Run the <DocLink slug="http-api">HTTP API</DocLink> where the wallet key lives, and give the
        MCP server only the agent’s API key:
      </p>
      <Code title="Environment">{`ACCUARD_URL=${URL_EXAMPLE}
ACCUARD_KEY=ac_agt_…`}</Code>
      <Note kind="warn" title="Keep the wallet key off the agent’s machine">
        <p>
          AI coding tools can read files and environment variables on the machine they run on. If
          the wallet key or the owner’s key were there, a hijacked agent could read them and skip
          the firewall. The agent key on its own can ask, but never approve. The server refuses to
          start with an owner key (<C>ac_own_</C>).
        </p>
      </Note>

      <H3 id="local">Local: check-only</H3>
      <p>
        To try it, point it at a policy file. The firewall runs inside the MCP server with no
        wallet: the agent can scan text and check transactions, and nothing is ever signed.
      </p>
      <Code title="Environment">{`ACCUARD_POLICY=/path/to/policy.json
ACCUARD_STORE=/path/to/accuard.db      # optional; default: in memory
ACCUARD_RPC_URL=…                      # optional; default: Robinhood Chain mainnet
ACCUARD_FORK_RPC_URL=http://127.0.0.1:8545   # needed if the policy simulates`}</Code>

      <H2 id="connect">Connect your tool</H2>
      <Note title="Before it is on npm">
        <p>
          The packages are not published yet. Until they are, run the server from a checkout of the
          repository: wherever the commands below say <C>npx -y @accuard/mcp</C>, use{' '}
          <C>node /path/to/accuard/packages/mcp/src/main.ts</C>. It needs Node 24 or later.
        </p>
      </Note>

      <H3 id="claude-code">Claude Code</H3>
      <Code title="Terminal">{`claude mcp add accuard \\
  --env ACCUARD_URL=${URL_EXAMPLE} \\
  --env ACCUARD_KEY=ac_agt_… \\
  -- npx -y @accuard/mcp`}</Code>
      <p>
        Then run <C>/mcp</C> in Claude Code to see it connected. The Claude Agent SDK takes the same
        server in its <C>mcpServers</C> option.
      </p>

      <H3 id="codex">Codex</H3>
      <Code title="Terminal">{`codex mcp add accuard \\
  --env ACCUARD_URL=${URL_EXAMPLE} \\
  --env ACCUARD_KEY=ac_agt_… \\
  -- npx -y @accuard/mcp`}</Code>
      <p>
        Or in <C>~/.codex/config.toml</C>:
      </p>
      <Code title="config.toml">{`[mcp_servers.accuard]
command = "npx"
args = ["-y", "@accuard/mcp"]
env = { ACCUARD_URL = "${URL_EXAMPLE}", ACCUARD_KEY = "ac_agt_…" }`}</Code>

      <H3 id="cursor">Cursor and Claude Desktop</H3>
      <p>
        In <C>.cursor/mcp.json</C> for one project, or <C>~/.cursor/mcp.json</C> for all of them.
        Claude Desktop uses the same shape in its config file.
      </p>
      <Code title="mcp.json">{`{
  "mcpServers": {
    "accuard": {
      "command": "npx",
      "args": ["-y", "@accuard/mcp"],
      "env": {
        "ACCUARD_URL": "${URL_EXAMPLE}",
        "ACCUARD_KEY": "ac_agt_…"
      }
    }
  }
}`}</Code>

      <H2 id="flow">What a held payment looks like</H2>
      <ol>
        <li>
          The agent calls <C>send_transaction</C> to an address it read in a post. The answer is{' '}
          <C>waiting_for_owner</C>, with <C>seq: 42</C> and the reasons.
        </li>
        <li>
          The owner sees what the agent claims beside what the transaction really does, and approves
          with the owner key (<C>POST /v1/approvals/42</C>). See{' '}
          <DocLink slug="verdicts">Verdicts and approvals</DocLink>.
        </li>
        <li>
          The agent calls <C>send_approved</C> with <C>42</C> within 10 minutes. It is sent once,
          exactly as it was approved.
        </li>
      </ol>

      <H2 id="check">Check it works</H2>
      <p>
        From a checkout, this starts the server the way an MCP client does, lists its tools and
        makes one check:
      </p>
      <Code title="Terminal">{`node packages/mcp/scripts/list-tools.ts`}</Code>
      <p>
        <C>accuard-mcp --help</C> lists every setting. The server writes nothing but the MCP
        protocol to standard output, and its own messages to standard error.
      </p>
    </DocPage>
  );
}
