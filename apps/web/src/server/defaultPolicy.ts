import 'server-only';
import example from '../../../../packages/policy/policy.example.json' with { type: 'json' };
import { FORK_CHAIN_ID } from './simulation.ts';

/**
 * The policy a new workspace starts with: the repository's policy.example.json, for the chain
 * this server's fork copies (the simulator refuses an intent for any other chain). When this
 * server cannot simulate, simulation is switched off in it, because with `onFailure: "block"`
 * every transaction would otherwise be blocked for want of a simulation.
 */
export function defaultPolicyText(simulationAvailable: boolean): string {
  const onChain = { ...example, chainIds: [FORK_CHAIN_ID] };
  const policy = simulationAvailable
    ? onChain
    : { ...onChain, simulation: { ...onChain.simulation, enabled: false } };
  return `${JSON.stringify(policy, null, 2)}\n`;
}
