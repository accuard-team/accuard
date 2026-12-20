import type { Metadata } from 'next';
import { DashboardView } from '../../components/dashboard-view.tsx';
import { PageHead } from '../../components/ui.tsx';

export const metadata: Metadata = { title: 'Dashboard' };

export default function DashboardPage() {
  return (
    <>
      <PageHead title="Holder dashboard">
        What the firewalls in front of your agents decided, in one place. Your agents send it; only
        your wallet can open it.
      </PageHead>
      <section data-ground="night" className="band band--flush" aria-label="Holder dashboard">
        <div className="wrap">
          <DashboardView />
        </div>
      </section>
    </>
  );
}
