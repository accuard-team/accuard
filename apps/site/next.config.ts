import path from 'node:path';
import type { NextConfig } from 'next';

const shim = (file: string) => path.resolve(import.meta.dirname, 'lib/shims', file);

// A static site: `next build` writes plain HTML, CSS and JS to out/, which any static host serves.
const config: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
  // The scanner playground runs the real @accuard/scanner in the browser. The packages ship
  // TypeScript source, so Next compiles them.
  transpilePackages: ['@accuard/scanner', '@accuard/provenance', '@accuard/policy'],
  // The scanner uses two Node built-ins: `node:crypto` (SHA-256) and the global `Buffer`
  // (Base64 and hex). In the browser bundle both get small stand-ins from lib/shims, instead of
  // Next's general-purpose polyfills, which are large and lack what the scanner calls. This is
  // why the site builds with webpack (`next build --webpack`).
  webpack(cfg, { isServer, webpack }) {
    if (!isServer) {
      cfg.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^(node:)?crypto$/, shim('node-crypto.ts')),
        // The attack lab runs the real @accuard/policy engine in the browser. The package also
        // holds its file loader and SQLite store, which the lab does not use.
        new webpack.NormalModuleReplacementPlugin(/^node:(fs|sqlite)$/, shim('node-empty.ts')),
        new webpack.ProvidePlugin({ Buffer: [shim('buffer.ts'), 'Buffer'] }),
      );
    }
    return cfg;
  },
};

export default config;
