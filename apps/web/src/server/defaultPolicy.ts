import 'server-only';
import example from '../../../../packages/policy/policy.example.json' with { type: 'json' };

/**
 * The policy a new workspace starts with: the repository's policy.example.json. When this server
 * cannot simulate, simulation is switched off in it, because with `onFailure: "block"` every
 * transaction would otherwise be blocked for want of a simulation.
 */
export function defaultPolicyText(simulationAvailable: boolean): string {
  const policy = simulationAvailable
    ? example
    : { ...example, simulation: { ...example.simulation, enabled: false } };
  return `${JSON.stringify(policy, null, 2)}\n`;
}
