import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { nextSteps, initAgent } from '../src/init.ts';
import { anvilInstalled } from '../../../packages/simulator/src/anvil.ts';
import { redactUrl } from '../src/config.ts';

const MAIN = fileURLToPath(new URL('../src/main.ts', import.meta.url));
const INIT = fileURLToPath(new URL('../src/init.ts', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'accuard-cli-'));
after(() => rmSync(dir, { recursive: true, force: true }));

function run(script: string, args: string[], env: Record<string, string> = {}) {
  const done = spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    timeout: 60_000,
    env: { PATH: process.env['PATH'] ?? '', HOME: process.env['HOME'] ?? '', ...env },
  });
  return { code: done.status, out: done.stdout, err: done.stderr };
}

test('accuard-api --help and no arguments print its own usage', () => {
  const help = run(MAIN, ['--help']);
  assert.equal(help.code, 0);
  assert.match(help.out, /^usage: accuard-api <config\.json>/);
  const none = run(MAIN, []);
  assert.equal(none.code, 2);
  assert.match(none.err, /usage: accuard-api <config\.json>/);
  assert.doesNotMatch(none.err, /node src/);
  const odd = run(MAIN, ['--nope']);
  assert.equal(odd.code, 2);
  assert.match(odd.err, /unknown option --nope/);
});

test('accuard-api: a missing config is named, with no RPC hint', () => {
  const r = run(MAIN, [join(dir, 'missing.json')]);
  assert.equal(r.code, 1);
  assert.match(r.err, /could not start: there is no config file at .*missing\.json/);
  assert.doesNotMatch(r.err, /RPC/);
});

function config(port: number, policy: string): string {
  const path = join(dir, `config-${port}.json`);
  writeFileSync(
    path,
    JSON.stringify({
      listen: { host: '127.0.0.1', port },
      agents: [{ policy, store: ':memory:', rpcUrl: 'http://127.0.0.1:9' }],
      keys: [{ agentId: 'a', role: 'agent', sha256: '0'.repeat(64) }],
    }),
  );
  return path;
}

test('accuard-api: a port in use is one plain line, before anything slow', async () => {
  const busy = createServer();
  await new Promise<void>((r) => busy.listen(0, '127.0.0.1', r));
  const port = (busy.address() as AddressInfo).port;
  try {
    // The policy does not exist: the port check must come first and stop before it is read.
    const r = run(MAIN, [config(port, 'nowhere.json')]);
    assert.equal(r.code, 1);
    assert.equal(
      r.err.trim(),
      `accuard-api: could not start: Port ${port} on 127.0.0.1 is in use: is the server already running? Pick another port in ${join(dir, `config-${port}.json`)}.`,
    );
    assert.doesNotMatch(r.err, /EADDRINUSE|at /);
  } finally {
    busy.close();
  }
});

test('accuard-api: an invalid policy gets no RPC hint', () => {
  const policy = join(dir, 'bad-policy.json');
  writeFileSync(policy, '{"schemaVersion": 1}', { mode: 0o600 });
  const r = run(MAIN, [config(0, 'bad-policy.json')]);
  assert.equal(r.code, 1);
  assert.match(r.err, /could not start: Policy is not valid/);
  assert.doesNotMatch(r.err, /RPC/);
});

test(
  'accuard-api: a chain that cannot be copied names the RPC and only then gives the hint',
  { skip: !anvilInstalled() && 'needs anvil' },
  () => {
    const policy = join(dir, 'policy.json');
    const made = initAgent({ dir: join(dir, 'fork'), network: 'testnet' });
    writeFileSync(
      policy,
      JSON.stringify({ ...JSON.parse(readFileSync(join(made.dir, 'policy.json'), 'utf8')) }),
      { mode: 0o600 },
    );
    const path = join(dir, 'config-fork.json');
    writeFileSync(
      path,
      JSON.stringify({
        listen: { host: '127.0.0.1', port: 0 },
        agents: [
          {
            policy: 'policy.json',
            store: ':memory:',
            rpcUrl: 'http://127.0.0.1:9',
            forkUrl: 'http://127.0.0.1:9/v2/abcdefabcdefabcdefabcdef',
          },
        ],
        keys: [{ agentId: made.agentId, role: 'agent', sha256: '0'.repeat(64) }],
      }),
    );
    const r = run(MAIN, [path]);
    assert.equal(r.code, 1);
    assert.match(
      r.out,
      /^Copying the chain from http:\/\/127\.0\.0\.1:9\/v2\/abcd… for simulation…$/m,
    );
    assert.match(
      r.err,
      /could not copy the chain from http:\/\/127\.0\.0\.1:9\/v2\/abcd… in \d tries/,
    );
    assert.match(r.err, /That RPC did not answer, or is slow or limiting you/);
  },
);

test('redactUrl keeps the host and hides keys', () => {
  assert.equal(
    redactUrl('https://user:pw@rpc.example.com/v2/abcdef0123456789abcdef?key=1'),
    'https://rpc.example.com/v2/abcd…',
  );
  assert.equal(
    redactUrl('https://rpc.testnet.chain.robinhood.com'),
    'https://rpc.testnet.chain.robinhood.com',
  );
});

test('accuard-api-init --help; JSON when piped or with --json', () => {
  const help = run(INIT, ['--help']);
  assert.equal(help.code, 0, help.err);
  assert.match(help.out, /^usage: accuard-api-init --dir <folder>/);

  const piped = run(INIT, ['--dir', join(dir, 'a')]);
  assert.equal(piped.code, 0, piped.err);
  const made = JSON.parse(piped.out) as { address: string; network: string };
  assert.equal(made.network, 'testnet');

  const again = run(INIT, ['--dir', join(dir, 'a'), '--json']);
  assert.equal(again.code, 1);
  assert.match(again.err, /^accuard-api-init: .* already holds an agent/);

  const bad = run(INIT, ['--bogus']);
  assert.equal(bad.code, 1);
  assert.match(bad.err, /usage: accuard-api-init/);
});

test('accuard-api-init tells a person what to do next', () => {
  const made = initAgent({ dir: join(dir, 'b'), network: 'testnet' });
  const text = nextSteps(made);
  assert.match(text, new RegExp(`wallet  ${made.address}`));
  assert.match(text, /0\.01 ETH per payment, 0\.05 ETH per day/);
  assert.match(text, /accuard-api '.*config\.json'/);
  assert.match(text, /owner\.env'  \(this key approves payments/);
});
