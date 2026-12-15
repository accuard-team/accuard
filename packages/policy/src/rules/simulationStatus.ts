import type { Rule } from './types.ts';
import { block } from './types.ts';

/**
 * The simulation must exist, belong to this exact intent, and have run to completion without
 * reverting. A missing or failed simulation is never read as "nothing happened".
 */
export const simulationStatus: Rule = {
  name: 'simulationStatus',
  evaluate({ policy, simulation, intentHash }) {
    if (!policy.simulation.enabled) return [];
    const onFailure = policy.simulation.onFailure;

    if (simulation === undefined) {
      return [
        {
          outcome: onFailure,
          code: 'SIMULATION_MISSING',
          message: 'No simulation was run for this transaction.',
        },
      ];
    }
    if (simulation.intentHash !== intentHash) {
      return [
        block('SIMULATION_MISMATCH', 'The simulation result belongs to a different transaction.'),
      ];
    }
    if (simulation.status === 'failed') {
      return [
        {
          outcome: onFailure,
          code: 'SIMULATION_FAILED',
          message: `The simulation did not finish (${simulation.reason}): ${simulation.message}`,
        },
      ];
    }
    if (simulation.reverted) {
      return [
        block(
          'SIMULATION_REVERTED',
          `The transaction fails when simulated${simulation.revertReason ? `: ${simulation.revertReason}` : ''}.`,
        ),
      ];
    }
    return [];
  },
};
