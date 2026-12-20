import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { BRAND, pageTitle } from '../brand.ts';
import { Nav } from '../components/nav.tsx';
import { WorkspaceBar } from '../components/workspace-bar.tsx';
import { idleMinutes, siteUrl } from '../server/config.ts';
import './globals.css';

// The site's families, as files in this repository: nothing is fetched from another origin.
// One family does the talking; the mono is only for real data (addresses, calldata, hashes).
const host = localFont({
  src: '../fonts/host-grotesk-latin.woff2',
  weight: '300 800',
  variable: '--font-host',
  display: 'swap',
});
const chivoMono = localFont({
  src: '../fonts/chivo-mono-latin.woff2',
  weight: '100 900',
  variable: '--font-chivo-mono',
  display: 'swap',
});

// The marketing site's two reading faces: Geist for text, Domine for the headline.
const geist = localFont({
  src: '../fonts/geist-latin.woff2',
  weight: '100 900',
  variable: '--font-geist',
  display: 'swap',
});
const domine = localFont({
  src: '../fonts/domine-latin.woff2',
  weight: '400 700',
  variable: '--font-domine',
  display: 'swap',
});

const description = `${BRAND.tagline}, for ${BRAND.chain}. Scan untrusted text, check transactions against a policy, and review the audit log.`;

export const metadata: Metadata = {
  title: { default: pageTitle(), template: `%s · ${BRAND.name}` },
  description,
  // A shared link shows a card: the image is opengraph-image.png beside this file, and its
  // absolute URL needs a base. The app lives at app.accuard.sh.
  metadataBase: new URL('https://app.accuard.sh'),
  openGraph: {
    type: 'website',
    url: '/',
    siteName: BRAND.name,
    title: pageTitle(),
    description,
  },
  twitter: { card: 'summary_large_image', title: pageTitle(), description },
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0b1411',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page is rendered per request, so each gets its own CSP nonce (see proxy.ts).
  await connection();
  return (
    <html
      lang="en"
      className={`${host.variable} ${chivoMono.variable} ${geist.variable} ${domine.variable}`}
    >
      <body className="flex min-h-screen flex-col antialiased">
        <a href="#main" className="skip sr-only focus:not-sr-only">
          Skip to content
        </a>
        <Nav siteUrl={siteUrl(BRAND.siteUrl)} />
        <main id="main" className="app">
          <WorkspaceBar idleMinutes={idleMinutes()} />
          {children}
        </main>
        <footer className="foot" data-ground="night">
          <div className="wrap foot__in">
            <p>
              <strong>
                This site never holds private keys, never signs and never sends transactions.
              </strong>{' '}
              Everything here is a dry run against placeholder addresses. Pre-release software: do
              not rely on it to protect real funds.
            </p>
            <p className="foot__links">
              <a className="link" href={BRAND.repoUrl}>
                GitHub
              </a>
              <a className="link" href={BRAND.securityPolicyUrl}>
                Report a vulnerability
              </a>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
