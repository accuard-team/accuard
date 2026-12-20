import type { Analysis } from '../analyze.ts';
import type { Action } from '../decode.ts';
import type { ExpectedEffects } from '../effects.ts';
import type { Intent, Policy, TokenPolicy } from '../schema.ts';
import type { MarketData } from '../market.ts';
import type { ProjectMatch } from '../projectRegistry.ts';
import type { StockRegistry } from '../registry.ts';
import type { Simulation } from '../simulation.ts';
import type { PolicyStore } from '../store.ts';
import type { Address, Hex, TokenId } from '../util.ts';
import type { ThreatFeed } from './threatFeed.ts';

/** A problem a rule found. A rule that finds nothing returns an empty list, which means "pass". */
export interface Finding {
  outcome: 'block' | 'needs_approval';
  /** Stable machine-readable code, e.g. `OVER_MAX_PER_TX`. */
  code: string;
  /** One plain sentence for the owner. */
  message: string;
}

export interface RuleContext {
  intent: Intent;
  /** Hash of the signed fields; a simulation must carry the same one. */
  intentHash: Hex;
  action: Action;
  /** Calldata analysis, with the simulation's findings folded in when there is one. */
  analysis: Analysis;
  /** What the transaction should do, from calldata or (for opaque calls) the agent's statement. */
  expected: ExpectedEffects;
  simulation: Simulation | undefined;
  /** Chain readings for the touched tokens, if the caller supplied them (stock rules). */
  market: MarketData | undefined;
  /** The verified stock registry, when the policy enables the stock rules. */
  registry: StockRegistry | null;
  policy: Policy;
  store: PolicyStore;
  /** Milliseconds since the Unix epoch. */
  now: number;
  tokenConfig(token: TokenId): TokenPolicy | undefined;
  /** Addresses the owner listed in the address allowlist. */
  allowedAddresses: ReadonlySet<Address>;
  /** Contracts the owner listed, with their permitted selectors (`null` = any selector). */
  allowedContracts: ReadonlyMap<Address, ReadonlySet<Hex> | null>;
  /**
   * The project-registry listing that lets `contract` be called, if the policy turns
   * `projects` on and the listing passes its filter. `expired` is true when a registry was
   * loaded but its snapshot is too old to count.
   */
  listedProject(contract: Address): ProjectMatch | undefined;
  projectRegistryExpired: boolean;
  /** Known-bad addresses, looked up locally. `undefined` when the engine was given no feed. */
  threatFeed: ThreatFeed | undefined;
}

export interface Rule {
  name: string;
  evaluate(ctx: RuleContext): Finding[];
}

export function block(code: string, message: string): Finding {
  return { outcome: 'block', code, message };
}

export function needsApproval(code: string, message: string): Finding {
  return { outcome: 'needs_approval', code, message };
}
