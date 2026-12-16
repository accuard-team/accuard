import { Code } from '@/components/docs/Code';
import { C, DocLink, DocPage, H2, Note, Table, V, docMeta } from '@/components/docs/parts';
import { brand } from '@/lib/content';

export const metadata = docMeta('verdicts');

export default function Page() {
  return (
    <DocPage slug="verdicts">
      <H2 id="how-decided">How the verdict is reached</H2>
      <p>
        Every rule runs on every transaction. Each rule can say nothing, ask for a person, or block.
        Then:
      </p>
      <ul>
        <li>
          If <strong>any</strong> rule blocks, the answer is <V v="block" />.
        </li>
        <li>
          Otherwise, if any rule asks for a person, the answer is <V v="needs_approval" />.
        </li>
        <li>
          Only when no rule objects is the answer <V v="allow" />.
        </li>
      </ul>
      <p>
        Because every rule runs, you see all the reasons at once, not just the first. A rule that
        crashes counts as a block.
      </p>

      <H2 id="decision">What a decision contains</H2>
      <Code title="A decision, shortened">{`{
  decision: 'needs_approval',
  reasons: [
    {
      rule: 'untrustedRecipient',
      outcome: 'needs_approval',
      code: '…',
      message: '3,000,000,000 DRB would go to an untrusted address. …'
    }
  ],
  card: { … },        // the approval card: what the agent says vs. what will happen
  seq: 42,            // its number in the audit log
  intentHash: '0x…',  // which exact transaction was judged
  policyVersion: '0x…'
}`}</Code>
      <Table>
        <thead>
          <tr>
            <th>Field</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <C>decision</C>
            </td>
            <td>
              <C>allow</C>, <C>needs_approval</C> or <C>block</C>: what the caller should do.
            </td>
          </tr>
          <tr>
            <td>
              <C>verdict</C>
            </td>
            <td>
              The real verdict. It differs from <C>decision</C> only in shadow mode.
            </td>
          </tr>
          <tr>
            <td>
              <C>reasons</C>
            </td>
            <td>One entry per rule that objected, with a code and a plain-language message.</td>
          </tr>
          <tr>
            <td>
              <C>card</C>
            </td>
            <td>The approval card shown to the person deciding.</td>
          </tr>
          <tr>
            <td>
              <C>seq</C>
            </td>
            <td>The decision’s number in the audit log. Approvals and execution refer to it.</td>
          </tr>
          <tr>
            <td>
              <C>intentHash</C>, <C>policyVersion</C>
            </td>
            <td>Bind the decision to the exact transaction and the exact policy that judged it.</td>
          </tr>
        </tbody>
      </Table>

      <H2 id="approvals">Approving or rejecting</H2>
      <p>
        A <V v="needs_approval" /> waits for a person. They read the approval card and answer. With
        the SDK:
      </p>
      <Code title="Owner side">{`accuard.approve(result.seq, 'owner@telegram');   // or accuard.reject(...)
await accuard.sendApproved(result.seq);            // signs and sends it, once`}</Code>
      <ul>
        <li>
          <strong>Only the owner approves.</strong> Over the{' '}
          <DocLink slug="http-api">HTTP API</DocLink> approval needs the owner’s key; the agent’s
          key is refused, so a hijacked agent cannot approve its own payments.
        </li>
        <li>
          <strong>Approvals expire.</strong> A request must be answered within 10 minutes, and an
          approved transaction sent within 10 minutes of the approval. After that, ask again.
        </li>
        <li>
          <strong>Policy changes cancel approvals.</strong> If the policy changed since the decision
          was made, it cannot be approved or executed.
        </li>
        <li>
          <strong>Pending approvals hold their share of the daily cap</strong>, so a queue of
          requests cannot add up to more than your limit.
        </li>
        <li>
          <strong>Approving a new address trusts it</strong>, until it turns up again in something
          the agent reads. See <DocLink slug="provenance">Provenance</DocLink>.
        </li>
      </ul>

      <H2 id="execute-once">Each decision runs once</H2>
      <p>
        A decision can be executed at most once, within the approval window and under the policy
        version that judged it. A retry or a second call is refused, and the send and its
        transaction hash are written to the audit log. If execution is refused, the reason is one of
        these:
      </p>
      <Table>
        <thead>
          <tr>
            <th>Code</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <C>NOT_EXECUTABLE</C>
            </td>
            <td>The decision was a block, or an approval request nobody approved.</td>
          </tr>
          <tr>
            <td>
              <C>ALREADY_EXECUTED</C>
            </td>
            <td>It was already sent.</td>
          </tr>
          <tr>
            <td>
              <C>EXPIRED</C>
            </td>
            <td>More than 10 minutes passed since it was allowed or approved.</td>
          </tr>
          <tr>
            <td>
              <C>POLICY_CHANGED</C>
            </td>
            <td>The policy changed after the decision.</td>
          </tr>
          <tr>
            <td>
              <C>NOT_PENDING</C>, <C>ALREADY_RESOLVED</C>
            </td>
            <td>
              When approving: the decision was not waiting for approval, or was already answered.
            </td>
          </tr>
        </tbody>
      </Table>

      <H2 id="audit-log">The audit log</H2>
      <p>
        Every decision, approval and send is written to a log in the same SQLite database. Each
        entry’s hash covers the one before it, so an edited, deleted or reordered entry is detected.
        Read it with <C>accuard.logs()</C> or <C>GET /v1/logs</C>.
      </p>
      <Note title="What the log does not stop">
        <p>
          Someone with write access to the database could rebuild the whole chain. Signing entries
          and anchoring them on chain are planned. See{' '}
          <DocLink slug="security">Security and limits</DocLink>.
        </p>
      </Note>

      <H2 id="shadow-mode">Shadow mode</H2>
      <p>
        With <C>&quot;mode&quot;: &quot;shadow&quot;</C> in the policy, {brand.name} logs the real
        verdict but tells the caller to allow. Use it to try a policy on real traffic, then switch
        to <C>&quot;enforce&quot;</C>.
      </p>
    </DocPage>
  );
}
