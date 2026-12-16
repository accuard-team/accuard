/**
 * Install the packages the way a user would, and use them.
 *
 * Packs every publishable package, installs the tarballs into a new project outside the
 * repository, then: imports each one from JavaScript, type-checks a TypeScript file against the
 * shipped types, and runs a real firewall check through the SDK. Inside the repository Node runs
 * the TypeScript sources directly; an installed package must work without them.
 *
 *   node scripts/pack-check.ts            # needs network for the packages' own dependencies
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const PACKAGES = ['provenance', 'policy', 'scanner', 'simulator', 'sdk', 'mcp'];

const run = (cmd: string, args: string[], cwd: string) =>
  execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });

const work = mkdtempSync(join(tmpdir(), 'accuard-pack-'));
const tgz = join(work, 'tgz');
const app = join(work, 'app');
try {
  run('pnpm', ['build'], root);
  for (const p of PACKAGES)
    run('pnpm', ['pack', '--pack-destination', tgz], join(root, 'packages', p));
  const file = (p: string) =>
    `file:${join(
      tgz,
      readdirSync(tgz).find((f) => f.startsWith(`accuard-${p}-`))!,
    )}`;

  // Each tarball must hold built JavaScript and types, and no tests or TypeScript sources.
  for (const f of readdirSync(tgz)) {
    const list = run('tar', ['-tzf', join(tgz, f)], work)
      .split('\n')
      .filter(Boolean);
    const bad = list.filter((l) => /\/(src|test)\//.test(l) || /(?<!\.d)\.ts$/.test(l));
    if (bad.length) throw new Error(`${f} ships sources or tests: ${bad.slice(0, 3).join(', ')}`);
    if (!list.includes('package/LICENSE')) throw new Error(`${f} has no LICENSE`);
    if (!list.includes('package/README.md')) throw new Error(`${f} has no README.md`);
    if (!list.includes('package/dist/index.js') || !list.includes('package/dist/index.d.ts')) {
      throw new Error(`${f} has no dist/index.js and dist/index.d.ts`);
    }
  }

  const overrides = Object.fromEntries(PACKAGES.map((p) => [`@accuard/${p}`, file(p)]));
  run('mkdir', ['-p', app], work);
  writeFileSync(
    join(app, 'package.json'),
    JSON.stringify({
      name: 'accuard-pack-check',
      private: true,
      type: 'module',
      dependencies: overrides,
      devDependencies: { '@types/node': '26.6.12' },
      pnpm: { overrides },
    }),
  );
  run('pnpm', ['install', '--prefer-offline', '--config.minimum-release-age=0'], app);

  // 1. Every package imports from plain JavaScript.
  writeFileSync(
    join(app, 'imports.mjs'),
    PACKAGES.filter((p) => p !== 'mcp')
      .map(
        (p) =>
          `import * as ${p} from '@accuard/${p}'; if (!Object.keys(${p}).length) throw new Error('${p}: no exports');`,
      )
      .join('\n') + "\nconsole.log('imports: ok');\n",
  );
  process.stdout.write(run('node', ['imports.mjs'], app));

  // 2. The shipped types work for a TypeScript user.
  writeFileSync(
    join(app, 'types.ts'),
    `import { Accuard, accuardTools, ToolGuard, X402Guard, type SendResult } from '@accuard/sdk';
import type { Decision, IntentInput } from '@accuard/policy';
const intent: IntentInput = { chainId: 46630, from: '0x0000000000000000000000000000000000000001', to: '0x0000000000000000000000000000000000000002', value: '0', data: '0x' };
export async function f(a: Accuard): Promise<[Decision, SendResult]> {
  void accuardTools(a); void new ToolGuard(); void X402Guard;
  return [await a.check(intent), await a.send(intent)];
}
`,
  );
  writeFileSync(
    join(app, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        target: 'ES2023',
        noEmit: true,
        skipLibCheck: false,
        types: ['node'],
      },
      files: ['types.ts'],
    }),
  );
  run(join(root, 'node_modules/.bin/tsc'), ['-p', 'tsconfig.json'], app);
  console.log('types: ok');

  // 3. A real decision through the installed SDK: allowed to the owner, blocked over the limit.
  writeFileSync(
    join(app, 'decide.mjs'),
    `import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Accuard } from '@accuard/sdk';
const require = createRequire(import.meta.url);
const policy = JSON.parse(readFileSync(require.resolve('@accuard/policy/policy.example.json'), 'utf8'));
policy.simulation.enabled = false;
const accuard = await Accuard.create({ policy, store: ':memory:', rpcUrl: 'http://127.0.0.1:1' });
const usdc = policy.tokens.find((t) => t.symbol === 'USDC').address;
const transfer = (to, amount) => '0xa9059cbb' + to.slice(2).padStart(64, '0') + BigInt(amount).toString(16).padStart(64, '0');
const owner = policy.addressAllowlist.addresses[0].address;
const ok = await accuard.check({ chainId: 46630, from: policy.agentAddress, to: usdc, value: '0', data: transfer(owner, 5_000_000) });
const big = await accuard.check({ chainId: 46630, from: policy.agentAddress, to: usdc, value: '0', data: transfer(owner, 500_000_000) });
accuard.close();
if (ok.decision !== 'allow' || big.decision !== 'block') throw new Error('unexpected: ' + ok.decision + ' / ' + big.decision);
console.log('decisions: ok (5 USDC to owner: allow; 500 USDC: block, ' + big.reasons.map((r) => r.rule).join(', ') + ')');
`,
  );
  process.stdout.write(run('node', ['decide.mjs'], app));

  // 4. The MCP server starts from its installed binary and lists its tools.
  process.stdout.write(
    run(
      'node',
      [
        join(root, 'packages/mcp/scripts/list-tools.ts'),
        join(app, 'node_modules/.bin/accuard-mcp'),
      ],
      app,
    ),
  );

  console.log('\nPack check passed: the packages install and work outside the repository.');
} finally {
  rmSync(work, { recursive: true, force: true });
}
