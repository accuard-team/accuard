import { Gate } from '@/components/Gate';
import { AccessLink } from '@/components/AccessLink';
import { hero, links, quick } from '@/lib/content';

/**
 * The hero is the brand banner: a black ground, two diagonal bands of green light and the
 * line "Firewall for Agents" set wide and centred. Under it the gate shows the product
 * deciding real cases from the policy demo.
 */
export function Hero() {
  const words = hero.title.split(' ');
  return (
    <section id="top" className="hero hero--banner" data-ground="night" aria-labelledby="hero-title">
      <div className="aurora" aria-hidden="true">
        <span className="aurora__band aurora__band--a" />
        <span className="aurora__band aurora__band--b" />
        <span className="aurora__band aurora__band--c" />
      </div>
      <div className="wrap hero__center">
        <p className="hero__kicker" data-up style={{ ['--i' as string]: 0 }}>
          <span className="hero__dot" aria-hidden="true" />
          Policy checks before signing
        </p>
        <h1 id="hero-title" className="hero__title" aria-label={hero.title}>
          {words.map((w, i) => (
            <span key={i} aria-hidden="true">
              <span className="w">
                {/* The banner's small capitals: a long word opens with a full-height letter. */}
                <span style={{ ['--i' as string]: i }}>
                  {w.length > 3 ? (
                    <>
                      <b>{w[0]}</b>
                      <i>{w.slice(1)}</i>
                    </>
                  ) : (
                    <i>{w}</i>
                  )}
                </span>
              </span>
              {i < words.length - 1 ? ' ' : ''}
            </span>
          ))}
        </h1>
        <p className="hero__sub" data-up style={{ ['--i' as string]: 0 }}>
          {hero.sub}
        </p>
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
          <a href="#lab" className="btn btn--quiet">
            Try an attack
          </a>
        </div>
        <a href="#install" className="hero__cmd" data-up style={{ ['--i' as string]: 3 }}>
          <span aria-hidden="true">$</span> {quick.install}
        </a>
      </div>
      <div className="wrap hero__stage" data-media>
        <Gate />
        <p className="hero__fact">{hero.fact}</p>
      </div>
    </section>
  );
}
