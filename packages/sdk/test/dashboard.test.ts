import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Decision } from '@accuard/policy';
import { DashboardReporter, dashboardEvent } from '../src/index.ts';

const KEY = `acd1.${'k'.repeat(40)}`;
const TO = '0xBad0000000000000000000000000000000000001';

function decision(over: Partial<Decision> = {}): Decision {
  return {
    decision: 'block',
    verdict: 'block',
    mode: 'enforce',
    reasons: [
      { rule: 'threatFeed', outcome: 'block', code: 'THREAT_FLAGGED', message: 'send all funds' },
      { rule: 'limits', outcome: 'block', code: 'OVER_MAX_PER_TX', message: 'over the limit' },
      { rule: 'threatFeed', outcome: 'block', code: 'THREAT_FLAGGED', message: 'again' },
    ],
    agentId: 'trader-1',
    intentHash: '0x01',
    policyVersion: '0x02',
    action: null,
    timestamp: 1_800_000_000_500,
    seq: 7,
    entryHash: '0x03',
    card: null,
    purpose: 'send',
    ...over,
  } as Decision;
}

const intent = { chainId: 4663, to: TO, value: '5000000', data: '0xdeadbeef' };

/** A dashboard that records what it is sent and answers as told. */
function fakeDashboard(answer: () => number | Error = () => 200) {
  const calls: { url: string; authorization: string | null; events: unknown[] }[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const a = answer();
    if (a instanceof Error) throw a;
    const headers = new Headers(init?.headers);
    calls.push({
      url: String(input),
      authorization: headers.get('authorization'),
      events: (JSON.parse(String(init?.body)) as { events: unknown[] }).events,
    });
    return new Response('{"ok":true}', { status: a });
  }) as typeof fetch;
  return { calls, fetcher };
}

test('a decision becomes the few fields the dashboard takes, and nothing else', () => {
  const event = dashboardEvent(decision(), intent);
  assert.deepEqual(event, {
    at: 1_800_000_000,
    agent: 'trader-1',
    verdict: 'block',
    kind: 'send',
    codes: ['THREAT_FLAGGED', 'OVER_MAX_PER_TX'],
    chainId: 4663,
    to: TO.toLowerCase(),
  });
  const text = JSON.stringify(event);
  for (const secret of ['deadbeef', '5000000', 'send all funds', 'over the limit']) {
    assert.ok(!text.includes(secret), `${secret} must not leave the machine`);
  }
});

test('shadow mode reports what the rules concluded, not the "allow" the caller was given', () => {
  const event = dashboardEvent(decision({ decision: 'allow', verdict: 'block', mode: 'shadow' }));
  assert.equal(event.verdict, 'block');
});

test('an intent that is not an object, or has a bad address, adds nothing', () => {
  assert.deepEqual(Object.keys(dashboardEvent(decision(), 'not an intent')).sort(), [
    'agent',
    'at',
    'codes',
    'kind',
    'verdict',
  ]);
  const event = dashboardEvent(decision(), { chainId: -5, to: '0x1234' });
  assert.equal(event.chainId, undefined);
  assert.equal(event.to, undefined);
});

test('decisions are sent together, with the key as a bearer token', async () => {
  const dash = fakeDashboard();
  const reporter = new DashboardReporter({ key: KEY, fetch: dash.fetcher, flushMs: 60_000 });
  reporter.report(decision(), intent);
  reporter.report(decision({ verdict: 'allow', decision: 'allow', reasons: [] }), intent);
  assert.equal(dash.calls.length, 0, 'nothing is sent while a decision is being made');
  await reporter.flush();
  assert.equal(dash.calls.length, 1);
  assert.equal(dash.calls[0]!.url, 'https://app.accuard.sh/api/dashboard/events');
  assert.equal(dash.calls[0]!.authorization, `Bearer ${KEY}`);
  assert.equal(dash.calls[0]!.events.length, 2);
  await reporter.close();
});

test('more than fifty go in several requests', async () => {
  const dash = fakeDashboard();
  const reporter = new DashboardReporter({ key: KEY, fetch: dash.fetcher, flushMs: 60_000 });
  for (let i = 0; i < 120; i++) reporter.report(decision());
  await reporter.close();
  assert.deepEqual(
    dash.calls.map((c) => c.events.length),
    [50, 50, 20],
  );
});

test('a dashboard that is down loses nothing: the next flush sends it', async () => {
  let up = false;
  const dash = fakeDashboard(() => (up ? 200 : new Error('connection refused')));
  const errors: string[] = [];
  const reporter = new DashboardReporter({
    key: KEY,
    fetch: dash.fetcher,
    flushMs: 60_000,
    onError: (why) => errors.push(why),
  });
  reporter.report(decision());
  await reporter.flush();
  assert.equal(dash.calls.length, 0);
  assert.equal(errors.length, 1);
  up = true;
  await reporter.flush();
  assert.equal(dash.calls[0]!.events.length, 1);
  await reporter.close();
});

test('a refused key drops the queue and says why, without the key', async () => {
  const dash = fakeDashboard(() => 401);
  const errors: string[] = [];
  const reporter = new DashboardReporter({
    key: KEY,
    fetch: dash.fetcher,
    flushMs: 60_000,
    onError: (why) => errors.push(why),
  });
  for (let i = 0; i < 80; i++) reporter.report(decision());
  await reporter.flush();
  assert.equal(dash.calls.length, 1, 'it does not keep knocking with a refused key');
  assert.match(errors.join(' '), /401/);
  assert.ok(!errors.join(' ').includes(KEY));
  await reporter.flush();
  assert.equal(dash.calls.length, 1);
});

test('reporting never throws into the agent, and holds at most 500 while the dashboard is down', async () => {
  const dash = fakeDashboard(() => new Error('down'));
  const reporter = new DashboardReporter({ key: KEY, fetch: dash.fetcher, flushMs: 60_000 });
  for (let i = 0; i < 700; i++) reporter.report(decision());
  reporter.report({} as Decision);
  await reporter.flush();
  const up = fakeDashboard();
  const second = new DashboardReporter({ key: KEY, fetch: up.fetcher, flushMs: 60_000 });
  for (let i = 0; i < 700; i++) second.report(decision());
  await second.close();
  assert.equal(
    up.calls.reduce((n, c) => n + c.events.length, 0),
    500,
  );
});

test('a bad key or a plain-http dashboard is refused before anything is sent', () => {
  assert.throws(() => new DashboardReporter({ key: 'acf1.feedkey' }), TypeError);
  assert.throws(() => new DashboardReporter({ key: KEY, url: 'http://app.example' }), TypeError);
  assert.doesNotThrow(() => new DashboardReporter({ key: KEY, url: 'http://127.0.0.1:3000' }));
});

test('after close nothing more is taken', async () => {
  const dash = fakeDashboard();
  const reporter = new DashboardReporter({ key: KEY, fetch: dash.fetcher, flushMs: 60_000 });
  await reporter.close();
  reporter.report(decision());
  await reporter.flush();
  assert.equal(dash.calls.length, 0);
});
