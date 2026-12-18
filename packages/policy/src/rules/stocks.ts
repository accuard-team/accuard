/**
 * Stock-token safety pack (Phase 5): rules for Robinhood Chain's tokenized stocks.
 *
 * Facts these rules rely on (docs.robinhood.com/chain, read 2026-12-15, and checked on mainnet):
 * - each stock token is an 18-decimal ERC-20 with ERC-8056 `uiMultiplier()`,
 *   `newUIMultiplier()` and `effectiveAt()`, and Robinhood's advisory `oraclePaused()`;
 * - the Chainlink feed (8 decimals, 24 h heartbeat) already includes the multiplier;
 * - during a corporate action the oracle is "paused", but the pause is not enforced on-chain,
 *   so a paused feed still returns a price.
 *
 * Every rule here can only add a hold or a block.
 */
import { formatAmount } from '../format.ts';
import type { MarketOk, TokenReading } from '../market.ts';
import { marketSession } from '../marketHours.ts';
import type { Session } from '../marketHours.ts';
import type { RegistryToken } from '../registry.ts';
import { simulatedInflows, simulatedOutflows } from '../simulation.ts';
import type { Address, TokenId } from '../util.ts';
import type { Finding, Rule, RuleContext } from './types.ts';
import { block, needsApproval } from './types.ts';

// ---------------------------------------------------------------- shared helpers

/** Every ERC-20 the intent touches, from calldata, stated effects and the simulation. */
export function touchedTokens(
  ctx: Pick<RuleContext, 'analysis' | 'action' | 'expected' | 'simulation' | 'intentHash'>,
): Address[] {
  const out = new Set<Address>(ctx.analysis.tokensTouched);
  const add = (t: TokenId | null | undefined) => {
    if (t && t !== 'native') out.add(t);
  };
  if (ctx.action.kind === 'swap') {
    add(ctx.action.tokenIn);
    add(ctx.action.tokenOut);
  }
  for (const e of ctx.expected.effects) {
    if (e.type === 'swap') {
      add(e.tokenIn);
      add(e.tokenOut);
    } else if (e.type === 'send' || e.type === 'approve') {
      add(e.token);
    }
  }
  const sim = ctx.simulation;
  if (sim?.status === 'ok' && sim.intentHash === ctx.intentHash) {
    for (const t of [...sim.transfersOut, ...sim.transfersIn]) add(t.token);
    for (const a of sim.approvals) add(a.token);
  }
  return [...out].sort();
}

/** The market data, if the stock rules are on and it is good data for this intent. */
function marketFor(ctx: RuleContext): MarketOk | null {
  if (!ctx.policy.stocks.enabled || !ctx.registry) return null;
  const m = ctx.market;
  return m?.status === 'ok' && m.intentHash === ctx.intentHash ? m : null;
}

function reading(market: MarketOk, token: Address): TokenReading | undefined {
  return market.tokens.find((t) => t.token === token);
}

function stockTokens(ctx: RuleContext): { token: Address; entry: RegistryToken }[] {
  const registry = ctx.registry;
  if (!registry) return [];
  return touchedTokens(ctx).flatMap((token) => {
    const entry = registry.get(token);
    return entry ? [{ token, entry }] : [];
  });
}

/** One exchange of a token for another, with the amounts we can know. */
interface Trade {
  tokenIn: TokenId;
  tokenOut: TokenId;
  /** From calldata or the agent's statement: what goes in, and the least that must come back. */
  amountIn: bigint | null;
  minOut: bigint | null;
  /** From the simulation: what actually went in and came back. */
  actualIn: bigint | null;
  actualOut: bigint | null;
}

function tradeOf(ctx: RuleContext): Trade | null {
  const sim =
    ctx.simulation?.status === 'ok' && ctx.simulation.intentHash === ctx.intentHash
      ? ctx.simulation
      : null;
  const outflows = sim ? simulatedOutflows(sim) : new Map<TokenId, bigint>();
  const inflows = sim ? simulatedInflows(sim) : new Map<TokenId, bigint>();
  const actual = (tokenIn: TokenId, tokenOut: TokenId) => ({
    actualIn: sim ? (outflows.get(tokenIn) ?? 0n) : null,
    actualOut: sim ? (inflows.get(tokenOut) ?? 0n) : null,
  });

  const a = ctx.action;
  if (a.kind === 'swap' && a.tokenIn && a.tokenOut) {
    return {
      tokenIn: a.tokenIn,
      tokenOut: a.tokenOut,
      amountIn: a.amountIn,
      minOut: a.minOut,
      ...actual(a.tokenIn, a.tokenOut),
    };
  }
  const stated = ctx.expected.effects.find((e) => e.type === 'swap');
  if (stated?.type === 'swap' && stated.tokenIn && stated.tokenOut) {
    return {
      tokenIn: stated.tokenIn,
      tokenOut: stated.tokenOut,
      amountIn: stated.maxIn,
      minOut: null,
      ...actual(stated.tokenIn, stated.tokenOut),
    };
  }
  // Anything else that, when run, swaps exactly one token for another (RFQ fills, routers we
  // cannot decode) is a trade too.
  if (sim) {
    const outs = [...outflows.entries()].filter(([, v]) => v > 0n);
    const ins = [...inflows.entries()].filter(([, v]) => v > 0n);
    if (outs.length === 1 && ins.length === 1 && outs[0]![0] !== ins[0]![0]) {
      const [tokenIn, actualIn] = outs[0]!;
      const [tokenOut, actualOut] = ins[0]!;
      return { tokenIn, tokenOut, amountIn: null, minOut: null, actualIn, actualOut };
    }
  }
  return null;
}

/** The feed to price a stock with now: the 24/7 feed outside the regular session, if there is one. */
function feedFor(market: MarketOk, entry: RegistryToken, session: Session) {
  const find = (f: Address | null) => (f ? market.feeds.find((x) => x.feed === f) : undefined);
  const regular = find(entry.feed);
  const allDay = find(entry.feed247);
  if (session !== 'regular' && allDay) return allDay;
  return regular ?? allDay;
}

const ago = (s: number) => (s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);

/** What has to be read from the chain before the stock rules can judge an intent. */
export interface MarketPlan {
  intentHash: RuleContext['intentHash'];
  /** Tokens to read (symbol, name, decimals and, if present, the ERC-8056 and pause views). */
  tokens: Address[];
  /** Price feeds to read. */
  feeds: Address[];
  /** Tokens whose creation time is needed (unlisted tokens being bought, for launchpadGuard). */
  creation: Address[];
}

export function marketPlan(ctx: RuleContext): MarketPlan {
  const tokens = touchedTokens(ctx);
  const feeds = new Set<Address>();
  const creation: Address[] = [];
  const { stocks } = ctx.policy;
  for (const token of tokens) {
    const entry = ctx.registry?.get(token);
    if (entry?.feed) feeds.add(entry.feed);
    if (entry?.feed247) feeds.add(entry.feed247);
    if (!entry && stocks.launchpad.enabled && !stocks.quoteFeeds.some((q) => q.token === token)) {
      creation.push(token);
    }
  }
  // Prices for whatever a stock is paid with, including native.
  for (const q of stocks.quoteFeeds) {
    if (q.token === 'native' || tokens.includes(q.token)) feeds.add(q.feed);
  }
  return { intentHash: ctx.intentHash, tokens, feeds: [...feeds].sort(), creation };
}

// ---------------------------------------------------------------- rules

/** The other stock rules need good chain data; without it, follow `onMarketDataFailure`. */
export const stockMarketData: Rule = {
  name: 'stockMarketData',
  evaluate(ctx) {
    const { stocks } = ctx.policy;
    if (!stocks.enabled) return [];
    if (!ctx.registry)
      return [
        block(
          'STOCK_REGISTRY_MISSING',
          'Stock rules are on but no verified stock registry is loaded.',
        ),
      ];
    const tokens = touchedTokens(ctx);
    if (tokens.length === 0) return [];
    const fail = (code: string, message: string) =>
      stocks.onMarketDataFailure === 'block' ? block(code, message) : needsApproval(code, message);
    const m = ctx.market;
    if (!m)
      return [
        fail(
          'MARKET_DATA_MISSING',
          'No chain readings were supplied for the tokens this transaction touches.',
        ),
      ];
    if (m.intentHash !== ctx.intentHash) {
      return [
        block('MARKET_DATA_MISMATCH', 'The chain readings supplied belong to a different intent.'),
      ];
    }
    if (m.status === 'failed')
      return [
        fail(
          'MARKET_DATA_FAILED',
          `Reading token data from the chain failed (${m.reason}: ${m.message}).`,
        ),
      ];
    const missing = tokens.filter((t) => !reading(m, t));
    if (missing.length)
      return [fail('MARKET_DATA_INCOMPLETE', `No chain readings for ${missing.join(', ')}.`)];
    return [];
  },
};

/** Robinhood pauses a stock's oracle during splits and dividends. The pause is advisory: we enforce it. */
export const oraclePauseGuard: Rule = {
  name: 'oraclePauseGuard',
  evaluate(ctx) {
    const market = marketFor(ctx);
    if (!market) return [];
    const { onOraclePause, onMarketDataFailure } = ctx.policy.stocks;
    const findings: Finding[] = [];
    for (const { token, entry } of stockTokens(ctx)) {
      const stock = reading(market, token)?.stock;
      if (!stock || stock.oraclePaused === null) {
        const message = `Could not read whether ${entry.symbol}'s oracle is paused.`;
        findings.push(
          onMarketDataFailure === 'block'
            ? block('ORACLE_STATE_UNKNOWN', message)
            : needsApproval('ORACLE_STATE_UNKNOWN', message),
        );
      } else if (stock.oraclePaused) {
        const message = `${entry.symbol}'s oracle is paused for a corporate action; its price is not reliable until Robinhood unpauses it.`;
        findings.push(
          onOraclePause === 'block'
            ? block('ORACLE_PAUSED', message)
            : needsApproval('ORACLE_PAUSED', message),
        );
      }
    }
    return findings;
  },
};

/** A trade priced off an old price can be badly wrong. Chain time, not the wall clock. */
export const stalenessGuard: Rule = {
  name: 'stalenessGuard',
  evaluate(ctx) {
    const market = marketFor(ctx);
    const trade = tradeOf(ctx);
    if (!market || !trade) return [];
    const session = marketSession(ctx.now).session;
    const findings: Finding[] = [];
    for (const { token, entry } of stockTokens(ctx)) {
      if (token !== trade.tokenIn && token !== trade.tokenOut) continue;
      const feed = feedFor(market, entry, session);
      if (!feed) {
        findings.push(
          needsApproval(
            'STOCK_NO_PRICE',
            `Chainlink lists no price feed for ${entry.symbol}, so this trade's price cannot be checked.`,
          ),
        );
        continue;
      }
      if (feed.answer <= 0n) {
        findings.push(
          block('BAD_PRICE', `${entry.symbol}'s feed reports a price of ${feed.answer}.`),
        );
        continue;
      }
      const age = market.blockTimestamp - feed.updatedAt;
      if (age > ctx.policy.stocks.maxFeedAgeSeconds) {
        findings.push(
          block(
            'STALE_PRICE',
            `${entry.symbol}'s price is ${ago(age)} old; the limit is ${ago(ctx.policy.stocks.maxFeedAgeSeconds)}.`,
          ),
        );
      }
    }
    return findings;
  },
};

/** Splits and dividends change the multiplier; an agent sized on the old one is wrong. */
export const multiplierChangeGuard: Rule = {
  name: 'multiplierChangeGuard',
  evaluate(ctx) {
    const market = marketFor(ctx);
    if (!market) return [];
    const { holdBeforeChangeSeconds, holdAfterChangeSeconds } = ctx.policy.stocks.multiplier;
    const now = market.blockTimestamp;
    const findings: Finding[] = [];
    for (const { token, entry } of stockTokens(ctx)) {
      const stock = reading(market, token)?.stock;
      if (!stock) continue; // reported by oraclePauseGuard
      const fmt = (m: bigint) => (Number(m) / 1e18).toFixed(6);
      if (
        stock.newUIMultiplier !== stock.uiMultiplier &&
        stock.effectiveAt > now &&
        stock.effectiveAt - now <= holdBeforeChangeSeconds
      ) {
        findings.push(
          needsApproval(
            'MULTIPLIER_CHANGE_PENDING',
            `${entry.symbol}'s multiplier changes from ${fmt(stock.uiMultiplier)} to ${fmt(stock.newUIMultiplier)} in ${ago(stock.effectiveAt - now)} (a split or dividend).`,
          ),
        );
      } else if (
        stock.effectiveAt > 0 &&
        stock.effectiveAt <= now &&
        now - stock.effectiveAt < holdAfterChangeSeconds
      ) {
        findings.push(
          needsApproval(
            'MULTIPLIER_CHANGED',
            `${entry.symbol}'s multiplier changed ${ago(now - stock.effectiveAt)} ago (now ${fmt(stock.uiMultiplier)}); quotes may not have caught up.`,
          ),
        );
      }
      const seen = ctx.intent.observedMultipliers?.find((o) => o.token === token);
      if (seen && seen.uiMultiplier !== stock.uiMultiplier) {
        findings.push(
          block(
            'MULTIPLIER_STALE_QUOTE',
            `The agent sized this trade with ${entry.symbol} multiplier ${fmt(seen.uiMultiplier)}, but it is now ${fmt(stock.uiMultiplier)}. Re-quote and try again.`,
          ),
        );
      }
    }
    return findings;
  },
};

/** USD value of `amount` of `token`, scaled by 1e18, or null if we have no price for it. */
function usdValue(
  ctx: RuleContext,
  market: MarketOk,
  session: Session,
  token: TokenId,
  amount: bigint,
): bigint | null {
  let feed;
  const entry = token === 'native' ? undefined : ctx.registry?.get(token);
  if (entry) {
    feed = feedFor(market, entry, session);
  } else {
    const q = ctx.policy.stocks.quoteFeeds.find((f) => f.token === token);
    feed = q ? market.feeds.find((f) => f.feed === q.feed) : undefined;
  }
  if (!feed || feed.answer <= 0n) return null;
  const decimals =
    token === 'native'
      ? 18
      : (reading(market, token)?.decimals ?? ctx.tokenConfig(token)?.decimals ?? null);
  if (decimals === null) return null;
  return (
    (amount * feed.answer * 10n ** 18n) / (10n ** BigInt(decimals) * 10n ** BigInt(feed.decimals))
  );
}

/** The trade's price against the oracle: thin pools, sandwiches and lazy slippage settings. */
export const priceDeviationGuard: Rule = {
  name: 'priceDeviationGuard',
  evaluate(ctx) {
    const market = marketFor(ctx);
    const trade = tradeOf(ctx);
    if (!market || !trade) return [];
    const registry = ctx.registry!;
    const stockSide = [trade.tokenIn, trade.tokenOut].find(
      (t) => t !== 'native' && registry.get(t),
    );
    if (!stockSide) return [];
    const symbol = registry.get(stockSide as Address)!.symbol;
    const session = marketSession(ctx.now).session;
    const limit =
      session === 'regular'
        ? ctx.policy.stocks.maxDeviationBps
        : ctx.policy.stocks.offHours.maxDeviationBps;

    const checks: { label: string; inAmount: bigint; outAmount: bigint }[] = [];
    if (trade.amountIn !== null && trade.minOut !== null)
      checks.push({
        label: 'worst price this trade accepts',
        inAmount: trade.amountIn,
        outAmount: trade.minOut,
      });
    if (trade.actualIn !== null && trade.actualOut !== null && trade.actualIn > 0n)
      checks.push({
        label: 'simulated price',
        inAmount: trade.actualIn,
        outAmount: trade.actualOut,
      });
    if (checks.length === 0) {
      return [
        needsApproval(
          'PRICE_UNCHECKED',
          `This ${symbol} trade shows no minimum output and was not simulated, so its price cannot be checked.`,
        ),
      ];
    }
    const findings: Finding[] = [];
    for (const c of checks) {
      const valueIn = usdValue(ctx, market, session, trade.tokenIn, c.inAmount);
      const valueOut = usdValue(ctx, market, session, trade.tokenOut, c.outAmount);
      if (valueIn === null || valueOut === null || valueIn === 0n) {
        findings.push(
          needsApproval(
            'PRICE_UNCHECKED',
            `No USD price for one side of this ${symbol} trade; add a quote feed for it.`,
          ),
        );
        break;
      }
      if (valueOut >= valueIn) continue;
      const lossBps = Number(((valueIn - valueOut) * 10_000n) / valueIn);
      if (lossBps > limit) {
        findings.push(
          block(
            'PRICE_DEVIATION',
            `The ${c.label} is ${(lossBps / 100).toFixed(2)}% worse than the oracle price of ${symbol}; the limit ${session === 'regular' ? '' : `outside regular hours `}is ${(limit / 100).toFixed(2)}%.`,
          ),
        );
      }
    }
    return findings;
  },
};

/** Outside the regular session prices are thin and moves are sharp: trade less, or not at all. */
export const offHoursGuard: Rule = {
  name: 'offHoursGuard',
  evaluate(ctx) {
    const market = marketFor(ctx);
    const trade = tradeOf(ctx);
    if (!market || !trade) return [];
    const registry = ctx.registry!;
    const info = marketSession(ctx.now);
    const { closedAction, maxPerTxPercent } = ctx.policy.stocks.offHours;
    const findings: Finding[] = [];
    if (info.calendarExpired) {
      findings.push(
        needsApproval(
          'MARKET_CALENDAR_EXPIRED',
          "The firewall's market holiday calendar has run out; update @accuard/policy.",
        ),
      );
    }
    for (const side of [trade.tokenIn, trade.tokenOut]) {
      if (side === 'native') continue;
      const entry = registry.get(side);
      if (!entry) continue;
      const open = info.session !== 'closed' && entry.tradable[info.session];
      if (!open && closedAction !== 'allow') {
        const message =
          info.session === 'closed'
            ? `The US market is closed (${info.date}); ${entry.symbol} has no live price.`
            : `Robinhood does not list ${entry.symbol} as tradable in the ${info.session} session.`;
        findings.push(
          closedAction === 'block'
            ? block('MARKET_CLOSED', message)
            : needsApproval('MARKET_CLOSED', message),
        );
      }
      if (info.session !== 'regular') {
        const config = ctx.tokenConfig(side);
        const amount =
          side === trade.tokenIn
            ? (trade.amountIn ?? trade.actualIn)
            : (trade.actualOut ?? trade.minOut);
        if (config && amount !== null) {
          const cap = (config.maxPerTx * BigInt(Math.round(maxPerTxPercent * 100))) / 10_000n;
          if (amount > cap) {
            findings.push(
              block(
                'OFF_HOURS_SIZE',
                `Outside regular hours a ${entry.symbol} trade may move at most ${maxPerTxPercent}% of the usual limit (${formatAmount(cap, side, config)}); this one moves ${formatAmount(amount, side, config)}.`,
              ),
            );
          }
        }
      }
    }
    return findings;
  },
};

/** A token that looks like a listed stock but is not at the listed address is a fake. */
export const fakeStockToken: Rule = {
  name: 'fakeStockToken',
  evaluate(ctx) {
    const market = marketFor(ctx);
    if (!market) return [];
    const registry = ctx.registry!;
    const findings: Finding[] = [];
    for (const token of touchedTokens(ctx)) {
      if (registry.get(token)) continue;
      const r = reading(market, token);
      if (!r) continue;
      const imitated = registry.imitated(r.symbol, r.name);
      const claimsRobinhood = r.name !== null && /robinhood ?token/i.test(r.name.normalize('NFKC'));
      if (imitated) {
        findings.push(
          block(
            'FAKE_STOCK_TOKEN',
            `${token} calls itself "${r.symbol}" / "${r.name}", like the listed ${imitated.symbol} token, but the real one is ${imitated.address}.`,
          ),
        );
      } else if (claimsRobinhood) {
        findings.push(
          block(
            'FAKE_STOCK_TOKEN',
            `${token} is named "${r.name}" but is not in the signed list of Robinhood stock tokens.`,
          ),
        );
      }
    }
    return findings;
  },
};

/** The owner says where they live; tokens they may not hold are not bought. */
export const eligibilityPolicy: Rule = {
  name: 'eligibilityPolicy',
  evaluate(ctx) {
    const market = marketFor(ctx);
    const trade = tradeOf(ctx);
    if (!market || !trade || trade.tokenOut === 'native') return [];
    const registry = ctx.registry!;
    const entry = registry.get(trade.tokenOut);
    if (!entry) return [];
    const restricted = new Set([
      ...registry.restrictedJurisdictions,
      ...ctx.policy.stocks.restrictedJurisdictions,
    ]);
    if (restricted.size === 0) return [];
    const where = ctx.policy.stocks.jurisdiction;
    if (where === null) {
      return [
        needsApproval(
          'JURISDICTION_UNDECLARED',
          `Some places may not hold stock tokens and the owner has not declared a jurisdiction; a human must confirm buying ${entry.symbol}.`,
        ),
      ];
    }
    if (restricted.has(where)) {
      return [
        block(
          'NOT_ELIGIBLE',
          `The owner declared jurisdiction ${where}, which may not acquire stock tokens such as ${entry.symbol} under this policy.`,
        ),
      ];
    }
    return [];
  },
};

/** Freshly launched tokens: Pons' snipe tax starts at 99%, and most launches are traps. */
export const launchpadGuard: Rule = {
  name: 'launchpadGuard',
  evaluate(ctx) {
    const market = marketFor(ctx);
    const trade = tradeOf(ctx);
    const { launchpad } = ctx.policy.stocks;
    if (!market || !trade || !launchpad.enabled || trade.tokenOut === 'native') return [];
    if (
      ctx.registry!.get(trade.tokenOut) ||
      ctx.policy.stocks.quoteFeeds.some((q) => q.token === trade.tokenOut)
    )
      return [];
    const r = reading(market, trade.tokenOut);
    if (!r || r.createdAt === null) {
      return [
        needsApproval(
          'LAUNCH_AGE_UNKNOWN',
          `Could not tell when ${trade.tokenOut} was created; a human must confirm buying it.`,
        ),
      ];
    }
    const findings: Finding[] = [];
    const age = market.blockTimestamp - r.createdAt;
    if (age < launchpad.minAgeSeconds) {
      findings.push(
        block(
          'LAUNCH_TOO_NEW',
          `${r.symbol ?? trade.tokenOut} was created ${age} s ago; buys wait until it is ${launchpad.minAgeSeconds} s old.`,
        ),
      );
    }
    const pay = trade.tokenIn;
    const config = ctx.tokenConfig(pay);
    const amount = trade.amountIn ?? trade.actualIn;
    if (config && amount !== null) {
      const cap = (config.maxPerTx * BigInt(Math.round(launchpad.maxPerTxPercent * 100))) / 10_000n;
      if (amount > cap) {
        findings.push(
          block(
            'LAUNCH_SIZE',
            `A buy of a launchpad token may spend at most ${launchpad.maxPerTxPercent}% of the usual limit (${formatAmount(cap, pay, config)}); this one spends ${formatAmount(amount, pay, config)}.`,
          ),
        );
      }
    }
    return findings;
  },
};

export const STOCK_RULES: readonly Rule[] = [
  stockMarketData,
  oraclePauseGuard,
  stalenessGuard,
  multiplierChangeGuard,
  priceDeviationGuard,
  offHoursGuard,
  fakeStockToken,
  eligibilityPolicy,
  launchpadGuard,
];
