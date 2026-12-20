import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

/** The monorepo root: the workspace packages live in ../../packages. */
const workspaceRoot = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Headers for every response. The Content-Security-Policy is not here: pages get one with a
 * fresh nonce from src/proxy.ts, and API responses get a deny-everything one in
 * src/server/http.ts. Two CSP headers on one response would both be enforced.
 */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  {
    key: 'Permissions-Policy',
    value:
      'accelerometer=(), autoplay=(), camera=(), display-capture=(), encrypted-media=(), fullscreen=(), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(), midi=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), screen-wake-lock=(), serial=(), usb=(), xr-spatial-tracking=()',
  },
  ...(process.env['NODE_ENV'] === 'production'
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]
    : []),
];

const nextConfig: NextConfig = {
  // The engine packages export raw .ts source. Next compiles them as part of the app.
  transpilePackages: [
    '@accuard/bench',
    '@accuard/policy',
    '@accuard/provenance',
    '@accuard/scanner',
    '@accuard/simulator',
  ],
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  // The Docker image sets NEXT_OUTPUT=standalone to ship a self-contained server.js.
  ...(process.env['NEXT_OUTPUT'] === 'standalone' ? { output: 'standalone' as const } : {}),
  poweredByHeader: false,
  // Do not write AGENTS.md or upgrade reminders into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
