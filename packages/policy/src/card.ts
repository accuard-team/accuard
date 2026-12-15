import type { ExpectedEffects } from './effects.ts';
import { describeEffect } from './effects.ts';
import type { Intent, TokenPolicy } from './schema.ts';
import type { Simulation } from './simulation.ts';
import { simulatedInflows, simulatedOutflows } from './simulation.ts';
import type { TokenId } from './util.ts';

/**
 * What a human sees before approving: what the agent says, what the calldata says, and what the
 * simulation shows will happen. Plain lines, so it fits a Telegram message as well as a web page.
 */
export interface ApprovalCard {
  agentSays: string;
  expected: string[];
  willHappen: string[];
  /** Context a human should know before approving, such as an injection the agent just read. */
  warnings: string[];
}

function amount(value: bigint, token: TokenId, config: TokenPolicy | undefined): string {
  if (!config) return `${value} (base units) of ${token}`;
  const scale = 10n ** BigInt(config.decimals);
  const whole = value / scale;
  const frac = (value % scale).toString().padStart(config.decimals, '0').replace(/0+$/, '');
  return `${whole}${frac ? `.${frac}` : ''} ${config.symbol}`;
}

export function buildCard(
  intent: Intent,
  expected: ExpectedEffects,
  simulation: Simulation | undefined,
  tokenConfig: (t: TokenId) => TokenPolicy | undefined,
): ApprovalCard {
  const willHappen: string[] = [];
  if (simulation === undefined) {
    willHappen.push('Not simulated.');
  } else if (simulation.status === 'failed') {
    willHappen.push(`Simulation failed (${simulation.reason}).`);
  } else if (simulation.reverted) {
    willHappen.push(
      `The transaction fails${simulation.revertReason ? `: ${simulation.revertReason}` : ''}.`,
    );
  } else {
    for (const [token, lost] of simulatedOutflows(simulation)) {
      const to = [
        ...new Set(simulation.transfersOut.filter((t) => t.token === token).map((t) => t.to)),
      ];
      willHappen.push(
        `Wallet LOSES ${amount(lost, token, tokenConfig(token))}${to.length ? ` (to ${to.join(', ')})` : ''}.`,
      );
    }
    for (const [token, gained] of simulatedInflows(simulation)) {
      willHappen.push(`Wallet gains ${amount(gained, token, tokenConfig(token))}.`);
    }
    for (const a of simulation.approvals) {
      if (a.after > a.before) {
        willHappen.push(
          `New allowance: ${a.spender} may spend ${amount(a.after, a.token, tokenConfig(a.token))}.`,
        );
      }
    }
    for (const o of simulation.operatorApprovals) {
      if (o.after && !o.before)
        willHappen.push(`${o.operator} gets control of every ${o.token} token.`);
    }
    for (const n of simulation.nftTransfersOut) {
      willHappen.push(`NFT ${n.tokenId} of ${n.token} goes to ${n.to}.`);
    }
    if (willHappen.length === 0) willHappen.push('No balance or allowance changes.');
  }
  return {
    agentSays: intent.reason ?? '(no reason given)',
    expected: expected.effects.length > 0 ? expected.effects.map(describeEffect) : ['nothing'],
    willHappen,
    warnings: [],
  };
}
