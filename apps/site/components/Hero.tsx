import { Gate } from '@/components/Gate';
import { AccessLink } from '@/components/AccessLink';
import { HeroOrb, HeroScene } from '@/components/HeroScene';
import { Scramble } from '@/components/Scramble';
import { hero, links } from '@/lib/content';

/**
 * The hero is the brand banner, in three dimensions: the black ground and its two bands of
 * green light, the mark turning inside its shield while transactions stream at it, and under
 * it the line "Firewall for Agents" set wide. One screen down, the gate shows the product
 * deciding real cases from the policy demo.
 */
export function Hero() {
  return (
    <section id="top" className="hero hero--banner" data-ground="night" aria-labelledby="hero-title">
      <div className="aurora" aria-hidden="true">
        <span className="aurora__band aurora__band--a" />
        <span className="aurora__band aurora__band--b" />
        <span className="aurora__band aurora__band--c" />
      </div>
      <HeroScene />
      <div className="wrap hero__center">
        <HeroOrb />
        <h1 id="hero-title" className="hero__title" aria-label={hero.title}>
          <Scramble text={hero.title} />
        </h1>
        <p className="hero__sub" data-up style={{ ['--i' as string]: 1 }}>
          {hero.sub}
        </p>
        <p className="lead" data-up style={{ ['--i' as string]: 2 }}>
          {hero.lead}
        </p>
        <div className="hero__actions" data-up style={{ ['--i' as string]: 3 }}>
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
      <div id="gate" className="wrap hero__stage">
        <Gate />
        <p className="hero__fact">{hero.fact}</p>
      </div>
    </section>
  );
}
