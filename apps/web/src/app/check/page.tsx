import type { Metadata } from 'next';
import { CheckWorkspace } from '../../components/check-workspace.tsx';

export const metadata: Metadata = { title: 'Check a transaction' };

export default function CheckPage() {
  return (
    <div className="space-y-6">
      <header className="max-w-3xl space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Check a transaction</h1>
        <p className="text-slate-700 dark:text-slate-300">
          Your own policy engine, running on the server with an in-memory database. Edit the policy,
          report what the agent read, and see how a transaction would be judged. The addresses are
          placeholders; nothing is signed or sent.
        </p>
      </header>
      <CheckWorkspace />
    </div>
  );
}
