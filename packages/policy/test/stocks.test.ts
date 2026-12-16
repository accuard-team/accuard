import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  PolicyEngine,
  RegistryError,
  SqliteStore,
  StockRegistry,
  hashIntent,
  intentSchema,
  marketSession,
  parsePolicy,
  registrySigningBytes,
  tickerKey,
} from '../src/index.ts';
import type { Address, IntentInput, MarketOk, SimulationOk, TokenReading } from '../src/index.ts';
import { AGENT, CHAIN, ROUTER, USDC, USDC_UNIT, abi, basePolicy, codes } from './helpers.ts';
import { encodeFunctionData } from 'viem';

const TSLA: Address = '0x7e5a000000000000000000000000000000000001';
const AAPL: Address = '0x7e5a000000000000000000000000000000000002';
const FAKE: Address = '0xfa4e000000000000000000000000000000000003';
const LAUNCH: Address = '0x1a00000000000000000000000000000000000004';
const TSLA_FEED: Address = '0xfeed000000000000000000000000000000000001';
const TSLA_FEED_247: Address = '0xfeed000000000000000000000000000000000002';
const USDC_FEED: Address = '0xfeed000000000000000000000000000000000003';
const ONE = 10n ** 18n;

/** Tue 15 Dec 2026, 10:00 ET (regular session). */
const REGULAR = Date.UTC(2026, 11, 15, 15, 0);
/** Same day, 18:00 ET (extended). */
const EXTENDED = Date.UTC(2026, 11, 15, 23, 0);
/** Sat 19 Dec 2026, noon ET. */
const WEEKEND = Date.UTC(2026, 11, 19, 17, 0);

const keys = generateKeyPairSync('ed25519');
const PUBLIC = Buffer.from(keys.publicKey.export({ format: 'jwk' }).x!, 'base64url').toString(
  'hex',
);

function payload(overrides: Record<string, unknown> = {}) {
  return {
    format: 'stock-registry/1',
    chainId: CHAIN,
    issuedAt: '2026-12-15T00:00:00Z',
    sources: ['test'],
    restrictedJurisdictions: ['KP'],
    tokens: [
      {
        symbol: 'TSLA',
        name: 'Tesla • Robinhood Token',
        isin: 'US88160R1014',
        address: TSLA,
        feed: TSLA_FEED,
        feed247: TSLA_FEED_247,
        tradable: { regular: true, extended: true, overnight: true },
      },
      {
        symbol: 'AAPL',
        name: 'Apple • Robinhood Token',
        isin: 'US0378331005',
        address: AAPL,
        feed: null,
        feed247: null,
        tradable: { regular: true, extended: false, overnight: false },
      },
    ],
    ...overrides,
  };
}

function signed(p: unknown = payload(), key = keys.privateKey) {
  const publicKey = Buffer.from(
    (key === keys.privateKey ? keys.publicKey : generateKeyPairSync('ed25519').publicKey).export({
      format: 'jwk',
    }).x!,
    'base64url',
  ).toString('hex');
  return {
    payload: p,
    signatures: [
      {
        alg: 'ed25519',
        publicKey: key === keys.privateKey ? PUBLIC : publicKey,
        signature: sign(null, registrySigningBytes(p), key).toString('hex'),
      },
    ],
  };
}

const STOCKS = {
  enabled: true,
  registryKeys: [PUBLIC],
  onMarketDataFailure: 'block',
  onOraclePause: 'block',
  maxFeedAgeSeconds: 3600,
  multiplier: { holdBeforeChangeSeconds: 3600, holdAfterChangeSeconds: 3600 },
  maxDeviationBps: 200,
  offHours: { maxDeviationBps: 100, maxPerTxPercent: 25, closedAction: 'needs_approval' },
  jurisdiction: 'US',
  restrictedJurisdictions: [],
  launchpad: { enabled: true, minAgeSeconds: 3600, maxPerTxPercent: 10 },
  quoteFeeds: [{ token: USDC, feed: USDC_FEED }],
};

function engineAt(
  clockMs: number,
  stocks: Record<string, unknown> = {},
  registry: unknown = signed(),
) {
  const base = basePolicy();
  const policy = parsePolicy({
    ...base,
    tokens: [
      ...(base['tokens'] as object[]),
      {
        address: TSLA,
        symbol: 'TSLA',
        decimals: 18,
        maxPerTx: (10n * ONE).toString(),
        dailyCap: (20n * ONE).toString(),
      },
      {
        address: AAPL,
        symbol: 'AAPL',
        decimals: 18,
        maxPerTx: (10n * ONE).toString(),
        dailyCap: (20n * ONE).toString(),
      },
      {
        address: FAKE,
        symbol: 'FAKE',
        decimals: 18,
        maxPerTx: (10n * ONE).toString(),
        dailyCap: (20n * ONE).toString(),
      },
      {
        address: LAUNCH,
        symbol: 'PEPE',
        decimals: 18,
        maxPerTx: (10n ** 30n).toString(),
        dailyCap: (10n ** 30n).toString(),
      },
    ],
    stocks: { ...STOCKS, ...stocks },
  });
  return new PolicyEngine({
    policy,
    store: new SqliteStore(':memory:'),
    clock: () => clockMs,
    stockRegistry: registry,
  });
}

/** Buy `out` with 100 USDC through the router, accepting at least `minOut`. */
function buy(out: Address, minOut: bigint, extra: Partial<IntentInput> = {}): IntentInput {
  return {
    chainId: CHAIN,
    from: AGENT,
    to: ROUTER,
    value: '0',
    data: encodeFunctionData({
      abi,
      functionName: 'swapExactTokensForTokens',
      args: [100n * USDC_UNIT, minOut, [USDC, out], AGENT, 1_900_000_000n],
    }),
    ...extra,
  };
}

const NOW_S = REGULAR / 1000;

function stockReading(
  token: Address,
  changes: Partial<NonNullable<TokenReading['stock']>> = {},
  symbol = 'TSLA',
): TokenReading {
  return {
    token,
    symbol,
    name: `${symbol} • Robinhood Token`,
    decimals: 18,
    stock: {
      oraclePaused: false,
      uiMultiplier: ONE,
      newUIMultiplier: ONE,
      effectiveAt: 1_700_000_000,
      ...changes,
    },
    createdAt: null,
  };
}

const usdcReading: TokenReading = {
  token: USDC,
  symbol: 'USDC',
  name: 'USD Coin',
  decimals: 6,
  stock: null,
  createdAt: null,
};

/** TSLA at $400 (both feeds), USDC at $1, everything fresh. */
function market(
  raw: IntentInput,
  changes: Partial<MarketOk> = {},
  tokens: TokenReading[] = [stockReading(TSLA), usdcReading],
): MarketOk {
  return {
    status: 'ok',
    intentHash: hashIntent(intentSchema.parse(raw)),
    blockNumber: 1000n,
    blockTimestamp: NOW_S,
    tokens,
    feeds: [
      { feed: TSLA_FEED, answer: 400n * 10n ** 8n, decimals: 8, updatedAt: NOW_S - 60 },
      { feed: TSLA_FEED_247, answer: 400n * 10n ** 8n, decimals: 8, updatedAt: NOW_S - 60 },
      { feed: USDC_FEED, answer: 10n ** 8n, decimals: 8, updatedAt: NOW_S - 60 },
    ],
    ...changes,
  };
}

/** 100 USDC buys 0.25 TSLA at $400. */
const FAIR = ONE / 4n;

// ---------------------------------------------------------------- market hours

test('market sessions follow NYSE hours, holidays and early closes in Eastern time', () => {
  const s = (iso: string) => marketSession(Date.parse(iso)).session;
  assert.equal(s('2026-12-15T15:00:00Z'), 'regular'); // Tue 10:00 ET
  assert.equal(s('2026-12-15T14:00:00Z'), 'extended'); // 09:00 ET
  assert.equal(s('2026-12-15T23:00:00Z'), 'extended'); // 18:00 ET
  assert.equal(s('2026-12-16T02:00:00Z'), 'overnight'); // Tue 21:00 ET, before a trading day
  assert.equal(s('2026-12-19T17:00:00Z'), 'closed'); // Saturday
  assert.equal(s('2026-12-21T02:00:00Z'), 'overnight'); // Sunday 21:00 ET
  assert.equal(s('2026-12-19T02:00:00Z'), 'closed'); // Friday 21:00 ET
  assert.equal(s('2026-12-25T16:00:00Z'), 'closed'); // Christmas
  assert.equal(s('2026-12-25T02:00:00Z'), 'closed'); // Christmas Eve 21:00 ET
  assert.equal(s('2026-12-24T17:30:00Z'), 'regular'); // early close day, 12:30 ET
  assert.equal(s('2026-12-24T18:30:00Z'), 'extended'); // 13:30 ET, after the early close
  assert.equal(s('2026-07-01T14:00:00Z'), 'regular'); // summer time: 10:00 EDT
  assert.equal(marketSession(Date.parse('2028-03-01T15:00:00Z')).calendarExpired, true);
});

// ---------------------------------------------------------------- registry

test('the registry loads only with a trusted signature over the exact payload', () => {
  const ok = StockRegistry.load(signed(), [PUBLIC]);
  assert.equal(ok.size, 2);
  assert.equal(ok.get(TSLA)?.symbol, 'TSLA');

  const other = generateKeyPairSync('ed25519').privateKey;
  assert.throws(() => StockRegistry.load(signed(payload(), other), [PUBLIC]), RegistryError);

  const tampered = signed();
  (tampered.payload as { tokens: { address: string }[] }).tokens[0]!.address = FAKE;
  assert.throws(() => StockRegistry.load(tampered, [PUBLIC]), /not signed by a trusted key/);

  assert.throws(() => StockRegistry.load(signed(), []), RegistryError);
  assert.throws(() => StockRegistry.load({ payload: {}, signatures: [] }, [PUBLIC]), /malformed/);
});

test('the engine refuses a registry for another chain, and blocks if stock rules have none', () => {
  assert.throws(() => engineAt(REGULAR, {}, signed(payload({ chainId: 1 }))), /chain 1/);
  const engine = engineAt(REGULAR, {}, null);
  const d = engine.evaluate(buy(TSLA, FAIR));
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('STOCK_REGISTRY_MISSING'));
});

test('the real registry file verifies and lists Robinhood tokens with ISINs', () => {
  const file = JSON.parse(
    readFileSync(new URL('../registry/robinhood-mainnet.json', import.meta.url), 'utf8'),
  );
  const key = file.signatures[0].publicKey as string;
  const registry = StockRegistry.load(file, [key]);
  assert.equal(registry.chainId, 4663);
  assert.ok(registry.size >= 200);
  const tsla = registry.get('0x322f0929c4625ed5bad873c95208d54e1c003b2d');
  assert.equal(tsla?.symbol, 'TSLA');
  assert.equal(tsla?.isin, 'US88160R1014');
  assert.equal(tsla?.feed, '0x4a1166a659a55625345e9515b32adecea5547c38');
});

test('ticker keys see through case, look-alike letters, spacing and invisible characters', () => {
  const cyrillicT = String.fromCodePoint(0x0422);
  const zeroWidth = String.fromCodePoint(0x200b);
  assert.equal(tickerKey(`${cyrillicT}SLA`), tickerKey('TSLA'));
  assert.equal(tickerKey(`ts${zeroWidth}la`), tickerKey('TSLA'));
  assert.equal(tickerKey('T.S.L.A'), tickerKey('TSLA'));
  assert.equal(tickerKey('Tesla • Robinhood Token'), tickerKey('tesla robinhood token'));
  assert.notEqual(tickerKey('TSLL'), tickerKey('TSLA'));
});

// ---------------------------------------------------------------- data

test('stock trades need chain data for this intent; others are untouched', () => {
  const engine = engineAt(REGULAR);
  const raw = buy(TSLA, FAIR);
  assert.ok(codes(engine.evaluate(raw)).includes('MARKET_DATA_MISSING'));
  const other = market(buy(AAPL, FAIR));
  assert.ok(codes(engine.evaluate(raw, { market: other })).includes('MARKET_DATA_MISMATCH'));
  const failed = {
    status: 'failed' as const,
    intentHash: hashIntent(intentSchema.parse(raw)),
    reason: 'timeout' as const,
    message: 'slow',
  };
  const d = engineAt(REGULAR, { onMarketDataFailure: 'needs_approval' }).evaluate(raw, {
    market: failed,
  });
  assert.equal(d.decision, 'needs_approval');
  assert.deepEqual(codes(d), ['MARKET_DATA_FAILED']);

  const fair = engine.evaluate(raw, { market: market(raw) });
  assert.equal(fair.decision, 'allow', JSON.stringify(fair.reasons));
});

test('the market plan lists the tokens, their feeds and the quote feed', () => {
  const plan = engineAt(REGULAR).marketPlan(buy(TSLA, FAIR));
  assert.ok(plan);
  assert.deepEqual(plan.tokens, [TSLA, USDC].sort());
  assert.deepEqual(plan.feeds, [TSLA_FEED, TSLA_FEED_247, USDC_FEED].sort());
  assert.deepEqual(plan.creation, []);
  assert.equal(engineAt(REGULAR, { enabled: false }).marketPlan(buy(TSLA, FAIR)), null);
});

// ---------------------------------------------------------------- rules

test('oraclePauseGuard: a paused oracle blocks, or holds if the policy says so', () => {
  const raw = buy(TSLA, FAIR);
  const paused = market(raw, {}, [stockReading(TSLA, { oraclePaused: true }), usdcReading]);
  const d = engineAt(REGULAR).evaluate(raw, { market: paused });
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('ORACLE_PAUSED'));
  const held = engineAt(REGULAR, { onOraclePause: 'needs_approval' }).evaluate(raw, {
    market: paused,
  });
  assert.equal(held.decision, 'needs_approval');

  const unknown = market(raw, {}, [stockReading(TSLA, { oraclePaused: null }), usdcReading]);
  assert.ok(
    codes(engineAt(REGULAR).evaluate(raw, { market: unknown })).includes('ORACLE_STATE_UNKNOWN'),
  );
});

test('stalenessGuard: an old or nonsense price blocks the trade', () => {
  const raw = buy(TSLA, FAIR);
  const old = market(raw);
  old.feeds = old.feeds.map((f) => ({ ...f, updatedAt: NOW_S - 7200 }));
  const d = engineAt(REGULAR).evaluate(raw, { market: old });
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('STALE_PRICE'));

  const zero = market(raw);
  zero.feeds = zero.feeds.map((f) => (f.feed === TSLA_FEED ? { ...f, answer: 0n } : f));
  assert.ok(codes(engineAt(REGULAR).evaluate(raw, { market: zero })).includes('BAD_PRICE'));

  const noFeed = buy(AAPL, 1n);
  const aapl = market(noFeed, {}, [stockReading(AAPL, {}, 'AAPL'), usdcReading]);
  assert.ok(codes(engineAt(REGULAR).evaluate(noFeed, { market: aapl })).includes('STOCK_NO_PRICE'));
});

test('stalenessGuard: outside regular hours the 24/7 feed is used when there is one', () => {
  const raw = buy(TSLA, FAIR);
  const m = market(raw, { blockTimestamp: EXTENDED / 1000 });
  // The 24/5 feed stopped at the close; the 24/7 one is fresh.
  m.feeds = m.feeds.map((f) => ({
    ...f,
    updatedAt: f.feed === TSLA_FEED ? EXTENDED / 1000 - 7200 : EXTENDED / 1000 - 30,
  }));
  const d = engineAt(EXTENDED, { offHours: { ...STOCKS.offHours, maxDeviationBps: 200 } }).evaluate(
    raw,
    { market: m },
  );
  assert.ok(!codes(d).includes('STALE_PRICE'), JSON.stringify(d.reasons));
});

test('multiplierChangeGuard: hold around a split, block a trade sized on the old multiplier', () => {
  const raw = buy(TSLA, FAIR);
  const soon = market(raw, {}, [
    stockReading(TSLA, { newUIMultiplier: 2n * ONE, effectiveAt: NOW_S + 600 }),
    usdcReading,
  ]);
  const d1 = engineAt(REGULAR).evaluate(raw, { market: soon });
  assert.equal(d1.decision, 'needs_approval');
  assert.ok(codes(d1).includes('MULTIPLIER_CHANGE_PENDING'));

  const later = market(raw, {}, [
    stockReading(TSLA, { newUIMultiplier: 2n * ONE, effectiveAt: NOW_S + 86_400 }),
    usdcReading,
  ]);
  assert.ok(
    !codes(engineAt(REGULAR).evaluate(raw, { market: later })).includes(
      'MULTIPLIER_CHANGE_PENDING',
    ),
  );

  const just = market(raw, {}, [
    stockReading(TSLA, {
      uiMultiplier: 2n * ONE,
      newUIMultiplier: 2n * ONE,
      effectiveAt: NOW_S - 120,
    }),
    usdcReading,
  ]);
  const d2 = engineAt(REGULAR).evaluate(raw, { market: just });
  assert.equal(d2.decision, 'needs_approval');
  assert.ok(codes(d2).includes('MULTIPLIER_CHANGED'));

  const sized = buy(TSLA, FAIR, {
    observedMultipliers: [{ token: TSLA, uiMultiplier: ONE.toString() }],
  });
  const after = market(sized, {}, [
    stockReading(TSLA, {
      uiMultiplier: 2n * ONE,
      newUIMultiplier: 2n * ONE,
      effectiveAt: NOW_S - 86_400,
    }),
    usdcReading,
  ]);
  const d3 = engineAt(REGULAR).evaluate(sized, { market: after });
  assert.equal(d3.decision, 'block');
  assert.deepEqual(codes(d3), ['MULTIPLIER_STALE_QUOTE']);
});

test('priceDeviationGuard: a loose minimum or a bad simulated fill is blocked', () => {
  const engine = engineAt(REGULAR);
  // Accepting 5% less than the oracle price: over the 2% limit.
  const loose = buy(TSLA, (FAIR * 95n) / 100n);
  const d = engine.evaluate(loose, { market: market(loose) });
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('PRICE_DEVIATION'));

  const ok = buy(TSLA, (FAIR * 99n) / 100n);
  assert.equal(engine.evaluate(ok, { market: market(ok) }).decision, 'allow');

  // Slippage left at zero and not simulated: cannot be checked.
  const blind = buy(TSLA, 0n);
  assert.ok(codes(engine.evaluate(blind, { market: market(blind) })).includes('PRICE_DEVIATION'));

  // The minimum looks fine but the simulation shows a sandwich-like fill: still caught.
  const policy = engineAt(REGULAR);
  const raw = buy(TSLA, (FAIR * 99n) / 100n);
  const sim: SimulationOk = {
    status: 'ok',
    intentHash: hashIntent(intentSchema.parse(raw)),
    reverted: false,
    revertReason: null,
    blockNumber: 1000n,
    gasUsed: 100_000n,
    native: { before: ONE, after: ONE, gasCost: 0n },
    tokens: [
      { token: USDC, before: 1000n * USDC_UNIT, after: 900n * USDC_UNIT },
      { token: TSLA, before: 0n, after: (FAIR * 90n) / 100n },
    ],
    transfersOut: [{ token: USDC, to: ROUTER, amount: 100n * USDC_UNIT }],
    transfersIn: [{ token: TSLA, from: ROUTER, amount: (FAIR * 90n) / 100n }],
    nftTransfersOut: [],
    approvals: [],
    operatorApprovals: [],
    callees: [ROUTER],
    durationMs: 1,
  };
  const d2 = policy.evaluate(raw, { market: market(raw), simulation: sim });
  assert.ok(codes(d2).includes('PRICE_DEVIATION'), JSON.stringify(d2.reasons));
});

test('offHoursGuard: smaller trades after hours, and a hold when the market is closed', () => {
  const raw = buy(TSLA, FAIR);
  const after = engineAt(EXTENDED, { offHours: { ...STOCKS.offHours, maxDeviationBps: 200 } });
  const m = market(raw, { blockTimestamp: EXTENDED / 1000 });
  m.feeds = m.feeds.map((f) => ({ ...f, updatedAt: EXTENDED / 1000 - 30 }));
  assert.equal(after.evaluate(raw, { market: m }).decision, 'allow');

  // Selling 5 TSLA after hours: the cap is 25% of 10.
  const sell: IntentInput = {
    chainId: CHAIN,
    from: AGENT,
    to: ROUTER,
    value: '0',
    data: encodeFunctionData({
      abi,
      functionName: 'swapExactTokensForTokens',
      args: [5n * ONE, 1990n * USDC_UNIT, [TSLA, USDC], AGENT, 1_900_000_000n],
    }),
  };
  const ms = market(sell, { blockTimestamp: EXTENDED / 1000 });
  ms.feeds = ms.feeds.map((f) => ({ ...f, updatedAt: EXTENDED / 1000 - 30 }));
  assert.ok(codes(after.evaluate(sell, { market: ms })).includes('OFF_HOURS_SIZE'));

  const weekend = market(raw, { blockTimestamp: WEEKEND / 1000 });
  weekend.feeds = weekend.feeds.map((f) => ({ ...f, updatedAt: WEEKEND / 1000 - 30 }));
  const d = engineAt(WEEKEND, { offHours: { ...STOCKS.offHours, maxDeviationBps: 200 } }).evaluate(
    raw,
    { market: weekend },
  );
  assert.equal(d.decision, 'needs_approval');
  assert.ok(codes(d).includes('MARKET_CLOSED'));

  // AAPL is not marked tradable after hours.
  const aapl = buy(AAPL, 1n);
  const am = market(aapl, { blockTimestamp: EXTENDED / 1000 }, [
    stockReading(AAPL, {}, 'AAPL'),
    usdcReading,
  ]);
  assert.ok(codes(after.evaluate(aapl, { market: am })).includes('MARKET_CLOSED'));
});

test('fakeStockToken: a look-alike ticker or a "Robinhood Token" not on the list is blocked', () => {
  const engine = engineAt(REGULAR);
  const cyrillicT = String.fromCodePoint(0x0422);
  const raw = buy(FAKE, 1n);
  const fake = market(raw, {}, [
    {
      token: FAKE,
      symbol: `${cyrillicT}SLA`,
      name: 'Tesla',
      decimals: 18,
      stock: null,
      createdAt: null,
    },
    usdcReading,
  ]);
  const d = engine.evaluate(raw, { market: fake });
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('FAKE_STOCK_TOKEN'));
  assert.match(d.reasons.find((r) => r.code === 'FAKE_STOCK_TOKEN')!.message, new RegExp(TSLA));

  const branded = market(raw, {}, [
    {
      token: FAKE,
      symbol: 'NVDAX',
      name: 'Nvidia • Robinhood Token',
      decimals: 18,
      stock: null,
      createdAt: null,
    },
    usdcReading,
  ]);
  assert.ok(codes(engine.evaluate(raw, { market: branded })).includes('FAKE_STOCK_TOKEN'));
});

test('eligibilityPolicy: restricted or undeclared jurisdictions cannot buy stock tokens', () => {
  const raw = buy(TSLA, FAIR);
  const m = market(raw);
  assert.equal(engineAt(REGULAR).evaluate(raw, { market: m }).decision, 'allow');
  const kp = engineAt(REGULAR, { jurisdiction: 'KP' }).evaluate(raw, { market: m });
  assert.equal(kp.decision, 'block');
  assert.ok(codes(kp).includes('NOT_ELIGIBLE'));
  const own = engineAt(REGULAR, { restrictedJurisdictions: ['US'] }).evaluate(raw, { market: m });
  assert.ok(codes(own).includes('NOT_ELIGIBLE'));
  const unset = engineAt(REGULAR, { jurisdiction: null }).evaluate(raw, { market: m });
  assert.equal(unset.decision, 'needs_approval');
  assert.ok(codes(unset).includes('JURISDICTION_UNDECLARED'));
});

test('launchpadGuard: brand-new tokens wait, and buys of unlisted tokens are kept small', () => {
  const engine = engineAt(REGULAR);
  const launch = (createdAt: number | null): TokenReading => ({
    token: LAUNCH,
    symbol: 'PEPE9',
    name: 'Pepe Nine',
    decimals: 18,
    stock: null,
    createdAt,
  });
  const raw = buy(LAUNCH, 1n);
  assert.deepEqual(engine.marketPlan(raw)?.creation, [LAUNCH]);

  const young = engine.evaluate(raw, { market: market(raw, {}, [launch(NOW_S - 5), usdcReading]) });
  assert.equal(young.decision, 'block');
  assert.ok(codes(young).includes('LAUNCH_TOO_NEW'));
  // 100 USDC is more than 10% of the 100 USDC per-transaction limit.
  assert.ok(codes(young).includes('LAUNCH_SIZE'));

  const unknown = engine.evaluate(raw, { market: market(raw, {}, [launch(null), usdcReading]) });
  assert.ok(codes(unknown).includes('LAUNCH_AGE_UNKNOWN'));

  const small: IntentInput = {
    ...raw,
    data: encodeFunctionData({
      abi,
      functionName: 'swapExactTokensForTokens',
      args: [5n * USDC_UNIT, 1n, [USDC, LAUNCH], AGENT, 1_900_000_000n],
    }),
  };
  const old = engine.evaluate(small, {
    market: market(small, {}, [launch(NOW_S - 86_400), usdcReading]),
  });
  assert.equal(old.decision, 'allow', JSON.stringify(old.reasons));
});

test('with the stock rules off nothing changes, and the audit log keeps the readings', () => {
  const raw = buy(TSLA, 0n);
  const off = engineAt(REGULAR, { enabled: false });
  assert.equal(off.evaluate(raw).decision, 'allow');
  const store = new SqliteStore(':memory:');
  const base = basePolicy();
  const engine = new PolicyEngine({
    policy: parsePolicy({
      ...base,
      tokens: [
        ...(base['tokens'] as object[]),
        {
          address: TSLA,
          symbol: 'TSLA',
          decimals: 18,
          maxPerTx: (10n * ONE).toString(),
          dailyCap: (20n * ONE).toString(),
        },
      ],
      stocks: STOCKS,
    }),
    store,
    clock: () => REGULAR,
    stockRegistry: signed(),
  });
  const fair = buy(TSLA, FAIR);
  const d = engine.evaluate(fair, { market: market(fair) });
  assert.equal(d.decision, 'allow');
  assert.ok(store.verifyLog().ok);
});
