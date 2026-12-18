import type { Metadata } from 'next';
import { Toc } from '@/components/docs/Toc';
import { C, DocLink, H2, Note, Table } from '@/components/docs/parts';
import { brand, links, ogAlt } from '@/lib/content';

const description = `How to report a vulnerability in ${brand.name}, what is in scope, and what to expect.`;

export const metadata: Metadata = {
  title: `Security policy · ${brand.name}`,
  description,
  alternates: { canonical: '/security' },
  openGraph: {
    title: `Security policy · ${brand.name}`,
    description,
    url: '/security',
    images: [{ url: '/og.jpg', width: 1200, height: 630, type: 'image/jpeg', alt: ogAlt }],
  },
  twitter: { card: 'summary_large_image', images: ['/og.jpg'] },
};

export default function Page() {
  return (
    <>
      <main id="doc" className="docs-main" tabIndex={-1}>
        <article className="docs-article">
          <p className="docs-kicker">Security</p>
          <h1>Security policy</h1>
          <p className="docs-lead">
            {brand.name} is security software: a firewall that decides whether an AI agent’s
            transaction may be signed. A flaw in it can cost its users money, so we take every
            report seriously.
          </p>

          <H2 id="report">Reporting a vulnerability</H2>
          <Note kind="warn" title="Do not report it in public">
            <p>Never open a public issue, discussion or pull request for a security problem.</p>
          </Note>
          <p>
            Report it privately through GitHub. Only the {brand.name} team can read what you send.
            You need a GitHub account.
          </p>
          <p>
            <a className="btn btn--primary" href={links.report} rel="noopener">
              Report a vulnerability
            </a>
          </p>
          <p>
            This uses the public <C>accuard-bench</C> repository for every {brand.name} project,
            because the others are private for now. Say which project your report is about.
          </p>
          <p>Please include:</p>
          <ul>
            <li>what is affected: the package, contract, version or commit;</li>
            <li>
              how to reproduce it. For a transaction that got through, the intent, the policy, and
              the chain or fork block you tested on;
            </li>
            <li>what an attacker gains, and any conditions it needs.</li>
          </ul>

          <H2 id="expect">What to expect</H2>
          <Table>
            <thead>
              <tr>
                <th>Step</th>
                <th>Target</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>We confirm we received it</td>
                <td>Within 3 working days</td>
              </tr>
              <tr>
                <td>First assessment and severity</td>
                <td>Within 10 working days</td>
              </tr>
              <tr>
                <td>Fix or mitigation</td>
                <td>Depends on severity; we keep you updated</td>
              </tr>
              <tr>
                <td>Public advisory</td>
                <td>After a fix is available, credited to you</td>
              </tr>
            </tbody>
          </Table>
          <p>
            We will not take legal action against research done in good faith under this policy.
          </p>

          <H2 id="in-scope">In scope</H2>
          <ul>
            <li>
              Any way to get a transaction <strong>allowed</strong> that the owner’s policy should
              have blocked or held for approval. That includes encoded or hidden text, calldata
              tricks, getting around simulation, and race conditions on limits.
            </li>
            <li>
              Any way for an agent or untrusted input to <strong>lower</strong> a verdict, weaken a
              policy, or approve its own request.
            </li>
            <li>
              Changes to the audit log that <C>verifyLog()</C> does not detect.
            </li>
            <li>Smart contracts published by {brand.name}, once they are released.</li>
            <li>Secrets or credentials accidentally exposed in our repositories.</li>
          </ul>

          <H2 id="out-of-scope">Out of scope</H2>
          <ul>
            <li>
              The injection scanner missing a piece of text,{' '}
              <strong>if the firewall still blocks or holds the transaction</strong>. The scanner is
              an extra layer that can only add caution; see{' '}
              <DocLink slug="scanner">Injection scanner</DocLink>. A miss that leads to an allowed
              malicious transaction is in scope.
            </li>
            <li>Findings that need a compromised owner device or the owner’s keys.</li>
            <li>Denial of service by flooding a local, self-hosted instance.</li>
            <li>
              Third-party libraries, unless {brand.name} uses them in an unsafe way. Report those to
              their maintainers.
            </li>
          </ul>

          <H2 id="rules">Rules for testing</H2>
          <ul>
            <li>
              Test on Robinhood Chain <strong>testnet</strong> (chain ID 46630) or a local fork.
              Never against funds that are not yours.
            </li>
            <li>Do not access, change or delete other people’s data.</li>
            <li>Give us reasonable time to fix the issue before you disclose it publicly.</li>
          </ul>
          <p>
            For what {brand.name} protects against today, and its known limits, see{' '}
            <DocLink slug="security">Security and limits</DocLink>. Machine-readable contact details
            are in <a href="/.well-known/security.txt">security.txt</a>.
          </p>
        </article>
      </main>
      <Toc />
    </>
  );
}
