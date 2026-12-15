import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RateLimiter } from '../../src/server/rateLimit.ts';
import { Browser, testApp, testClock } from './helpers.ts';

describe('RateLimiter', () => {
  it('allows a burst, then refills over time', () => {
    const clock = testClock(0);
    const limiter = new RateLimiter({ capacity: 3, refillPerSecond: 1, clock });
    assert.equal(limiter.take('k').ok, true);
    assert.equal(limiter.take('k').ok, true);
    assert.equal(limiter.take('k').ok, true);
    const refused = limiter.take('k');
    assert.deepEqual(refused, { ok: false, retryAfterSeconds: 1 });
    assert.equal(limiter.take('other').ok, true, 'keys are independent');
    clock.now += 1000;
    assert.equal(limiter.take('k').ok, true);
    assert.equal(limiter.take('k').ok, false);
    clock.now += 60_000;
    assert.equal(limiter.take('k', 3).ok, true, 'refills only up to capacity');
    assert.equal(limiter.take('k').ok, false);
  });

  it('charges by cost and says when to retry', () => {
    const clock = testClock(0);
    const limiter = new RateLimiter({ capacity: 10, refillPerSecond: 0.5, clock });
    assert.equal(limiter.take('k', 8).ok, true);
    assert.deepEqual(limiter.take('k', 5), { ok: false, retryAfterSeconds: 6 });
  });

  it('remembers a bounded number of keys', () => {
    const limiter = new RateLimiter({ capacity: 1, refillPerSecond: 1, maxKeys: 2 });
    limiter.take('a');
    limiter.take('b');
    limiter.take('c');
    assert.equal(limiter.size, 2);
  });
});

describe('rate limits on the API', () => {
  it('limits each workspace and answers 429 with Retry-After', async () => {
    const clock = testClock();
    const { h } = testApp({}, clock);
    const a = new Browser(h);
    const b = new Browser(h);
    let refused = null;
    for (let i = 0; i < 100 && !refused; i++) {
      const res = await a.call('scanText', { text: 'hello' });
      if (res.status === 429) refused = res;
    }
    assert.ok(refused, 'expected a 429');
    assert.ok(Number(refused.headers.get('retry-after')) >= 1);
    assert.match(refused.body.error, /this workspace/);
    // Another workspace is not affected.
    assert.equal((await b.call('scanText', { text: 'hello' })).status, 200);
    // Time heals.
    clock.now += 10_000;
    assert.equal((await a.call('scanText', { text: 'hello' })).status, 200);
  });

  it('limits each client address behind a trusted proxy', async () => {
    const { h } = testApp({ DRAWLET_WEB_TRUST_PROXY: '1' });
    const statuses: number[] = [];
    // A fresh workspace per request, so only the address-wide buckets can refuse.
    for (let i = 0; i < 40; i++) {
      const res = await new Browser(h, { 'x-forwarded-for': '198.51.100.7' }).call('bench');
      statuses.push(res.status);
    }
    assert.ok(statuses.includes(429));
    const other = await new Browser(h, { 'x-forwarded-for': '203.0.113.9' }).call('bench');
    assert.equal(other.status, 200);
  });

  it('limits how fast one client can create workspaces', async () => {
    const { h } = testApp({ DRAWLET_WEB_TRUST_PROXY: '1' });
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) {
      const res = await new Browser(h, { 'x-forwarded-for': '198.51.100.8' }).call('getWorkspace');
      statuses.push(res.status);
    }
    assert.equal(statuses.filter((s) => s === 200).length, 20);
    assert.equal(statuses.at(-1), 429);
  });

  it('ignores X-Forwarded-For unless the proxy is trusted', async () => {
    const { h } = testApp();
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) {
      // Spoofing a new address each time does not get around the limit.
      const res = await new Browser(h, { 'x-forwarded-for': `198.51.100.${i}` }).call(
        'getWorkspace',
      );
      statuses.push(res.status);
    }
    assert.equal(statuses.at(-1), 429);
  });
});
