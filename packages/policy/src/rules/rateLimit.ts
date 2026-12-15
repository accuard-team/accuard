import type { Rule } from './types.ts';
import { block } from './types.ts';

const MINUTE_MS = 60_000;

/**
 * At most N intents per minute. Every attempt counts, including blocked ones, so an attacker
 * cannot probe the rules at speed.
 */
export const rateLimit: Rule = {
  name: 'rateLimit',
  evaluate({ policy, store, now }) {
    if (!policy.rateLimit.enabled) return [];
    const recent = store.countAttemptsSince(policy.agentId, now - MINUTE_MS);
    if (recent >= policy.rateLimit.maxPerMinute) {
      return [
        block(
          'RATE_LIMITED',
          `${recent} intents in the last minute; the limit is ${policy.rateLimit.maxPerMinute}.`,
        ),
      ];
    }
    return [];
  },
};
