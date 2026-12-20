import { bindings, defineConfig, defineContainer, exports } from 'cf/config';
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' };

// The Accuard web app at app.accuard.sh: a Worker in front of one container.
// The image is built from the repository's own Dockerfile, with the repository as its context.
// Deploy from a clean copy of the repository: `npm ci && cf deploy` in this folder.
const name = 'accuard-app';

const app = defineContainer({
  name,
  image: { dockerfile: '../../../Dockerfile', buildContext: '../../..' },
  instanceType: 'basic',
  maxInstances: 1,
  observability: { enabled: true },
});

export default defineConfig({
  worker: {
    name,
    compatibilityDate: '2026-12-16',
    entrypoint,
    domains: ['app.accuard.sh'],
    workersDev: false,
    observability: { enabled: true },
    env: {
      // Shared with the threat feed's Worker, which asks this one for holders' balances.
      BALANCE_TOKEN: bindings.secret(),
      // The chain RPC to try before the public one: one https URL, or several with commas.
      TOKEN_RPC: bindings.secret(),
    },
    exports: {
      default: exports.worker(),
      AccuardApp: exports.durableObject({ storage: 'sqlite', container: app }),
      // The holder dashboard: what agents report, kept where a container restart cannot lose it.
      AccuardDashboard: exports.durableObject({ storage: 'sqlite' }),
    },
  },
  containers: [app],
});
