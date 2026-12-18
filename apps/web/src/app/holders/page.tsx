import type { Metadata } from 'next';
import { HolderAccess } from '../../components/holder-access.tsx';
import { PageHead } from '../../components/ui.tsx';

export const metadata: Metadata = { title: 'Holders' };

export default function HoldersPage() {
  return (
    <>
      <PageHead title="Holder access">
        Connect a wallet that holds ACRD and this workspace gets more room in the app, an export of
        its audit log, and policy templates. The firewall’s answers stay the same for everyone.
      </PageHead>
      <section data-ground="night" className="band band--flush" aria-label="Holder access">
        <div className="wrap">
          <HolderAccess />
        </div>
      </section>
    </>
  );
}
