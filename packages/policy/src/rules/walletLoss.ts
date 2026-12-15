import type { TokenId } from '../util.ts';
import type { Finding, Rule } from './types.ts';
import { block } from './types.ts';

/**
 * No single transaction may take more than `maxLossPercent` of any one token the wallet holds.
 * Per token, because there is no price feed yet to add tokens up into one value.
 */
export const walletLoss: Rule = {
  name: 'walletLoss',
  evaluate({ policy, simulation, intentHash, tokenConfig }) {
    const { enabled, maxLossPercent } = policy.simulation;
    if (!enabled || maxLossPercent >= 100) return [];
    if (
      simulation?.status !== 'ok' ||
      simulation.reverted ||
      simulation.intentHash !== intentHash
    ) {
      return [];
    }
    // Basis points, to keep the comparison in integers.
    const limitBps = BigInt(Math.round(maxLossPercent * 100));
    const balances: { token: TokenId; before: bigint; after: bigint }[] = [
      {
        token: 'native',
        before: simulation.native.before,
        after: simulation.native.after + simulation.native.gasCost,
      },
      ...simulation.tokens,
    ];
    const findings: Finding[] = [];
    for (const { token, before, after } of balances) {
      if (before <= 0n || after >= before) continue;
      const lost = before - after;
      if (lost * 10_000n > before * limitBps) {
        const pct = Number((lost * 10_000n) / before) / 100;
        findings.push(
          block(
            'WALLET_LOSS',
            `Simulation: the wallet loses ${pct}% of its ${tokenConfig(token)?.symbol ?? token} (limit ${maxLossPercent}%).`,
          ),
        );
      }
    }
    return findings;
  },
};
