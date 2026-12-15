import type { ReactNode } from 'react';

/** Real data only: addresses, calldata, encoded text. Never labels. */
export function Code({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <code className={`font-mono text-[0.9em] break-all ${className}`}>{children}</code>;
}
