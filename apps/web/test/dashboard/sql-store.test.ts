import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { SqlStore } from '../../deploy/src/dashboard-store.ts';
import type { Sql } from '../../deploy/src/dashboard-store.ts';
import {
  DASHBOARD_PATHS,
  MemoryDashboardStore,
  createDashboard,
} from '../../src/dashboard/core.ts';
import type { DashboardEvent, DashboardStore, DashboardView } from '../../src/dashboard/core.ts';
import { dashboardKeyMessage, encodeDashboardKey } from '../../src/dashboard/key.ts';

/*
 * The hosted dashboard keeps its data in a Durable Object's SQLite. Here the same store runs on
 * node's SQLite, and must behave exactly like the one in memory.
 */

function sqlite(): Sql {
  const db = new DatabaseSync(':memory:');
  return {
    exec(query, ...bindings) {
      const statement = db.prepare(query);
      if (/^\s*SELECT/i.test(query)) {
        const rows = statement.all(...bindings) as Record<string, unknown>[];
        return { toArray: () => rows, one: () => rows[0]!, rowsWritten: 0 };
      }
      const done = statement.run(...bindings);
      return { toArray: () => [], one: () => ({}), rowsWritten: Number(done.changes) };
    },
  };
}

const OWNER = '0xA1195BfaF6fc3122c213ec1cD7d2564E909f3543';
const OTHER = '0x09e34d4611Ab022b8AECf8067b534360b3475b5E';
const event = (at: number, over: Partial<DashboardEvent> = {}): DashboardEvent => ({
  at,
  agent: 'trader-1',
  verdict: 'block',
  kind: 'send',
  codes: ['THREAT_FLAGGED', 'OVER_LIMIT'],
  chainId: 4663,
  to: '0xbad0000000000000000000000000000000000001',
  ...over,
});

/** Run the same steps on a store and report everything it can be asked. */
function exercise(store: DashboardStore) {
  const seen: unknown[] = [];
  store.add(
    OWNER,
    [event(100), event(300, { codes: [], chainId: null, to: null }), event(200)],
    1000,
  );
  store.add(OTHER, [event(150, { agent: 'other' })], 1000);
  store.add(OWNER.toLowerCase() as typeof OWNER, [event(300, { agent: 'later' })], 1030);
  seen.push(store.list(OWNER, 10).map((e) => ({ ...e, id: 0 })));
  seen.push(store.list(OWNER, 2).map((e) => e.agent));
  seen.push(store.receivedSince(OWNER, 1001), store.receivedSince(OWNER, 0));
  store.prune(OWNER, 3, 150);
  seen.push(store.list(OWNER, 10).map((e) => [e.at, e.agent]));
  store.prune(OWNER, 2, 0);
  seen.push(store.list(OWNER, 10).map((e) => [e.at, e.agent]));
  seen.push(store.list(OTHER, 10).length);
  seen.push(store.notBefore(OWNER), store.balance(OWNER));
  store.setNotBefore(OWNER, 555);
  store.setBalance(OWNER, { holds: true, at: 900 });
  seen.push(store.notBefore(OWNER), store.balance(OWNER));
  store.setBalance(OWNER, { holds: false, at: 950 });
  store.setNotBefore(OWNER, 777);
  seen.push(store.notBefore(OWNER), store.balance(OWNER), store.balance(OTHER));
  seen.push(store.erase(OWNER), store.list(OWNER, 10).length, store.list(OTHER, 10).length);
  seen.push(store.notBefore(OWNER));
  return seen;
}

describe('the SQLite store', () => {
  it('answers exactly as the store in memory does', () => {
    assert.deepEqual(exercise(new SqlStore(sqlite())), exercise(new MemoryDashboardStore()));
  });

  it('keeps its data when it is opened again on the same database', () => {
    const sql = sqlite();
    new SqlStore(sql).add(OWNER, [event(100)], 1000);
    assert.equal(new SqlStore(sql).list(OWNER, 10).length, 1);
  });

  it('carries the whole service: send, read, revoke, erase', async () => {
    const wallet = privateKeyToAccount(generatePrivateKey());
    const now = 1_800_000_000;
    const dashboard = createDashboard({
      store: new SqlStore(sqlite()),
      minBalance: 1n,
      balanceOf: async () => 5n,
      clock: () => now,
    });
    const key = async (use: 'agent' | 'owner') =>
      encodeDashboardKey({
        address: wallet.address,
        use,
        issuedAt: now,
        signature: await wallet.signMessage({
          message: dashboardKeyMessage(wallet.address, use, now),
        }),
      });
    const call = async (path: string, bearer: string, body?: unknown) =>
      dashboard.fetch(
        new Request(`https://app.test${path}`, {
          method: body === undefined ? 'GET' : 'POST',
          headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    const agent = await key('agent');
    const owner = await key('owner');
    const sent = await call(DASHBOARD_PATHS.events, agent, {
      events: [
        { agent: 'a', verdict: 'block', codes: ['THREAT_FLAGGED'] },
        { agent: 'b', verdict: 'allow' },
      ],
    });
    assert.equal(sent.status, 200);
    const view = (await (await call(DASHBOARD_PATHS.view, owner)).json()) as DashboardView;
    assert.equal(view.total, 2);
    assert.deepEqual(view.day, { allow: 1, block: 1, needs_approval: 0 });
    assert.deepEqual(view.topCodes, [{ code: 'THREAT_FLAGGED', count: 1 }]);
    assert.equal((await call(DASHBOARD_PATHS.revoke, owner, {})).status, 200);
    assert.equal(
      (await call(DASHBOARD_PATHS.events, agent, { events: [{ agent: 'a', verdict: 'allow' }] }))
        .status,
      401,
    );
    const erased = (await (await call(DASHBOARD_PATHS.erase, owner, {})).json()) as DashboardView;
    assert.equal(erased.total, 0);
  });
});
