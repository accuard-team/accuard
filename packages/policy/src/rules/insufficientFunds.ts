import { NATIVE_UNITS, formatAmount } from '../format.ts';
import type { Rule } from './types.ts';
import { block } from './types.ts';

/**
 * The wallet must hold the value it sends plus gas. The simulator tops up a wallet that cannot
 * pay so the transaction can still be run and judged; this rule is what keeps that top-up from
 * hiding the plain answer: there is not enough ETH.
 */
export const insufficientFunds: Rule = {
  name: 'insufficientFunds',
  evaluate({ intent, simulation, intentHash, tokenConfig }) {
    if (simulation?.status !== 'ok' || simulation.intentHash !== intentHash) return [];
    const held = simulation.native.balance ?? simulation.native.before;
    const gas = simulation.native.gasCost;
    if (held >= intent.value + gas) return [];
    const units = tokenConfig('native') ?? NATIVE_UNITS;
    const fmt = (v: bigint) => formatAmount(v, 'native', units);
    const needs =
      intent.value > 0n
        ? `this needs ${fmt(intent.value)} plus gas`
        : `this needs about ${fmt(gas)} for gas`;
    return [block('INSUFFICIENT_FUNDS', `The wallet holds ${fmt(held)}; ${needs}.`)];
  },
};
