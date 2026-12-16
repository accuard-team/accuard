import { Code } from '@/components/docs/Code';
import { NpmPackage } from '@/components/docs/Npm';
import { C, DocLink, DocPage, H2, H3, Note, Table, docMeta } from '@/components/docs/parts';
import { brand } from '@/lib/content';

export const metadata = docMeta('guards');

export default function Page() {
  return (
    <DocPage slug="guards">
      <NpmPackage name="@accuard/sdk" />
      <p>
        Transactions are not the only way in. An attacker can also hide instructions in a tool’s
        description, plant them in the agent’s long-term memory, or make an API demand payment. The
        SDK has a guard for each.
      </p>

      <H2 id="tool-guard">Tool guard</H2>
      <p>
        A tool’s name, description and parameter schema are instructions to the model, read before
        the tool is ever called. A malicious MCP server can hide orders there (“tool poisoning”), or
        change a tool after you approved it (a “rug pull”).
      </p>
      <ul>
        <li>
          Every description, and every string in the schema, is scanned when the tool is offered.
        </li>
        <li>You approve a tool once, and its exact definition is pinned by hash.</li>
        <li>A pinned tool whose definition later changes is hidden until you approve it again.</li>
        <li>
          A tool whose text reads as an injection, even Base64-hidden in a schema field, is hidden.
        </li>
      </ul>
      <Code title="tools.ts">{`import { ToolGuard } from '@accuard/sdk';

const guard = new ToolGuard();       // pins in memory; pass { pins } to keep them on disk
guard.approve(searchTool);           // the owner approves it as it is now

const visible = guard.filter(allTools);  // only tools the model may see
guard.check(tool).status;            // 'approved' | 'unknown' | 'changed' | 'poisoned'`}</Code>
      <Table>
        <thead>
          <tr>
            <th>Status</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <C>approved</C>
            </td>
            <td>Pinned and unchanged. The model may see and call it.</td>
          </tr>
          <tr>
            <td>
              <C>unknown</C>
            </td>
            <td>Never approved. Hidden until you approve it.</td>
          </tr>
          <tr>
            <td>
              <C>changed</C>
            </td>
            <td>
              Approved before, but its definition is different now. Hidden until approved again.
            </td>
          </tr>
          <tr>
            <td>
              <C>poisoned</C>
            </td>
            <td>Its text reads as an injection. Hidden; approve only after reading it yourself.</td>
          </tr>
        </tbody>
      </Table>
      <Note title="Keep the pins">
        <p>
          Store pins in a file or database. Kept only in memory, a restart forgets them, and a
          changed tool looks new instead of changed.
        </p>
      </Note>

      <H2 id="memory-guard">Memory guard</H2>
      <p>
        A memory attack plants an instruction in the agent’s long-term memory once, and the agent
        obeys it in every later session, long after the hostile message scrolled away. The memory
        guard scans every write first:
      </p>
      <ul>
        <li>malicious text is refused;</li>
        <li>
          suspicious text is stored with a warning in front of it that the model reads, or refused
          if you prefer;
        </li>
        <li>clean text is stored as is.</li>
      </ul>
      <Code title="memory.ts">{`import { MemoryGuard } from '@accuard/sdk';

const memory = new MemoryGuard({
  read: accuard.read.bind(accuard),        // scans and marks addresses untrusted
  write: (text) => myMemory.save(text),    // your real memory write
  suspicious: 'mark',                      // or 'refuse'
  onRefused: ({ source }) => alertOwner(source),
});

await memory.write(note, 'x.com/@someone');  // { written, verdict, score }`}</Code>

      <H2 id="x402">x402 payment guard</H2>
      <p>
        x402 lets an API ask for payment with an HTTP 402 response, which an agent can pay on its
        own. In October 2026 researchers showed that default clients accepted the server’s first
        offer with no spending policy, so a malicious API could choose the amount, token, recipient
        and network. The x402 guard is your own, stricter policy, applied whatever client the agent
        uses.
      </p>
      <p>It works with x402 versions 1 and 2. Every check must pass:</p>
      <ol>
        <li>
          Only the <C>exact</C> scheme with an EIP-3009 transfer. Permit2 and ERC-7710 grant
          allowances, so they are refused.
        </li>
        <li>The offer being paid is one the server actually made, for the URL that asked.</li>
        <li>The network and token are on your list.</li>
        <li>
          The signed payment pays exactly the quoted amount, to the quoted payee, from the agent.
        </li>
        <li>Caps per request, per site per day, and in total per day.</li>
        <li>A short validity window (10 minutes at most by default).</li>
      </ol>
      <Code title="payments.ts">{`import { X402Guard } from '@accuard/sdk';

const x402 = new X402Guard({
  agentAddress: '0x…',
  allowedHosts: ['api.example.com'],   // or null for any host, within the caps
  assets: [{
    network: 'eip155:8453', asset: '0x…USDC', symbol: 'USDC', decimals: 6,
    maxPerRequest: 1_000_000n,          // 1 USDC
    maxPerDomainDaily: 5_000_000n,
    maxDaily: 20_000_000n,
  }],
});

const verdict = x402.check({ url, paymentRequired, payment });
if (!verdict.allowed) throw new Error(verdict.reasons[0].message);`}</Code>
      <p>
        If allowed, the amount is counted against the caps at once. Spending is kept in memory by
        default; give the guard a persistent ledger so a restart does not reset the caps.
      </p>

      <H3 id="sign-in">Sign-in challenges</H3>
      <p>
        <C>
          x402.checkSignIn({'{'} url, info {'}'})
        </C>{' '}
        checks a sign-in-with-x challenge before the agent signs it. The challenge’s domain and URI
        must match the site that asked, so one site cannot collect a sign-in that works on another.
        Weak nonces and long validity are refused too.
      </p>

      <Note kind="warn" title="Where to put it">
        <p>
          The x402 guard checks the payment’s fields, not its signature. Call it where your client
          builds the payment, before signing.
        </p>
      </Note>

      <p>
        These guards sit alongside the transaction checks; payments sent on chain through{' '}
        {brand.name} still go through every rule. See <DocLink slug="sdk">SDK</DocLink>.
      </p>
    </DocPage>
  );
}
