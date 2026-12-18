import Link from 'next/link';
import { C, DocLink, DocPage, H2, Note, Table, docMeta } from '@/components/docs/parts';
import { brand, links } from '@/lib/content';

export const metadata = docMeta('security');

const roadmap: { phase: string; what: string; state: 'Built' | 'Planned' }[] = [
  { phase: '1', what: 'Policy engine', state: 'Built' },
  { phase: '2', what: 'Provenance', state: 'Built' },
  { phase: '3', what: 'Simulation and intent-versus-effect', state: 'Built' },
  { phase: '4', what: 'Decode-first injection scanner and benchmark', state: 'Built' },
  { phase: '5', what: 'Stock-token pack for Robinhood Chain', state: 'Built' },
  { phase: '6', what: 'SDK, guards and HTTP API', state: 'Built' },
  {
    phase: '7',
    what: 'Human approval: wallet-signed answers, approval app, notifications',
    state: 'Built',
  },
  { phase: '8', what: 'Privilege, memory and tool guards', state: 'Planned' },
  { phase: '9', what: 'Post-quantum signatures and a transparency log', state: 'Planned' },
  {
    phase: '10',
    what: 'On-chain guard: Safe module and ERC-7710 enforcers (deployed, not audited)',
    state: 'Built',
  },
  {
    phase: '11',
    what: 'Threat network: feed server, client and honeypot tooling (no public feed hosted)',
    state: 'Built',
  },
  { phase: '12', what: 'Owner dashboard', state: 'Planned' },
  { phase: '13', what: 'Red team, public benchmark, bounty agent, audit', state: 'Planned' },
];

export default function Page() {
  return (
    <DocPage slug="security">
      <H2 id="guarantees">What {brand.name} guarantees</H2>
      <ul>
        <li>
          <strong>Denied by default.</strong> A transaction that cannot be parsed, a token with no
          limit, calldata that cannot be read, a rule that crashes, or a log that cannot be written
          all end in a block.
        </li>
        <li>
          <strong>The calldata is the truth.</strong> The agent’s token, amount and reason are
          claims. {brand.name} decodes the calldata itself and blocks if they disagree.
        </li>
        <li>
          <strong>Strict decoding.</strong> Token calls with missing bytes, extra bytes or malformed
          addresses are treated as unreadable, not guessed at.
        </li>
        <li>
          <strong>Limits cannot be raced.</strong> Checking the daily cap and recording the spend
          happen in one database transaction, so two requests arriving together cannot both slip
          under the cap. Pending approvals hold their share of it.
        </li>
        <li>
          <strong>Tamper-evident log.</strong> Each entry’s hash covers the one before, so an
          edited, deleted or reordered entry is detected.
        </li>
        <li>
          <strong>Only what was judged is signed.</strong> The SDK signs exactly the chain,
          recipient, value and calldata that were checked, once.
        </li>
        <li>
          <strong>The agent cannot approve itself.</strong> Approval needs the owner’s role or, with{' '}
          <DocLink slug="http-api" hash="signed-approvals">
            signed approvals
          </DocLink>
          , the wallet signatures of the approvers you named.
        </li>
      </ul>

      <H2 id="limits">Known limits</H2>
      <p>Being clear about these is part of the design. Each is on the roadmap.</p>
      <ul>
        <li>
          <strong>Simulation is evidence, not proof.</strong> A contract can behave differently on
          chain than on a fork. The on-chain guard (phase 10) is the backstop.
        </li>
        <li>
          <strong>An approved transaction is not simulated again</strong> before it is sent.
        </li>
        <li>
          <strong>No dollar-value limits yet.</strong> Limits are per token, in token units.
        </li>
        <li>
          <strong>The log can be rebuilt</strong> by someone with write access to the database.
          Signed entries and on-chain anchoring are planned.
        </li>
        <li>
          <strong>Signed approvals take plain accounts only.</strong> A Safe or another contract
          wallet cannot be an approver yet, approvals below the threshold are lost if the server
          restarts, and the approval app has not been tested against every wallet.
        </li>
        <li>
          <strong>The on-chain guard is not audited,</strong> and no public threat feed is hosted
          yet: the feed software exists, but firewalls share nothing until someone runs one.
        </li>
        <li>
          <strong>Provenance needs reporting.</strong> If the agent never passes what it reads to{' '}
          <C>read</C>, an address a person approved once stays trusted. Approve addresses sparingly.
        </li>
        <li>
          <strong>The scanner reads English patterns</strong> and does not read text in images. It
          only ever adds caution, so this weakens the early warning, not the other checks.
        </li>
        <li>
          <strong>Router swaps</strong> (Uniswap v4 and Pons graduations) are opaque to the decoder
          and need simulation to be allowed automatically.
        </li>
        <li>
          <strong>Unanswered approvals are not cancelled automatically</strong>; they expire after
          10 minutes but keep their share of the daily cap until it rolls over.
        </li>
      </ul>
      <p>
        Topic-specific limits are on the{' '}
        <DocLink slug="simulation" hash="limits">
          Simulation
        </DocLink>
        , <DocLink slug="scanner">Injection scanner</DocLink> and{' '}
        <DocLink slug="stock-tokens">Stock tokens</DocLink> pages.
      </p>

      <H2 id="roadmap">Roadmap</H2>
      <Table>
        <thead>
          <tr>
            <th>Phase</th>
            <th>What</th>
            <th>State</th>
          </tr>
        </thead>
        <tbody>
          {roadmap.map((r) => (
            <tr key={r.phase}>
              <td>{r.phase}</td>
              <td>{r.what}</td>
              <td>{r.state}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p>“Built” means built and tested. Phases 1 to 6 are on npm.</p>

      <H2 id="report">Reporting a vulnerability</H2>
      <Note title="Please do not open a public issue">
        <p>
          Report it privately, as the <Link href={links.security}>security policy</Link> explains.
          You can also{' '}
          <a href={links.report} rel="noopener">
            report a vulnerability on GitHub
          </a>{' '}
          directly.
        </p>
      </Note>
    </DocPage>
  );
}
