import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits, verifyMessage } from 'viem';
import type { Address } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { tokenConfig } from '../../src/server/holder.ts';
import type { ChainReader } from '../../src/server/holder.ts';
import { Browser, OWNER, USDC, testApp, testClock, transferData } from './helpers.ts';

const acrd = (whole: number) => parseUnits(String(whole), 18);

/** A chain with the balances the test gives it. Signatures are checked for real. */
function fakeChain(balances: Map<string, bigint>) {
  const chain: ChainReader & { down: boolean; reads: number } = {
    down: false,
    reads: 0,
    async balanceOf(owner: Address) {
      if (chain.down) throw new Error('rpc down');
      chain.reads++;
      return balances.get(owner.toLowerCase()) ?? 0n;
    },
    signed: (owner, message, signature) => verifyMessage({ address: owner, message, signature }),
  };
  return chain;
}

function setup(whole: number, env: Record<string, string> = {}) {
  const wallet = privateKeyToAccount(generatePrivateKey());
  const balances = new Map([[wallet.address.toLowerCase(), acrd(whole)]]);
  const chain = fakeChain(balances);
  const clock = testClock();
  const { h, app } = testApp(env, clock, chain);
  return { wallet, balances, chain, clock, h, app, browser: new Browser(h) };
}

type Kit = ReturnType<typeof setup>;

async function connect({ browser, wallet }: Pick<Kit, 'browser' | 'wallet'>) {
  const challenge = await browser.call('holderChallenge', { address: wallet.address });
  assert.equal(challenge.status, 200);
  const signature = await wallet.signMessage({ message: challenge.body.message });
  return browser.call('holderVerify', { address: wallet.address, signature });
}

describe('holder access', () => {
  it('starts with no holder and says what the token and the minimum are', async () => {
    const { browser } = setup(0);
    const res = await browser.call('holderStatus');
    assert.equal(res.status, 200);
    assert.equal(res.body.holder, null);
    assert.equal(res.body.token.symbol, 'ACRD');
    assert.equal(res.body.token.chainId, 4663);
    assert.equal(
      res.body.token.address.toLowerCase(),
      '0x11a467d7e1a7d101ad25e42ca92239dc1878d01a',
    );
    assert.equal(res.body.token.min, '10,000 ACRD');
  });

  it('the message names the site, the wallet and the chain, and promises no transaction', async () => {
    const { browser, wallet } = setup(0);
    const res = await browser.call('holderChallenge', { address: wallet.address });
    assert.match(
      res.body.message,
      /^localhost:3000 asks you to show that this wallet holds ACRD\./,
    );
    assert.ok(res.body.message.includes(`Wallet: ${wallet.address}`));
    assert.match(res.body.message, /Chain: Robinhood Chain \(4663\)/);
    assert.match(res.body.message, /Nonce: [0-9a-f]{32}/);
    assert.match(res.body.message, /sends no transaction and approves nothing/);
  });

  it('a wallet that signs and holds enough becomes a holder', async () => {
    const kit = setup(12_500);
    const res = await connect(kit);
    assert.equal(res.status, 200);
    assert.equal(res.body.holder.address, kit.wallet.address);
    assert.equal(res.body.holder.balance, '12,500 ACRD');
    const status = await kit.browser.call('holderStatus');
    assert.equal(status.body.holder.address, kit.wallet.address);
  });

  it('refuses a wallet below the minimum and says what it holds', async () => {
    const kit = setup(9_999);
    const res = await connect(kit);
    assert.equal(res.status, 403);
    assert.deepEqual(res.body.details, ['TOO_LITTLE']);
    assert.match(res.body.error, /holds 9,999 ACRD\. Holder access starts at 10,000 ACRD\./);
    assert.equal((await kit.browser.call('holderStatus')).body.holder, null);
  });

  it('honours a different minimum from the environment', async () => {
    const kit = setup(500, { ACCUARD_WEB_HOLDER_MIN: '500' });
    assert.equal((await connect(kit)).status, 200);
  });

  it('refuses a signature made by another wallet', async () => {
    const kit = setup(50_000);
    const thief = privateKeyToAccount(generatePrivateKey());
    const challenge = await kit.browser.call('holderChallenge', { address: kit.wallet.address });
    const signature = await thief.signMessage({ message: challenge.body.message });
    const res = await kit.browser.call('holderVerify', { address: kit.wallet.address, signature });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.details, ['BAD_SIGNATURE']);
  });

  it('a signed message works once, and only in the workspace that asked for it', async () => {
    const kit = setup(50_000);
    const challenge = await kit.browser.call('holderChallenge', { address: kit.wallet.address });
    const signature = await kit.wallet.signMessage({ message: challenge.body.message });
    // Another browser cannot use it.
    const other = new Browser(kit.h);
    const stolen = await other.call('holderVerify', { address: kit.wallet.address, signature });
    assert.equal(stolen.status, 400);
    assert.deepEqual(stolen.body.details, ['NO_CHALLENGE']);
    // The browser that asked can, once.
    const first = await kit.browser.call('holderVerify', {
      address: kit.wallet.address,
      signature,
    });
    assert.equal(first.status, 200);
    const again = await kit.browser.call('holderVerify', {
      address: kit.wallet.address,
      signature,
    });
    assert.equal(again.status, 400);
    assert.deepEqual(again.body.details, ['NO_CHALLENGE']);
  });

  it('a message older than five minutes is refused', async () => {
    const kit = setup(50_000);
    const challenge = await kit.browser.call('holderChallenge', { address: kit.wallet.address });
    const signature = await kit.wallet.signMessage({ message: challenge.body.message });
    kit.clock.now += 5 * 60_000 + 1;
    const res = await kit.browser.call('holderVerify', { address: kit.wallet.address, signature });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.details, ['EXPIRED']);
  });

  it('says so when the chain cannot be read', async () => {
    const kit = setup(50_000);
    kit.chain.down = true;
    const res = await connect(kit);
    assert.equal(res.status, 503);
    assert.deepEqual(res.body.details, ['CHAIN']);
  });

  it('refuses malformed addresses and signatures', async () => {
    const { browser, wallet } = setup(50_000);
    assert.equal((await browser.call('holderChallenge', { address: '0x123' })).status, 400);
    await browser.call('holderChallenge', { address: wallet.address });
    const res = await browser.call('holderVerify', { address: wallet.address, signature: 'nope' });
    assert.equal(res.status, 400);
  });

  it('a wallet that sells below the minimum stops being a holder', async () => {
    const kit = setup(50_000);
    await connect(kit);
    kit.balances.set(kit.wallet.address.toLowerCase(), acrd(5));
    kit.clock.now += 11 * 60_000;
    // The first request after ten minutes starts the re-read; it does not wait for it.
    await kit.browser.call('holderStatus');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal((await kit.browser.call('holderStatus')).body.holder, null);
  });

  it('keeps a holder through a short chain outage, and drops it after an hour', async () => {
    const kit = setup(50_000);
    await connect(kit);
    kit.chain.down = true;
    kit.clock.now += 20 * 60_000;
    await kit.browser.call('holderStatus');
    await new Promise((r) => setTimeout(r, 10));
    assert.notEqual((await kit.browser.call('holderStatus')).body.holder, null);
    kit.clock.now += 41 * 60_000;
    assert.equal((await kit.browser.call('holderStatus')).body.holder, null);
  });

  it('leaving forgets the wallet', async () => {
    const kit = setup(50_000);
    await connect(kit);
    const res = await kit.browser.call('holderLeave', {});
    assert.equal(res.body.holder, null);
    assert.equal((await kit.browser.call('holderStatus')).body.holder, null);
  });

  it('resetting the workspace keeps the holder', async () => {
    const kit = setup(50_000);
    await connect(kit);
    await kit.browser.call('resetWorkspace', {});
    assert.equal((await kit.browser.call('holderStatus')).body.holder.address, kit.wallet.address);
  });
});

describe('what a holder gets', () => {
  const pay = { to: USDC, value: '0', data: transferData(OWNER, 1_000_000n), reason: 'payout' };

  it('four times the room for requests', async () => {
    const free = setup(0);
    let ok = 0;
    for (let i = 0; i < 80; i++)
      if ((await free.browser.call('checkIntent', pay)).status !== 429) ok++;
    assert.equal(ok, 60); // the free bucket holds 60

    const kit = setup(50_000);
    await connect(kit);
    let held = 0;
    for (let i = 0; i < 200; i++)
      if ((await kit.browser.call('checkIntent', pay)).status !== 429) held++;
    assert.equal(held, 200);
  });

  it('a higher cap on actions, shown in the workspace', async () => {
    const free = setup(0);
    assert.equal((await free.browser.call('getWorkspace')).body.maxOps, 2000);
    const kit = setup(50_000);
    await connect(kit);
    assert.equal((await kit.browser.call('getWorkspace')).body.maxOps, 20_000);
  });

  it('the audit log export, with its hash chain checked', async () => {
    const free = setup(0);
    await free.browser.call('checkIntent', pay);
    const refused = await free.browser.call('exportLog');
    assert.equal(refused.status, 403);
    assert.deepEqual(refused.body.details, ['HOLDERS_ONLY']);

    const kit = setup(50_000);
    await connect(kit);
    await kit.browser.call('checkIntent', pay);
    await kit.browser.call('checkIntent', pay);
    const res = await kit.browser.call('exportLog');
    assert.equal(res.status, 200);
    assert.equal(res.body.chain.ok, true);
    assert.equal(res.body.agentId, 'demo-agent');
    assert.ok(res.body.entries.length >= 2);
    const seqs = res.body.entries.map((e: { seq: number }) => e.seq);
    assert.deepEqual(
      seqs,
      [...seqs].sort((a, b) => a - b),
    );
  });

  it('policy templates written for the workspace’s own policy', async () => {
    const free = setup(0);
    const listed = await free.browser.call('templates');
    assert.equal(listed.body.holder, false);
    assert.equal(listed.body.templates.length, 4);
    assert.ok(
      listed.body.templates.every((t: { policyText?: string }) => t.policyText === undefined),
    );

    const kit = setup(50_000);
    await connect(kit);
    const res = await kit.browser.call('templates');
    assert.equal(res.body.holder, true);
    assert.equal(res.body.templates.length, 4);
    for (const template of res.body.templates) {
      // Every template is a policy the engine accepts, for the same agent.
      const valid = await kit.browser.call('setPolicy', { policyText: template.policyText });
      assert.equal(valid.status, 200, template.id);
      assert.equal(JSON.parse(template.policyText).agentId, 'demo-agent');
    }
    const byId = Object.fromEntries(
      res.body.templates.map((t: { id: string; policyText: string }) => [
        t.id,
        JSON.parse(t.policyText),
      ]),
    );
    assert.equal(byId['watch-only'].mode, 'shadow');
    assert.equal(byId['slow-and-careful'].rateLimit.maxPerMinute, 5);
    assert.equal(byId['known-only'].newAddressDelay.delaySeconds, 86_400);
    assert.equal(byId['half-caps'].tokens[1].maxPerTx, '50000000');
  });
});

describe('where the chain is read', () => {
  const PUBLIC = 'https://rpc.mainnet.chain.robinhood.com';
  const config = (env: Record<string, string>) => tokenConfig(env as NodeJS.ProcessEnv);

  it('is the public RPC alone when nothing is set', () => {
    assert.deepEqual(config({}).rpcUrls, [PUBLIC]);
  });

  it('tries the given RPCs in order, and the public one last', () => {
    const env = { ACCUARD_WEB_TOKEN_RPC: ' https://one.example/v2/key , https://two.example ' };
    assert.deepEqual(config(env).rpcUrls, [
      'https://one.example/v2/key',
      'https://two.example',
      PUBLIC,
    ]);
  });

  it('does not list the public RPC twice', () => {
    assert.deepEqual(config({ ACCUARD_WEB_TOKEN_RPC: PUBLIC }).rpcUrls, [PUBLIC]);
  });

  it('refuses a plain http RPC in production, and anything that is not a URL', () => {
    assert.throws(
      () => config({ NODE_ENV: 'production', ACCUARD_WEB_TOKEN_RPC: 'http://one.example' }),
      /must be an https URL/,
    );
    assert.throws(() => config({ ACCUARD_WEB_TOKEN_RPC: 'not a url' }), /must be a URL/);
  });
});
