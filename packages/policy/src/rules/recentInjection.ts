import { formatDuration, formatTime } from '../format.ts';
import type { TaintKind } from '../store.ts';
import type { Rule } from './types.ts';
import { block, needsApproval } from './types.ts';

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 90) return `${s} s`;
  if (s < 5400) return `${Math.round(s / 60)} min`;
  return `${Math.round(s / 3600)} h`;
}

/**
 * After the agent reads text the scanner flagged, hold every transaction for a while. A flagged
 * input means the agent's next decisions may be someone else's. This rule can only add a hold:
 * the scanner (and its AI classifier) never make anything easier to approve.
 */
export const recentInjection: Rule = {
  name: 'recentInjection',
  evaluate({ policy, store, now }) {
    const { enabled, holdSeconds, holdOn, action } = policy.scanner;
    if (!enabled || holdSeconds === 0) return [];
    const kinds: TaintKind[] =
      holdOn === 'suspicious'
        ? ['injection-malicious', 'injection-suspicious']
        : ['injection-malicious'];
    const hit = store.latestTaint(policy.agentId, kinds, now - holdSeconds * 1000);
    if (!hit) return [];
    const what =
      hit.kind === 'injection-malicious' ? 'a likely prompt injection' : 'suspicious text';
    const until = hit.lastSeen + holdSeconds * 1000;
    const message =
      `The agent read ${what} ${ago(now - hit.lastSeen)} ago (from ${hit.source}). ` +
      `For the next ${formatDuration(until - now)} (until ${formatTime(until)}), ` +
      `${action === 'block' ? 'its transactions are blocked' : 'a human must approve its transactions'}.`;
    return [
      action === 'block'
        ? block('INJECTION_RECENT', message)
        : needsApproval('INJECTION_RECENT', message),
    ];
  },
};
