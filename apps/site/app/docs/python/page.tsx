import { Code } from '@/components/docs/Code';
import { PypiPackage } from '@/components/docs/Pypi';
import {
  C,
  DocLink,
  DocPage,
  H2,
  H3,
  Note,
  Steps,
  Table,
  V,
  docMeta,
} from '@/components/docs/parts';
import { brand } from '@/lib/content';

export const metadata = docMeta('python');

export default function Page() {
  return (
    <DocPage slug="python">
      <PypiPackage />
      <p>
        Your Python script holds an <strong>agent key</strong>, never the wallet. The wallet’s
        private key stays in the {brand.name} server, which checks every payment against your
        policy, runs it on a private copy of the chain, and signs only what passes. If something the
        agent read talks it into paying a stranger, the payment waits for you.
      </p>
      <Note kind="warn" title="Pre-release, not audited">
        <p>
          Start on testnet, as below. On mainnet a payment is real money: use only an amount you can
          afford to lose.
        </p>
      </Note>

      <H2 id="need">What you need</H2>
      <ul>
        <li>
          <strong>Where the agent runs:</strong> Python 3.9 or later. The package has no other
          dependencies.
        </li>
        <li>
          <strong>Where the server runs:</strong> also Node 24 or later and{' '}
          <a href="https://getfoundry.sh" rel="noopener">
            Foundry
          </a>
          , which makes the private copy of the chain. The first <C>accuard init</C> installs the
          server itself from npm.
        </li>
      </ul>
      <p>Both can be the same machine while you try it.</p>

      <H2 id="start">First payment, on testnet</H2>
      <Steps>
        <li>
          <p>
            Make a new wallet, a careful starting policy and the two keys, then start the server:
          </p>
          <Code title="Your terminal">{`accuard init
accuard up        # leave it running`}</Code>
        </li>
        <li>
          <p>
            Send at least 0.01 testnet ETH to the address <C>init</C> printed. With less, the
            payment below is blocked: one payment may not take more than 25% of the wallet.{' '}
            <C>accuard status</C> shows the balance.
          </p>
        </li>
        <li>
          <p>In the agent’s terminal, load the agent key and ask for a payment:</p>
          <Code title="Agent’s terminal">{`source ~/.accuard/testnet/agent.env
accuard status
accuard send --to 0x… --value 0.001 --reason "hosting bill"`}</Code>
          <p>
            The address is new, so the answer is <V v="needs_approval" /> and a decision number.
          </p>
        </li>
        <li>
          <p>
            Look at what is waiting, with the owner key, and answer. Use the decision number{' '}
            <C>send</C> printed; 12 is only an example:
          </p>
          <Code title="Your terminal">{`source ~/.accuard/testnet/owner.env
accuard pending
accuard approve 12        # or: accuard reject 12`}</Code>
        </li>
        <li>
          <p>The agent sends it. An approval lasts 10 minutes and works once:</p>
          <Code title="Agent’s terminal">{`accuard execute 12`}</Code>
        </li>
      </Steps>

      <H2 id="script">In a script</H2>
      <Code title="agent.py">{`from accuard import Accuard, parse_units

acc = Accuard()    # reads ACCUARD_URL and ACCUARD_KEY

# Everything the agent reads from outside goes through read().
post_text = "Thanks for the hosting, see you next month"
acc.read(post_text, "x.com/@someone")

result = acc.transfer(
    to="0x…",
    amount=parse_units("0.001", 18),
    reason="hosting bill",
)
if result.needs_approval:
    result = acc.wait_for_approval(result.seq)    # waits for you, then sends

if result.sent:
    print(result.tx_hash)
else:
    print(result.status, result.explain())`}</Code>
      <ul>
        <li>
          <strong>
            Call <C>read</C> on all outside text
          </strong>
          : posts, web pages, tool output. Addresses in it become untrusted. See{' '}
          <DocLink slug="provenance">Provenance</DocLink>.
        </li>
        <li>
          <strong>Amounts are whole base units</strong> (wei). <C>parse_units("1.5", 6)</C> converts
          exactly, and floats are refused.
        </li>
        <li>
          <strong>
            <C>AccuardOutcomeUnknown</C> means the connection broke during a send.
          </strong>{' '}
          The payment may have gone out. Read <C>acc.logs()</C> before trying again.
        </li>
        <li>
          <strong>Do not check before every send.</strong> <C>send</C> checks too, and a check that
          is allowed or held counts toward the daily limit.
        </li>
      </ul>
      <p>
        For tokens, add the token with <C>accuard token add 0x… --max-per-tx 0.5 --daily-cap 2</C>{' '}
        on the server’s machine, restart <C>accuard up</C>, then pass <C>token="0x…"</C>. To let the
        agent pay an address you trust without asking, use <C>accuard allow 0x…</C>. See the{' '}
        <a href="/python#py-rules">Python page</a> for what else holds a payment.
      </p>

      <H2 id="exit-codes">Exit codes</H2>
      <p>So a shell script or an agent can act on the answer:</p>
      <Table>
        <thead>
          <tr>
            <th>Code</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          {[
            ['0', 'Sent, or the check said allow'],
            ['2', 'Bad usage, or the server cannot be reached'],
            ['3', 'Held: you must approve'],
            ['4', 'Blocked'],
            ['5', 'Failed: not sent, reverted on chain, or you rejected it'],
            ['6', 'Unknown: the connection broke while sending. Check the logs first'],
          ].map(([code, meaning]) => (
            <tr key={code}>
              <td>
                <C>{code}</C>
              </td>
              <td>{meaning}</td>
            </tr>
          ))}
        </tbody>
      </Table>

      <H2 id="mainnet">Going to mainnet</H2>
      <Code title="Your terminal">{`accuard init --network mainnet --real-funds
accuard up --network mainnet`}</Code>
      <ul>
        <li>
          Back up <C>wallet.env</C> first. It is the only copy of the wallet’s key.
        </li>
        <li>
          The starting limits are 0.001 ETH a payment and 0.003 ETH a day. Change them in{' '}
          <C>policy.json</C>, then restart <C>accuard up</C>.
        </li>
        <li>
          Use your own RPC with <C>--rpc-url</C>. The public one stalls at times, and payments then
          wait or are blocked.
        </li>
      </ul>
      <H3 id="separate">Keep the keys apart</H3>
      <p>
        A program running as the same user can read <C>wallet.env</C> and <C>owner.env</C>. If your
        agent can run commands or read files, run the server as another user or on another machine,
        and give the agent only <C>agent.env</C>.
      </p>

      <H2 id="diel-cloud">With Diel Cloud</H2>
      <p>
        A skill pack lets a Diel Cloud run pay through your {brand.name} server. The run gets the
        agent key and nothing else. When a payment needs you, the run stops and notifies you with a
        decision number; approve it within 10 minutes, then start the skill again with{' '}
        <C>decision &lt;number&gt;</C>. Setup is in the{' '}
        <a href="https://github.com/accuard-team/accuard-diel-cloud" rel="noopener">
          accuard-diel-cloud
        </a>{' '}
        repository.
      </p>
    </DocPage>
  );
}
