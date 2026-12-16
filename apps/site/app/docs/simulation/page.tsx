import { Code } from '@/components/docs/Code';
import { NpmPackage } from '@/components/docs/Npm';
import { C, DocLink, DocPage, H2, Note, Table, V, docMeta } from '@/components/docs/parts';
import { brand } from '@/lib/content';

export const metadata = docMeta('simulation');

export default function Page() {
  return (
    <DocPage slug="simulation">
      <NpmPackage name="@accuard/simulator" />
      <H2 id="why">Why simulate</H2>
      <p>
        Calldata says what a transaction <em>asks</em> for. Simulation shows what it <em>does</em>.
        A call to <C>claimReward()</C> has no arguments, so its calldata names no amount and no
        recipient. Run it, and it may send 499 USDC to an attacker using an allowance the agent
        granted weeks ago.
      </p>
      <p>
        {brand.name} runs every transaction on a private copy of the chain before deciding, and
        compares what happened with what was expected.
      </p>

      <H2 id="how">How a simulation runs</H2>
      <ul>
        <li>
          <strong>On a private fork.</strong> The transaction runs on your own local copy of the
          chain (anvil), with <C>eth_simulateV1</C>. Nothing is mined, so simulations can run side
          by side and cannot leave the fork in a bad state.
        </li>
        <li>
          <strong>Twice.</strong> It must behave the same both times, or the result is refused.
        </li>
        <li>
          <strong>With real balances.</strong> A small contract reads balances and allowances just
          before and just after the transaction, in the same simulated block. The token contracts
          report the numbers themselves.
        </li>
        <li>
          <strong>With real gas.</strong> Gas is charged at the block’s real base fee.
        </li>
        <li>
          <strong>Bound to the transaction.</strong> The result is tied to the intent by hash, so a
          simulation of one transaction cannot be presented for another.
        </li>
      </ul>
      <Note kind="warn" title="Never simulate on a public node">
        <p>
          A public RPC would learn every transaction your agent considers, before it is sent. Point
          the simulator only at your own fork.
        </p>
      </Note>

      <H2 id="checks">What it catches</H2>
      <Table>
        <thead>
          <tr>
            <th>Rule</th>
            <th>Holds or blocks when</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <C>simulationStatus</C>
            </td>
            <td>
              There is no simulation, or it failed or timed out (your choice: <V v="block" /> or{' '}
              <V v="needs_approval" />
              ); the transaction reverts (<V v="block" />
              ).
            </td>
          </tr>
          <tr>
            <td>
              <C>effectMismatch</C>
            </td>
            <td>
              The wallet loses more than expected, pays someone not named, grants an allowance or
              approval not asked for, loses an NFT, or a swap pays nothing back.
            </td>
          </tr>
          <tr>
            <td>
              <C>walletLoss</C>
            </td>
            <td>
              One transaction takes more than <C>maxLossPercent</C> of any one token the wallet
              holds.
            </td>
          </tr>
          <tr>
            <td>
              <C>unknownCallee</C>
            </td>
            <td>
              Code runs in a contract not listed anywhere in the policy (your choice: block, ask, or
              ignore).
            </td>
          </tr>
        </tbody>
      </Table>
      <p>
        What the simulation finds also feeds the other rules. A recipient only the simulation saw is
        checked against the allowlist, and what really moved counts toward the per-transaction limit
        and the daily cap.
      </p>

      <H2 id="expected-effects">Expected effects</H2>
      <p>
        {brand.name} compares the simulation with what it expected: the decoded calldata when it can
        read it, otherwise what the agent states it expects to happen:
      </p>
      <Code title="Part of an intent">{`statedEffects: [
  { type: 'send', token: USDC, amount: '5000000', to: vault }
]`}</Code>
      <p>
        Stated effects can only narrow what is allowed. They never override calldata that can be
        read.
      </p>
      <p>
        With <C>resolvesUndetermined</C> on, a call the decoder cannot read (an unknown function or
        a router call) is no longer sent to a person just for that, once the simulation shows what
        it does. Malformed calldata is never excused.
      </p>

      <H2 id="set-up">Setting it up</H2>
      <p>
        Start a fork, warm it up, and give its address to {brand.name}. With the SDK, pass it as{' '}
        <C>forkRpcUrl</C>:
      </p>
      <Code title="setup.ts">{`import { startAnvil } from '@accuard/simulator';
import { Accuard } from '@accuard/sdk';

const fork = await startAnvil({ forkUrl: 'https://rpc.testnet.chain.robinhood.com' });

const accuard = await Accuard.create({
  policy: 'policy.json',
  store: 'accuard.db',
  rpcUrl: 'https://rpc.testnet.chain.robinhood.com',
  forkRpcUrl: fork.url,
});`}</Code>
      <p>
        If simulation is on in the policy and no fork is given, every transaction is blocked. That
        is deliberate: the safe failure.
      </p>

      <H2 id="limits">Things to know</H2>
      <ul>
        <li>
          <strong>Simulation is evidence, not proof.</strong> A contract can check the block or gas
          price and behave differently on chain. The planned on-chain guard is the backstop.
        </li>
        <li>
          <strong>Speed.</strong> The fork takes about 3 seconds to start. Its first look at an
          address goes upstream (300–700 ms on the testnet), then takes 4–6 ms. Start it before the
          agent needs it.
        </li>
        <li>
          <strong>Swaps through pools</strong> call contracts your policy may not list. Add them to{' '}
          <C>allowedCallees</C>, or set <C>unknownCallees</C> to ask or ignore.
        </li>
        <li>
          <strong>Fee-on-transfer tokens</strong> send part of a transfer to a fee address, which
          shows up as an unexpected recipient. Allowlist the fee address.
        </li>
        <li>
          <C>maxLossPercent</C> is per token. Without prices, small losses across many tokens are
          not added up.
        </li>
        <li>
          The L1 data fee of Robinhood Chain (an Arbitrum chain) is not modelled; the gas cost shown
          is the L2 part.
        </li>
      </ul>
      <p>
        All simulation settings are listed in{' '}
        <DocLink slug="policy" hash="simulation">
          Policy file
        </DocLink>
        .
      </p>
    </DocPage>
  );
}
