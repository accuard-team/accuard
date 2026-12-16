import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Chivo_Mono, Host_Grotesk } from 'next/font/google';
import { brand } from '@/lib/content';
import './globals.css';

// One family does the talking; the mono is only for real data (addresses, calldata, Morse).
const host = Host_Grotesk({ subsets: ['latin'], variable: '--font-host', display: 'swap' });
const chivoMono = Chivo_Mono({
  subsets: ['latin'],
  variable: '--font-chivo-mono',
  display: 'swap',
});

const description =
  'A firewall between an AI agent and its wallet. Every transaction is checked against your policy and traced to where its recipient came from, before anything is signed.';

const ogAlt =
  'Accuard: a firewall between an AI agent and its wallet. Every transaction ends in allow, needs approval or block.';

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
    images: [{ url: '/og.png', width: 1200, height: 630, alt: ogAlt }],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${brand.name}: a firewall for AI agents that hold wallets`,
    description,
    images: [{ url: '/og.png', alt: ogAlt }],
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
    <html lang="en" data-type="software" className={`${host.variable} ${chivoMono.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
