import { Gate } from '@/components/Gate';
import { AccessLink } from '@/components/AccessLink';
import { hero, links } from '@/lib/content';

/**
 * The first screen: the line, one sentence, two buttons, and under them the product itself in
 * a frame, deciding real cases from the policy demo. Behind it all a slow green light moves.
 */
export function Hero() {
  return (
    <section id="top" className="hero x-hero" data-ground="night" aria-labelledby="hero-title">
      <div className="x-light" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="wrap x-hero__in">
        <h1 id="hero-title" className="x-hero__title">
          Firewall for
          <br />
          AI agents.
        </h1>
        <p className="x-hero__lead">
          {hero.sub} {hero.lead}
        </p>
        <div className="x-hero__actions">
          {links.app ? (
            <a href={links.app} className="btn btn--primary">
              Open the app
            </a>
          ) : (
            <AccessLink className="btn btn--primary" />
          )}
          <a href="#how" className="btn btn--quiet">
            See how it works
          </a>
        </div>
      </div>
      <div className="wrap x-hero__stage">
        <div className="x-frame">
          <Gate />
        </div>
      </div>
    </section>
  );
}
