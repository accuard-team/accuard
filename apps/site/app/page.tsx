import { ApprovalCardSection } from '@/components/sections/ApprovalCard';
import { Closing, SiteFooter } from '@/components/sections/Closing';
import { Hero } from '@/components/sections/Hero';
import { HowItWorks } from '@/components/sections/HowItWorks';
import { ReplaySection } from '@/components/sections/replay/ReplaySection';
import { SiteHeader } from '@/components/sections/SiteHeader';
import { Status } from '@/components/sections/Status';
import { Verdicts } from '@/components/sections/Verdicts';

export default function Home() {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-chalk focus:px-4 focus:py-2 focus:text-ink"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">
        <Hero />
        <ReplaySection />
        <HowItWorks />
        <ApprovalCardSection />
        <Verdicts />
        <Status />
        <Closing />
      </main>
      <SiteFooter />
    </>
  );
}
