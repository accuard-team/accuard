import { analyze, decodeIntent, hashIntent, intentSchema } from '@drawlet/policy';
import type { Address, Decision, PolicyEngine } from '@drawlet/policy';
import type { AnvilSimulator } from './simulator.ts';

export interface FirewallOptions {
  engine: PolicyEngine;
  simulator: AnvilSimulator;
}

/**
 * Policy engine plus simulation: parse, simulate on the fork, then judge. The engine stays
 * synchronous; all waiting happens here, outside its database transaction.
 */
export class Firewall {
  #engine: PolicyEngine;
  #simulator: AnvilSimulator;

  constructor(options: FirewallOptions) {
    this.#engine = options.engine;
    this.#simulator = options.simulator;
  }

  get engine(): PolicyEngine {
    return this.#engine;
  }

  async check(raw: unknown): Promise<Decision> {
    const parsed = intentSchema.safeParse(raw);
    // Invalid intents are blocked by the engine without simulating anything.
    if (!parsed.success || !this.#engine.policy.simulation.enabled)
      return this.#engine.evaluate(raw);

    const intent = parsed.data;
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

    const simulation = await this.#simulator.simulate(intent, hashIntent(intent), [...watch]);
    return this.#engine.evaluate(raw, { simulation });
  }
}
