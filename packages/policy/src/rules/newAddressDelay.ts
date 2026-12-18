import { formatDuration, formatTime } from '../format.ts';
import type { Finding, Rule } from './types.ts';
import { needsApproval } from './types.ts';

/**
 * The first payment to an address needs a human. After approval, the address stays under review
 * for `delaySeconds` more. Addresses the owner wrote into the policy are already vetted.
 */
export const newAddressDelay: Rule = {
  name: 'newAddressDelay',
  evaluate({ analysis, policy, store, now, allowedAddresses, allowedContracts }) {
    if (!policy.newAddressDelay.enabled) return [];
    const findings: Finding[] = [];
    for (const address of analysis.counterparties) {
      if (allowedAddresses.has(address) || allowedContracts.has(address)) continue;
      const known = store.getKnownAddress(policy.agentId, address);
      if (!known) {
        findings.push(
          needsApproval('NEW_ADDRESS', `First time sending to ${address}. A human must approve.`),
        );
      } else if (now < known.firstApprovedAt + policy.newAddressDelay.delaySeconds * 1000) {
        const until = known.firstApprovedAt + policy.newAddressDelay.delaySeconds * 1000;
        findings.push(
          needsApproval(
            'ADDRESS_IN_DELAY',
            `${address} was approved recently. For the next ${formatDuration(until - now)} (until ${formatTime(until)}), a human must approve payments to it.`,
          ),
        );
      }
    }
    return findings;
  },
};
