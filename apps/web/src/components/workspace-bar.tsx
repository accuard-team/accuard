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
    <div className="ws" data-ground="night">
      <div className="wrap ws__in">
        <p>
          Your workspace is private to this browser and temporary: it lives in server memory and is
          deleted after {idleMinutes} minutes without use.
        </p>
        <button type="button" onClick={reset} disabled={busy} className="btn btn--quiet btn--sm">
          {busy ? 'Resetting…' : 'Reset workspace'}
        </button>
        <span role="status" className="bad">
          {message}
        </span>
      </div>
    </div>
  );
}
