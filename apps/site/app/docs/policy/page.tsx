import { Code } from '@/components/docs/Code';
import { NpmPackage } from '@/components/docs/Npm';
import { C, DocLink, DocPage, H2, Note, Table, docMeta } from '@/components/docs/parts';
import { brand } from '@/lib/content';

export const metadata = docMeta('policy');

type Field = { name: string; value: string; meaning: string };
type Group = { id: string; title: string; intro?: string; fields: Field[] };

/** Every field, from packages/policy/src/schema.ts. "required" means the file must set it. */
const groups: Group[] = [
  {
    id: 'top-level',
    title: 'Top level',
    fields: [
      { name: 'schemaVersion', value: '1', meaning: 'The file format. Always 1 for now.' },
      {
        name: 'agentId',
        value: 'text, required',
        meaning: 'A name for the agent: letters, digits, _ and -, up to 64.',
      },
      { name: 'agentAddress', value: 'address, required', meaning: 'The agent’s wallet address.' },
      {
        name: 'chainIds',
        value: 'list, required',
        meaning:
          'Chains the agent may use. The first is the wallet’s chain. 4663 is Robinhood Chain, 46630 its testnet.',
      },
      {
        name: 'mode',
        value: 'enforce | shadow',
        meaning: 'shadow logs the real verdict but lets everything through, for trying a policy.',
      },
      {
        name: 'undeterminedAmount',
        value: 'block | needs_approval',
        meaning:
          'What to do when calldata cannot show how much is at risk. Simulation narrows this.',
      },
    ],
  },
  {
    id: 'tokens',
    title: 'tokens',
    intro:
      'The tokens the agent may move, each with its limits. A token not listed cannot be moved, approved or bought, and no token can be listed without limits. Amounts are strings in the token’s smallest unit.',
    fields: [
      {
        name: 'address',
        value: 'address or "native"',
        meaning: 'The token contract, or "native" for the chain’s own coin.',
      },
      { name: 'symbol', value: 'text', meaning: 'For messages, such as USDC.' },
      {
        name: 'decimals',
        value: '0–36',
        meaning: 'Used to show amounts in reasons and approval cards.',
      },
      {
        name: 'maxPerTx',
        value: 'amount',
        meaning: 'The most one transaction may move or approve.',
      },
      {
        name: 'dailyCap',
        value: 'amount',
        meaning: 'The most over any rolling 24 hours. Must be at least maxPerTx.',
      },
      {
        name: 'untrustedMaxPerTx',
        value: 'amount, default 0',
        meaning:
          'The most that may go to an untrusted address in one transaction, even with approval. 0 means nothing goes to an untrusted address until you allowlist or approve it.',
      },
    ],
  },
  {
    id: 'allowlists',
    title: 'addressAllowlist and contractAllowlist',
    fields: [
      {
        name: 'addressAllowlist.enabled',
        value: 'true | false',
        meaning: 'Check recipients against the list.',
      },
      {
        name: 'addressAllowlist.addresses',
        value: 'list of { address, label }',
        meaning: 'Addresses you trust. They stay trusted even if hostile text repeats them.',
      },
      {
        name: 'contractAllowlist.enabled',
        value: 'true | false',
        meaning: 'Check called contracts against the list.',
      },
      {
        name: 'contractAllowlist.contracts',
        value: 'list of { address, label, selectors? }',
        meaning: 'Contracts the agent may call. With selectors, only those functions.',
      },
    ],
  },
  {
    id: 'limits',
    title: 'Other limits',
    fields: [
      {
        name: 'noUnlimitedApprove.enabled',
        value: 'true | false',
        meaning: 'Block unlimited approvals, including setApprovalForAll.',
      },
      {
        name: 'rateLimit.enabled',
        value: 'true | false',
        meaning: 'Limit how often the agent may ask.',
      },
      {
        name: 'rateLimit.maxPerMinute',
        value: '1–10,000',
        meaning: 'Most requests in a minute, counting blocked and malformed ones.',
      },
      {
        name: 'newAddressDelay.enabled',
        value: 'true | false',
        meaning: 'The first payment to a new address needs a person.',
      },
      {
        name: 'newAddressDelay.delaySeconds',
        value: 'up to 30 days',
        meaning:
          'After a person approves a new address, further payments to it still need approval for this long.',
      },
    ],
  },
  {
    id: 'provenance',
    title: 'provenance',
    fields: [
      { name: 'enabled', value: 'true | false', meaning: 'Track where addresses came from.' },
      {
        name: 'taintWindowSeconds',
        value: '60 s to 90 days',
        meaning:
          'How long an address seen in untrusted text stays untrusted. The example uses 7 days.',
      },
    ],
  },
  {
    id: 'simulation',
    title: 'simulation',
    fields: [
      {
        name: 'enabled',
        value: 'true | false',
        meaning: 'Run every transaction on your private fork first.',
      },
      {
        name: 'onFailure',
        value: 'block | needs_approval',
        meaning: 'When there is no simulation, or it failed or timed out.',
      },
      {
        name: 'maxLossPercent',
        value: '0–100',
        meaning:
          'Block if any one token’s balance would drop by more than this share. 100 turns it off.',
      },
      {
        name: 'unknownCallees',
        value: 'block | needs_approval | ignore',
        meaning: 'When the transaction runs code in a contract the policy does not list.',
      },
      {
        name: 'allowedCallees',
        value: 'list of addresses',
        meaning:
          'Contracts it may run code in, besides listed tokens and contracts (pools, for example).',
      },
      {
        name: 'resolvesUndetermined',
        value: 'true | false',
        meaning: 'Let a successful simulation stand in for calldata that cannot be read.',
      },
    ],
  },
  {
    id: 'scanner',
    title: 'scanner',
    intro: 'Optional. If left out, the defaults below apply.',
    fields: [
      { name: 'enabled', value: 'default true', meaning: 'Hold payments after a flagged text.' },
      { name: 'holdSeconds', value: 'default 600', meaning: 'How long the hold lasts.' },
      {
        name: 'holdOn',
        value: 'malicious (default) | suspicious',
        meaning: 'Which scanner verdict starts a hold.',
      },
      {
        name: 'action',
        value: 'needs_approval (default) | block',
        meaning: 'What happens to transactions during a hold.',
      },
    ],
  },
  {
    id: 'stocks',
    title: 'stocks',
    intro: 'Optional, and off by default. See Stock tokens.',
    fields: [
      {
        name: 'enabled',
        value: 'default false',
        meaning: 'Turn the stock rules on. Needs the signed stock list.',
      },
      {
        name: 'registryKeys',
        value: 'list of hex keys',
        meaning: 'Ed25519 public keys whose signature on the stock list is accepted.',
      },
      {
        name: 'onMarketDataFailure',
        value: 'block (default) | needs_approval',
        meaning: 'When chain readings are missing or failed.',
      },
      {
        name: 'onOraclePause',
        value: 'block (default) | needs_approval',
        meaning: 'When a token’s oracle is paused.',
      },
      {
        name: 'maxFeedAgeSeconds',
        value: 'default 90000 (25 h)',
        meaning: 'Oldest acceptable price, in chain time.',
      },
      {
        name: 'multiplier.holdBeforeChangeSeconds',
        value: 'default 3600',
        meaning: 'Hold trades this long before a split or dividend takes effect.',
      },
      {
        name: 'multiplier.holdAfterChangeSeconds',
        value: 'default 3600',
        meaning: 'And this long after.',
      },
      {
        name: 'maxDeviationBps',
        value: 'default 200 (2%)',
        meaning: 'Largest gap between the trade’s price and the oracle price.',
      },
      {
        name: 'offHours.maxDeviationBps',
        value: 'default 100 (1%)',
        meaning: 'The same, outside the regular session.',
      },
      {
        name: 'offHours.maxPerTxPercent',
        value: 'default 25',
        meaning: 'Share of the token’s maxPerTx allowed outside the regular session.',
      },
      {
        name: 'offHours.closedAction',
        value: 'allow | needs_approval (default) | block',
        meaning: 'When the market is closed or the token is not tradable now.',
      },
      {
        name: 'jurisdiction',
        value: 'two-letter code or null',
        meaning: 'Where the owner lives, as the owner declares it.',
      },
      {
        name: 'restrictedJurisdictions',
        value: 'list of codes',
        meaning: 'Added to the stock list’s own restricted countries.',
      },
      {
        name: 'launchpad.enabled',
        value: 'default false',
        meaning: 'Check buys of brand-new, unlisted tokens.',
      },
      {
        name: 'launchpad.minAgeSeconds',
        value: 'default 3600',
        meaning: 'Buying a token younger than this is blocked.',
      },
      {
        name: 'launchpad.maxPerTxPercent',
        value: 'default 10',
        meaning: 'Share of the paying token’s maxPerTx one such buy may use.',
      },
      {
        name: 'quoteFeeds',
        value: 'list of { token, feed }',
        meaning: 'USD price feeds for the tokens stocks are bought with (ETH, USDC, …).',
      },
    ],
  },
];

export default function Page() {
  return (
    <DocPage slug="policy">
      <NpmPackage name="@accuard/policy" />
      <H2 id="basics">The basics</H2>
      <p>
        The policy is one JSON file that says what the agent may do. Start from{' '}
        <C>packages/policy/policy.example.json</C>.
      </p>
      <ul>
        <li>
          <strong>Denied by default.</strong> Tokens, contracts and addresses not listed are not
          allowed.
        </li>
        <li>
          <strong>Amounts are strings in the token’s smallest unit.</strong> USDC has 6 decimals, so{' '}
          <C>&quot;100000000&quot;</C> is 100 USDC. ETH has 18, so{' '}
          <C>&quot;50000000000000000&quot;</C> is 0.05 ETH.
        </li>
        <li>
          <strong>Strict.</strong> Unknown keys are errors, so a typo fails loudly instead of being
          ignored. Amounts must be strings. A policy file other users can write to is refused.
        </li>
        <li>
          <strong>Changing the policy</strong> cancels pending approvals made under the old one.
        </li>
      </ul>

      <H2 id="example">A small example</H2>
      <Code title="policy.json">{`{
  "schemaVersion": 1,
  "agentId": "my-agent",
  "agentAddress": "0xa11ce00000000000000000000000000000000001",
  "chainIds": [46630],
  "mode": "enforce",
  "undeterminedAmount": "block",
  "tokens": [
    {
      "address": "0x1111111111111111111111111111111111111111",
      "symbol": "USDC",
      "decimals": 6,
      "maxPerTx": "100000000",
      "dailyCap": "250000000",
      "untrustedMaxPerTx": "10000000"
    }
  ],
  "addressAllowlist": {
    "enabled": true,
    "addresses": [{ "address": "0xa11ce00000000000000000000000000000000002", "label": "Owner cold wallet" }]
  },
  "contractAllowlist": { "enabled": true, "contracts": [] },
  "noUnlimitedApprove": { "enabled": true },
  "rateLimit": { "enabled": true, "maxPerMinute": 10 },
  "newAddressDelay": { "enabled": true, "delaySeconds": 3600 },
  "provenance": { "enabled": true, "taintWindowSeconds": 604800 },
  "simulation": {
    "enabled": true,
    "onFailure": "block",
    "maxLossPercent": 20,
    "unknownCallees": "needs_approval",
    "allowedCallees": [],
    "resolvesUndetermined": true
  }
}`}</Code>
      <p>
        In words: the agent may send USDC on the testnet, at most 100 a transaction and 250 a day.
        It may send up to 10 to an address nobody vouched for, and only with a person’s approval.
        Your cold wallet is trusted. Every transaction is simulated first.
      </p>

      {groups.map((g) => (
        <section key={g.id}>
          <H2 id={g.id}>{g.title}</H2>
          {g.intro && <p>{g.intro}</p>}
          <Table>
            <thead>
              <tr>
                <th>Field</th>
                <th>Value</th>
                <th>Meaning</th>
              </tr>
            </thead>
            <tbody>
              {g.fields.map((f) => (
                <tr key={f.name}>
                  <td>
                    <C>{f.name}</C>
                  </td>
                  <td>{f.value}</td>
                  <td>{f.meaning}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      ))}

      <Note title="Where each setting is used">
        <p>
          The <DocLink slug="rules">Rules</DocLink> page lists which rule reads each section.{' '}
          {brand.name} checks the file when it loads and refuses to start with a policy it cannot
          read, with the field and the problem named.
        </p>
      </Note>
    </DocPage>
  );
}
