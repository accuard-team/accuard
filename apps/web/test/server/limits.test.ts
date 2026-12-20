import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LIMITS } from '../../src/lib/limits.ts';
import { Browser, USDC, testApp } from './helpers.ts';

describe('input limits', () => {
  it('accepts text up to 64 KiB and refuses more', async () => {
    const { h } = testApp();
    const b = new Browser(h);
    const ok = await b.call('scanText', { text: 'a'.repeat(LIMITS.textBytes), source: 'test' });
    assert.equal(ok.status, 200);
    const tooBig = await b.call('scanText', {
      text: 'a'.repeat(LIMITS.textBytes + 1),
      source: 'x',
    });
    assert.equal(tooBig.status, 400);
    assert.match(tooBig.body.details.join(' '), /larger than 64 KiB/);
  });

  it('counts the limit in UTF-8 bytes, not characters', async () => {
    const { h } = testApp();
    // 22 000 three-byte characters: under 64 Ki characters, over 64 KiB.
    const res = await new Browser(h).call('scanText', { text: '€'.repeat(22_000), source: 'x' });
    assert.equal(res.status, 400);
  });

  it('applies the same limit to recorded untrusted input', async () => {
    const { h } = testApp();
    const res = await new Browser(h).call('recordUntrusted', {
      text: 'a'.repeat(LIMITS.textBytes + 1),
      source: 'x',
    });
    assert.equal(res.status, 400);
  });

  it('refuses a policy over 64 KiB', async () => {
    const { h } = testApp();
    const policyText = `{"pad":"${'a'.repeat(LIMITS.policyBytes)}"}`;
    const res = await new Browser(h).call('setPolicy', { policyText, apply: false });
    assert.equal(res.status, 400);
  });

  it('refuses calldata over 32 KiB of hex', async () => {
    const { h } = testApp();
    const b = new Browser(h);
    const long = `0x${'ab'.repeat(LIMITS.calldataChars / 2)}`; // 2 characters over
    const res = await b.call('checkIntent', { to: USDC, value: '0', data: long });
    assert.equal(res.status, 400);
    assert.match(res.body.details.join(' '), /calldata is longer than 32768/);
    const fits = `0x${'ab'.repeat(LIMITS.calldataChars / 2 - 1)}`;
    assert.equal((await b.call('checkIntent', { to: USDC, value: '0', data: fits })).status, 200);
  });

  it('refuses a source label over 200 characters, and an empty one', async () => {
    const { h } = testApp();
    const b = new Browser(h);
    assert.equal((await b.call('scanText', { text: 'hi', source: 's'.repeat(201) })).status, 400);
    assert.equal((await b.call('recordUntrusted', { text: 'hi', source: '   ' })).status, 400);
  });

  it('refuses bodies over 256 KiB while reading, whatever Content-Length says', async () => {
    const { h } = testApp();
    const b = new Browser(h);
    const huge = JSON.stringify({ text: 'a'.repeat(LIMITS.bodyBytes), source: 'x' });
    assert.equal((await b.call('scanText', undefined, { rawBody: huge })).status, 413);
    const lying = await b.call('scanText', undefined, {
      rawBody: huge,
      headers: { 'content-length': '10' },
    });
    assert.equal(lying.status, 413);
  });

  it('requires JSON, valid JSON and known fields only', async () => {
    const { h } = testApp();
    const b = new Browser(h);
    const form = await b.call('scanText', undefined, {
      rawBody: 'text=hi',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    assert.equal(form.status, 415);
    assert.equal((await b.call('scanText', undefined, { rawBody: '{"text":' })).status, 400);
    const extra = await b.call('scanText', { text: 'hi', source: 'x', admin: true });
    assert.equal(extra.status, 400);
    assert.equal((await b.call('resolve', { seq: -1, approved: true })).status, 400);
    assert.equal((await b.call('resolve', { seq: 1, approved: 'yes' })).status, 400);
  });

  it('refuses cross-site state changes', async () => {
    const { h } = testApp();
    const b = new Browser(h);
    const site = await b.call(
      'scanText',
      { text: 'hi' },
      { headers: { 'sec-fetch-site': 'cross-site' } },
    );
    assert.equal(site.status, 403);
    const origin = await b.call(
      'scanText',
      { text: 'hi' },
      { headers: { origin: 'https://evil.example' } },
    );
    assert.equal(origin.status, 403);
    const same = await b.call(
      'scanText',
      { text: 'hi' },
      { headers: { origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' } },
    );
    assert.equal(same.status, 200);
  });

  it('caps the number of actions in one workspace', async () => {
    const { app, h } = testApp();
    const b = new Browser(h);
    await b.call('getWorkspace');
    const ws = app.registry.get(b.cookie.slice('ws='.length))!;
    ws.ops = app.config.maxOpsPerWorkspace;
    const res = await b.call('scanText', { text: 'hi' });
    assert.equal(res.status, 409);
    assert.match(res.body.error, /Reset it/);
    assert.equal((await b.call('resetWorkspace', {})).status, 200);
    assert.equal((await b.call('scanText', { text: 'hi' })).status, 200);
  });
});
