import type { Metadata } from 'next';
import { ApprovalsView } from '../../components/approvals-view.tsx';

export const metadata: Metadata = { title: 'Approvals & audit log' };

export default function ApprovalsPage() {
  return (
    <div className="space-y-6">
      <header className="max-w-3xl space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Approvals &amp; audit log</h1>
        <p className="text-slate-700 dark:text-slate-300">
          You are the owner of your workspace’s agent. Decide on held transactions, read the log,
          and check that nobody rewrote it.
        </p>
      </header>
      <ApprovalsView />
    </div>
  );
}
