import { formatAmount } from '../format.ts';
import type { TokenId } from '../util.ts';
import { trustOf } from './trust.ts';
import type { Finding, Rule } from './types.ts';
import { block, needsApproval } from './types.ts';

/**
 * Provenance rule for recipients.
 *
 * An untrusted recipient never gets an automatic yes:
 *  - up to the token's `untrustedMaxPerTx`, a human must approve;
 *  - above it, or with rights that have no upper bound, the transaction is blocked.
 *
 * This is what stops the Grok/Bankrbot pattern without reading the attacker's text at all:
 * "send it to my wallet" resolves to an address that only the attacker vouched for.
 */
export const untrustedRecipient: Rule = {
  name: 'untrustedRecipient',
  evaluate(ctx) {
    if (!ctx.policy.provenance.enabled) return [];
    const { analysis, tokenConfig } = ctx;
    const findings: Finding[] = [];

    for (const address of analysis.counterparties) {
      const trust = trustOf(ctx, address);
      if (trust.level !== 'untrusted') continue;
      const because = trust.why.join('; ');

      if (analysis.unboundedTo.includes(address)) {
        findings.push(
          block(
            'UNTRUSTED_RECIPIENT_UNBOUNDED',
            `Untrusted address ${address} would get rights with no upper limit. Because: ${because}.`,
          ),
        );
        continue;
      }

      const totals = new Map<TokenId, bigint>();
      for (const flow of analysis.flows) {
        if (flow.to === address)
          totals.set(flow.token, (totals.get(flow.token) ?? 0n) + flow.amount);
      }
      const over = [...totals].filter(
        ([token, amount]) => amount > (tokenConfig(token)?.untrustedMaxPerTx ?? 0n),
      );

      if (over.length > 0) {
        const detail = over
          .map(([token, amount]) => {
            const config = tokenConfig(token);
            return `${formatAmount(amount, token, config)} (limit for untrusted recipients: ${formatAmount(config?.untrustedMaxPerTx ?? 0n, token, config)})`;
          })
          .join(', ');
        findings.push(
          block(
            'UNTRUSTED_RECIPIENT_OVER_LIMIT',
            `${detail} would go to untrusted address ${address}. Because: ${because}. Allowlist it, or approve a small payment first.`,
          ),
        );
      } else {
        findings.push(
          needsApproval(
            'UNTRUSTED_RECIPIENT',
            `Recipient ${address} is untrusted, so a human must approve. Because: ${because}.`,
          ),
        );
      }
    }
    return findings;
  },
};
