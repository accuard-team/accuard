import type { ReactNode } from 'react';
import { C, DocLink, DocPage, H2, Table, V, docMeta } from '@/components/docs/parts';

export const metadata = docMeta('rules');

type Rule = { name: string; when: string };
type Group = { id: string; title: string; intro: ReactNode; rules: Rule[] };

/** From the README's rule table and packages/policy/src/rules. */
const groups: Group[] = [
  {
    id: 'core',
    title: 'Core rules',
    intro: 'Always on. They read the calldata and your limits.',
    rules: [
      {
        name: 'intentIntegrity',
        when: 'Wrong chain, wrong sender, the wallet calls itself, or the agent’s stated token or amount differs from the calldata.',
      },
      {
        name: 'undeterminedEffect',
        when: 'The calldata cannot show what is at risk: an unknown function, an opaque router call, or contract creation.',
      },
      {
        name: 'tokenAllowlist',
        when: 'A token is moved, approved or bought that is not in tokens.',
      },
      { name: 'contractAllowlist', when: 'A contract or function is called that is not listed.' },
      {
        name: 'addressAllowlist',
        when: 'Funds or spending rights go to an address that is not listed.',
      },
      {
        name: 'noUnlimitedApprove',
        when: 'An approval is unlimited: the maximum value, the Permit2 and uint96 maximums, anything from 2^128 up, or setApprovalForAll.',
      },
      {
        name: 'maxPerTx',
        when: 'One transaction moves or approves more than the token’s limit, or the token has no limit.',
      },
      { name: 'dailyCap', when: 'The rolling 24-hour total would pass the token’s cap.' },
      {
        name: 'rateLimit',
        when: 'More requests in a minute than allowed, counting blocked and malformed ones.',
      },
      {
        name: 'newAddressDelay',
        when: 'The first payment to an address (asks a person), or the address is still in its waiting period.',
      },
    ],
  },
  {
    id: 'provenance',
    title: 'Provenance rules',
    intro: (
      <>
        Where the recipient, amount and calldata came from. See{' '}
        <DocLink slug="provenance">Provenance</DocLink>.
      </>
    ),
    rules: [
      {
        name: 'untrustedRecipient',
        when: 'The recipient is untrusted: a person must approve, up to the token’s untrustedMaxPerTx. Above that, or with unlimited rights, blocked.',
      },
      {
        name: 'untrustedCalldata',
        when: 'The calldata, or its arguments, was found word for word in untrusted text, or the agent labelled it untrusted: blocked.',
      },
      {
        name: 'untrustedAmount',
        when: 'The agent reports the amount came from untrusted text: a person must confirm.',
      },
      {
        name: 'recentInjection',
        when: 'The agent read text the scanner flagged within scanner.holdSeconds: asks a person, or blocks.',
      },
    ],
  },
  {
    id: 'simulation',
    title: 'Simulation rules',
    intro: (
      <>
        What the transaction really does on your private fork. See{' '}
        <DocLink slug="simulation">Simulation</DocLink>.
      </>
    ),
    rules: [
      {
        name: 'simulationStatus',
        when: 'No simulation, or it failed or timed out (block or ask, per onFailure); the transaction reverts (block).',
      },
      {
        name: 'effectMismatch',
        when: 'The wallet loses more than expected, pays someone not named, grants an allowance or approval not asked for, loses an NFT, or a swap pays nothing back.',
      },
      {
        name: 'walletLoss',
        when: 'One transaction takes more than maxLossPercent of any one token the wallet holds.',
      },
      {
        name: 'unknownCallee',
        when: 'Code runs in a contract not listed anywhere in the policy, or the call trace is missing.',
      },
    ],
  },
  {
    id: 'stocks',
    title: 'Stock-token rules',
    intro: (
      <>
        Only with stocks.enabled. See <DocLink slug="stock-tokens">Stock tokens</DocLink>.
      </>
    ),
    rules: [
      {
        name: 'stockMarketData',
        when: 'Stock rules are on but chain readings are missing, failed, or belong to another transaction.',
      },
      {
        name: 'oraclePauseGuard',
        when: 'A stock token’s oracle is paused for a corporate action, or the pause flag cannot be read.',
      },
      {
        name: 'stalenessGuard',
        when: 'The price feed is older than maxFeedAgeSeconds, or reports zero.',
      },
      {
        name: 'multiplierChangeGuard',
        when: 'A split or dividend changes the multiplier soon or just did (holds); the agent sized the trade on an old one (blocks).',
      },
      {
        name: 'priceDeviationGuard',
        when: 'The worst accepted price, or the simulated fill, is further from the oracle than maxDeviationBps.',
      },
      {
        name: 'offHoursGuard',
        when: 'The market is closed or the token is not tradable now; after hours, a trade bigger than the off-hours share.',
      },
      {
        name: 'fakeStockToken',
        when: 'A token not on the signed list looks like a listed ticker or name, or calls itself a “Robinhood Token”.',
      },
      {
        name: 'eligibilityPolicy',
        when: 'The owner’s declared country is restricted, or not declared while restrictions exist.',
      },
      {
        name: 'launchpadGuard',
        when: 'Buying an unlisted token younger than launchpad.minAgeSeconds, or with more than its share of the limit.',
      },
    ],
  },
];

export default function Page() {
  return (
    <DocPage slug="rules">
      <H2 id="how">How rules combine</H2>
      <p>
        Every rule runs on every transaction. One <V v="block" /> from any rule blocks. Otherwise
        one <V v="needs_approval" /> sends it to a person. Only when no rule objects is the answer{' '}
        <V v="allow" />. A rule that crashes counts as a block.
      </p>
      <p>
        Each reason in a decision names its rule, so you can find it below. Settings for each rule
        are in the <DocLink slug="policy">Policy file</DocLink>.
      </p>

      {groups.map((g) => (
        <section key={g.id}>
          <H2 id={g.id}>{g.title}</H2>
          <p>{g.intro}</p>
          <Table>
            <thead>
              <tr>
                <th>Rule</th>
                <th>Holds or blocks when</th>
              </tr>
            </thead>
            <tbody>
              {g.rules.map((r) => (
                <tr key={r.name}>
                  <td>
                    <C>{r.name}</C>
                  </td>
                  <td>{r.when}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      ))}
    </DocPage>
  );
}
