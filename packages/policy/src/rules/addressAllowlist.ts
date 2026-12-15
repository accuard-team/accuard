import type { Rule } from './types.ts';
import { block } from './types.ts';

/**
 * Funds and spending rights may only go to addresses the owner listed. A listed contract counts
 * too, so approving an allowlisted router does not need a second entry.
 */
export const addressAllowlist: Rule = {
  name: 'addressAllowlist',
  evaluate({ analysis, policy, allowedAddresses, allowedContracts }) {
    if (!policy.addressAllowlist.enabled) return [];
    return analysis.counterparties
      .filter((address) => !allowedAddresses.has(address) && !allowedContracts.has(address))
      .map((address) =>
        block('ADDRESS_NOT_ALLOWED', `Recipient ${address} is not on the address allowlist.`),
      );
  },
};
