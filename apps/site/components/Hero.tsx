import { AuditFrame } from '@/components/AuditFrame';
import { AccessLink } from '@/components/AccessLink';
import { LOGO_PATH } from '@/components/Logo';
import { hero, links } from '@/lib/content';

/**
 * The hero follows the brand banner: black ground, two diagonal bands of green light, the
 * line "Firewall for agents" set wide. Copy sits on the left, the mark turns slowly on the
 * right, and the audit log rises into the bottom of the screen.
 */
export function Hero() {
  const words = hero.title.split(' ');
  return (
    <section id="top" className="hero hero--aurora" data-ground="night" aria-labelledby="hero-title">
      <Aurora />
      <div className="wrap hero__grid">
        <div className="hero__copy">
          <p className="hero__kicker" data-up style={{ ['--i' as string]: 0 }}>
            <span className="hero__dot" aria-hidden="true" />
            Policy checks before signing
          </p>
          <h1 id="hero-title" aria-label={`${hero.title}. ${hero.sub}`}>
            <span className="hero__title" aria-hidden="true">
              {words.map((w, i) => (
                <span key={i}>
                  <span className="w">
                    <span style={{ ['--i' as string]: i }}>{w}</span>
                  </span>
                  {i < words.length - 1 ? ' ' : ''}
                </span>
              ))}
            </span>
            <span className="hero__sub" aria-hidden="true" data-up style={{ ['--i' as string]: 0 }}>
              {hero.sub}
            </span>
          </h1>
          <p className="lead" data-up style={{ ['--i' as string]: 1 }}>
            {hero.lead}
          </p>
          <div className="hero__actions" data-up style={{ ['--i' as string]: 2 }}>
            {links.app ? (
              <a href={links.app} className="btn btn--primary">
                Open the app
              </a>
            ) : (
              <AccessLink className="btn btn--primary" />
            )}
            <a href="#replay" className="btn btn--quiet">
              Watch the replay
            </a>
          </div>
          <p className="hero__fact" data-up style={{ ['--i' as string]: 3 }}>
            {hero.fact}
          </p>
        </div>
        <HeroMark />
      </div>
      <div className="wrap hero__frame" data-media>
        <AuditFrame />
      </div>
    </section>
  );
}

/** The banner's two bands of light. Pure CSS, decorative, still when motion is reduced. */
function Aurora() {
  return (
    <div className="aurora" aria-hidden="true">
      <span className="aurora__band aurora__band--a" />
      <span className="aurora__band aurora__band--b" />
      <span className="aurora__band aurora__band--c" />
    </div>
  );
}

/** The mark, large: three pieces around a centre, inside a ring that marks the gate. */
function HeroMark() {
  return (
    <div className="hero__mark" aria-hidden="true">
      <svg className="hero__ring" viewBox="0 0 200 200" focusable="false">
        <circle cx="100" cy="100" r="96" />
        <circle cx="100" cy="100" r="78" />
      </svg>
      <svg className="hero__logo" viewBox="0 0 100 100" focusable="false">
        <path d={LOGO_PATH} />
      </svg>
    </div>
  );
}
