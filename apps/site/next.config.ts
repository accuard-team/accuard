import type { NextConfig } from 'next';

// A static site: `next build` writes plain HTML, CSS and JS to out/, which any static host serves.
const config: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default config;
