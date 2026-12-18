import type { Address } from '../util.ts';
import type { Rule } from './types.ts';
import { block, needsApproval } from './types.ts';

/** One match in a threat feed. The Accuard threat network's `LocalFilter` returns this shape. */
export interface ThreatHit {
  /** What kind of threat, such as `bad-address` or `fake-ticker`. */
  type: string;
  severity: string;
  /** The flagged party has objected and the dispute is open. */
  disputed: boolean;
  /** `exact`: the address is on the list. `probable`: a Bloom filter match, which can be wrong. */
  certainty: 'exact' | 'probable' | 'similar';
}

/**
 * A list of known-bad addresses that is looked up locally. The engine never sends an address
 * anywhere: whoever builds the feed (see accuard-threat-network) downloads a signed snapshot and
 * answers from it.
 */
export interface ThreatFeed {
  checkAddress(address: string, chainId: number): { flagged: boolean; hits: ThreatHit[] };
}

/**
 * Stop payments to addresses other firewalls have already seen attack.
 *
 * A confirmed, undisputed, exact match blocks. A Bloom filter match or a disputed flag might be
 * wrong, so it asks a human instead. Runs only when the engine was given a feed; an address the
 * feed does not know is not thereby safe, and every other rule still applies.
 */
export const threatFeed: Rule = {
  name: 'threatFeed',
  evaluate({ intent, analysis, threatFeed: feed }) {
    if (!feed) return [];
    const addresses = new Set<Address>(analysis.counterparties);
    // `to` is null for a contract creation.
    if (intent.to) addresses.add(intent.to);
    const findings = [];
    for (const address of addresses) {
      const result = feed.checkAddress(address, intent.chainId);
      if (!result.flagged || result.hits.length === 0) continue;
      const types = [...new Set(result.hits.map((h) => h.type))].join(', ');
      const certain = result.hits.some((h) => h.certainty === 'exact' && !h.disputed);
      findings.push(
        certain
          ? block('THREAT_FLAGGED', `${address} is flagged in the threat feed (${types}).`)
          : needsApproval(
              'THREAT_SUSPECTED',
              `${address} may be flagged in the threat feed (${types}): the match is not certain or is disputed.`,
            ),
      );
    }
    return findings;
  },
};
