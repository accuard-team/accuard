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
