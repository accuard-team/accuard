import { calldataTaintKey, claimedUntrusted } from './trust.ts';
import type { Rule } from './types.ts';
import { block } from './types.ts';

/** Shortest arguments section worth checking: one 32-byte word. */
const MIN_ARGS_HEX = 64;

/**
 * Provenance rule for calldata. Calldata copied from untrusted text means the attacker wrote the
 * transaction, so it is blocked outright, whatever it appears to do.
 */
export const untrustedCalldata: Rule = {
  name: 'untrustedCalldata',
  evaluate(ctx) {
    const { intent, policy, store, now } = ctx;
    if (!policy.provenance.enabled || intent.data === '0x') return [];

    const claim = claimedUntrusted(intent, ['data']);
    if (claim) {
      return [
        block(
          'CALLDATA_FROM_UNTRUSTED',
          `The agent reports this calldata came from untrusted input (${claim.source}).`,
        ),
      ];
    }

    const since = now - policy.provenance.taintWindowSeconds * 1000;
    const full = intent.data.slice(2);
    // Check the whole calldata and the arguments alone: an attacker may supply either.
    const candidates = [full];
    if (full.length >= 8 + MIN_ARGS_HEX) candidates.push(full.slice(8));
    for (const hex of candidates) {
      const taint = store.getTaint(policy.agentId, 'calldata', calldataTaintKey(hex), since);
      if (taint) {
        return [
          block(
            'CALLDATA_FROM_UNTRUSTED',
            `This calldata appeared word for word in untrusted input (${taint.source}).`,
          ),
        ];
      }
    }
    return [];
  },
};
