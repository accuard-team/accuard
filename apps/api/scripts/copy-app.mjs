// The approval app is three static files next to the server. tsc does not copy them.
import { cpSync } from 'node:fs';

cpSync(new URL('../src/app/', import.meta.url), new URL('../dist/app/', import.meta.url), {
  recursive: true,
});
