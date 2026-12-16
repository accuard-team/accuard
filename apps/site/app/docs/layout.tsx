import type { ReactNode } from 'react';
import { DocsChrome } from '@/components/docs/DocsChrome';
import './docs.css';

export default function DocsLayout({ children }: { children: ReactNode }) {
  return <DocsChrome>{children}</DocsChrome>;
}
