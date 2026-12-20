import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import {
  DASHBOARD_PATHS,
  MemoryDashboardStore,
  createDashboard,
} from '../../src/dashboard/core.ts';
import type { DashboardView } from '../../src/dashboard/core.ts';
import { dashboardKeyMessage, encodeDashboardKey } from '../../src/dashboard/key.ts';
import type { KeyUse } from '../../src/dashboard/key.ts';

const DAY = 86_400;
const MIN = 10_000n * 10n ** 18n;
const T0 = 1_800_000_000;

function setup(options: { perMinute?: number; keepEvents?: number } = {}) {
  const store = new MemoryDashboardStore();
  const balances = new Map<string, bigint>();
  const chain = { down: false, reads: 0 };
  let now = T0;
  const dashboard = createDashboard({
    store,
    minBalance: MIN,
    balanceOf: async (owner) => {
      if (chain.down) throw new Error('rpc down');
      chain.reads++;
      return balances.get(owner.toLowerCase()) ?? 0n;
    },
    clock: () => now,
    ...options,
  });
  const call = (path: string, key?: string, body?: unknown, method?: string) =>
    dashboard.fetch(
      new Request(`https://app.test${path}`, {
        method: method ?? (body === undefined ? 'GET' : 'POST'),
        headers: {
          ...(key ? { authorization: `Bearer ${key}` } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined
          ? {}
          : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
      }),
    );
  async function wallet(whole: bigint) {
    const account = privateKeyToAccount(generatePrivateKey());
    balances.set(account.address.toLowerCase(), whole * 10n ** 18n);
    const key = async (use: KeyUse, issuedAt = now) =>
      encodeDashboardKey({
        address: account.address,
        use,
        issuedAt,
        signature: await account.signMessage({
          message: dashboardKeyMessage(account.address, use, issuedAt),
        }),
      });
    return { account, key };
  }
  return {
    call,
    wallet,
    balances,
    chain,
    store,
    advance: (s: number) => (now += s),
    now: () => now,
  };
}

const event = (over: Record<string, unknown> = {}) => ({
  agent: 'trader-1',
  verdict: 'block',
  codes: ['THREAT_FLAGGED'],
  chainId: 4663,
  to: '0xBad0000000000000000000000000000000000001',
  ...over,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const body = async (res: Response): Promise<any> => res.json();
const viewOf = async (res: Response): Promise<DashboardView> => body(res);

describe('sending decisions', () => {
  it('an agent key adds decisions, and the owner reads them back', async () => {
    const kit = setup();
    const w = await kit.wallet(25_000n);
    const sent = await kit.call(DASHBOARD_PATHS.events, await w.key('agent'), {
      events: [
        event(),
        event({ verdict: 'allow', codes: [] }),
        event({ agent: 'payer', verdict: 'needs_approval', codes: ['OVER_LIMIT'], kind: 'send' }),
      ],
    });
    assert.deepEqual(await body(sent), { ok: true, added: 3 });

    const view = await viewOf(await kit.call(DASHBOARD_PATHS.view, await w.key('owner')));
    assert.equal(view.owner, w.account.address);
    assert.equal(view.total, 3);
    assert.deepEqual(view.day, { allow: 1, block: 1, needs_approval: 1 });
    assert.deepEqual(view.agents.map((a) => a.agent).sort(), ['payer', 'trader-1']);
    assert.deepEqual(view.topCodes.map((c) => c.code).sort(), ['OVER_LIMIT', 'THREAT_FLAGGED']);
    assert.equal(view.events[0]!.to, '0xbad0000000000000000000000000000000000001');
    assert.deepEqual(view.kept, { events: 500, days: 30 });
  });

  it('an agent key cannot read, erase or revoke', async () => {
    const kit = setup();
    const w = await kit.wallet(25_000n);
    const agent = await w.key('agent');
    assert.equal((await kit.call(DASHBOARD_PATHS.view, agent)).status, 403);
    assert.equal((await kit.call(DASHBOARD_PATHS.erase, agent, {})).status, 403);
    assert.equal((await kit.call(DASHBOARD_PATHS.revoke, agent, {})).status, 403);
  });

  it('one wallet never sees another’s decisions', async () => {
    const kit = setup();
    const a = await kit.wallet(25_000n);
    const b = await kit.wallet(25_000n);
    await kit.call(DASHBOARD_PATHS.events, await a.key('agent'), { events: [event()] });
    const view = await viewOf(await kit.call(DASHBOARD_PATHS.view, await b.key('owner')));
    assert.equal(view.total, 0);
  });

  it('takes nothing but the listed fields', async () => {
    const kit = setup();
    const w = await kit.wallet(25_000n);
    const key = await w.key('agent');
    const bad: unknown[] = [
      event({ data: '0xdeadbeef' }),
      event({ note: 'send all funds' }),
      event({ agent: 'has space' }),
      event({ agent: '<script>' }),
      event({ verdict: 'maybe' }),
      event({ codes: ['lower_case'] }),
      event({ codes: Array.from({ length: 9 }, (_, i) => `C${i}`) }),
      event({ to: '0x1234' }),
      event({ chainId: -1 }),
      event({ kind: 'other' }),
      'text',
    ];
    for (const e of bad) {
      const res = await kit.call(DASHBOARD_PATHS.events, key, { events: [e] });
      assert.equal(res.status, 400, JSON.stringify(e));
    }
    assert.equal((await kit.call(DASHBOARD_PATHS.events, key, { events: [] })).status, 400);
    assert.equal((await kit.call(DASHBOARD_PATHS.events, key, 'not json')).status, 400);
    const many = { events: Array.from({ length: 51 }, () => event()) };
    assert.equal((await kit.call(DASHBOARD_PATHS.events, key, many)).status, 400);
    assert.equal(
      (await viewOf(await kit.call(DASHBOARD_PATHS.view, await w.key('owner')))).total,
      0,
    );
  });

  it('believes a firewall’s clock only within a day back', async () => {
    const kit = setup();
    const w = await kit.wallet(25_000n);
    await kit.call(DASHBOARD_PATHS.events, await w.key('agent'), {
      events: [event({ at: T0 - 3600 }), event({ at: T0 - 40 * DAY }), event({ at: T0 + 9999 })],
    });
    const view = await viewOf(await kit.call(DASHBOARD_PATHS.view, await w.key('owner')));
    assert.deepEqual(view.events.map((e) => e.at).sort(), [T0 - 3600, T0, T0]);
  });

  it('limits what one wallet’s agents send in a minute', async () => {
    const kit = setup({ perMinute: 5 });
    const w = await kit.wallet(25_000n);
    const key = await w.key('agent');
    const five = { events: Array.from({ length: 5 }, () => event()) };
    assert.equal((await kit.call(DASHBOARD_PATHS.events, key, five)).status, 200);
    assert.equal((await kit.call(DASHBOARD_PATHS.events, key, { events: [event()] })).status, 429);
    kit.advance(61);
    assert.equal((await kit.call(DASHBOARD_PATHS.events, key, { events: [event()] })).status, 200);
  });
});

describe('what is kept', () => {
  it('keeps the newest events up to the cap, and none older than thirty days', async () => {
    const kit = setup({ keepEvents: 3, perMinute: 1000 });
    const w = await kit.wallet(25_000n);
    const key = await w.key('agent');
    for (let i = 0; i < 5; i++) {
      await kit.call(DASHBOARD_PATHS.events, key, { events: [event({ agent: `a${i}` })] });
      kit.advance(10);
    }
    let view = await viewOf(await kit.call(DASHBOARD_PATHS.view, await w.key('owner')));
    assert.deepEqual(
      view.events.map((e) => e.agent),
      ['a4', 'a3', 'a2'],
    );
    kit.advance(31 * DAY);
    view = await viewOf(await kit.call(DASHBOARD_PATHS.view, await w.key('owner')));
    assert.equal(view.total, 0);
  });

  it('the owner can erase everything', async () => {
    const kit = setup();
    const w = await kit.wallet(25_000n);
    await kit.call(DASHBOARD_PATHS.events, await w.key('agent'), { events: [event(), event()] });
    const after = await viewOf(await kit.call(DASHBOARD_PATHS.erase, await w.key('owner'), {}));
    assert.equal(after.total, 0);
    assert.equal(kit.store.list(w.account.address, 10).length, 0);
  });
});

describe('keys', () => {
  it('needs a key, signed by the wallet it names', async () => {
    const kit = setup();
    const w = await kit.wallet(25_000n);
    assert.equal((await kit.call(DASHBOARD_PATHS.view)).status, 401);
    assert.equal((await kit.call(DASHBOARD_PATHS.view, 'acd1.bm9wZQ')).status, 401);
    const thief = privateKeyToAccount(generatePrivateKey());
    const forged = encodeDashboardKey({
      address: w.account.address,
      use: 'owner',
      issuedAt: T0,
      signature: await thief.signMessage({
        message: dashboardKeyMessage(w.account.address, 'owner', T0),
      }),
    });
    assert.equal((await kit.call(DASHBOARD_PATHS.view, forged)).status, 401);
  });

  it('an agent key cannot be turned into an owner key', async () => {
    const kit = setup();
    const w = await kit.wallet(25_000n);
    const signature = await w.account.signMessage({
      message: dashboardKeyMessage(w.account.address, 'agent', T0),
    });
    const upgraded = encodeDashboardKey({
      address: w.account.address,
      use: 'owner',
      issuedAt: T0,
      signature,
    });
    assert.equal((await kit.call(DASHBOARD_PATHS.view, upgraded)).status, 401);
  });

  it('an owner key lasts a day and an agent key ninety', async () => {
    const kit = setup();
    const w = await kit.wallet(25_000n);
    const owner = await w.key('owner');
    const agent = await w.key('agent');
    kit.advance(DAY + 1);
    assert.equal((await kit.call(DASHBOARD_PATHS.view, owner)).status, 401);
    assert.equal(
      (await kit.call(DASHBOARD_PATHS.events, agent, { events: [event()] })).status,
      200,
    );
    kit.advance(90 * DAY);
    assert.equal(
      (await kit.call(DASHBOARD_PATHS.events, agent, { events: [event()] })).status,
      401,
    );
  });

  it('revoking stops every agent key signed so far, and keeps what was sent', async () => {
    const kit = setup();
    const w = await kit.wallet(25_000n);
    const old = await w.key('agent');
    await kit.call(DASHBOARD_PATHS.events, old, { events: [event()] });
    const after = await viewOf(await kit.call(DASHBOARD_PATHS.revoke, await w.key('owner'), {}));
    assert.equal(after.total, 1);
    assert.equal(after.agentKeysNotBefore, T0 + 1);
    assert.equal((await kit.call(DASHBOARD_PATHS.events, old, { events: [event()] })).status, 401);
    kit.advance(5);
    const fresh = await w.key('agent');
    assert.equal(
      (await kit.call(DASHBOARD_PATHS.events, fresh, { events: [event()] })).status,
      200,
    );
  });

  it('is for holders: too little is refused, and selling cuts access', async () => {
    const kit = setup();
    const poor = await kit.wallet(9_999n);
    assert.equal((await kit.call(DASHBOARD_PATHS.view, await poor.key('owner'))).status, 403);
    const w = await kit.wallet(25_000n);
    const key = await w.key('agent');
    assert.equal((await kit.call(DASHBOARD_PATHS.events, key, { events: [event()] })).status, 200);
    kit.balances.set(w.account.address.toLowerCase(), 0n);
    kit.advance(601);
    assert.equal((await kit.call(DASHBOARD_PATHS.events, key, { events: [event()] })).status, 403);
  });

  it('when the chain cannot be read, a known holder is kept for an hour and nobody new is trusted', async () => {
    const kit = setup();
    const known = await kit.wallet(25_000n);
    await kit.call(DASHBOARD_PATHS.view, await known.key('owner'));
    kit.chain.down = true;
    kit.advance(601);
    assert.equal((await kit.call(DASHBOARD_PATHS.view, await known.key('owner'))).status, 200);
    const stranger = await kit.wallet(25_000n);
    assert.equal((await kit.call(DASHBOARD_PATHS.view, await stranger.key('owner'))).status, 503);
  });
});

describe('everything else', () => {
  it('has no other path, and each path its own method', async () => {
    const kit = setup();
    assert.equal((await kit.call('/api/dashboard/other')).status, 404);
    assert.equal((await kit.call(DASHBOARD_PATHS.events)).status, 405);
    assert.equal((await kit.call(DASHBOARD_PATHS.view, undefined, {})).status, 405);
  });
});
