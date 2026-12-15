'use client';

import { useState } from 'react';
import { api } from '../lib/api.ts';
import type { WorkspaceDTO } from '../lib/types.ts';

/** The reminder that the workspace is private and temporary, and the button to start over. */
export function WorkspaceBar({ idleMinutes }: { idleMinutes: number }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function reset() {
    if (
      !window.confirm(
        'Reset your workspace? Your policy, recorded inputs, decisions and audit log will be deleted.',
      )
    ) {
      return;
    }
    setBusy(true);
    const result = await api<WorkspaceDTO>('/api/workspace/reset', { body: {} });
    setBusy(false);
    if (result.ok) {
      window.location.reload();
    } else {
      setMessage(result.error.error);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
      <p>
        Your workspace is private to this browser and temporary: it lives in server memory and is
        deleted after {idleMinutes} minutes without use.
      </p>
      <button
        type="button"
        onClick={reset}
        disabled={busy}
        className="rounded-md border border-slate-300 px-2.5 py-1 font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        {busy ? 'Resetting…' : 'Reset workspace'}
      </button>
      <span role="status">{message}</span>
    </div>
  );
}
