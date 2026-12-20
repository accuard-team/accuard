import type { Address } from 'viem';
import { readDashboardKey } from './key.ts';

/*
 * The holder dashboard's service. An agent's firewall sends what it decided; the wallet's owner
 * reads it back. One wallet, one dashboard.
 *
 * It is written against Request and Response and a small store, so the same code runs inside the
 * app (in memory, for development and self-hosting) and in the Worker in front of the hosted app
 * (in a Durable Object's SQLite, where it outlives the app's restarts).
 *
 * What an agent may send is deliberately little: which agent, the verdict, the codes of the
 * rules that fired, the chain and the address acted on. No calldata, no amounts, no free text.
 */

export type Verdict = 'allow' | 'block' | 'needs_approval';

export interface DashboardEvent {
  /** Unix seconds: when the firewall decided, or when it arrived if that was not believable. */
  at: number;
  agent: string;
  verdict: Verdict;
  /** `send`: the agent wanted it sent. `check`: it only asked. */
  kind: 'send' | 'check';
  codes: string[];
  chainId: number | null;
  to: string | null;
}

export interface StoredEvent extends DashboardEvent {
  id: number;
}

export interface BalanceRead {
  holds: boolean;
  at: number;
}

/** Where the dashboard keeps things. Synchronous, like a Durable Object's SQLite. */
export interface DashboardStore {
  add(owner: Address, events: DashboardEvent[], receivedAt: number): void;
  /** Newest first. */
  list(owner: Address, limit: number): StoredEvent[];
  /** How many of the owner's events arrived at or after `since`. */
  receivedSince(owner: Address, since: number): number;
  /** Keep the owner's newest `keep` events, and none decided before `before`. */
  prune(owner: Address, keep: number, before: number): void;
  erase(owner: Address): number;
  /** Agent keys signed before this are refused. 0 when never set. */
  notBefore(owner: Address): number;
  setNotBefore(owner: Address, at: number): void;
  balance(owner: Address): BalanceRead | null;
  setBalance(owner: Address, read: BalanceRead): void;
}

export interface DashboardOptions {
  store: DashboardStore;
  /** The token's smallest unit a wallet must hold. */
  minBalance: bigint;
  balanceOf: (owner: Address) => Promise<bigint>;
  /** Events kept for one wallet. Default 500. */
  keepEvents?: number;
  /** Events older than this are dropped. Default 30 days. */
  keepSeconds?: number;
  /** Events one wallet's agents may send in a minute. Default 120. */
  perMinute?: number;
  recheckSeconds?: number;
  graceSeconds?: number;
  /** Unix seconds. */
  clock?: () => number;
}

export const DASHBOARD_PATHS = {
  view: '/api/dashboard',
  events: '/api/dashboard/events',
  erase: '/api/dashboard/erase',
  revoke: '/api/dashboard/revoke',
} as const;

export const DASHBOARD_PREFIX = /^\/api\/dashboard(\/|$)/;

export const LIMITS = { batch: 50, bodyBytes: 32 * 1024, codes: 8, shown: 200 } as const;

const AGENT = /^[a-zA-Z0-9_-]{1,64}$/;
const CODE = /^[A-Z][A-Z0-9_]{0,47}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const VERDICTS: readonly Verdict[] = ['allow', 'block', 'needs_approval'];
const DAY = 86_400;

export interface AgentSummary {
  agent: string;
  lastSeen: number;
  day: Record<Verdict, number>;
  week: Record<Verdict, number>;
}

export interface DashboardView {
  owner: string;
  now: number;
  kept: { events: number; days: number };
  /** Events held for this wallet. */
  total: number;
  day: Record<Verdict, number>;
  week: Record<Verdict, number>;
  agents: AgentSummary[];
  /** The rule codes behind blocks and holds in the last week, most frequent first. */
  topCodes: { code: string; count: number }[];
  /** Newest first, at most 200. */
  events: StoredEvent[];
  /** Unix seconds; agent keys signed before it are refused. 0 if none were revoked. */
  agentKeysNotBefore: number;
}

function json(status: number, value: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  });
}

const refuse = (status: number, error: string, headers: Record<string, string> = {}) =>
  json(status, { error }, headers);

const zero = (): Record<Verdict, number> => ({ allow: 0, block: 0, needs_approval: 0 });

/** One event as an agent sent it, or the reason it is refused. */
function readEvent(raw: unknown, now: number): DashboardEvent | string {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return 'not an object';
  const e = raw as Record<string, unknown>;
  for (const name of Object.keys(e)) {
    if (!['at', 'agent', 'verdict', 'kind', 'codes', 'chainId', 'to'].includes(name)) {
      return `"${name.slice(0, 20)}" is not a field the dashboard takes`;
    }
  }
  if (typeof e['agent'] !== 'string' || !AGENT.test(e['agent'])) return 'agent is not a valid id';
  if (!VERDICTS.includes(e['verdict'] as Verdict)) return 'verdict is not one of the three';
  const kind = e['kind'] ?? 'send';
  if (kind !== 'send' && kind !== 'check') return 'kind must be send or check';
  const codes = e['codes'] ?? [];
  if (
    !Array.isArray(codes) ||
    codes.length > LIMITS.codes ||
    !codes.every((c) => typeof c === 'string' && CODE.test(c))
  ) {
    return 'codes must be at most 8 rule codes';
  }
  const chainId = e['chainId'] ?? null;
  if (chainId !== null && (!Number.isSafeInteger(chainId) || (chainId as number) <= 0)) {
    return 'chainId must be a positive whole number';
  }
  const to = e['to'] ?? null;
  if (to !== null && (typeof to !== 'string' || !ADDRESS.test(to))) return 'to is not an address';
  // A firewall's own clock is believed within a day back and ten minutes ahead.
  const at =
    typeof e['at'] === 'number' &&
    Number.isInteger(e['at']) &&
    e['at'] >= now - DAY &&
    e['at'] <= now + 600
      ? e['at']
      : now;
  return {
    at,
    agent: e['agent'],
    verdict: e['verdict'] as Verdict,
    kind,
    codes: [...new Set(codes as string[])],
    chainId: chainId as number | null,
    to: to === null ? null : (to as string).toLowerCase(),
  };
}

async function readBody(request: Request, maxBytes: number): Promise<unknown | undefined> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) return undefined;
  const text = await request.text();
  if (text.length > maxBytes) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function createDashboard(options: DashboardOptions) {
  const { store } = options;
  const clock = options.clock ?? (() => Math.floor(Date.now() / 1000));
  const keepEvents = options.keepEvents ?? 500;
  const keepSeconds = options.keepSeconds ?? 30 * DAY;
  const perMinute = options.perMinute ?? 120;
  const recheck = options.recheckSeconds ?? 600;
  const grace = options.graceSeconds ?? 3600;

  async function holds(owner: Address, now: number): Promise<boolean | 'unknown'> {
    const last = store.balance(owner);
    if (last && now - last.at <= recheck) return last.holds;
    try {
      const read = { holds: (await options.balanceOf(owner)) >= options.minBalance, at: now };
      store.setBalance(owner, read);
      return read.holds;
    } catch {
      if (last && now - last.at <= grace) return last.holds;
      return 'unknown';
    }
  }

  /** Who is asking, or the refusal. `owner` keys do everything; `agent` keys only add. */
  async function who(
    request: Request,
    needsOwner: boolean,
    now: number,
  ): Promise<{ owner: Address } | Response> {
    const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
    const challenge = { 'www-authenticate': 'Bearer realm="accuard-dashboard"' };
    if (!token) return refuse(401, 'A dashboard key is needed.', challenge);
    const key = await readDashboardKey(token, now);
    if (!key.ok) return refuse(401, key.why, challenge);
    if (needsOwner && key.use !== 'owner') {
      return refuse(403, 'An agent key can only add decisions. Open the dashboard to read them.');
    }
    if (key.use === 'agent' && key.issuedAt < store.notBefore(key.address)) {
      return refuse(401, 'This agent key was revoked. Make a new one.', challenge);
    }
    const holding = await holds(key.address, now);
    if (holding === 'unknown') {
      return refuse(503, 'The chain could not be read just now. Try again.', {
        'retry-after': '60',
      });
    }
    if (!holding) return refuse(403, 'The dashboard is for wallets that hold the minimum.');
    return { owner: key.address };
  }

  function view(owner: Address, now: number): DashboardView {
    store.prune(owner, keepEvents, now - keepSeconds);
    const all = store.list(owner, keepEvents);
    const day = zero();
    const week = zero();
    const agents = new Map<string, AgentSummary>();
    const codes = new Map<string, number>();
    for (const e of all) {
      let a = agents.get(e.agent);
      if (!a) {
        a = { agent: e.agent, lastSeen: e.at, day: zero(), week: zero() };
        agents.set(e.agent, a);
      }
      a.lastSeen = Math.max(a.lastSeen, e.at);
      if (e.at >= now - 7 * DAY) {
        week[e.verdict]++;
        a.week[e.verdict]++;
        if (e.verdict !== 'allow') for (const c of e.codes) codes.set(c, (codes.get(c) ?? 0) + 1);
      }
      if (e.at >= now - DAY) {
        day[e.verdict]++;
        a.day[e.verdict]++;
      }
    }
    return {
      owner,
      now,
      kept: { events: keepEvents, days: Math.round(keepSeconds / DAY) },
      total: all.length,
      day,
      week,
      agents: [...agents.values()].sort((x, y) => y.lastSeen - x.lastSeen),
      topCodes: [...codes.entries()]
        .map(([code, count]) => ({ code, count }))
        .sort((x, y) => y.count - x.count || x.code.localeCompare(y.code))
        .slice(0, 8),
      events: all.slice(0, LIMITS.shown),
      agentKeysNotBefore: store.notBefore(owner),
    };
  }

  async function add(request: Request): Promise<Response> {
    const now = clock();
    const asker = await who(request, false, now);
    if (asker instanceof Response) return asker;
    const body = await readBody(request, LIMITS.bodyBytes);
    const list = (body as { events?: unknown } | undefined)?.events;
    if (!Array.isArray(list) || list.length === 0 || list.length > LIMITS.batch) {
      return refuse(400, `Send { "events": [...] } with 1 to ${LIMITS.batch} events.`);
    }
    const events: DashboardEvent[] = [];
    for (const [i, raw] of list.entries()) {
      const event = readEvent(raw, now);
      if (typeof event === 'string') return refuse(400, `Event ${i + 1}: ${event}.`);
      events.push(event);
    }
    if (store.receivedSince(asker.owner, now - 60) + events.length > perMinute) {
      return refuse(429, 'Too many decisions in a minute for one wallet.', {
        'retry-after': '60',
      });
    }
    store.add(asker.owner, events, now);
    store.prune(asker.owner, keepEvents, now - keepSeconds);
    return json(200, { ok: true, added: events.length });
  }

  async function fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    const now = clock();
    const post = request.method === 'POST';
    switch (pathname) {
      case DASHBOARD_PATHS.events:
        if (!post) return refuse(405, 'Use POST.', { allow: 'POST' });
        return add(request);
      case DASHBOARD_PATHS.view: {
        if (request.method !== 'GET') return refuse(405, 'Use GET.', { allow: 'GET' });
        const asker = await who(request, true, now);
        return asker instanceof Response ? asker : json(200, view(asker.owner, now));
      }
      case DASHBOARD_PATHS.erase: {
        if (!post) return refuse(405, 'Use POST.', { allow: 'POST' });
        const asker = await who(request, true, now);
        if (asker instanceof Response) return asker;
        store.erase(asker.owner);
        return json(200, view(asker.owner, now));
      }
      case DASHBOARD_PATHS.revoke: {
        if (!post) return refuse(405, 'Use POST.', { allow: 'POST' });
        const asker = await who(request, true, now);
        if (asker instanceof Response) return asker;
        // Every agent key signed up to this second stops working. Decisions already sent stay.
        store.setNotBefore(asker.owner, now + 1);
        return json(200, view(asker.owner, now));
      }
      default:
        return refuse(404, 'Not found.');
    }
  }

  return { fetch };
}

/** A store in memory: for tests, development and an app run without the hosted Worker. */
export class MemoryDashboardStore implements DashboardStore {
  readonly #owners = new Map<string, { events: (StoredEvent & { received: number })[] }>();
  readonly #notBefore = new Map<string, number>();
  readonly #balances = new Map<string, BalanceRead>();
  readonly #maxOwners: number;
  #next = 1;

  /** Past `maxOwners` wallets, the one that has been quiet longest makes room. */
  constructor(maxOwners = 2000) {
    this.#maxOwners = maxOwners;
  }

  add(owner: Address, events: DashboardEvent[], receivedAt: number): void {
    const key = owner.toLowerCase();
    let slot = this.#owners.get(key);
    this.#owners.delete(key);
    slot ??= { events: [] };
    this.#owners.set(key, slot);
    for (const e of events) slot.events.push({ ...e, id: this.#next++, received: receivedAt });
    while (this.#owners.size > this.#maxOwners) {
      this.#owners.delete(this.#owners.keys().next().value!);
    }
  }
  list(owner: Address, limit: number): StoredEvent[] {
    const events = this.#owners.get(owner.toLowerCase())?.events ?? [];
    return [...events]
      .sort((a, b) => b.at - a.at || b.id - a.id)
      .slice(0, limit)
      .map((e) => ({
        id: e.id,
        at: e.at,
        agent: e.agent,
        verdict: e.verdict,
        kind: e.kind,
        codes: e.codes,
        chainId: e.chainId,
        to: e.to,
      }));
  }
  receivedSince(owner: Address, since: number): number {
    const events = this.#owners.get(owner.toLowerCase())?.events ?? [];
    return events.filter((e) => e.received >= since).length;
  }
  prune(owner: Address, keep: number, before: number): void {
    const slot = this.#owners.get(owner.toLowerCase());
    if (!slot) return;
    slot.events = slot.events
      .filter((e) => e.at >= before)
      .sort((a, b) => b.at - a.at || b.id - a.id)
      .slice(0, keep);
  }
  erase(owner: Address): number {
    const key = owner.toLowerCase();
    const n = this.#owners.get(key)?.events.length ?? 0;
    this.#owners.delete(key);
    return n;
  }
  notBefore(owner: Address): number {
    return this.#notBefore.get(owner.toLowerCase()) ?? 0;
  }
  setNotBefore(owner: Address, at: number): void {
    this.#notBefore.set(owner.toLowerCase(), at);
  }
  balance(owner: Address): BalanceRead | null {
    return this.#balances.get(owner.toLowerCase()) ?? null;
  }
  setBalance(owner: Address, read: BalanceRead): void {
    this.#balances.set(owner.toLowerCase(), read);
  }
}
