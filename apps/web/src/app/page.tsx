import Link from 'next/link';
import { BRAND } from '../brand.ts';
import { buttonClass } from '../components/ui.tsx';
import { ROADMAP } from '../lib/roadmap.ts';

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
  const built = ROADMAP.filter((r) => r.built);
  const planned = ROADMAP.filter((r) => !r.built);
  return (
    <div className="space-y-12">
      <section aria-labelledby="intro" className="max-w-3xl space-y-4">
        <h1 id="intro" className="text-3xl font-bold tracking-tight sm:text-4xl">
          {BRAND.tagline}.
        </h1>
        <p className="text-lg text-slate-700 dark:text-slate-300">
          An AI agent that holds a wallet will sooner or later read something written by an
          attacker. {BRAND.name} sits between the agent and its keys on {BRAND.chain}: every
          transaction the agent wants to send is checked against its owner’s policy, traced back to
          where its recipient came from, and can be run on a private copy of the chain before
          anything is signed.
        </p>
        <p className="text-slate-700 dark:text-slate-300">
          This site lets you try the engine in your browser. It never holds keys and never sends a
          transaction.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/scan" className={buttonClass('primary')}>
            Scan some text
          </Link>
          <Link href="/check" className={buttonClass('secondary')}>
            Check a transaction
          </Link>
        </div>
      </section>

      <section aria-labelledby="how" className="space-y-4">
        <h2 id="how" className="text-2xl font-semibold">
          How it works
        </h2>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FLOW.map((step, i) => (
            <li
              key={step.title}
              className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Step {i + 1}
              </p>
              <h3 className="mt-1 font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{step.body}</p>
            </li>
          ))}
        </ol>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          The scanner can only make things stricter. Even if it misses an attack, an address that
          only an attacker vouched for cannot be paid without a human.
        </p>
      </section>

      <section aria-labelledby="tools" className="space-y-4">
        <h2 id="tools" className="text-2xl font-semibold">
          Tools
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {TOOLS.map((tool) => (
            <li key={tool.href}>
              <Link
                href={tool.href}
                className="block h-full rounded-lg border border-slate-200 p-4 hover:border-slate-400 hover:bg-slate-50 dark:border-slate-800 dark:hover:border-slate-600 dark:hover:bg-slate-900"
              >
                <span className="font-semibold">{tool.title} →</span>
                <span className="mt-1 block text-sm text-slate-700 dark:text-slate-300">
                  {tool.body}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="status" className="space-y-4">
        <h2 id="status" className="text-2xl font-semibold">
          What is built
        </h2>
        <p className="text-slate-700 dark:text-slate-300">
          Pre-release. Phases 1 to 4 are built and tested; there is no SDK, approval app or on-chain
          guard yet. Do not protect real funds with it.
        </p>
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <h3 className="font-semibold">Built</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {built.map((r) => (
                <li key={r.phase}>
                  <span className="mr-2 inline-block rounded bg-emerald-100 px-1.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                    Phase {r.phase}
                  </span>
                  {r.what}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-semibold">Planned</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {planned.map((r) => (
                <li key={r.phase}>
                  <span className="mr-2 inline-block rounded bg-slate-100 px-1.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Phase {r.phase}
                  </span>
                  {r.what}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
