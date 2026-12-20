import type { Metadata } from 'next';
import { Nav } from '@/components/Nav';
import { Ca } from '@/components/night/Ca';
import { Check } from '@/components/night/Check';
import { Btn, Pill, Reveal } from '@/components/night/motion';
import { End } from '@/components/night/Sections';
import {
  brand,
  links,
  ogAlt,
  token,
  tokenLive,
  tokenNever,
  tokenPrinciples,
  tokenProof,
  tokenRule,
  tokenUtilities,
} from '@/lib/content';
import '@/components/night/night.css';
import './token.css';

/*
 * The token page: what $ACRD is for. Every fact is in lib/content.ts (token, tokenUtilities,
 * tokenLive, tokenPrinciples, tokenNever). Each entry carries its own status ("Upcoming", "Built"
 * or "Partly live") and, when something exists, a line saying what exists today.
 */

const title = `$${token.symbol}: what the ${brand.name} token is for`;
const description = `$${token.symbol} is the ${brand.name} token on ${token.chain}. Holder access is live in the app. Five utilities for holders follow, all in services ${brand.name} runs. The firewall itself stays free and open source.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/token' },
  openGraph: {
    title,
    description,
    url: '/token',
    images: [{ url: '/og.jpg', width: 1200, height: 630, type: 'image/jpeg', alt: ogAlt }],
  },
  twitter: { card: 'summary_large_image', title, description, images: ['/og.jpg'] },
};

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
      <main id="main">
        {/* Not sections of <main> itself: those are a screen tall each, and these are not. */}
        <div className="night tk">
          <header className="tk-hero">
            <div className="n-wrap tk-hero__in">
              <Reveal>
                <Pill>
                  ${token.symbol} on {token.chain}
                </Pill>
              </Reveal>
              <Reveal delay={0.08}>
                <h1>What the token is for.</h1>
              </Reveal>
              <Reveal delay={0.16}>
                <p className="n-sub">
                  ${token.symbol} is the {brand.name} token. Holder access is live in the app today.
                  Five utilities for holders follow, all in services {brand.name} runs, and each one
                  says how far it has come.
                </p>
              </Reveal>
              <Reveal delay={0.24} className="tk-hero__ca">
                <Ca />
              </Reveal>
            </div>
          </header>

          {links.app && (
            <section className="tk-sec" aria-labelledby="tk-live-title">
              <div className="n-wrap">
                <header className="n-head n-head--left">
                  <h2 id="tk-live-title">Live now</h2>
                </header>
                <Reveal className="tk-live">
                  <div className="tk-live__say">
                    <h3>{tokenLive.title}</h3>
                    <p>{tokenLive.text}</p>
                    <ul>
                      {tokenLive.gets.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    <p className="tk-live__note">{tokenLive.note}</p>
                  </div>
                  <div className="tk-live__go">
                    <span className="tk-tag tk-tag--live">Live</span>
                    <Btn href={`${links.app}${tokenLive.path}`}>Connect a wallet</Btn>
                  </div>
                </Reveal>
              </div>
            </section>
          )}

          <section className="tk-sec" aria-labelledby="tk-use-title">
            <div className="n-wrap">
              <header className="n-head n-head--left">
                <h2 id="tk-use-title">Five utilities for holders</h2>
                <p className="n-sub">
                  Three are live, one is partly live and one is upcoming. More will be added over
                  time.
                </p>
              </header>
              <ol className="tk-list">
                {tokenUtilities.map((u, i) => (
                  <Reveal as="li" key={u.title} className="tk-item" delay={0.04 * i}>
                    <span className="tk-item__n" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div className="tk-item__say">
                      <h3>{u.title}</h3>
                      <p>{u.text}</p>
                    </div>
                    <dl className="tk-item__meta">
                      <div>
                        <dt>Where</dt>
                        <dd>{u.where}</dd>
                      </div>
                      <div>
                        <dt>Status</dt>
                        <dd>
                          <span
                            className={u.status === 'Upcoming' ? 'tk-tag' : 'tk-tag tk-tag--live'}
                          >
                            {u.status}
                          </span>
                          {u.phase && <span className="tk-item__phase">{u.phase}</span>}
                          {u.live && <span className="tk-item__live">{u.live}</span>}
                        </dd>
                      </div>
                    </dl>
                  </Reveal>
                ))}
              </ol>
            </div>
          </section>

          <section className="tk-sec" aria-labelledby="tk-check-title">
            <div className="n-wrap">
              <header className="n-head n-head--left">
                <h2 id="tk-check-title">Check it yourself</h2>
                <p className="n-sub">
                  The rule is one line: a wallet with {tokenRule.minimum.toLocaleString('en-US')} $
                  {token.symbol} or more on {token.chain} (chain ID {tokenRule.chainId}) is a
                  holder. Nothing below asks you to trust us.
                </p>
              </header>
              <Reveal>
                <Check />
              </Reveal>
              <ul className="tk-proof">
                {tokenProof.map((p, i) => (
                  <Reveal as="li" key={p.claim} delay={0.05 * (i % 2)}>
                    <h3>{p.claim}</h3>
                    <p>{p.text}</p>
                    <a href={p.href} target="_blank" rel="noopener noreferrer">
                      {p.label}
                    </a>
                  </Reveal>
                ))}
              </ul>
            </div>
          </section>

          <section className="tk-sec" aria-labelledby="tk-rule-title">
            <div className="n-wrap">
              <header className="n-head n-head--left">
                <h2 id="tk-rule-title">What the token does not change</h2>
              </header>
              <ul className="tk-rules">
                {tokenPrinciples.map((r, i) => (
                  <Reveal as="li" key={r.title} delay={0.05 * (i % 2)}>
                    <h3>{r.title}</h3>
                    <p>{r.text}</p>
                  </Reveal>
                ))}
              </ul>
            </div>
          </section>

          <section className="tk-sec tk-sec--last" aria-labelledby="tk-no-title">
            <div className="n-wrap">
              <header className="n-head n-head--left">
                <h2 id="tk-no-title">What we will not promise</h2>
              </header>
              <ul className="tk-never">
                {tokenNever.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </main>
      {/* The landing page's footer; its styles live under .night. */}
      <div className="night">
        <End home="/" />
      </div>
    </>
  );
}
