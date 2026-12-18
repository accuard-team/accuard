import { totalsByToken } from '../analyze.ts';
import { formatAmount } from '../format.ts';
import type { Finding, Rule } from './types.ts';
import { block } from './types.ts';

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Total spend of each token over any rolling 24 hours may not pass its daily cap. */
export const dailyCap: Rule = {
  name: 'dailyCap',
  evaluate({ analysis, policy, store, now, tokenConfig }) {
    const findings: Finding[] = [];
    for (const [token, amount] of totalsByToken(analysis.exposures)) {
      const config = tokenConfig(token);
      if (!config) continue; // maxPerTx already blocks tokens with no limit
      const spent = store.spentSince(policy.agentId, token, now - DAY_MS);
      if (spent + amount > config.dailyCap) {
        findings.push(
          block(
            'OVER_DAILY_CAP',
            `${formatAmount(spent, token, config)} already spent in the last 24h; ${formatAmount(amount, token, config)} more would pass the daily cap of ${formatAmount(config.dailyCap, token, config)}.`,
          ),
        );
      }
    }
    return findings;
  },
};
