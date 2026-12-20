import type { Address } from '../util.ts';
import type { Rule } from './types.ts';

/** Precompiles and chain system contracts (including Arbitrum's 0x64-0xff range) live here. */
const SYSTEM_ADDRESS_MAX = 0xffffn;

/**
 * Every contract the transaction runs code in must be one the owner knows: a listed token, a
 * listed contract, an `allowedCallees` entry, a project-registry listing the policy accepts, or
 * the call's own target. Catches a "harmless"
 * contract that quietly calls or delegatecalls into something else.
 */
export const unknownCallee: Rule = {
  name: 'unknownCallee',
  evaluate({
    policy,
    simulation,
    intentHash,
    intent,
    allowedContracts,
    tokenConfig,
    listedProject,
  }) {
    const { enabled, unknownCallees, allowedCallees } = policy.simulation;
    if (!enabled || unknownCallees === 'ignore') return [];
    if (simulation?.status !== 'ok' || simulation.intentHash !== intentHash) return [];

    if (simulation.callees === null) {
      return [
        {
          outcome: unknownCallees,
          code: 'CALL_TRACE_UNAVAILABLE',
          message: 'The node gave no call trace, so the contracts this runs could not be checked.',
        },
      ];
    }
    const known = new Set<Address>([intent.from, ...allowedCallees]);
    if (intent.to !== null) known.add(intent.to);
    const unknown = simulation.callees.filter(
      (c) =>
        !known.has(c) &&
        !allowedContracts.has(c) &&
        listedProject(c) === undefined &&
        tokenConfig(c) === undefined &&
        BigInt(c) > SYSTEM_ADDRESS_MAX,
    );
    return [...new Set(unknown)].map((c) => ({
      outcome: unknownCallees,
      code: 'UNKNOWN_CALLEE',
      message: `Simulation: the transaction runs code in ${c}, which is not listed anywhere in the policy.`,
    }));
  },
};
