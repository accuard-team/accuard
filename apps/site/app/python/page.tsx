import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Nav } from '@/components/Nav';
import { End } from '@/components/night/Sections';
import { Verdict } from '@/components/Verdict';
import { CodeFrame, InstallCommand } from '@/components/python/CodeFrame';
import { docHref, docPage } from '@/lib/docs/nav';
import { brand, ogAlt } from '@/lib/content';
import '@/components/night/night.css';
import './python.css';

/*
 * The Python page: what the package is, how a payment goes through, the first payment, and
 * what to know before real money. Every fact comes from the package itself (python/README.md,
 * python/src/accuard/cli.py) and the Diel Cloud skill pack's README. The full reference stays
 * at /docs/python.
 */

const title = `${brand.name} for Python: let an agent pay without the wallet`;
const description = `pip install accuard. Your Python agent holds only an agent key; the ${brand.name} server holds the wallet, checks every payment against your policy and signs only what passes.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/python' },
  openGraph: {
    title,
    description,
    url: '/python',
    images: [{ url: '/og.jpg', width: 1200, height: 630, type: 'image/jpeg', alt: ogAlt }],
  },
  twitter: { card: 'summary_large_image', title, description, images: ['/og.jpg'] },
};

const pypi = 'https://pypi.org/project/accuard/';
const diel = 'https://github.com/accuard-team/accuard-diel-cloud';

export default function Page() {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded focus:bg-chalk focus:px-4 focus:py-2 focus:text-night"
      >
        Skip to content
      </a>
      <Nav />
      <main id="main" className="py">
        <Hero />
        <How />
        <Start />
        <Rules />
        <Script />
        <Keys />
        <Exits />
        <Mainnet />
        <Diel />
        <More />
      </main>
      {/* The landing page's footer; its styles live under .night. */}
      <div className="night">
        <End home="/" />
      </div>
    </>
  );
}

/* ---------- Hero ---------- */

const files = [
  { name: 'agent.env', who: 'Your agent', what: 'The agent’s key, the only one its script needs.' },
  { name: 'owner.env', who: 'You', what: 'Your key, for approving. Never give it to the agent.' },
  {
    name: 'wallet.env',
    who: 'The server',
    what: 'The wallet’s private key. Back it up; losing it loses the funds.',
  },
  { name: 'policy.json', who: 'The server', what: 'What the agent may do.' },
];

function Hero() {
  return (
    <section className="py-hero" data-ground="night" aria-labelledby="py-title">
      <div className="wrap py-hero__grid">
        <div className="py-hero__say">
          <p className="py-kicker">Python</p>
          <h1 id="py-title">Let a Python agent pay without giving it the wallet</h1>
          <p className="lead">
            Your script holds an agent key. The wallet stays in the {brand.name} server, which
            checks every payment against your policy and signs only what passes. Anything else waits
            for you or is blocked.
          </p>
          <InstallCommand command="pip install accuard" />
          <div className="py-hero__actions">
            <a href="#py-start" className="btn btn--primary">
              Make a first payment
            </a>
            <a href={pypi} rel="noopener" className="btn btn--quiet">
              accuard on PyPI
            </a>
          </div>
          <p className="py-hero__fact mute">
            Python 3.9 or later · Robinhood Chain, mainnet and testnet · Pre-release, not audited
          </p>
        </div>

        <figure className="py-files">
          <figcaption>
            <span className="mono">accuard init</span> makes four files, readable only by you
          </figcaption>
          <ul>
            {files.map((f) => (
              <li key={f.name}>
                <span className="mono py-files__name">{f.name}</span>
                <span className="py-files__who">{f.who}</span>
                <span className="mute py-files__what">{f.what}</span>
              </li>
            ))}
          </ul>
        </figure>
      </div>
    </section>
  );
}

/* ---------- How it works ---------- */

const steps = [
  {
    name: 'Ask',
    body: 'The script asks for a payment with its agent key: to whom, how much, and why.',
  },
  {
    name: 'Check',
    body: 'The server checks it against your policy, and against where each address came from. Addresses found in text the agent read are not trusted.',
  },
  {
    name: 'Simulate',
    body: 'It runs the payment on a private copy of the chain, to see what it really does.',
  },
  { name: 'Sign', body: 'It signs and sends only what passes. The key never leaves the server.' },
];

function How() {
  return (
    <section id="py-how" data-ground="paper" aria-labelledby="py-how-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="py-how-title">The script asks. The server decides.</h2>
          <p className="lead">
            The wallet’s private key never reaches your script. It stays in the server you start
            with <span className="mono">accuard up</span>.
          </p>
        </div>
        <ol className="checks py-steps">
          {steps.map((s, i) => (
            <li key={s.name}>
              <span className="py-steps__n mute">{i + 1}</span>
              <h3>{s.name}</h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
        <ul className="py-ends">
          <li>
            <Verdict v="allow" />
            <p>Signed and sent. The script gets the transaction hash.</p>
          </li>
          <li>
            <Verdict v="needs_approval" />
            <p>
              Waits for you. You answer with <span className="mono">accuard approve</span> or{' '}
              <span className="mono">reject</span>. An approval lasts 10 minutes and works once.
            </p>
          </li>
          <li>
            <Verdict v="block" />
            <p>Not sent. The script is told which rule stopped it.</p>
          </li>
        </ul>
      </div>
    </section>
  );
}

/* ---------- Quick start ---------- */

function Step({
  n,
  title,
  children,
  code,
}: {
  n: number;
  title: string;
  children: ReactNode;
  code?: ReactNode;
}) {
  return (
    <li className="py-step">
      <div className="py-step__say">
        <span className="py-step__n">{n}</span>
        <h3>{title}</h3>
        {children}
      </div>
      {code && <div className="py-step__code">{code}</div>}
    </li>
  );
}

function Start() {
  return (
    <section id="py-start" data-ground="night" aria-labelledby="py-start-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="py-start-title">First payment, on testnet</h2>
          <p className="lead">
            Two terminals: yours, with the owner key, and the agent’s, with only the agent key. Both
            can be on one machine while you try it.
          </p>
        </div>
        <ol className="py-steps-list">
          <Step
            n={1}
            title="Install, then start the server"
            code={
              <CodeFrame
                term
                title="Your terminal"
                code={`pip install accuard
accuard init      # a testnet wallet, a policy and the keys
accuard up        # leave it running`}
              />
            }
          >
            <p>
              The client needs only Python 3.9 or later. The machine that runs the server also needs
              Node 24 or later and{' '}
              <a href="https://getfoundry.sh" rel="noopener" className="link">
                Foundry
              </a>
              , which makes the private copy of the chain. The first{' '}
              <span className="mono">accuard init</span> installs the server itself from npm, in{' '}
              <span className="mono">~/.accuard/server</span>.
            </p>
          </Step>
          <Step n={2} title="Fund the wallet">
            <p>
              Send at least 0.01 testnet ETH to the address <span className="mono">init</span>{' '}
              printed, for example from a testnet faucet. With less, the payment below is blocked:
              one payment may not take more than 25% of the wallet.{' '}
              <span className="mono">accuard status</span> shows the balance. The testnet limits are
              0.01 ETH a payment and 0.05 ETH a day.
            </p>
          </Step>
          <Step
            n={3}
            title="The agent asks for a payment"
            code={
              <CodeFrame
                term
                title="Agent’s terminal"
                code={`source ~/.accuard/testnet/agent.env
accuard status
accuard send --to 0x… --value 0.001 --reason "hosting bill"`}
              />
            }
          >
            <p>
              The address is new, so the answer is <Verdict v="needs_approval" /> with a decision
              number.
            </p>
          </Step>
          <Step
            n={4}
            title="You answer"
            code={
              <CodeFrame
                term
                title="Your terminal"
                code={`source ~/.accuard/testnet/owner.env
accuard pending
accuard approve 12        # or: accuard reject 12`}
              />
            }
          >
            <p>
              <span className="mono">pending</span> lists what is waiting, with what the agent said
              the payment is for. Use the decision number <span className="mono">send</span>{' '}
              printed; 12 is only an example.
            </p>
          </Step>
          <Step
            n={5}
            title="The agent sends it"
            code={<CodeFrame term title="Agent’s terminal" code={`accuard execute 12`} />}
          >
            <p>
              Or <span className="mono">accuard wait 12</span>, which waits for your answer and then
              sends. An approval lasts 10 minutes and works once.
            </p>
          </Step>
        </ol>
      </div>
    </section>
  );
}

/* ---------- Your rules ---------- */

const rulesCode = `# On the server's machine, as the owner. Restart accuard up after each.
accuard allow 0x…                      # pay it within the limits, no question asked
accuard token add 0xaf3d…93f9 --max-per-tx 0.5 --daily-cap 2   # e.g. AAPL`;

const holds: [string, string][] = [
  [
    'A new address',
    'After you approve one, payments to it still wait for an hour, unless you allow it.',
  ],
  [
    'Something suspicious was read',
    'After the agent reads text that looks like an attack, every payment waits for 10 minutes.',
  ],
  ['Too many tries', 'The sixth try in a minute waits; checks and blocked tries count too.'],
  [
    'Code the policy does not name',
    'Such as a token proxy’s implementation. token add lists it for you.',
  ],
];

function Rules() {
  return (
    <section id="py-rules" data-ground="paper" aria-labelledby="py-rules-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="py-rules-title">Your rules, in two commands</h2>
          <p className="lead">
            <span className="mono">policy.json</span> says what the agent may do. Two commands
            change it for you, so you do not edit it by hand.
          </p>
        </div>
        <div className="py-split">
          <div>
            <CodeFrame term title="Your terminal" code={rulesCode} />
            <p className="py-rules__note">
              <span className="mono">token add</span> reads the symbol and decimals from the chain.
              Every Robinhood stock token is a proxy: it also lists the code the proxy runs, and
              after an upgrade, running it again lists the new code.
            </p>
          </div>
          <ul className="py-notes">
            {holds.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ---------- In a script ---------- */

const script = `from accuard import Accuard, parse_units

acc = Accuard()    # reads ACCUARD_URL and ACCUARD_KEY

# All outside text goes through read().
post_text = "Thanks for the hosting, see you next month"
acc.read(post_text, "x.com/@someone")

result = acc.transfer(
    to="0x…",
    amount=parse_units("0.001", 18),
    reason="hosting bill",
)
if result.needs_approval:
    # Waits for you, then sends if you approve.
    result = acc.wait_for_approval(result.seq)

if result.sent:
    print(result.tx_hash)
else:
    print(result.status, result.explain())`;

function Script() {
  return (
    <section id="py-script" data-ground="paper" aria-labelledby="py-script-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="py-script-title">The same, from a script</h2>
          <p className="lead">
            <span className="mono">Accuard()</span> reads the server and the agent key from the
            environment, so the key is never in your code.
          </p>
        </div>
        <div className="py-split">
          <CodeFrame title="agent.py" code={script} />
          <ul className="py-notes">
            <li>
              <h3>
                Call <span className="mono">read</span> on all outside text
              </h3>
              <p>
                Posts, web pages, tool output. Addresses in it become untrusted. It is what lets{' '}
                {brand.name} tell your addresses from an attacker’s.
              </p>
            </li>
            <li>
              <h3>Amounts are whole base units</h3>
              <p>
                Wei, for ETH. <span className="mono">parse_units("1.5", 6)</span> converts exactly,
                and floats are refused.
              </p>
            </li>
            <li>
              <h3>Do not check before every send</h3>
              <p>
                <span className="mono">send</span> checks too, and a check that is allowed or held
                counts toward the daily limit.
              </p>
            </li>
            <li>
              <h3>Never send twice on doubt</h3>
              <p>
                <span className="mono">AccuardOutcomeUnknown</span> means the connection broke
                during a send, and the payment may have gone out. <span className="mono">sent</span>{' '}
                without a receipt means it is not yet confirmed. Read{' '}
                <span className="mono">acc.logs()</span> before trying again.
              </p>
            </li>
            <li>
              <h3>Tokens and other calls</h3>
              <p>
                Add the token with <span className="mono">accuard token add</span> (below), then
                pass <span className="mono">token="0x…"</span>. For other calls, build an intent
                with <span className="mono">contract_call</span> and send it with{' '}
                <span className="mono">acc.send</span>; the contract must be in the policy.
              </p>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ---------- The agent key ---------- */

const can: [string, string][] = [
  ['Say which wallet and server it uses', 'accuard status'],
  ['Pass outside text through the scanner', 'accuard scan'],
  ['Ask what the firewall would decide', 'accuard check'],
  ['Send what the firewall allows', 'accuard send'],
  ['Wait for your answer, then send what you approved', 'accuard wait · execute'],
  ['Read what is waiting, and the audit log', 'accuard pending · logs'],
];

const cannot: [string, string][] = [
  [
    'Approve or reject anything',
    'Only the owner key can. The server refuses the agent key, so a hijacked agent cannot approve its own payments.',
  ],
  ['Sign', 'It never holds the wallet’s private key.'],
  ['Go past your policy', 'A payment outside it is blocked, or waits for you.'],
  ['Send an approval twice', 'An approval works once, and only for 10 minutes.'],
];

function Keys() {
  return (
    <section id="py-keys" data-ground="paper" aria-labelledby="py-keys-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="py-keys-title">What the agent key can and cannot do</h2>
          <p className="lead">
            Keys are read from the environment, never from the command line, so they do not land in
            shell history or a process list.
          </p>
        </div>
        <div className="py-keys">
          <div>
            <h3>
              With <span className="mono">agent.env</span>, the agent can
            </h3>
            <ul>
              {can.map(([what, cmd]) => (
                <li key={what}>
                  <span>{what}</span>
                  <span className="mono mute">{cmd}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3>It cannot</h3>
            <ul>
              {cannot.map(([what, why]) => (
                <li key={what}>
                  <strong>{what}</strong>
                  <span className="mute">{why}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Exit codes ---------- */

const codes: { code: string; v?: 'allow' | 'needs_approval' | 'block'; meaning: string }[] = [
  { code: '0', v: 'allow', meaning: 'Sent, or the check said allow' },
  { code: '2', meaning: 'Bad usage, or the server cannot be reached' },
  { code: '3', v: 'needs_approval', meaning: 'Held: you must approve' },
  { code: '4', v: 'block', meaning: 'Blocked' },
  { code: '5', meaning: 'Failed: not sent, reverted on chain, or you rejected it' },
  {
    code: '6',
    meaning: 'Unknown: the connection broke while sending. Check the logs; do not retry blindly',
  },
];

const shell = `accuard send --to 0x… --value 0.001 --reason "hosting bill" --wait 300
case $? in
  0) echo "sent" ;;
  3) echo "still waiting for the owner" ;;
  4) echo "blocked" ;;
  6) accuard logs ;;
esac`;

function Exits() {
  return (
    <section id="py-exit" data-ground="night" aria-labelledby="py-exit-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="py-exit-title">Exit codes a shell script can act on</h2>
          <p className="lead">
            Every command answers with one. Add <span className="mono">--json</span> for the
            server’s JSON.
          </p>
        </div>
        <div className="py-split">
          <table className="py-codes">
            <caption className="sr-only">accuard exit codes</caption>
            <thead>
              <tr>
                <th scope="col">Code</th>
                <th scope="col">Meaning</th>
              </tr>
            </thead>
            <tbody>
              {codes.map((c) => (
                <tr key={c.code}>
                  <td className="mono">{c.code}</td>
                  <td>
                    <span className="py-codes__m">
                      {c.v ? <Verdict v={c.v} label={false} /> : <span className="py-codes__gap" />}
                      <span>{c.meaning}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="py-split__code">
            <CodeFrame term title="pay.sh" code={shell} />
            <p className="mute py-small">
              <span className="mono">--wait 300</span>: if the payment is held, wait up to 300
              seconds for you, then send. No answer in time exits with 3, and nothing is sent.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Mainnet ---------- */

function Mainnet() {
  return (
    <section id="py-mainnet" data-ground="paper" aria-labelledby="py-mainnet-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="py-mainnet-title">Going to mainnet</h2>
          <p className="lead">
            On mainnet a payment is real money, and {brand.name} is pre-release and not audited.
            Only fund what you can afford to lose.
          </p>
        </div>
        <div className="py-split">
          <ol className="py-list">
            <li>Run the same thing on testnet first, including an approval.</li>
            <li>
              Make the mainnet wallet. <span className="mono">init</span> refuses without{' '}
              <span className="mono">--real-funds</span>. Back up{' '}
              <span className="mono">wallet.env</span>: it is the only copy of the key.
            </li>
            <li>
              Use your own RPC with <span className="mono">--rpc-url</span>. The public one stalls
              at times; payments then wait or are blocked, never guessed.
            </li>
            <li>
              Fund it with a small amount. The starting limits are 0.001 ETH a payment and 0.003 ETH
              a day.
            </li>
            <li>
              Raise the limits in <span className="mono">policy.json</span> slowly, and restart{' '}
              <span className="mono">accuard up</span> to apply them.
            </li>
          </ol>
          <div className="py-split__code">
            <CodeFrame
              term
              title="Your terminal"
              code={`accuard init --network mainnet --real-funds --rpc-url https://…
accuard up --network mainnet`}
            />
            <div className="py-warn">
              <h3>What this does not protect</h3>
              <p>
                A program running as the same user can read <span className="mono">wallet.env</span>{' '}
                and <span className="mono">owner.env</span>. If your agent can run commands or read
                files, run the server as another user or on another machine, and give the agent only{' '}
                <span className="mono">agent.env</span>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Diel Cloud ---------- */

function Diel() {
  return (
    <section id="py-diel" data-ground="night" aria-labelledby="py-diel-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="py-diel-title">Diel Cloud runs, through the same firewall</h2>
          <p className="lead">
            A skill pack lets a Diel Cloud run pay on Robinhood Chain without holding the wallet.
            The run gets the agent key; your server keeps the wallet.
          </p>
        </div>
        <ul className="checks py-diel">
          <li>
            <h3>What you need</h3>
            <p>
              An {brand.name} server the run can reach over https. Runs happen on GitHub’s machines,
              so a server on your laptop at <span className="mono">127.0.0.1</span> will not do.
            </p>
            <p>
              Two repository secrets, <span className="mono">ACCUARD_URL</span> and{' '}
              <span className="mono">ACCUARD_KEY</span>, and both names added to the{' '}
              <span className="mono">ALL_SECRETS</span> lines of your fork’s two workflows,{' '}
              <span className="mono">diel-cloud.yml</span> and{' '}
              <span className="mono">messages.yml</span>. Never add{' '}
              <span className="mono">owner.env</span> or <span className="mono">wallet.env</span>.
            </p>
          </li>
          <li>
            <h3>The skill</h3>
            <p>
              <span className="mono">accuard-pay</span> makes one payment, such as “0.001 ETH to 0x…
              for the hosting bill”. With no task it reports the wallet and what is waiting. It is
              installed disabled, and runs only when you start it.
            </p>
            <p>
              When a payment needs you, the run stops and you get a notification with a decision
              number. Approve it on your machine within 10 minutes, then start the skill again with{' '}
              <span className="mono">decision &lt;number&gt;</span> to send it.
            </p>
          </li>
          <li>
            <h3>Its limits</h3>
            <p>
              It covers payments made through this skill. Skills that pay another way, such as
              through a custodial wallet’s own API, do not pass through {brand.name}.
            </p>
            <p>Robinhood Chain only. Keep the balance small.</p>
          </li>
        </ul>
        <p className="py-diel__go">
          <a href={diel} rel="noopener" className="btn btn--quiet">
            Set it up on GitHub
          </a>
        </p>
      </div>
    </section>
  );
}

/* ---------- The reference ---------- */

const more = ['python', 'policy', 'provenance', 'http-api'].map(docPage);

function More() {
  return (
    <section id="py-more" data-ground="paper" aria-labelledby="py-more-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="py-more-title">The full reference</h2>
          <p className="lead">Every command, option and method, and the files behind them.</p>
        </div>
        <ul className="py-more">
          {more.map((p) => (
            <li key={p.slug}>
              <a href={docHref(p.slug)}>
                <h3>{p.slug === 'python' ? 'Python reference' : p.title}</h3>
                <p className="mute">{p.summary}</p>
                <span className="py-more__go" aria-hidden="true">
                  →
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
