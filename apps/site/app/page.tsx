import { HowItWorks } from '@/components/HowItWorks';
import { Lab } from '@/components/Lab';
import { Playground } from '@/components/Playground';
import { Quick } from '@/components/Quick';
import { Hero } from '@/components/night/Hero';
import { Nav } from '@/components/night/Nav';
import { Band, Board, Compare, End, Numbers, Stack, Voice, Ways } from '@/components/night/Sections';
import '@/components/aurora.css';
import '@/components/night/night.css';

export default function Home() {
  return (
    <div className="landing night">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded focus:bg-chalk focus:px-4 focus:py-2 focus:text-night"
      >
        Skip to content
      </a>
      <Nav />
      <main id="main">
        <div className="n-part">
          <Hero />
          <Band />
          <Stack />
          <Compare />
          <Ways />
          <Board />
        </div>
        <HowItWorks />
        <Lab />
        <Quick />
        <Playground />
        <div className="n-part">
          <Voice />
          <Numbers />
        </div>
      </main>
      <End />
    </div>
  );
}
