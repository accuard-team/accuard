import { AMOUNT_FIELDS, claimedUntrusted } from './trust.ts';
import type { Rule } from './types.ts';
import { needsApproval } from './types.ts';

/**
 * Provenance rule for amounts. If untrusted text chose how much to send, a human confirms it,
 * even to a trusted recipient. The spending limits still apply on top.
 */
export const untrustedAmount: Rule = {
  name: 'untrustedAmount',
  evaluate({ intent, policy, analysis }) {
    if (!policy.provenance.enabled) return [];
    const claim = claimedUntrusted(intent, AMOUNT_FIELDS);
    const moves = analysis.flows.some((f) => f.amount > 0n) || intent.value > 0n;
    if (!claim || !moves) return [];
    return [
      needsApproval(
        'UNTRUSTED_AMOUNT',
        `The agent reports the ${claim.field} came from untrusted input (${claim.source}), so a human must confirm it.`,
      ),
    ];
  },
};
