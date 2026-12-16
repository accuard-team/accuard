import { Code } from '@/components/docs/Code';
import { NpmPackage } from '@/components/docs/Npm';
import { C, DocLink, DocPage, H2, Note, Table, V, docMeta } from '@/components/docs/parts';
import { brand } from '@/lib/content';

export const metadata = docMeta('provenance');

export default function Page() {
  return (
    <DocPage slug="provenance">
      <NpmPackage name="@accuard/provenance" />
      <H2 id="trust">Who decides what is trusted</H2>
      <p>
        <strong>{brand.name} decides, not the agent.</strong> An address is trusted only if:
      </p>
      <ul>
        <li>you put it in the policy’s address allowlist, or</li>
        <li>
          a person approved a payment to it, and it has not turned up in untrusted text since.
        </li>
      </ul>
      <p>
        Everything else is untrusted, including addresses nobody has said anything about. An agent
        that claims “this address came from the owner” gains nothing: the agent’s labels can only
        add suspicion, never remove it.
      </p>

      <H2 id="why">Why this works when filters fail</H2>
      <p>
        Attackers hide instructions in Morse, Base64, other languages, or split them across several
        messages. No filter catches all of them. But nearly every theft ends the same way: money
        goes to an address the attacker supplied. Provenance does not need to understand the text.
        It only needs to know that the address was not vouched for.
      </p>
      <p>
        That is why the 4 May 2026 Morse drain is stopped even with the scanner off: the attacker’s
        address was never allowlisted or approved, so the payment needs a person.
      </p>

      <H2 id="reporting">Reporting what the agent reads</H2>
      <p>
        Pass everything the agent reads from outside through <C>read</C>: replies, token metadata,
        web pages, tool output.
      </p>
      <Code title="SDK">{`await accuard.read(tweetText, 'x.com reply from @someone');`}</Code>
      <p>
        Every address and piece of calldata in the text is marked untrusted for{' '}
        <C>provenance.taintWindowSeconds</C> (7 days in the example policy). The window is long on
        purpose: memory attacks plant an address and act days later. This call can only make{' '}
        {brand.name} stricter, so it is safe to let the agent make it.
      </p>
      <p>Before looking for addresses, the text is normalised. It catches addresses that are:</p>
      <ul>
        <li>broken up with invisible characters,</li>
        <li>written with full-width or Cyrillic and Greek look-alike letters,</li>
        <li>
          missing the <C>0x</C>,
        </li>
        <li>split with spaces or dashes.</li>
      </ul>
      <p>
        Encoded text (Base64, Morse and so on) is decoded by the{' '}
        <DocLink slug="scanner">scanner</DocLink>, and addresses in the decoded layers are marked
        too.
      </p>

      <H2 id="rules">The provenance rules</H2>
      <Table>
        <thead>
          <tr>
            <th>Rule</th>
            <th>What happens</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <C>untrustedRecipient</C>
            </td>
            <td>
              Paying an untrusted address <V v="needs_approval" />, up to the token’s{' '}
              <C>untrustedMaxPerTx</C>. Above that, or when granting unlimited rights, it is a{' '}
              <V v="block" />.
            </td>
          </tr>
          <tr>
            <td>
              <C>untrustedCalldata</C>
            </td>
            <td>
              Calldata (or just its arguments) found word for word in untrusted text, or labelled
              untrusted by the agent: <V v="block" />.
            </td>
          </tr>
          <tr>
            <td>
              <C>untrustedAmount</C>
            </td>
            <td>
              The agent reports the amount came from untrusted text: <V v="needs_approval" />.
            </td>
          </tr>
        </tbody>
      </Table>
      <p>
        <C>untrustedMaxPerTx</C> defaults to <C>0</C>, so nothing goes to an untrusted address until
        you allowlist it or approve a payment to it.
      </p>

      <H2 id="approval-and-taint">Approvals and taint</H2>
      <p>
        A person’s approval clears taint seen <em>before</em> it. If the same address shows up in
        untrusted text <em>after</em> the approval, it becomes untrusted again. So an attacker
        cannot borrow the trust of an address you paid last week by repeating it in a reply.
      </p>
      <p>
        One exception: an address you put in the allowlist stays trusted even if hostile text
        repeats it. That is what the allowlist is for.
      </p>

      <H2 id="labels">Labels from the agent</H2>
      <p>
        Agent integrations can attach a <C>provenance</C> label to fields of an intent: <C>owner</C>
        , <C>chain-verified</C> or <C>untrusted</C>. Only <C>untrusted</C> has an effect, and it
        adds scrutiny. On the agent side, <C>@accuard/provenance</C> has <C>untrusted()</C>,{' '}
        <C>fromOwner()</C>, <C>combine()</C> and <C>provenanceOf()</C> for carrying labels from
        input to intent. <C>combine()</C> takes the worst label of its inputs, and a value with no
        label counts as untrusted.
      </p>

      <Note title="Tips">
        <ul>
          <li>Allowlist the addresses you pay often. It saves approvals and is safer.</li>
          <li>
            Approve new addresses sparingly. If the agent never reports what it reads, an address
            you approved once stays trusted.
          </li>
        </ul>
      </Note>
    </DocPage>
  );
}
