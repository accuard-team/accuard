import { keccak256 } from 'viem';
import type { Intent } from '../schema.ts';
import type { Address, Hex } from '../util.ts';
import type { RuleContext } from './types.ts';

type ProvenanceField = keyof NonNullable<Intent['provenance']>;

/** Fields whose value decides who receives funds or rights. */
export const RECIPIENT_FIELDS: readonly ProvenanceField[] = ['to', 'recipient', 'spender'];
export const AMOUNT_FIELDS: readonly ProvenanceField[] = ['amount', 'value'];

export type TrustLevel = 'owner' | 'approved' | 'untrusted';

export interface Trust {
  level: TrustLevel;
  /** Why the address is not trusted. Empty unless `level` is `untrusted`. */
  why: string[];
}

/** The first of `fields` that the agent itself reported as coming from untrusted input. */
export function claimedUntrusted(
  intent: Intent,
  fields: readonly ProvenanceField[],
): { field: ProvenanceField; source: string } | undefined {
  for (const field of fields) {
    const p = intent.provenance?.[field];
    if (p?.label === 'untrusted') return { field, source: p.source ?? 'unspecified source' };
  }
  return undefined;
}

/** The key calldata is remembered under: hash of the raw bytes, given as hex without `0x`. */
export function calldataTaintKey(hexWithout0x: string): Hex {
  return keccak256(`0x${hexWithout0x}`);
}

function ago(now: number, then: number): string {
  const minutes = Math.round((now - then) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 120) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

/**
 * How far the firewall trusts an address, from facts it holds itself. Agent-supplied labels can
 * only lower the result.
 *
 * - `owner`: the owner wrote it into the policy. Nothing in untrusted text changes that, because
 *   sending to the owner's own addresses cannot profit an attacker.
 * - `approved`: a human approved it, and it has not turned up in untrusted input since.
 * - `untrusted`: anything else, including addresses nobody has vouched for.
 */
export function trustOf(ctx: RuleContext, address: Address): Trust {
  if (ctx.allowedAddresses.has(address) || ctx.allowedContracts.has(address)) {
    return { level: 'owner', why: [] };
  }
  const { policy, store, now, intent } = ctx;
  const why: string[] = [];

  const claim = claimedUntrusted(intent, RECIPIENT_FIELDS);
  if (claim)
    why.push(`the agent reports the ${claim.field} came from untrusted input (${claim.source})`);

  const since = now - policy.provenance.taintWindowSeconds * 1000;
  const taint = store.getTaint(policy.agentId, 'address', address, since);
  const known = store.getKnownAddress(policy.agentId, address);

  if (taint && (!known || taint.lastSeen >= known.lastApprovedAt)) {
    why.push(`it appeared in untrusted input (${taint.source}) ${ago(now, taint.lastSeen)}`);
  }
  if (!known) why.push('it is not allowlisted and no human has approved it');

  return why.length === 0 ? { level: 'approved', why } : { level: 'untrusted', why };
}
