import type { Metadata } from 'next';
import { GateField } from '@/components/GateField';
import { Nav } from '@/components/Nav';
import { NotFoundDecision } from '@/components/NotFoundDecision';
import { brand, links } from '@/lib/content';
import './not-found.css';

export const metadata: Metadata = {
  title: `Page not found · ${brand.name}`,
  robots: { index: false },
};

/**
 * The 404: the visitor's request meets the gate and is turned away, like any request the
 * firewall cannot vouch for. The gate field from the home page runs behind it, the "0" of 404 is
 * the gate itself with its bar down in block-red, and the card is the decision.
 */
export default function NotFound() {
  return (
    <>
      <Nav />
      <main id="main">
        <section className="nf" data-ground="night" aria-labelledby="nf-title">
          <GateField gate=".nf__card" quiet=".nf__text > *" />
          <div className="wrap nf__in">
            <div className="nf__text">
              <p className="nf__code" aria-label="Error 404">
                <span aria-hidden="true">4</span>
                <Gate />
                <span aria-hidden="true">4</span>
              </p>
              <h1 id="nf-title">Stopped at the gate</h1>
              <p className="lead">
                There is no page at this address. Like every request {brand.name} cannot vouch for,
                it went no further.
              </p>
              <div className="nf__actions">
                <a href="/" className="btn btn--primary">
                  Go to the home page
                </a>
                <a href="/docs" className="btn btn--quiet">
                  Read the docs
                </a>
                {links.app && (
                  <a href={links.app} className="btn btn--quiet">
                    Open the app
                  </a>
                )}
              </div>
            </div>
            <NotFoundDecision />
          </div>
        </section>
      </main>
    </>
  );
}

/** The site's mark at full size: two posts, and the bar down in block-red. */
function Gate() {
  return (
    <svg className="nf__gate" aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path d="M5 3.5v17M19 3.5v17" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path
        className="nf__bar"
        d="M5 12h14"
        stroke="var(--color-block)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
