import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Chivo_Mono, Domine, Geist, Host_Grotesk, Michroma, Unbounded } from 'next/font/google';
import { brand, ogAlt } from '@/lib/content';
import './globals.css';

// One family does the talking; the mono is only for real data (addresses, calldata, Morse).
const host = Host_Grotesk({ subsets: ['latin'], variable: '--font-host', display: 'swap' });
// The banner's wide face: the hero line, section titles, figures and the wordmark.
const michroma = Michroma({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-wide',
  display: 'swap',
});
// The landing page's pair: a serif for its two big lines, a plain sans for everything else.
const geist = Geist({ subsets: ['latin'], variable: '--font-geist', display: 'swap' });
const domine = Domine({ subsets: ['latin'], variable: '--font-domine', display: 'swap' });
// The footer's name only: a heavy, wide face.
const unbounded = Unbounded({ subsets: ['latin'], weight: ['800'], variable: '--font-heavy', display: 'swap' });
const chivoMono = Chivo_Mono({
  subsets: ['latin'],
  variable: '--font-chivo-mono',
  display: 'swap',
});

const description =
  'A firewall between an AI agent and its wallet. Every transaction is checked against your policy and traced to where its recipient came from, before anything is signed.';

export const metadata: Metadata = {
  title: `${brand.name}: a firewall for AI agents that hold wallets`,
  description,
  // Shared links show a 1200x630 card. Absolute image URLs need a base; the site lives at accuard.sh.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://accuard.sh'),
  openGraph: {
    type: 'website',
    url: '/',
    siteName: brand.name,
    title: `${brand.name}: a firewall for AI agents that hold wallets`,
    description,
    images: [{ url: '/og.jpg', width: 1200, height: 630, type: 'image/jpeg', alt: ogAlt }],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${brand.name}: a firewall for AI agents that hold wallets`,
    description,
    images: [{ url: '/og.jpg', alt: ogAlt }],
  },
  other: { 'page-type': 'software', 'site-kind': 'software' },
};

export const viewport: Viewport = {
  themeColor: '#0b1411',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-type="software" className={`${host.variable} ${chivoMono.variable} ${geist.variable} ${domine.variable} ${unbounded.variable} ${michroma.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
