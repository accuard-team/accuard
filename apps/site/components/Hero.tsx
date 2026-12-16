import { AuditFrame } from '@/components/AuditFrame';
import { GateField } from '@/components/GateField';
import { AccessLink } from '@/components/AccessLink';
import { hero } from '@/lib/content';

export function Hero() {
  const words = hero.title.split(' ');
  return (
    <section id="top" className="hero" data-ground="night" aria-labelledby="hero-title">
      <GateField gate=".hero__side" quiet=".hero__top h1, .hero__side > *" />
      <div className="wrap hero__top">
        <h1 id="hero-title" aria-label={hero.title}>
          {words.map((w, i) => (
            <span key={i} aria-hidden="true">
              <span className="w">
                <span style={{ ['--i' as string]: i }}>{w}</span>
              </span>
              {i < words.length - 1 ? ' ' : ''}
            </span>
          ))}
        </h1>
        <div className="hero__side">
          <p className="lead" data-up style={{ ['--i' as string]: 0 }}>
            {hero.lead}
          </p>
          <div className="hero__actions" data-up style={{ ['--i' as string]: 1 }}>
            <a href="#replay" className="btn btn--primary">
              Watch the replay
            </a>
            <AccessLink className="btn btn--quiet" />
          </div>
          <p className="hero__fact" data-up style={{ ['--i' as string]: 2 }}>
            {hero.fact}
          </p>
        </div>
      </div>
      <div className="wrap hero__frame" data-media>
        <AuditFrame />
      </div>
    </section>
  );
}
