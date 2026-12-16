import { Code } from '@/components/docs/Code';
import { C, DocLink, DocPage, H2, Note, Table, docMeta } from '@/components/docs/parts';
import { brand } from '@/lib/content';

export const metadata = docMeta('stock-tokens');

export default function Page() {
  return (
    <DocPage slug="stock-tokens">
      <H2 id="why">Why stocks need their own rules</H2>
      <p>
        Robinhood Chain carries tokenized stocks. They behave differently from ordinary tokens:
        stock splits and dividends change how many shares a token is worth, prices come from oracles
        that can be paused, and markets close at night and on holidays. Fake tokens with the same
        ticker are easy to make.
      </p>
      <p>
        The stock rules sit on top of everything else. Like every other rule, they can only add a
        hold or a block. They are off until you set <C>stocks.enabled</C> in the policy.
      </p>

      <H2 id="rules">What is checked</H2>
      <Table>
        <thead>
          <tr>
            <th>Check</th>
            <th>What it stops</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Fake tickers</td>
            <td>
              A token not on the signed list that looks like a real ticker or name, or calls itself
              a “Robinhood Token”. <C>ТSLA</C> written with a Cyrillic Т still matches TSLA.
            </td>
          </tr>
          <tr>
            <td>Oracle pause</td>
            <td>
              Trading while a token’s oracle is paused for a corporate action. A paused feed still
              returns a price, so {brand.name} enforces the pause itself.
            </td>
          </tr>
          <tr>
            <td>Stale prices</td>
            <td>
              Trading on a price older than <C>maxFeedAgeSeconds</C>, or a price of zero.
            </td>
          </tr>
          <tr>
            <td>Splits and dividends</td>
            <td>
              Trades are held around a scheduled multiplier change. A trade priced with an old
              multiplier is blocked, and the agent must re-quote.
            </td>
          </tr>
          <tr>
            <td>Bad prices</td>
            <td>
              The worst accepted price, or the simulated fill, is further from the oracle than{' '}
              <C>maxDeviationBps</C>.
            </td>
          </tr>
          <tr>
            <td>Market hours</td>
            <td>
              Trading while the market is closed, or large trades outside the regular session.
            </td>
          </tr>
          <tr>
            <td>Eligibility</td>
            <td>
              The owner’s declared country is restricted, or not declared while restrictions exist.
            </td>
          </tr>
          <tr>
            <td>Brand-new tokens</td>
            <td>
              Buying an unlisted token younger than an hour (by default), or spending too much on
              one. Off unless <C>launchpad.enabled</C> is set.
            </td>
          </tr>
        </tbody>
      </Table>
      <p>
        The rule names and exact conditions are in{' '}
        <DocLink slug="rules" hash="stocks">
          Rules
        </DocLink>
        .
      </p>

      <H2 id="registry">The signed list of real tokens</H2>
      <p>
        {brand.name} ships a list of every stock token from Robinhood’s public asset list: 216
        tokens on 15 December 2026, with their ISINs, trading sessions, and the Chainlink price feed
        for the 35 that have one. The list is signed with Ed25519. The engine loads it only if a key
        in <C>stocks.registryKeys</C> signed it and its chain matches your policy.
      </p>
      <Code title="Loading the list">{`const accuard = await Accuard.create({
  policy: 'policy.json',          // with "stocks": { "enabled": true, ... }
  store: 'accuard.db',
  rpcUrl: 'https://rpc.mainnet.chain.robinhood.com',
  forkRpcUrl: fork.url,
  stockRegistry: 'packages/policy/registry/robinhood-mainnet.json',
});`}</Code>
      <p>
        Chain readings (pause flags, multipliers, prices) are taken at one block, while the
        simulation runs. Ages are measured in chain time.
      </p>

      <H2 id="hours">Market hours</H2>
      <p>
        Hours follow the NYSE: regular session 9:30–16:00 New York time, extended hours 4:00–9:30
        and 16:00–20:00, and overnight 20:00–4:00 into a trading day, with the 2026–2027 holidays
        and early closes. Outside the regular session, trades may use only part of the normal limit
        (<C>offHours.maxPerTxPercent</C>) and must be closer to the oracle price.
      </p>

      <H2 id="multipliers">Telling {brand.name} which multiplier you used</H2>
      <p>
        If the agent prices a trade using a token’s multiplier, it can say so with{' '}
        <C>observedMultipliers</C> on the intent. If the chain has moved on since, the trade is
        blocked: it was sized on stale data.
      </p>

      <Note kind="warn" title="Limits">
        <ul>
          <li>
            Eligibility needs legal review. Robinhood publishes no list of who may hold stock
            tokens. The list restricts Cuba, Iran, North Korea and Syria; the owner declares their
            own country and nothing verifies it.
          </li>
          <li>
            181 of the 216 tokens have no price feed, so trades in them are held for a person.
          </li>
          <li>
            Calendar: after 2027 every weekday counts as a trading day and trades are held until the
            calendar is updated.
          </li>
          <li>
            The list is a snapshot. New listings count as unknown tokens until it is rebuilt and
            re-signed.
          </li>
          <li>
            The brand-new-token check needs an archive node to find a token’s age; without one, buys
            of unlisted tokens are held.
          </li>
        </ul>
      </Note>
    </DocPage>
  );
}
