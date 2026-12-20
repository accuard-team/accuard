import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { createPublicClient } from 'viem';
import { MarketReader, rpcList, rpcListFromSetting, rpcTransport } from '../src/index.ts';

/** A JSON-RPC server that answers every call with `status`, and counts the calls. */
async function rpcServer(status: number, result = '0x1237') {
  const state = { calls: 0 };
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      state.calls++;
      if (status !== 200) {
        response.writeHead(status).end('refused');
        return;
      }
      const { id } = JSON.parse(body) as { id: number };
      response
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ jsonrpc: '2.0', id, result }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, state, close: () => new Promise((resolve) => server.close(resolve)) };
}

describe('rpc lists', () => {
  it('keeps the order, trims, and drops repeats and blanks', () => {
    assert.deepEqual(rpcList('https://a.example'), ['https://a.example']);
    assert.deepEqual(
      rpcList([' https://a.example ', 'https://b.example', 'https://a.example', '']),
      ['https://a.example', 'https://b.example'],
    );
    assert.deepEqual(rpcListFromSetting('https://a.example/v2/key, https://b.example'), [
      'https://a.example/v2/key',
      'https://b.example',
    ]);
  });

  it('refuses an empty list', () => {
    assert.throws(() => rpcList([]), /at least one RPC URL/);
    assert.throws(() => rpcListFromSetting(' , '), /at least one RPC URL/);
  });
});

describe('rpc failover', () => {
  it('asks the next RPC when the first refuses with 429', async () => {
    const limited = await rpcServer(429);
    const good = await rpcServer(200);
    try {
      const client = createPublicClient({
        transport: rpcTransport([limited.url, good.url], { retryCount: 0, timeout: 2000 }),
      });
      assert.equal(await client.getChainId(), 4663);
      assert.equal(limited.state.calls, 1);
      assert.equal(good.state.calls, 1);
    } finally {
      await limited.close();
      await good.close();
    }
  });

  it('asks the next RPC when the first is not there at all', async () => {
    const good = await rpcServer(200);
    try {
      const client = createPublicClient({
        transport: rpcTransport(['http://127.0.0.1:1', good.url], { retryCount: 0, timeout: 2000 }),
      });
      assert.equal(await client.getChainId(), 4663);
    } finally {
      await good.close();
    }
  });

  it('leaves the second RPC alone while the first answers', async () => {
    const first = await rpcServer(200);
    const second = await rpcServer(200);
    try {
      const client = createPublicClient({
        transport: rpcTransport([first.url, second.url], { retryCount: 0 }),
      });
      await client.getChainId();
      await client.getChainId();
      assert.equal(first.state.calls, 2);
      assert.equal(second.state.calls, 0);
    } finally {
      await first.close();
      await second.close();
    }
  });

  it('fails when every RPC refuses', async () => {
    const a = await rpcServer(429);
    const b = await rpcServer(503);
    try {
      const client = createPublicClient({
        transport: rpcTransport([a.url, b.url], { retryCount: 0, timeout: 2000 }),
      });
      await assert.rejects(client.getChainId());
      assert.equal(a.state.calls, 1);
      assert.equal(b.state.calls, 1);
    } finally {
      await a.close();
      await b.close();
    }
  });

  it('a market reader takes a list', () => {
    assert.ok(new MarketReader({ rpcUrl: ['https://a.example', 'https://b.example'] }));
  });
});
