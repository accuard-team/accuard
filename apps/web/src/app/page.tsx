import Link from 'next/link';
import { BRAND } from '../brand.ts';
import { GateField } from '../components/gate-field.tsx';
import { Verdict } from '../components/ui.tsx';
import { ROADMAP } from '../lib/roadmap.ts';
import type { Verdict as V } from '../lib/types.ts';

const FLOW = [
  {
    title: 'The agent reads something',
    body: 'A reply on X, token metadata, a README, a tool’s output. Any of it may be written by an attacker.',
  },
  {
    title: 'Scanner and provenance',
    body: 'The text is decoded first (Base64, Morse, hidden Unicode and more) and read for instructions. Every address and piece of calldata in it is remembered as untrusted.',
  },
  {
    title: 'The agent asks to send a transaction',
    body: 'Recipient, amount, calldata and its reason. The reason is a claim; the calldata is the truth.',
  },
  {
    title: 'Policy engine',
    body: 'Every rule runs: allowlists, limits, daily caps, unlimited approvals, new addresses, untrusted recipients, recent injections.',
  },
  {
    title: 'Simulation',
    body: 'Optionally, the transaction runs on a private fork of the chain to see what it really does before anything is signed.',
  },
  {
    title: 'Decision',
    body: 'Allow, needs approval (a human decides) or block, with every reason in plain words. Each decision goes into a hash-chained audit log.',
  },
];

const OUTCOMES: { v: V; then: string }[] = [
  { v: 'allow', then: 'The wallet could sign' },
  { v: 'needs_approval', then: 'A human decides' },
  { v: 'block', then: 'Nothing is signed' },
];

const TOOLS = [
  {
    href: '/scan',
    title: 'Scan text',
    body: 'Paste a tweet or tool output and see what the scanner finds once every encoding is undone.',
  },
  {
    href: '/check',
    title: 'Check a transaction',
    body: 'Edit a policy, record what the agent read, and see how a transaction is judged.',
  },
  {
    href: '/approvals',
    title: 'Approvals & audit log',
    body: 'Approve or reject held transactions and verify the audit log’s hash chain.',
  },
  {
    href: '/benchmark',
    title: 'Benchmark',
    body: 'Run the scanner against 50 attacks and 50 hard safe texts.',
  },
];

export default function Home() {
  return (
    <>
      <section data-ground="night" className="band band--head hero" aria-labelledby="intro">
        <GateField gate=".hero__side" quiet=".section-head h1, .hero__side > *" />
        <div className="wrap section-head hero__in">
          <h1 id="intro">{BRAND.tagline}</h1>
          <div className="hero__side">
            <p className="lead">
              An AI agent that holds a wallet will sooner or later read something written by an
              attacker. {BRAND.name} sits between the agent and its keys on {BRAND.chain}: every
              transaction it wants to send is checked against its owner’s policy, traced back to
              where its recipient came from, and can be run on a private copy of the chain before
              anything is signed.
            </p>
            <div className="hero__actions">
              <Link href="/scan" className="btn btn--primary">
                Scan some text
              </Link>
              <Link href="/check" className="btn btn--quiet">
                Check a transaction
              </Link>
            </div>
            <p className="hero__fact">
              This app runs the real engine. It never holds keys and never sends a transaction.
            </p>
          </div>
        </div>
      </section>

      <section data-ground="night" className="band band--flush" aria-labelledby="tools">
        <div className="wrap">
          <h2 id="tools" className="sr-only">
            Tools
          </h2>
          <ul className="tools">
            {TOOLS.map((tool) => (
              <li key={tool.href}>
                <Link href={tool.href}>
                  <span className="tools__name">{tool.title}</span>
                  <span className="tools__body">{tool.body}</span>
                  <span className="tools__go" aria-hidden="true">
                    Open →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section data-ground="paper" className="band" aria-labelledby="how">
        <div className="wrap">
          <div className="section-head">
            <h2 id="how">How it works</h2>
            <p className="lead">
              The scanner can only make things stricter. Even if it misses an attack, an address
              that only an attacker vouched for cannot be paid without a human.
            </p>
          </div>
          <ol className="checks">
            {FLOW.map((step, i) => (
              <li key={step.title}>
                <h3>
                  <span className="step-n">{String(i + 1).padStart(2, '0')}</span>
                  {step.title}
                </h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
          <ul className="outcomes" aria-label="Every decision is one of three">
            {OUTCOMES.map((o) => (
              <li key={o.v} data-v={o.v}>
                <Verdict v={o.v} />
                <span>{o.then}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section data-ground="paper" className="band" aria-labelledby="status">
        <div className="wrap">
          <h2 id="status">What is built</h2>
          <div className="road">
            <p className="lead">
              Pre-release. Phases 1 to 4 are built and tested; there is no SDK, approval app or
              on-chain guard yet. Do not protect real funds with it.
            </p>
            <ol className="road__rows">
              {ROADMAP.map((r) => (
                <li key={r.phase}>
                  <span className="mono mute">{r.phase}</span>
                  <span>{r.what}</span>
                  <span className="road__state" data-done={r.built ? '' : undefined}>
                    {r.built ? 'Built and tested' : 'Planned'}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </>
  );
}
