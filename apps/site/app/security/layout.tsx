import type { ReactNode } from 'react';
import { DocsChrome } from '@/components/docs/DocsChrome';
import '../docs/docs.css';

export default function SecurityLayout({ children }: { children: ReactNode }) {
  return <DocsChrome>{children}</DocsChrome>;
}
