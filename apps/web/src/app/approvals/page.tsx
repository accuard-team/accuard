import type { Metadata } from 'next';
import { ApprovalsView } from '../../components/approvals-view.tsx';
import { PageHead } from '../../components/ui.tsx';

export const metadata: Metadata = { title: 'Approvals & audit log' };

export default function ApprovalsPage() {
  return (
    <>
      <PageHead title="Approvals & audit log">
        You are the owner of your workspace’s agent. Decide on held transactions, read the log, and
        check that nobody rewrote it.
      </PageHead>
      <ApprovalsView />
    </>
  );
}
