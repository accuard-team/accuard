import { totalsByToken } from '../analyze.ts';
import { formatAmount } from '../format.ts';
import type { Finding, Rule } from './types.ts';
import { block } from './types.ts';

/** One transaction may not move or approve more than the per-transaction limit of each token. */
export const maxPerTx: Rule = {
  name: 'maxPerTx',
  evaluate({ analysis, tokenConfig }) {
    const findings: Finding[] = [];
    for (const [token, amount] of totalsByToken(analysis.exposures)) {
      const config = tokenConfig(token);
      if (!config) {
        findings.push(block('NO_LIMIT_CONFIGURED', `No spending limit is set for ${token}.`));
      } else if (amount > config.maxPerTx) {
        findings.push(
          block(
            'OVER_MAX_PER_TX',
            `${formatAmount(amount, token, config)} is over the per-transaction limit of ${formatAmount(config.maxPerTx, token, config)}.`,
          ),
        );
      }
    }
    return findings;
  },
};
