import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

// The dashboard's code is the app's own (../src/dashboard). Its one dependency is resolved
// from this folder, so a deploy needs only this folder's packages installed.
export default defineConfig({ plugins: [cloudflare()], resolve: { dedupe: ['viem'] } });
