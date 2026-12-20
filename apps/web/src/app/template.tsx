import type { ReactNode } from 'react';

/** Remounted on every navigation, so each page arrives with the same short entrance. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-in">{children}</div>;
}
