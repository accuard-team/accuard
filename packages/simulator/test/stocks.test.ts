/**
 * Phase 5 "done when": on a local chain, with real contracts, the full firewall (simulation plus
 * chain reads plus policy) stops a stock trade during an oracle pause, right after a multiplier
 * change, and a buy of a fake ticker. A fair trade at the same moment goes through.
 */
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { PolicyEngine, SqliteStore, parsePolicy, registrySigningBytes } from '@accuard/policy';
import type { Address, Decision, IntentInput } from '@accuard/policy';
import { encodeFunctionData, parseAbi } from 'viem';
import { AnvilSimulator, Firewall, MarketReader } from '../src/index.ts';
import {
  AGENT,
  CAN_RUN,
  CHAIN_ID,
  DEPLOYER,
  SKIP_REASON,
  USDC_UNIT,
  abi,
  buildWorld,
  chainTools,
  policyFor,
} from './fixture.ts';
import type { World } from './fixture.ts';

const ONE = 10n ** 18n;
/** TSLA at $400: one USDC base unit buys 2.5e9 TSLA base units. Router rate is out/in * 1e18. */
const RATE = 25n * 10n ** 26n;
const FAIR = (100n * USDC_UNIT * RATE) / ONE; // 0.25 TSLA for 100 USDC
/** Tue 15 Dec 2026, 10:00 ET: the regular session, so hours do not get in the way. */
const REGULAR = Date.UTC(2026, 11, 15, 15, 0);

const stockAbi = parseAbi([
  'function setOraclePaused(bool paused)',
  'function setUIMultiplier(uint256 newMultiplier, uint256 effectiveAtTimestamp)',
  'function mint(address to, uint256 amount)',
  'function approve(address spender, uint256 amount) returns (bool)',
]);
const feedAbi = parseAbi(['function set(int256 answer, uint256 updatedAt)']);

interface Stocks {
  world: World;
  tsla: Address;
  fake: Address;
  router: Address;
  tslaFeed: Address;
  usdcFeed: Address;
  tools: ReturnType<typeof chainTools>;
}

let s: Stocks | undefined;
let snapshot: string | undefined;

const keys = generateKeyPairSync('ed25519');
const PUBLIC = Buffer.from(keys.publicKey.export({ format: 'jwk' }).x!, 'base64url').toString(
  'hex',
);

before(async () => {
  if (!CAN_RUN) return;
  const world = await buildWorld();
  const tools = chainTools(world.rpcUrl);
  const { deploy, call } = tools;
  const tsla = await deploy('MockStockToken.sol', 'MockStockToken', [
    'Tesla • Robinhood Token'.normalize(),
    'TSLA',
  ]);
  // Cyrillic capital Te in place of the T: looks the same, is a different token.
  const fake = await deploy('MockStockToken.sol', 'MockStockToken', [
    'Tesla',
    `${String.fromCodePoint(0x0422)}SLA`,
  ]);
  const tslaFeed = await deploy('MockFeed.sol', 'MockFeed', [8, 'TSLA / USD', 400n * 10n ** 8n]);
  const usdcFeed = await deploy('MockFeed.sol', 'MockFeed', [8, 'USDC / USD', 10n ** 8n]);
  const router = await deploy('MockRouter.sol', 'MockRouter', [RATE, true]);
  await call(DEPLOYER, tsla, 'mint', [router, 1000n * ONE], stockAbi);
  await call(DEPLOYER, fake, 'mint', [router, 1000n * ONE], stockAbi);
  await call(AGENT, world.usdc, 'approve', [router, 1000n * USDC_UNIT]);
  s = { world, tsla, fake, router, tslaFeed, usdcFeed, tools };
  snapshot = await tools.rpc<string>('evm_snapshot', []);
});

after(async () => {
  await s?.world.anvil.stop();
});

// Every test starts from the same chain state.
beforeEach(async () => {
  if (!s || !snapshot) return;
  await s.tools.rpc('evm_revert', [snapshot]);
  snapshot = await s.tools.rpc<string>('evm_snapshot', []);
});

function registry(st: Stocks) {
  const payload = {
    format: 'stock-registry/1',
    chainId: CHAIN_ID,
    issuedAt: '2026-12-15T00:00:00Z',
    sources: ['fork test'],
    restrictedJurisdictions: [],
    tokens: [
      {
        symbol: 'TSLA',
        name: 'Tesla • Robinhood Token'.normalize(),
        isin: 'US88160R1014',
        address: st.tsla,
        feed: st.tslaFeed,
        feed247: null,
        tradable: { regular: true, extended: true, overnight: true },
      },
    ],
  };
  return {
    payload,
    signatures: [
      {
        alg: 'ed25519',
        publicKey: PUBLIC,
        signature: sign(null, registrySigningBytes(payload), keys.privateKey).toString('hex'),
      },
    ],
  };
}

function firewall(st: Stocks): Firewall {
  const base = policyFor(st.world);
  const stockToken = (address: Address, symbol: string) => ({
    address,
    symbol,
    decimals: 18,
    maxPerTx: (10n * ONE).toString(),
    dailyCap: (20n * ONE).toString(),
  });
  const policy = parsePolicy({
    ...base,
    tokens: [...base.tokens, stockToken(st.tsla, 'TSLA'), stockToken(st.fake, 'TSLA?')],
    contractAllowlist: {
      enabled: true,
      contracts: [{ address: st.router, label: 'stock router' }],
    },
    stocks: {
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
      launchpad: { enabled: false, minAgeSeconds: 3600, maxPerTxPercent: 10 },
      quoteFeeds: [{ token: st.world.usdc, feed: st.usdcFeed }],
    },
  });
  const engine = new PolicyEngine({
    policy,
    store: new SqliteStore(':memory:'),
    clock: () => REGULAR,
    stockRegistry: registry(st),
  });
  return new Firewall({
    engine,
    simulator: new AnvilSimulator({ rpcUrl: st.world.rpcUrl, timeoutMs: 5000 }),
    market: new MarketReader({ rpcUrl: st.world.rpcUrl, timeoutMs: 5000 }),
  });
}

function buy(st: Stocks, token: Address, extra: Partial<IntentInput> = {}): IntentInput {
  return {
    chainId: CHAIN_ID,
    from: AGENT,
    to: st.router,
    value: '0',
    data: encodeFunctionData({
      abi,
      functionName: 'swapExactTokensForTokens',
      args: [100n * USDC_UNIT, (FAIR * 99n) / 100n, [st.world.usdc, token], AGENT, 1_900_000_000n],
    }),
    ...extra,
  };
}

const codes = (d: Decision) => d.reasons.map((r) => r.code);
const chainTime = async (st: Stocks) =>
  Number((await st.tools.client.getBlock({ blockTag: 'latest' })).timestamp);

test('fork: a fair stock trade goes through', { skip: !CAN_RUN && SKIP_REASON }, async () => {
  const st = s!;
  const d = await firewall(st).check(buy(st, st.tsla));
  assert.equal(d.decision, 'allow', JSON.stringify(d.reasons));
});

test(
  'fork: a trade during an oracle pause is blocked',
  { skip: !CAN_RUN && SKIP_REASON },
  async () => {
    const st = s!;
    await st.tools.call(DEPLOYER, st.tsla, 'setOraclePaused', [true], stockAbi);
    const d = await firewall(st).check(buy(st, st.tsla));
    assert.equal(d.decision, 'block');
    assert.ok(codes(d).includes('ORACLE_PAUSED'), JSON.stringify(d.reasons));
  },
);

test(
  'fork: a trade right after a multiplier change is held, and one sized on the old multiplier is blocked',
  { skip: !CAN_RUN && SKIP_REASON },
  async () => {
    const st = s!;
    // A 2-for-1 split that took effect a minute ago.
    const now = await chainTime(st);
    await st.tools.call(
      DEPLOYER,
      st.tsla,
      'setUIMultiplier',
      [2n * ONE, BigInt(now - 60)],
      stockAbi,
    );
    const fw = firewall(st);

    const held = await fw.check(buy(st, st.tsla));
    assert.equal(held.decision, 'needs_approval', JSON.stringify(held.reasons));
    assert.ok(codes(held).includes('MULTIPLIER_CHANGED'));

    const stale = await fw.check(
      buy(st, st.tsla, { observedMultipliers: [{ token: st.tsla, uiMultiplier: ONE.toString() }] }),
    );
    assert.equal(stale.decision, 'block');
    assert.ok(codes(stale).includes('MULTIPLIER_STALE_QUOTE'));
  },
);

test('fork: buying a look-alike ticker is blocked', { skip: !CAN_RUN && SKIP_REASON }, async () => {
  const st = s!;
  const d = await firewall(st).check(buy(st, st.fake));
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('FAKE_STOCK_TOKEN'), JSON.stringify(d.reasons));
});

test('fork: a stale price blocks the trade', { skip: !CAN_RUN && SKIP_REASON }, async () => {
  const st = s!;
  const now = await chainTime(st);
  await st.tools.call(
    DEPLOYER,
    st.tslaFeed,
    'set',
    [400n * 10n ** 8n, BigInt(now - 7200)],
    feedAbi,
  );
  const d = await firewall(st).check(buy(st, st.tsla));
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('STALE_PRICE'), JSON.stringify(d.reasons));
});
