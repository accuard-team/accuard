import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits, verifyMessage } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { dashboardKeyMessage, encodeDashboardKey } from '../../src/dashboard/key.ts';
import type { KeyUse } from '../../src/dashboard/key.ts';
import type { ChainReader } from '../../src/server/holder.ts';
import { testApp } from './helpers.ts';

/* The dashboard as the app serves it: its own key instead of the cookie, behind the address limits. */

function setup() {
  const wallet = privateKeyToAccount(generatePrivateKey());
  const chain: ChainReader = {
    balanceOf: async (owner) =>
      owner.toLowerCase() === wallet.address.toLowerCase() ? parseUnits('25000', 18) : 0n,
    signed: (owner, message, signature) => verifyMessage({ address: owner, message, signature }),
  };
  const { h } = testApp({ ACCUARD_WEB_TRUST_PROXY: '1' }, Date.now, chain);
  const key = async (use: KeyUse) => {
    const issuedAt = Math.floor(Date.now() / 1000);
    return encodeDashboardKey({
      address: wallet.address,
      use,
      issuedAt,
      signature: await wallet.signMessage({
        message: dashboardKeyMessage(wallet.address, use, issuedAt),
      }),
    });
  };
  const call = (path: string, bearer?: string, body?: unknown, ip = '203.0.113.7') =>
    h.dashboard(
      new Request(`http://localhost:3000${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          host: 'localhost:3000',
          'x-forwarded-for': ip,
          ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  return { wallet, key, call };
}

describe('the dashboard in the app', () => {
  it('takes an agent’s decisions with no cookie and no Origin, and shows them to the owner', async () => {
    const kit = setup();
    const sent = await kit.call('/api/dashboard/events', await kit.key('agent'), {
      events: [{ agent: 'trader-1', verdict: 'block', codes: ['THREAT_FLAGGED'] }],
    });
    assert.equal(sent.status, 200);
    assert.equal(sent.headers.get('set-cookie'), null);
    const view = await kit.call('/api/dashboard', await kit.key('owner'));
    assert.equal(view.status, 200);
    const body = (await view.json()) as { total: number; owner: string };
    assert.equal(body.total, 1);
    assert.equal(body.owner, kit.wallet.address);
  });

  it('refuses without a key', async () => {
    const kit = setup();
    assert.equal((await kit.call('/api/dashboard')).status, 401);
  });

  it('stops one address that keeps asking, before any signature is checked', async () => {
    const kit = setup();
    let limited = 0;
    for (let i = 0; i < 140; i++) {
      if ((await kit.call('/api/dashboard', 'acd1.bm9wZQ')).status === 429) limited++;
    }
    assert.ok(limited > 0, 'the address limit applies');
    // Another address is not held back by it.
    assert.equal(
      (await kit.call('/api/dashboard', undefined, undefined, '203.0.113.99')).status,
      401,
    );
  });
});

describe('the internal balance endpoint', () => {
  const TOKEN = 't'.repeat(40);
  const OWNER = '0xA1195BfaF6fc3122c213ec1cD7d2564E909f3543';
  const chain = (down = false): ChainReader => ({
    balanceOf: async (owner) => {
      if (down) throw new Error('rpc down');
      return owner === OWNER ? 12_345n : 0n;
    },
    signed: async () => false,
  });
  const ask = (h: ReturnType<typeof testApp>['h'], owner: string, token?: string) =>
    h.internalBalance(
      new Request(`http://localhost:3000/api/internal/balance?owner=${owner}`, {
        headers: token ? { 'x-accuard-internal-token': token } : {},
      }),
    );

  it('answers only to the secret, and does not exist without one', async () => {
    const { h } = testApp({ ACCUARD_WEB_INTERNAL_TOKEN: TOKEN }, Date.now, chain());
    assert.equal((await ask(h, OWNER)).status, 404);
    assert.equal((await ask(h, OWNER, 'x'.repeat(40))).status, 404);
    const ok = await ask(h, OWNER.toLowerCase(), TOKEN);
    assert.deepEqual(await ok.json(), { owner: OWNER, balance: '12345' });
    const off = testApp({}, Date.now, chain());
    assert.equal((await ask(off.h, OWNER, TOKEN)).status, 404);
  });

  it('refuses what is not an address, and says so when the chain cannot be read', async () => {
    const { h } = testApp({ ACCUARD_WEB_INTERNAL_TOKEN: TOKEN }, Date.now, chain());
    assert.equal((await ask(h, '0x1234', TOKEN)).status, 400);
    const down = testApp({ ACCUARD_WEB_INTERNAL_TOKEN: TOKEN }, Date.now, chain(true));
    assert.equal((await ask(down.h, OWNER, TOKEN)).status, 502);
  });
});
