import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Browser, makePending, testApp, testClock } from './helpers.ts';

describe('workspaces', () => {
  it('gives each browser its own workspace and an httpOnly, SameSite=Lax cookie', async () => {
    const { h } = testApp();
    const a = new Browser(h);
    const res = await a.call('getWorkspace');
    assert.equal(res.status, 200);
    const cookie = res.headers.get('set-cookie') ?? '';
    assert.match(cookie, /^ws=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax$/);
    // The same browser keeps its workspace: no new cookie.
    const again = await a.call('getWorkspace');
    assert.equal(again.headers.get('set-cookie'), null);
  });

  it('uses a Secure __Host- cookie in production', async () => {
    const { h } = testApp({ NODE_ENV: 'production' });
    const res = await new Browser(h).call('getWorkspace');
    assert.match(
      res.headers.get('set-cookie') ?? '',
      /^__Host-ws=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax; Secure$/,
    );
  });

  it('keeps approvals and the audit log of two workspaces apart', async () => {
    const { h } = testApp();
    const a = new Browser(h);
    const b = new Browser(h);
    const seq = await makePending(a);
    await b.call('getWorkspace');
    assert.notEqual(a.cookie, b.cookie);

    const aList = await a.call('listApprovals');
    const bList = await b.call('listApprovals');
    assert.equal(aList.body.pending.length, 1);
    assert.equal(aList.body.log.length, 2);
    assert.equal(bList.body.pending.length, 0);
    assert.equal(bList.body.log.length, 0);

    // B cannot answer A's approval: its own log has no such decision.
    const steal = await b.call('resolve', { seq, approved: true });
    assert.equal(steal.status, 404);
    assert.deepEqual(steal.body.details, ['NOT_FOUND']);
    assert.equal((await a.call('listApprovals')).body.pending.length, 1);

    // Each hash chain covers only its own workspace.
    assert.deepEqual((await a.call('verifyLog', {})).body, { ok: true, entries: 2 });
    assert.deepEqual((await b.call('verifyLog', {})).body, { ok: true, entries: 0 });
  });

  it('keeps policies apart', async () => {
    const { h } = testApp();
    const a = new Browser(h);
    const b = new Browser(h);
    const policy = JSON.parse((await a.call('getWorkspace')).body.policyText);
    policy.agentId = 'agent-a';
    const applied = await a.call('setPolicy', { policyText: JSON.stringify(policy), apply: true });
    assert.equal(applied.status, 200);
    assert.equal((await a.call('getWorkspace')).body.policy.agentId, 'agent-a');
    assert.equal((await b.call('getWorkspace')).body.policy.agentId, 'demo-agent');
  });

  it('ignores a forged or unknown session cookie and issues a fresh one', async () => {
    const { h } = testApp();
    const a = new Browser(h);
    await makePending(a);
    const forger = new Browser(h);
    forger.cookie = 'ws=../../etc/passwd';
    const res = await forger.call('listApprovals');
    assert.equal(res.body.pending.length, 0);
    assert.match(forger.cookie, /^ws=[A-Za-z0-9_-]{43}$/);
    const guesser = new Browser(h);
    guesser.cookie = `ws=${'A'.repeat(43)}`;
    assert.equal((await guesser.call('listApprovals')).body.pending.length, 0);
    assert.notEqual(guesser.cookie, `ws=${'A'.repeat(43)}`);
  });

  it('forgets a workspace after the idle time', async () => {
    const clock = testClock();
    const { h } = testApp({ DRAWLET_WEB_SESSION_IDLE_MINUTES: '30' }, clock);
    const a = new Browser(h);
    await makePending(a);
    const before = a.cookie;
    clock.now += 29 * 60_000;
    assert.equal((await a.call('listApprovals')).body.log.length, 2);
    clock.now += 31 * 60_000;
    const after = await a.call('listApprovals');
    assert.equal(after.body.log.length, 0);
    assert.notEqual(a.cookie, before);
  });

  it('drops the least recently used workspace at the cap', async () => {
    const { app, h } = testApp({ DRAWLET_WEB_MAX_SESSIONS: '3' });
    const browsers = [new Browser(h), new Browser(h), new Browser(h)];
    for (const b of browsers) await makePending(b);
    await browsers[0]!.call('listApprovals'); // 0 is now the most recently used; 1 is the oldest
    const newcomer = new Browser(h);
    await newcomer.call('getWorkspace');
    assert.equal(app.registry.size, 3);
    assert.equal((await browsers[0]!.call('listApprovals')).body.pending.length, 1);
    assert.equal((await browsers[2]!.call('listApprovals')).body.pending.length, 1);
    const evicted = await browsers[1]!.call('listApprovals');
    assert.equal(evicted.body.pending.length, 0);
  });

  it('resets a workspace', async () => {
    const { h } = testApp();
    const a = new Browser(h);
    await makePending(a);
    const policy = JSON.parse((await a.call('getWorkspace')).body.policyText);
    policy.agentId = 'changed';
    await a.call('setPolicy', { policyText: JSON.stringify(policy), apply: true });
    const reset = await a.call('resetWorkspace', {});
    assert.equal(reset.status, 200);
    assert.equal(reset.body.policy.agentId, 'demo-agent');
    const list = await a.call('listApprovals');
    assert.equal(list.body.log.length, 0);
    assert.deepEqual((await a.call('verifyLog', {})).body, { ok: true, entries: 0 });
  });

  it('starts with the example policy, simulation off when the server cannot simulate', async () => {
    const { h } = testApp();
    const ws = (await new Browser(h).call('getWorkspace')).body;
    const policy = JSON.parse(ws.policyText);
    assert.equal(policy.agentId, 'demo-agent');
    assert.equal(policy.simulation.enabled, false);
    assert.equal(ws.simulation.available, false);
    assert.match(ws.simulation.reason, /DRAWLET_WEB_SIMULATION/);
  });
});
