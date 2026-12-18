import { Checks } from '@/components/Checks';
import { Closing } from '@/components/Closing';
import { HowItWorks } from '@/components/HowItWorks';
import { Hero } from '@/components/Hero';
import { Nav } from '@/components/Nav';
import { Lab } from '@/components/Lab';
import { Playground } from '@/components/Playground';
import { Statement } from '@/components/Statement';
import { Ticker } from '@/components/Ticker';
import { Status } from '@/components/Status';
import { Proof } from '@/components/Proof';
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
        <Ticker />
        <Proof />
        <HowItWorks />
        <Checks />
        <Statement />
        <Lab />
        <Quick />
        <Playground />
        <Status />
      </main>
      <Closing />
    </div>
  );
}
