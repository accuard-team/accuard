import type { Analysis, Exposure, Flow } from './analyze.ts';
import type { ExpectedEffects } from './effects.ts';
import type { Intent, Policy } from './schema.ts';
import type { SimulationOk } from './simulation.ts';
import { simulatedInflows, simulatedOutflows } from './simulation.ts';
import type { Address, TokenId } from './util.ts';

const key = (to: Address, token: TokenId) => `${to}|${token}`;

/**
 * Fold what the simulation saw into the calldata analysis, so the existing rules (allowlists,
 * limits, provenance, new-address approval) judge what the transaction really does.
 *
 * Only ever adds: a recipient, an amount or an approval the calldata did not show. Nothing the
 * calldata showed is removed, except "cannot tell what this does", and only when the policy
 * allows a successful simulation to answer that.
 */
export function mergeSimulation(
  intent: Intent,
  analysis: Analysis,
  expected: ExpectedEffects,
  sim: SimulationOk,
  policy: Policy,
): Analysis {
  const agent = intent.from;
  const counterparties = new Set<Address>(analysis.counterparties);
  const tokensTouched = new Set<Address>(analysis.tokensTouched);
  const unboundedTo = new Set<Address>(analysis.unboundedTo);
  const exposures: Exposure[] = [...analysis.exposures];

  // Tokens paid into a swap go to pools nobody can list in advance. They count as the swap's
  // input, not as a payment to a new address, provided something came back.
  const swapInputs = new Set<TokenId>();
  for (const e of expected.effects)
    if (e.type === 'swap' && e.tokenIn !== null) swapInputs.add(e.tokenIn);
  const gotSomethingBack = simulatedInflows(sim).size > 0;

  const decodedFlows = new Map<string, Flow>();
  for (const f of analysis.flows) {
    const k = key(f.to, f.token);
    const prev = decodedFlows.get(k);
    decodedFlows.set(k, { ...f, amount: (prev?.amount ?? 0n) + f.amount });
  }
  const simFlows = new Map<string, Flow>();
  const largestRecipient = new Map<TokenId, { to: Address; amount: bigint }>();
  for (const t of sim.transfersOut) {
    if (t.to === agent) continue;
    if (swapInputs.has(t.token) && gotSomethingBack) continue;
    counterparties.add(t.to);
    if (t.token !== 'native') tokensTouched.add(t.token);
    const k = key(t.to, t.token);
    simFlows.set(k, {
      to: t.to,
      token: t.token,
      amount: (simFlows.get(k)?.amount ?? 0n) + t.amount,
    });
    const best = largestRecipient.get(t.token);
    if (!best || t.amount > best.amount)
      largestRecipient.set(t.token, { to: t.to, amount: t.amount });
  }

  // Per recipient and token, keep the larger of what calldata says and what the fork saw.
  const flows = new Map<string, Flow>(decodedFlows);
  for (const [k, f] of simFlows) {
    const prev = flows.get(k);
    if (!prev || f.amount > prev.amount) flows.set(k, f);
  }

  // Losses the calldata did not show become exposures, so the limits apply to them.
  const decodedSpend = new Map<TokenId, bigint>();
  for (const e of analysis.exposures) {
    if (e.kind === 'approval') continue;
    decodedSpend.set(e.token, (decodedSpend.get(e.token) ?? 0n) + e.amount);
  }
  for (const [token, lost] of simulatedOutflows(sim)) {
    const shown = decodedSpend.get(token) ?? 0n;
    if (lost > shown) {
      exposures.push({
        token,
        amount: lost - shown,
        counterparty: largestRecipient.get(token)?.to ?? intent.to ?? agent,
        kind: 'simulated',
      });
      if (token !== 'native') tokensTouched.add(token);
    }
  }

  // New spending rights, whether or not the calldata mentioned them.
  for (const a of sim.approvals) {
    if (a.after <= a.before || a.spender === agent) continue;
    counterparties.add(a.spender);
    tokensTouched.add(a.token);
    const k = key(a.spender, a.token);
    const granted = a.after - a.before;
    if ((flows.get(k)?.amount ?? 0n) < granted)
      flows.set(k, { to: a.spender, token: a.token, amount: granted });
    if (
      !analysis.exposures.some(
        (e) => e.kind === 'approval' && e.token === a.token && e.counterparty === a.spender,
      )
    ) {
      exposures.push({
        token: a.token,
        amount: granted,
        counterparty: a.spender,
        kind: 'approval',
      });
    }
  }
  for (const o of sim.operatorApprovals) {
    if (o.after && !o.before && o.operator !== agent) {
      counterparties.add(o.operator);
      unboundedTo.add(o.operator);
      tokensTouched.add(o.token);
    }
  }

  const undetermined =
    policy.simulation.resolvesUndetermined && !sim.reverted
      ? analysis.undetermined.filter((u) => !u.resolvable)
      : analysis.undetermined;

  return {
    ...analysis,
    exposures,
    counterparties: [...counterparties],
    tokensTouched: [...tokensTouched],
    undetermined,
    flows: [...flows.values()],
    unboundedTo: [...unboundedTo],
  };
}
