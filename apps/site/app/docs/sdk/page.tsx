import { Code } from '@/components/docs/Code';
import { NpmPackage } from '@/components/docs/Npm';
import { C, DocLink, DocPage, H2, H3, Note, Table, V, docMeta } from '@/components/docs/parts';
import { brand } from '@/lib/content';

export const metadata = docMeta('sdk');

export default function Page() {
  return (
    <DocPage slug="sdk">
      <NpmPackage name="@accuard/sdk" extra="viem" />
      <H2 id="idea">The idea</H2>
      <p>
        <strong>
          The agent gets <C>send</C>, never the key.
        </strong>{' '}
        {brand.name} holds the signer, judges each transaction, and signs exactly the fields it
        judged (chain, recipient, value, calldata), and only when the answer is <V v="allow" />.
      </p>

      <H2 id="create">Create it</H2>
      <Code title="agent.ts">{`import { Accuard } from '@accuard/sdk';
import { startAnvil } from '@accuard/simulator';
import { privateKeyToAccount } from 'viem/accounts';

const fork = await startAnvil({ forkUrl: 'https://rpc.testnet.chain.robinhood.com' });

const accuard = await Accuard.create({
  policy: 'policy.json',
  store: 'accuard.db',
  rpcUrl: 'https://rpc.testnet.chain.robinhood.com',
  forkRpcUrl: fork.url,
  account: privateKeyToAccount(process.env.AGENT_KEY),
});`}</Code>
      <Table>
        <thead>
          <tr>
            <th>Option</th>
            <th>What it is</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <C>policy</C>
            </td>
            <td>The policy, as an object or the path of a JSON file.</td>
          </tr>
          <tr>
            <td>
              <C>store</C>
            </td>
            <td>
              SQLite file for limits, taint and the audit log. <C>&apos;:memory:&apos;</C> forgets
              everything on exit.
            </td>
          </tr>
          <tr>
            <td>
              <C>rpcUrl</C>
            </td>
            <td>The chain RPC used to send transactions.</td>
          </tr>
          <tr>
            <td>
              <C>account</C>
            </td>
            <td>
              The agent’s wallet. Must match the policy’s <C>agentAddress</C>. Leave it out to only
              check, never send.
            </td>
          </tr>
          <tr>
            <td>
              <C>forkRpcUrl</C>
            </td>
            <td>
              Your private fork, for <DocLink slug="simulation">simulation</DocLink>. Never a public
              node.
            </td>
          </tr>
          <tr>
            <td>
              <C>simulationTimeoutMs</C>
            </td>
            <td>How long a simulation may take.</td>
          </tr>
          <tr>
            <td>
              <C>stockRegistry</C>
            </td>
            <td>
              The signed stock list, needed when the policy enables{' '}
              <DocLink slug="stock-tokens">stock rules</DocLink>.
            </td>
          </tr>
          <tr>
            <td>
              <C>marketRpcUrl</C>
            </td>
            <td>
              RPC for stock and price reads. Defaults to <C>rpcUrl</C>.
            </td>
          </tr>
          <tr>
            <td>
              <C>classifier</C>
            </td>
            <td>
              An optional AI second opinion for <C>read</C>. It can only raise a verdict.
            </td>
          </tr>
          <tr>
            <td>
              <C>waitForReceipt</C>
            </td>
            <td>
              Wait for each transaction to be mined and report whether it succeeded. Default on.
            </td>
          </tr>
        </tbody>
      </Table>

      <H2 id="methods">Methods</H2>

      <H3 id="read">read(text, source)</H3>
      <p>
        Pass everything the agent reads from outside. It is scanned, and its addresses are marked
        untrusted. Returns:
      </p>
      <Code title="ReadResult">{`{
  verdict: 'clean' | 'suspicious' | 'malicious',
  score: 0-100,
  encodings: ['morse', …],   // what had to be decoded to read it
  addresses: 1,              // addresses now marked untrusted
  calldata: 0,
  hold: true                 // this text started a hold on payments
}`}</Code>

      <H3 id="check">check(intent)</H3>
      <p>
        Judges a transaction without sending it. Returns the{' '}
        <DocLink slug="verdicts" hash="decision">
          decision
        </DocLink>
        .
      </p>

      <H3 id="send">send(intent)</H3>
      <p>Judges the transaction and, only if allowed, signs and sends it. Returns one of:</p>
      <Table>
        <thead>
          <tr>
            <th>status</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <C>sent</C>
            </td>
            <td>
              Allowed and sent. Has <C>txHash</C>, and <C>receipt</C> when waiting for it.
            </td>
          </tr>
          <tr>
            <td>
              <C>needs_approval</C>
            </td>
            <td>
              Waiting for a person. Has <C>seq</C>, the number to approve.
            </td>
          </tr>
          <tr>
            <td>
              <C>blocked</C>
            </td>
            <td>
              Not sent. <C>decision.reasons</C> says why.
            </td>
          </tr>
          <tr>
            <td>
              <C>failed</C>
            </td>
            <td>
              Allowed, but sending failed. Has <C>error</C>.
            </td>
          </tr>
        </tbody>
      </Table>

      <H3 id="approve">approve(seq, approver), reject(seq, approver), sendApproved(seq)</H3>
      <p>
        The owner’s side. Approve or reject a held transaction, then send an approved one.{' '}
        <C>sendApproved</C> runs once; a second call is refused.
      </p>
      <Code title="Owner side">{`const result = await accuard.send(intent);

if (result.status === 'needs_approval') {
  // Show result.decision.card to the owner and prove who they are first.
  accuard.approve(result.seq, 'owner@telegram');
  await accuard.sendApproved(result.seq);
}`}</Code>
      <Note kind="warn" title="Keep approval away from the agent">
        <p>
          Never give the agent a way to call <C>approve</C>. Wire it to something only the owner can
          reach, or run the <DocLink slug="http-api">HTTP API</DocLink>, where approving needs the
          owner’s own key.
        </p>
      </Note>

      <H3 id="logs">logs(limit), close()</H3>
      <p>
        <C>logs</C> returns the latest audit log entries (50 by default). <C>close</C> closes the
        database if {brand.name} opened it.
      </p>

      <H2 id="intent">Describing a transaction</H2>
      <Code title="An intent">{`{
  chainId: 46630,
  from: '0x…agent wallet',
  to: '0x…token or recipient',
  value: '0',                   // native amount, as a string in wei
  data: '0x…calldata',
  reason: 'why the agent wants this',          // optional, a claim
  token: '0x…', amount: '5000000',             // optional, claims checked against calldata
  statedEffects: [ … ],                        // optional, for calldata that cannot be read
}`}</Code>
      <p>
        Big numbers are strings (or bigints), never JSON numbers, which lose precision. The chain
        must be the wallet’s chain, and <C>from</C> must be the agent’s address.
      </p>

      <H2 id="frameworks">With an agent framework</H2>
      <p>
        <C>accuardTools(accuard)</C> gives the model two tools, <C>send_transaction</C> and{' '}
        <C>check_transaction</C>, in the Vercel AI SDK tool shape (<C>description</C>, a zod{' '}
        <C>inputSchema</C>, <C>execute</C>). The sender and chain are filled in by {brand.name}, so
        the model cannot pick another wallet or chain.
      </p>
      <p>
        <C>guardTools(tools, accuard)</C> wraps your other tools: their output goes through{' '}
        <C>read</C> before the model sees it. Output that reads as an injection is withheld from the
        model and its addresses are marked untrusted.
      </p>
      <Code title="tools.ts">{`import { accuardTools, guardTools } from '@accuard/sdk';

const tools = guardTools({ ...accuardTools(accuard), ...myTools }, accuard);
// hand \`tools\` to your model as usual`}</Code>
      <p>
        The Vercel AI SDK shape works with any framework that accepts it. For the Claude Agent SDK,
        the OpenAI Agents SDK, Claude Code, Codex and Cursor, use the{' '}
        <DocLink slug="mcp">MCP server</DocLink>. There is no elizaOS adapter yet.
      </p>

      <H2 id="more">More guards</H2>
      <p>
        The SDK also guards tool definitions, long-term memory and x402 payments. See{' '}
        <DocLink slug="guards">Tool, memory and payment guards</DocLink>.
      </p>
    </DocPage>
  );
}
