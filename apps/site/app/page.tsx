import { Approval } from '@/components/Approval';
import { Checks } from '@/components/Checks';
import { Closing } from '@/components/Closing';
import { Hero } from '@/components/Hero';
import { Nav } from '@/components/Nav';
import { Guides } from '@/components/Guides';
import { Lab } from '@/components/Lab';
import { Playground } from '@/components/Playground';
import { Replay } from '@/components/Replay';
import { Statement } from '@/components/Statement';
import { Status } from '@/components/Status';
import { Proof } from '@/components/Proof';
import { Quick } from '@/components/Quick';
import { Tested } from '@/components/Tested';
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
        <Proof />
        <Quick />
        <Guides />
        <Replay />
        <Lab />
        <Playground />
        <Statement />
        <Checks />
        <Approval />
        <Tested />
        <Status />
      </main>
      <Closing />
    </div>
  );
}
