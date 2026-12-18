import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits, verifyMessage } from 'viem';
import type { Address } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import type { ChainReader } from '../../src/server/holder.ts';
import { ATTACKER, Browser, OWNER, USDC, testApp, testClock, transferData } from './helpers.ts';

const acrd = (whole: number) => parseUnits(String(whole), 18);

function setup(whole: number) {
  const wallet = privateKeyToAccount(generatePrivateKey());
  const balances = new Map([[wallet.address.toLowerCase(), acrd(whole)]]);
  const chain: ChainReader = {
    balanceOf: async (owner: Address) => balances.get(owner.toLowerCase()) ?? 0n,
    signed: (owner, message, signature) => verifyMessage({ address: owner, message, signature }),
  };
  const clock = testClock();
  const { h } = testApp({}, clock, chain);
  return { wallet, balances, clock, browser: new Browser(h) };
}

async function connect({ browser, wallet }: Pick<ReturnType<typeof setup>, 'browser' | 'wallet'>) {
  const challenge = await browser.call('holderChallenge', { address: wallet.address });
  const signature = await wallet.signMessage({ message: challenge.body.message });
  const res = await browser.call('holderVerify', { address: wallet.address, signature });
  assert.equal(res.status, 200);
}

/** A payment of 10 USDC to the owner, which the default policy allows. */
const payOwner = (browser: Browser) =>
  browser.call('checkIntent', {
    to: USDC,
    value: '0',
    data: transferData(OWNER, 10_000_000n),
    reason: 'weekly payout',
  });

const codes = (body: { reasons: { code: string }[] }) => body.reasons.map((r) => r.code);

describe('beta packs', () => {
  it('lists the pack for everyone, switched off and empty', async () => {
    const { browser } = setup(0);
    const res = await browser.call('packs');
    assert.equal(res.status, 200);
    assert.equal(res.body.holder, false);
    assert.equal(res.body.packs.length, 1);
    assert.equal(res.body.packs[0].id, 'threat-list');
    assert.equal(res.body.packs[0].on, false);
    assert.deepEqual(res.body.packs[0].addresses, []);
  });

  it('refuses to turn a pack on for a workspace that is not a holder’s', async () => {
    const { browser } = setup(0);
    const res = await browser.call('setPack', { id: 'threat-list', on: true, addresses: [OWNER] });
    assert.equal(res.status, 403);
    assert.deepEqual(res.body.details, ['HOLDERS_ONLY']);
    assert.equal((await payOwner(browser)).body.decision, 'allow');
  });

  it('blocks a payment to a listed address once a holder turns the pack on', async () => {
    const kit = setup(25_000);
    await connect(kit);
    assert.equal((await payOwner(kit.browser)).body.decision, 'allow');

    const set = await kit.browser.call('setPack', {
      id: 'threat-list',
      on: true,
      addresses: [OWNER.toUpperCase().replace('0X', '0x'), OWNER, ATTACKER],
    });
    assert.equal(set.status, 200);
    assert.equal(set.body.packs[0].on, true);
    // Stored once each, in lower case.
    assert.deepEqual(set.body.packs[0].addresses, [OWNER, ATTACKER]);

    const blocked = await payOwner(kit.browser);
    assert.equal(blocked.body.decision, 'block');
    assert.ok(codes(blocked.body).includes('THREAT_FLAGGED'));
  });

  it('keeps the list but stops checking when the pack is switched off', async () => {
    const kit = setup(25_000);
    await connect(kit);
    await kit.browser.call('setPack', { id: 'threat-list', on: false, addresses: [OWNER] });
    assert.equal((await payOwner(kit.browser)).body.decision, 'allow');
    assert.deepEqual((await kit.browser.call('packs')).body.packs[0].addresses, [OWNER]);
  });

  it('survives a new policy and is cleared by a reset', async () => {
    const kit = setup(25_000);
    await connect(kit);
    await kit.browser.call('setPack', { id: 'threat-list', on: true, addresses: [OWNER] });
    const ws = await kit.browser.call('getWorkspace');
    const applied = await kit.browser.call('setPolicy', {
      policyText: ws.body.policyText,
      apply: true,
    });
    assert.equal(applied.status, 200);
    assert.equal((await payOwner(kit.browser)).body.decision, 'block');

    await kit.browser.call('resetWorkspace', {});
    assert.equal((await kit.browser.call('packs')).body.packs[0].on, false);
    assert.equal((await payOwner(kit.browser)).body.decision, 'allow');
  });

  it('stops applying when the wallet leaves', async () => {
    const kit = setup(25_000);
    await connect(kit);
    await kit.browser.call('setPack', { id: 'threat-list', on: true, addresses: [OWNER] });
    assert.equal((await payOwner(kit.browser)).body.decision, 'block');
    await kit.browser.call('holderLeave', {});
    assert.equal((await payOwner(kit.browser)).body.decision, 'allow');
    const packs = await kit.browser.call('packs');
    assert.equal(packs.body.packs[0].on, false);
    assert.deepEqual(packs.body.packs[0].addresses, []);
  });

  it('refuses a list that is too long or holds something that is not an address', async () => {
    const kit = setup(25_000);
    await connect(kit);
    const many = Array.from({ length: 201 }, (_, i) => `0x${i.toString(16).padStart(40, '0')}`);
    const tooLong = await kit.browser.call('setPack', {
      id: 'threat-list',
      on: true,
      addresses: many,
    });
    assert.equal(tooLong.status, 400);
    const wrong = await kit.browser.call('setPack', {
      id: 'threat-list',
      on: true,
      addresses: ['0x1234'],
    });
    assert.equal(wrong.status, 400);
  });
});
