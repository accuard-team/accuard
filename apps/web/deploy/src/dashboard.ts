import { DurableObject } from 'cloudflare:workers';
import { createDashboard } from '../../src/dashboard/core.ts';
import { SqlStore } from './dashboard-store.ts';

/*
 * The holder dashboard of the hosted app. It runs here, in its own Durable Object, and not in
 * the app's container: what agents send must outlive the container's restarts. The container is
 * asked for one thing only, a wallet's balance, at most once in ten minutes for each wallet.
 *
 * The service itself is the app's own code (apps/web/src/dashboard); this file only gives it
 * SQLite to keep things in, the chain to read balances from, and a limit per address.
 */

type Address = `0x${string}`;

// Keep these beside apps/web/src/server/holder.ts: the same token, chain and minimum.
const TOKEN = '0x11a467d7e1a7d101ad25e42ca92239dc1878d01a';
const PUBLIC_RPC = 'https://rpc.mainnet.chain.robinhood.com';
const MIN_BALANCE = 10_000n * 10n ** 18n;

/** The https URLs in a comma-separated setting. */
export function rpcList(setting: string | undefined): string[] {
  return (setting ?? '')
    .split(',')
    .map((url) => url.trim())
    .filter((url) => /^https:\/\//.test(url) && URL.canParse(url));
}

/** ERC-20 balanceOf, as one JSON-RPC call. */
async function readBalance(rpc: string, owner: Address): Promise<bigint> {
  const response = await fetch(rpc, {
    method: 'POST',
    // A Worker sends no User-Agent of its own, and some RPC hosts refuse a request without one.
    headers: { 'content-type': 'application/json', 'user-agent': 'accuard-app/1' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_call',
      params: [
        { to: TOKEN, data: `0x70a08231${owner.slice(2).toLowerCase().padStart(64, '0')}` },
        'latest',
      ],
    }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`rpc answered ${response.status}`);
  const answer = (await response.json()) as { result?: unknown };
  if (typeof answer.result !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(answer.result)) {
    throw new Error('rpc gave no balance');
  }
  return BigInt(answer.result);
}

/**
 * The public RPC limits how often one address may ask, and a Worker shares its address with
 * others, so a read is often refused (429) through no fault of ours. Ask again a few times.
 */
async function balanceOf(rpcs: string[], owner: Address): Promise<bigint> {
  let last: unknown;
  for (const wait of [0, 400, 1200, 2500]) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait + Math.random() * 300));
    // The deployment's own RPC first, when it has one; the public one after it.
    for (const rpc of rpcs) {
      try {
        return await readBalance(rpc, owner);
      } catch (error) {
        last = error;
      }
    }
  }
  throw last;
}

/** Requests one address may make: a burst of 120, then two a second. */
class AddressLimit {
  readonly #buckets = new Map<string, { tokens: number; at: number }>();

  take(address: string, now: number): boolean {
    const bucket = this.#buckets.get(address) ?? { tokens: 120, at: now };
    this.#buckets.delete(address);
    bucket.tokens = Math.min(120, bucket.tokens + ((now - bucket.at) / 1000) * 2);
    bucket.at = now;
    const ok = bucket.tokens >= 1;
    if (ok) bucket.tokens -= 1;
    this.#buckets.set(address, bucket);
    // Bounded: the address that has been quiet longest makes room.
    if (this.#buckets.size > 5000) this.#buckets.delete(this.#buckets.keys().next().value!);
    return ok;
  }
}

export class AccuardDashboard extends DurableObject {
  readonly #dashboard: ReturnType<typeof createDashboard>;
  readonly #limit = new AddressLimit();

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    const rpcs = [...new Set([...rpcList((env as { TOKEN_RPC?: string }).TOKEN_RPC), PUBLIC_RPC])];
    this.#dashboard = createDashboard({
      store: new SqlStore(ctx.storage.sql),
      minBalance: MIN_BALANCE,
      balanceOf: async (owner) => {
        try {
          // The app reads the chain from the container, which the RPC does not turn away.
          const exports = ctx.exports as unknown as {
            AccuardApp: { getByName(name: string): { balanceOf(owner: string): Promise<string> } };
          };
          return BigInt(await exports.AccuardApp.getByName('main').balanceOf(owner));
        } catch (error) {
          console.error(
            'balance through the app failed:',
            error instanceof Error ? error.message : error,
          );
        }
        try {
          return await balanceOf(rpcs, owner);
        } catch (error) {
          console.error('balance read failed:', error instanceof Error ? error.message : error);
          throw error;
        }
      },
    });
  }

  override async fetch(request: Request): Promise<Response> {
    // Set by the Worker in front from the connection, never taken from the visitor.
    const address = request.headers.get('x-forwarded-for') ?? 'unknown';
    if (!this.#limit.take(address, Date.now())) {
      return Response.json(
        { error: 'Too many requests (your address). Try again in a minute.' },
        { status: 429, headers: { 'retry-after': '60', 'cache-control': 'no-store' } },
      );
    }
    return this.#dashboard.fetch(request);
  }
}
