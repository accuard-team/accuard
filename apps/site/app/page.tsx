import { Closing } from '@/components/Closing';
import { HowItWorks } from '@/components/HowItWorks';
import { Bento } from '@/components/Bento';
import { Faq } from '@/components/Faq';
import { Ship } from '@/components/Ship';
import { Trust } from '@/components/Trust';
import { Hero } from '@/components/Hero';
import { Nav } from '@/components/Nav';
import { Lab } from '@/components/Lab';
import { Playground } from '@/components/Playground';
import { Status } from '@/components/Status';
import { Quick } from '@/components/Quick';
import '@/components/aurora.css';

export default function Home() {
  return (
    <div className="landing">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded focus:bg-chalk focus:px-4 focus:py-2 focus:text-night"
      >
        Skip to content
      </a>
      <Nav />
      <main id="main">
        <Hero />
        <Trust />
        <Bento />
        <Ship />
        <HowItWorks />
        <Lab />
        <Quick />
        <Playground />
        <Faq />
        <Status />
      </main>
      <Closing />
    </div>
  );
}
