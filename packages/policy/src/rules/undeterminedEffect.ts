import type { Rule } from './types.ts';

/**
 * Deny by default: if calldata cannot tell us what is at risk, the limits cannot be applied,
 * so the transaction is blocked or sent to a human, as the policy chooses.
 */
export const undeterminedEffect: Rule = {
  name: 'undeterminedEffect',
  evaluate({ analysis, policy }) {
    return analysis.undetermined.map(({ why }) => ({
      outcome: policy.undeterminedAmount,
      code: 'EFFECT_UNDETERMINED',
      message: `Cannot tell how much this puts at risk: ${why}.`,
    }));
  },
};
