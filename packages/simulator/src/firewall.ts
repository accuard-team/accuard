import { analyze, decodeIntent, hashIntent, intentSchema } from '@accuard/policy';
import type { Address, Decision, MarketData, PolicyEngine, Purpose } from '@accuard/policy';
import type { MarketReader } from './market.ts';
import type { Simulator } from './freshFork.ts';

export interface FirewallOptions {
  engine: PolicyEngine;
  /** Leave out to judge without simulating (the policy blocks if it requires simulation). */
  simulator?: Simulator;
  /** Reads stock-token and price-feed state. Needed when the policy enables the stock rules. */
  market?: MarketReader;
}

/**
 * Policy engine plus simulation and chain reads: parse, simulate on the fork and read the market
 * at the same time, then judge. The engine stays synchronous; all waiting happens here, outside
 * its database transaction.
 */
export class Firewall {
  #engine: PolicyEngine;
  #simulator: Simulator | undefined;
  #market: MarketReader | undefined;

  constructor(options: FirewallOptions) {
    this.#engine = options.engine;
    this.#simulator = options.simulator;
    this.#market = options.market;
  }

  get engine(): PolicyEngine {
    return this.#engine;
  }

  /**
   * Judge `raw`. Pass `purpose: 'check'` when the caller will not send it: the decision is then
   * logged as a check, which can never be approved or executed.
   */
  async check(raw: unknown, options: { purpose?: Purpose } = {}): Promise<Decision> {
    const purpose = options.purpose ?? 'send';
    const parsed = intentSchema.safeParse(raw);
    // Invalid intents are blocked by the engine without simulating or reading anything.
    if (!parsed.success) return this.#engine.evaluate(raw, { purpose });
    const intent = parsed.data;

    // Read what calldata and the agent's statement point at while the simulation runs.
    const firstPlan = this.#engine.marketPlan(raw);
    const firstRead = firstPlan && this.#market ? this.#market.read(firstPlan) : undefined;
    const simulation =
      this.#simulator && this.#engine.policy.simulation.enabled
        ? await this.#simulator.simulate(intent, hashIntent(intent), this.#watchList(intent))
        : undefined;
    let market: MarketData | undefined = await firstRead;

    // The simulation may show tokens the calldata hid (a router that pays out something else).
    // Read again, at one block, if so: mixing two blocks' readings would be inconsistent.
    if (market && simulation && this.#market) {
      const plan = this.#engine.marketPlan(raw, { simulation });
      if (plan && !samePlan(plan, firstPlan!)) market = await this.#market.read(plan);
    }
    return this.#engine.evaluate(raw, { simulation, market, purpose });
  }

  #watchList(intent: ReturnType<typeof intentSchema.parse>): Address[] {
    const watch = new Set<Address>();
    for (const t of this.#engine.policy.tokens) if (t.address !== 'native') watch.add(t.address);
    for (const t of analyze(intent, decodeIntent(intent)).tokensTouched) watch.add(t);
    for (const e of intent.statedEffects ?? []) {
      if (e.type === 'send' && e.token !== 'native') watch.add(e.token);
      if (e.type === 'approve') watch.add(e.token);
      if (e.type === 'swap') {
        if (e.tokenIn !== 'native') watch.add(e.tokenIn);
        if (e.tokenOut !== 'native') watch.add(e.tokenOut);
      }
    }
    return [...watch];
  }
}

function samePlan(
  a: { tokens: Address[]; feeds: Address[]; creation: Address[] },
  b: { tokens: Address[]; feeds: Address[]; creation: Address[] },
): boolean {
  const key = (p: typeof a) => JSON.stringify([p.tokens, p.feeds, [...p.creation].sort()]);
  return key(a) === key(b);
}
