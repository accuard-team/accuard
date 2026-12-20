import type { Metadata } from 'next';
import { RegistryView } from '../../components/registry-view.tsx';
import { PageHead } from '../../components/ui.tsx';

export const metadata: Metadata = { title: 'Agent registry' };

export default function RegistryPage() {
  return (
    <>
      <PageHead title="Agent registry">
        Agents listed by their owners. A listing shows that a wallet holding ACRD signed for the
        agent. It does not show how the agent is set up: nothing here inspects it.
      </PageHead>
      <section data-ground="night" className="band band--flush" aria-label="Agent registry">
        <div className="wrap">
          <RegistryView />
        </div>
      </section>
    </>
  );
}
