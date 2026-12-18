import type { Metadata } from 'next';
import { CheckWorkspace } from '../../components/check-workspace.tsx';
import { PageHead } from '../../components/ui.tsx';

export const metadata: Metadata = { title: 'Check a transaction' };

export default function CheckPage() {
  return (
    <>
      <PageHead title="Check a transaction">
        Your own policy engine, running on the server with an in-memory database. Edit the policy,
        report what the agent read, and see how a transaction would be judged. The addresses are
        placeholders; nothing is signed or sent.
      </PageHead>
      <section data-ground="night" className="band band--flush" aria-label="Workspace">
        <div className="wrap">
          <CheckWorkspace />
        </div>
      </section>
    </>
  );
}
