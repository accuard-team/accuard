import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { BRAND, pageTitle } from '../brand.ts';
import { Nav } from '../components/nav.tsx';
import { WorkspaceBar } from '../components/workspace-bar.tsx';
import { idleMinutes } from '../server/config.ts';
import './globals.css';

export const metadata: Metadata = {
  title: { default: pageTitle(), template: `%s · ${BRAND.name}` },
  description: `${BRAND.tagline}, for ${BRAND.chain}. Scan untrusted text, check transactions against a policy, and review the audit log.`,
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page is rendered per request, so each gets its own CSP nonce (see proxy.ts).
  await connection();
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-slate-900"
        >
          Skip to content
        </a>
        <header className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link href="/" className="group">
                <span className="text-xl font-bold tracking-tight">{BRAND.name}</span>
                <span className="ml-3 hidden text-sm text-slate-600 sm:inline dark:text-slate-400">
                  {BRAND.tagline}
                </span>
              </Link>
              <Nav />
            </div>
            <WorkspaceBar idleMinutes={idleMinutes()} />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
          {children}
        </main>
        <footer className="border-t border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto max-w-6xl space-y-2 px-4 py-6 text-sm text-slate-600 dark:text-slate-400">
            <p>
              <strong className="text-slate-800 dark:text-slate-200">
                This site never holds private keys, never signs and never sends transactions.
              </strong>{' '}
              Everything here is a dry run against placeholder addresses. Pre-release software: do
              not rely on it to protect real funds.
            </p>
            <p>
              <a className="underline" href={BRAND.repoUrl}>
                Source code
              </a>{' '}
              ·{' '}
              <a className="underline" href={BRAND.securityPolicyUrl}>
                Report a vulnerability
              </a>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
