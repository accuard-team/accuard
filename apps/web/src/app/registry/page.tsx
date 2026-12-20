import type { Metadata } from 'next';
import { RegistryView } from '../../components/registry-view.tsx';
import { PageHead } from '../../components/ui.tsx';

export const metadata: Metadata = { title: 'Agent registry' };

// The registry is not open yet. The page is drawn blurred behind a notice and is inert, so it
// can be neither clicked nor reached with the keyboard or a screen reader.
export default function RegistryPage() {
  return (
    <div className="soon">
      <div className="soon__back" inert aria-hidden="true">
        <PageHead title="Agent registry">
          Agents listed by their owners. A listing shows that a wallet holding ACRD signed for the
          agent. It does not show how the agent is set up: nothing here inspects it.
        </PageHead>
        <section data-ground="night" className="band band--flush">
          <div className="wrap">
            <RegistryView />
          </div>
        </section>
      </div>
      <div className="soon__front">
        <section className="soon__card" aria-labelledby="soon-title">
          <p className="kicker">Agent registry</p>
          <h1 id="soon-title">This feature will be live very soon.</h1>
          <p className="soon__thanks">Thank you for your support.</p>
        </section>
      </div>
    </div>
  );
}
