import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits, verifyMessage } from 'viem';
import type { Address } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import type { ChainReader } from '../../src/server/holder.ts';
import { AGENT, ATTACKER, Browser, testApp, testClock } from './helpers.ts';

const acrd = (whole: number) => parseUnits(String(whole), 18);
const TOKEN = 'k'.repeat(40);

function world(env: Record<string, string> = {}) {
  const balances = new Map<string, bigint>();
  const chain: ChainReader = {
    balanceOf: async (owner: Address) => balances.get(owner.toLowerCase()) ?? 0n,
    signed: (owner, message, signature) => verifyMessage({ address: owner, message, signature }),
  };
  const clock = testClock();
  const { h, app } = testApp(env, clock, chain);
  /** A visitor with its own browser and a wallet holding `whole` tokens. */
  const visitor = (whole: number) => {
    const wallet = privateKeyToAccount(generatePrivateKey());
    balances.set(wallet.address.toLowerCase(), acrd(whole));
    return { wallet, browser: new Browser(h) };
  };
  return { balances, clock, h, app, visitor };
}

type Visitor = ReturnType<ReturnType<typeof world>['visitor']>;

async function connect({ browser, wallet }: Visitor) {
  const challenge = await browser.call('holderChallenge', { address: wallet.address });
  const signature = await wallet.signMessage({ message: challenge.body.message });
  return browser.call('holderVerify', { address: wallet.address, signature });
}

async function list({ browser, wallet }: Visitor, agent: string, name: string) {
  const challenge = await browser.call('registryChallenge', { agent, name });
  if (challenge.status !== 200) return challenge;
  const signature = await wallet.signMessage({ message: challenge.body.message });
  return browser.call('registryAdd', { signature });
}

const agentNo = (n: number) => `0x${n.toString(16).padStart(40, '0')}`;

describe('agent registry', () => {
  it('starts empty and says what listing takes', async () => {
    const { visitor } = world();
    const res = await visitor(0).browser.call('registryList');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.listings, []);
    assert.equal(res.body.total, 0);
    assert.equal(res.body.owner, null);
    assert.equal(res.body.token.min, '10,000 ACRD');
    assert.equal(res.body.maxPerOwner, 5);
  });

  it('lets a holder list an agent, and everyone sees it', async () => {
    const { visitor } = world();
    const owner = visitor(25_000);
    await connect(owner);
    const added = await list(owner, AGENT, 'Payout bot');
    assert.equal(added.status, 200);
    assert.equal(added.body.total, 1);

    const seen = await visitor(0).browser.call('registryList');
    assert.equal(seen.body.listings.length, 1);
    const entry = seen.body.listings[0];
    assert.equal(entry.agent.toLowerCase(), AGENT);
    assert.equal(entry.name, 'Payout bot');
    assert.equal(entry.owner, owner.wallet.address);
    assert.equal(entry.status, 'listed');
    assert.equal(entry.proof, undefined);
  });

  it('the signed message names the agent, its name and the owner, and a lookup returns it', async () => {
    const { visitor } = world();
    const owner = visitor(25_000);
    await connect(owner);
    const challenge = await owner.browser.call('registryChallenge', {
      agent: AGENT,
      name: 'Bot 1',
    });
    const message: string = challenge.body.message;
    assert.match(message, /^localhost:3000 asks you to list an agent/);
    assert.ok(message.toLowerCase().includes(`agent: ${AGENT}`));
    assert.ok(message.includes('Name: Bot 1'));
    assert.ok(message.includes(`Owner wallet: ${owner.wallet.address}`));
    assert.ok(message.includes('It sends no transaction and approves nothing.'));
    const signature = await owner.wallet.signMessage({ message });
    await owner.browser.call('registryAdd', { signature });

    const found = await visitor(0).browser.call('registryList', undefined, {
      query: `?agent=${AGENT}`,
    });
    assert.equal(found.body.listings.length, 1);
    const { proof } = found.body.listings[0];
    // Anyone can check the listing without trusting this server.
    assert.equal(
      await verifyMessage({
        address: owner.wallet.address,
        message: proof.message,
        signature: proof.signature,
      }),
      true,
    );
    const missing = await visitor(0).browser.call('registryList', undefined, {
      query: `?agent=${ATTACKER}`,
    });
    assert.deepEqual(missing.body.listings, []);
  });

  it('refuses a visitor who is not a holder', async () => {
    const { visitor } = world();
    const poor = visitor(9_999);
    assert.equal((await connect(poor)).status, 403);
    const res = await poor.browser.call('registryChallenge', { agent: AGENT, name: 'Bot' });
    assert.equal(res.status, 403);
    assert.deepEqual(res.body.details, ['HOLDERS_ONLY']);
  });

  it('refuses a signature from another wallet, and a message used twice', async () => {
    const { visitor } = world();
    const owner = visitor(25_000);
    await connect(owner);
    const stranger = privateKeyToAccount(generatePrivateKey());
    const challenge = await owner.browser.call('registryChallenge', { agent: AGENT, name: 'Bot' });
    const forged = await stranger.signMessage({ message: challenge.body.message });
    const bad = await owner.browser.call('registryAdd', { signature: forged });
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.body.details, ['BAD_SIGNATURE']);
    // The message was used up by the failed try.
    const real = await owner.wallet.signMessage({ message: challenge.body.message });
    const again = await owner.browser.call('registryAdd', { signature: real });
    assert.deepEqual(again.body.details, ['NO_CHALLENGE']);
  });

  it('refuses a message that has expired', async () => {
    const { visitor, clock } = world();
    const owner = visitor(25_000);
    await connect(owner);
    const challenge = await owner.browser.call('registryChallenge', { agent: AGENT, name: 'Bot' });
    const signature = await owner.wallet.signMessage({ message: challenge.body.message });
    clock.now += 5 * 60_000 + 1;
    const res = await owner.browser.call('registryAdd', { signature });
    assert.deepEqual(res.body.details, ['EXPIRED']);
  });

  it('keeps an agent with the wallet that listed it first', async () => {
    const { visitor } = world();
    const first = visitor(25_000);
    const second = visitor(25_000);
    await connect(first);
    await connect(second);
    assert.equal((await list(first, AGENT, 'Mine')).status, 200);
    const taken = await list(second, AGENT, 'Also mine');
    assert.equal(taken.status, 409);
    assert.deepEqual(taken.body.details, ['TAKEN']);
    // The owner itself may sign again to rename.
    const renamed = await list(first, AGENT, 'Renamed');
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.total, 1);
    assert.equal(renamed.body.listings[0].name, 'Renamed');
  });

  it('lets one wallet list five agents and no more', async () => {
    const { visitor } = world();
    const owner = visitor(25_000);
    await connect(owner);
    for (let n = 1; n <= 5; n++)
      assert.equal((await list(owner, agentNo(n), `Bot ${n}`)).status, 200);
    const sixth = await list(owner, agentNo(6), 'Bot 6');
    assert.equal(sixth.status, 409);
    assert.deepEqual(sixth.body.details, ['TOO_MANY']);
  });

  it('only the wallet that listed an agent can remove it', async () => {
    const { visitor } = world();
    const owner = visitor(25_000);
    const other = visitor(25_000);
    await connect(owner);
    await connect(other);
    await list(owner, AGENT, 'Bot');
    const no = await other.browser.call('registryRemove', { agent: AGENT });
    assert.equal(no.status, 403);
    assert.deepEqual(no.body.details, ['NOT_YOURS']);
    const yes = await owner.browser.call('registryRemove', { agent: AGENT });
    assert.equal(yes.status, 200);
    assert.equal(yes.body.total, 0);
    const gone = await owner.browser.call('registryRemove', { agent: AGENT });
    assert.equal(gone.status, 404);
  });

  it('shows a listing as lapsed once its owner holds too little', async () => {
    const { visitor, balances, clock } = world();
    const owner = visitor(25_000);
    await connect(owner);
    await list(owner, AGENT, 'Bot');
    balances.set(owner.wallet.address.toLowerCase(), acrd(100));
    clock.now += 10 * 60_000 + 1;
    const reader = visitor(0).browser;
    // The first look starts the read; it shows on the next one.
    assert.equal((await reader.call('registryList')).body.listings[0].status, 'listed');
    await new Promise((r) => setTimeout(r, 5));
    assert.equal((await reader.call('registryList')).body.listings[0].status, 'lapsed');
  });

  it('refuses names with markup, control or direction characters', async () => {
    const { visitor } = world();
    const owner = visitor(25_000);
    await connect(owner);
    for (const name of ['<b>bot</b>', 'bot\u202Egnp.exe', ' ', 'a'.repeat(61), 'line\nbreak']) {
      const res = await owner.browser.call('registryChallenge', { agent: AGENT, name });
      assert.equal(res.status, 400, JSON.stringify(name));
    }
  });
});

describe('kept state', () => {
  const state = (
    h: ReturnType<typeof world>['h'],
    method: 'GET' | 'POST',
    token?: string,
    body?: unknown,
  ) =>
    h.internalState(
      new Request('http://localhost:3000/api/internal/state', {
        method,
        headers: {
          ...(token ? { 'x-accuard-internal-token': token } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );

  it('does not exist without a token in the environment', async () => {
    const { h } = world();
    assert.equal((await state(h, 'GET', TOKEN)).status, 404);
  });

  it('answers only to the right token', async () => {
    const { h } = world({ ACCUARD_WEB_INTERNAL_TOKEN: TOKEN });
    assert.equal((await state(h, 'GET')).status, 404);
    assert.equal((await state(h, 'GET', 'x'.repeat(40))).status, 404);
    assert.equal((await state(h, 'POST', 'wrong', { version: 1, registry: [] })).status, 404);
  });

  it('holds the registry back until the kept list is loaded, then carries it over a restart', async () => {
    const before = world({ ACCUARD_WEB_INTERNAL_TOKEN: TOKEN });
    const reader = before.visitor(0).browser;
    assert.equal((await reader.call('registryList')).status, 503);
    assert.equal((await state(before.h, 'GET', TOKEN)).status, 409);

    const loaded = await state(before.h, 'POST', TOKEN, { version: 1, registry: [] });
    assert.deepEqual(await loaded.json(), { loaded: true, listings: 0 });
    const owner = before.visitor(25_000);
    await connect(owner);
    assert.equal((await list(owner, AGENT, 'Bot')).status, 200);
    const kept = await (await state(before.h, 'GET', TOKEN)).json();
    assert.equal(kept.registry.length, 1);

    // A new process: empty until it is given the kept list.
    const after = world({ ACCUARD_WEB_INTERNAL_TOKEN: TOKEN });
    const again = await state(after.h, 'POST', TOKEN, kept);
    assert.deepEqual(await again.json(), { loaded: true, listings: 1 });
    const seen = await after.visitor(0).browser.call('registryList');
    assert.equal(seen.body.listings[0].name, 'Bot');
    assert.equal(seen.body.listings[0].owner, owner.wallet.address);
    // A second load cannot replace what the server now holds.
    const twice = await state(after.h, 'POST', TOKEN, { version: 1, registry: [] });
    assert.deepEqual(await twice.json(), { loaded: false, listings: 1 });
  });

  it('refuses kept state that is not in the expected shape', async () => {
    const { h } = world({ ACCUARD_WEB_INTERNAL_TOKEN: TOKEN });
    const res = await state(h, 'POST', TOKEN, { version: 1, registry: [{ agent: 'nope' }] });
    assert.equal(res.status, 400);
  });
});
