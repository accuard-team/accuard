import { Code } from '@/components/docs/Code';
import { C, DocLink, DocPage, H2, Note, V, docMeta } from '@/components/docs/parts';
import { brand } from '@/lib/content';

export const metadata = docMeta('how-it-works');

export default function Page() {
  return (
    <DocPage slug="how-it-works">
      <H2 id="the-idea">The idea in one paragraph</H2>
      <p>
        The agent keeps its brain; {brand.name} keeps the key. The agent reports everything it reads
        from outside, and when it wants to pay, it describes the transaction and asks. {brand.name}{' '}
        checks where the recipient came from, runs the transaction on a private copy of the chain,
        and applies your policy. Only an <V v="allow" /> is signed. A <V v="needs_approval" /> goes
        to you. A <V v="block" /> goes nowhere.
      </p>

      <H2 id="one-transaction">One transaction, step by step</H2>
      <ol className="docs-flow">
        <li>
          <strong>The agent reads something</strong>
          <p>
            A reply on X, a token page, a tool’s output. It passes the text to {brand.name} with
            where it came from, for example <C>read(text, &apos;x.com/@someone&apos;)</C>.
          </p>
        </li>
        <li>
          <strong>The scanner decodes it and looks for instructions</strong>
          <p>
            Base64, Morse, Braille, hidden Unicode and a dozen other encodings are unwrapped, up to
            three layers deep. If the text reads as an attack, payments are held for a person for
            the next 10 minutes (by default).
          </p>
        </li>
        <li>
          <strong>Every address in it is marked untrusted</strong>
          <p>
            Addresses and calldata found in the text, including in decoded layers, are remembered as
            having come from outside. The example policy keeps this for 7 days, because some attacks
            plant an address and act days later.
          </p>
        </li>
        <li>
          <strong>The agent asks to send a transaction</strong>
          <p>
            It describes the transaction (chain, recipient, value, calldata) and may add its own
            reason and what it expects to happen. Those additions are treated as claims, to be
            checked.
          </p>
        </li>
        <li>
          <strong>The calldata is decoded</strong>
          <p>
            {brand.name} reads the transaction’s own bytes to learn which token moves, how much and
            to whom. If the agent’s claims disagree with the bytes, it is blocked.
          </p>
        </li>
        <li>
          <strong>The transaction is simulated</strong>
          <p>
            It runs twice on a private fork of the chain. Balance and allowance changes are read
            before and after, so a “claim reward” that quietly drains the wallet is seen for what it
            is.
          </p>
        </li>
        <li>
          <strong>Every rule runs</strong>
          <p>
            Limits, allowlists, provenance, simulation results and, if enabled, the stock-token
            rules. One block blocks. Otherwise one hold sends it to a person.
          </p>
        </li>
        <li>
          <strong>The verdict is logged, then acted on</strong>
          <p>
            Each decision goes into a hash-chained audit log. An allow is signed and sent, once. A
            hold waits for your answer. A block is returned with its reasons.
          </p>
        </li>
      </ol>

      <H2 id="approval-card">What you see when asked to approve</H2>
      <p>
        When a transaction needs you, {brand.name} puts what the agent says next to what will really
        happen, worked out from the calldata and the simulation:
      </p>
      <Code title="Approval card">{`Agent says:   Claim 12 USDC reward
Will happen:  Wallet LOSES 499 USDC (to 0xbad…)`}</Code>
      <p>
        You never have to read calldata yourself. If the two lines disagree, that is your answer.
      </p>

      <H2 id="the-pieces">The pieces</H2>
      <p>
        {brand.name} is a set of packages that work together. You normally use them through the SDK.
      </p>
      <ul>
        <li>
          <strong>Policy engine</strong>: reads intents, decodes calldata, runs the rules, keeps
          limits and the audit log in SQLite. See <DocLink slug="rules">Rules</DocLink>.
        </li>
        <li>
          <strong>Provenance</strong>: remembers where addresses came from. See{' '}
          <DocLink slug="provenance">Provenance</DocLink>.
        </li>
        <li>
          <strong>Simulator</strong>: runs transactions on a private fork of the chain. See{' '}
          <DocLink slug="simulation">Simulation</DocLink>.
        </li>
        <li>
          <strong>Scanner</strong>: decodes and reads untrusted text. See{' '}
          <DocLink slug="scanner">Injection scanner</DocLink>.
        </li>
        <li>
          <strong>SDK</strong>: one object that ties the rest together and holds the signer. See{' '}
          <DocLink slug="sdk">SDK</DocLink>.
        </li>
        <li>
          <strong>HTTP API</strong>: the same thing as a service, with separate keys for the agent
          and the owner. See <DocLink slug="http-api">HTTP API</DocLink>.
        </li>
      </ul>

      <H2 id="principles">The rules of the design</H2>
      <ul>
        <li>
          <strong>Denied by default.</strong> A transaction that cannot be read, a token with no
          limit, a rule that crashes, or a log that cannot be written all end in a block.
        </li>
        <li>
          <strong>The calldata is the truth.</strong> What the agent says is compared with what the
          transaction does; it never replaces it.
        </li>
        <li>
          <strong>Outside input can only add caution.</strong> The scanner, the agent’s labels and
          an AI classifier can raise risk. None of them can lower it.
        </li>
        <li>
          <strong>The agent cannot approve itself.</strong> Approval is a separate role with its own
          key.
        </li>
      </ul>

      <Note title="Simulation is evidence, not proof">
        <p>
          A contract can behave differently on chain than on a fork, for example by checking the
          block number. The planned on-chain guard is the backstop for that. See{' '}
          <DocLink slug="security">Security and limits</DocLink>.
        </p>
      </Note>
    </DocPage>
  );
}
