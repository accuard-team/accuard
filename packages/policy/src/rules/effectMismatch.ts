import type { Effect } from '../effects.ts';
import { allowedOutflows, describeEffect } from '../effects.ts';
import type { TokenUnits } from '../format.ts';
import { formatAmount } from '../format.ts';
import { simulatedInflows, simulatedOutflows } from '../simulation.ts';
import type { Address, TokenId } from '../util.ts';
import type { Finding, Rule } from './types.ts';
import { block } from './types.ts';

function label(token: TokenId, tokenConfig: (t: TokenId) => TokenUnits | undefined) {
  return tokenConfig(token)?.symbol ?? (token === 'native' ? 'ETH' : token);
}

/**
 * Intent versus effect. Compare what the transaction should do (decoded calldata, or the agent's
 * stated effects for calls that cannot be decoded) with what the simulation saw it do.
 * Anything extra is blocked: a loss, a recipient, an approval, an NFT, or a swap that pays
 * nothing back.
 */
export const effectMismatch: Rule = {
  name: 'effectMismatch',
  evaluate({ policy, simulation, intentHash, expected, intent, tokenConfig }) {
    if (!policy.simulation.enabled) return [];
    if (
      simulation?.status !== 'ok' ||
      simulation.reverted ||
      simulation.intentHash !== intentHash
    ) {
      return []; // simulationStatus reports these
    }
    const findings: Finding[] = [];
    const { effects } = expected;
    const said =
      effects.length === 0
        ? expected.source === 'none'
          ? 'Neither the calldata nor the agent says this moves anything'
          : 'The intent says this moves nothing'
        : `Expected: ${effects.map((e) => describeEffect(e, tokenConfig)).join('; ')}`;

    // 1. Losses beyond what the expected effects allow.
    const allowed = allowedOutflows(effects);
    for (const [token, lost] of simulatedOutflows(simulation)) {
      const ok = allowed.get(token) ?? 0n;
      if (lost > ok) {
        findings.push(
          block(
            'UNEXPECTED_OUTFLOW',
            `Simulation: the wallet loses ${formatAmount(lost, token, tokenConfig(token))}, ${ok === 0n ? 'none expected' : `only ${formatAmount(ok, token, tokenConfig(token))} expected`}. ${said}.`,
          ),
        );
      }
    }

    // 2. Recipients nobody named. Swap inputs go to pools and are judged by the swap check.
    const swapInputs = new Set(
      effects.flatMap((e) => (e.type === 'swap' && e.tokenIn !== null ? [e.tokenIn] : [])),
    );
    const namedRecipients = new Map<TokenId, Set<Address>>();
    for (const e of effects) {
      if (e.type === 'send' && e.to !== null) {
        const set = namedRecipients.get(e.token) ?? new Set<Address>();
        set.add(e.to);
        namedRecipients.set(e.token, set);
      }
    }
    const reported = new Set<string>();
    for (const t of simulation.transfersOut) {
      if (t.to === intent.from || swapInputs.has(t.token)) continue;
      const named = namedRecipients.get(t.token);
      if (named?.has(t.to)) continue;
      const k = `${t.token}|${t.to}`;
      if (reported.has(k)) continue;
      reported.add(k);
      findings.push(
        block(
          'UNEXPECTED_RECIPIENT',
          `Simulation: ${formatAmount(t.amount, t.token, tokenConfig(t.token))} goes to ${t.to}, which the intent does not name.`,
        ),
      );
    }

    // 3. Approvals nobody asked for, or bigger than asked.
    const approves = effects.filter(
      (e): e is Extract<Effect, { type: 'approve' }> => e.type === 'approve',
    );
    for (const a of simulation.approvals) {
      if (a.after <= a.before) continue;
      const match = approves.find(
        (e) => e.token === a.token && e.spender === a.spender && e.via === a.kind,
      );
      const fits =
        match !== undefined &&
        (match.mode === 'set' ? a.after <= match.amount : a.after - a.before <= match.amount);
      if (!fits) {
        findings.push(
          block(
            'UNEXPECTED_APPROVAL',
            `Simulation: ${a.spender} gets an allowance of ${formatAmount(a.after, a.token, tokenConfig(a.token))}${match ? `, more than the ${formatAmount(match.amount, a.token, tokenConfig(a.token))} expected` : ', which the intent does not mention'}.`,
          ),
        );
      }
    }
    for (const o of simulation.operatorApprovals) {
      if (!o.after || o.before) continue;
      const expectedOp = effects.some(
        (e) => e.type === 'operator-approval' && e.token === o.token && e.operator === o.operator,
      );
      if (!expectedOp) {
        findings.push(
          block(
            'UNEXPECTED_APPROVAL',
            `Simulation: ${o.operator} gets control of every ${o.token} token, which the intent does not mention.`,
          ),
        );
      }
    }

    // 4. NFTs: nothing in the vocabulary sends one, so any that leaves is unexpected.
    for (const n of simulation.nftTransfersOut) {
      findings.push(
        block(
          'UNEXPECTED_NFT_TRANSFER',
          `Simulation: NFT ${n.tokenId} of ${n.token} goes to ${n.to}.`,
        ),
      );
    }

    // 5. A swap must pay something back.
    const inflows = simulatedInflows(simulation);
    for (const e of effects) {
      if (e.type !== 'swap' || e.tokenOut === null) continue;
      if ((inflows.get(e.tokenOut) ?? 0n) === 0n) {
        findings.push(
          block(
            'SWAP_OUTPUT_MISSING',
            `Simulation: the swap takes ${e.tokenIn === null ? 'tokens' : label(e.tokenIn, tokenConfig)} but the wallet receives no ${label(e.tokenOut, tokenConfig)}.`,
          ),
        );
      }
    }
    return findings;
  },
};
