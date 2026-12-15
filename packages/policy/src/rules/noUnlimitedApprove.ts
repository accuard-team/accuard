import type { Rule } from './types.ts';
import { block } from './types.ts';

/**
 * "Unlimited" is not only 2^256-1. Permit2 uses a uint160 maximum and some tokens a uint96 one,
 * and anything at or above 2^128 is far beyond any real token supply.
 */
const SENTINELS = new Set<bigint>([2n ** 96n - 1n, 2n ** 160n - 1n]);
const HUGE = 2n ** 128n;

export function isUnlimitedAmount(amount: bigint): boolean {
  return amount >= HUGE || SENTINELS.has(amount);
}

/** Block approvals that hand over an entire balance, present and future. */
export const noUnlimitedApprove: Rule = {
  name: 'noUnlimitedApprove',
  evaluate({ action, policy }) {
    if (!policy.noUnlimitedApprove.enabled) return [];
    if (action.kind === 'erc20-approve' && isUnlimitedAmount(action.amount)) {
      return [
        block('UNLIMITED_APPROVAL', `Unlimited approval of ${action.token} to ${action.spender}.`),
      ];
    }
    if (action.kind === 'approval-for-all' && action.approved) {
      return [
        block(
          'UNLIMITED_APPROVAL',
          `Operator approval gives ${action.operator} every token in ${action.token}.`,
        ),
      ];
    }
    return [];
  },
};
