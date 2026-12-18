import 'server-only';
import type { PolicyTemplateDTO } from '../lib/types.ts';
import { loadPolicyText } from './workspace.ts';

/*
 * Policy templates. Each one takes the workspace's own policy (its agent, tokens and lists stay)
 * and changes a few rules. The result is text for the editor: nothing is applied until the owner
 * presses "Apply", and the engine validates it like any other policy.
 */

type Json = Record<string, unknown>;

interface Template {
  id: string;
  title: string;
  what: string;
  change: (policy: Json) => void;
}

const half = (amount: unknown): string =>
  typeof amount === 'string' ? (BigInt(amount) / 2n).toString() : '0';

const TEMPLATES: Template[] = [
  {
    id: 'half-caps',
    title: 'Half the caps',
    what: 'Halves every token’s per-transaction and daily cap, and lets nothing go to an untrusted recipient.',
    change(policy) {
      const tokens = Array.isArray(policy['tokens']) ? (policy['tokens'] as Json[]) : [];
      for (const token of tokens) {
        token['maxPerTx'] = half(token['maxPerTx']);
        token['dailyCap'] = half(token['dailyCap']);
        token['untrustedMaxPerTx'] = '0';
      }
    },
  },
  {
    id: 'known-only',
    title: 'Known addresses only',
    what: 'Turns on both allowlists and the unlimited-approval rule, and keeps a newly approved address on approval for a day.',
    change(policy) {
      policy['addressAllowlist'] = { ...(policy['addressAllowlist'] as Json), enabled: true };
      policy['contractAllowlist'] = { ...(policy['contractAllowlist'] as Json), enabled: true };
      policy['noUnlimitedApprove'] = { enabled: true };
      policy['newAddressDelay'] = { enabled: true, delaySeconds: 86_400 };
    },
  },
  {
    id: 'slow-and-careful',
    title: 'Slow and careful',
    what: 'At most five transactions a minute, holds on text the scanner finds suspicious, and blocks any amount it cannot work out.',
    change(policy) {
      policy['rateLimit'] = { enabled: true, maxPerMinute: 5 };
      policy['undeterminedAmount'] = 'block';
      policy['scanner'] = { ...(policy['scanner'] as Json), enabled: true, holdOn: 'suspicious' };
    },
  },
  {
    id: 'watch-only',
    title: 'Watch only',
    what: 'Shadow mode: every decision is logged, and the caller is told to allow. For trying a policy before it can stop anything.',
    change(policy) {
      policy['mode'] = 'shadow';
    },
  },
];

/** The templates, written out for this policy. One the engine would refuse is left out. */
export function templatesFor(policyText: string): PolicyTemplateDTO[] {
  const out: PolicyTemplateDTO[] = [];
  for (const template of TEMPLATES) {
    try {
      const policy = JSON.parse(policyText) as Json;
      template.change(policy);
      const text = JSON.stringify(policy, null, 2);
      loadPolicyText(text);
      out.push({ id: template.id, title: template.title, what: template.what, policyText: text });
    } catch {
      // This policy cannot take this template (for example, a rule it needs is missing).
    }
  }
  return out;
}

/** The templates' names and what they do, for visitors who cannot load them. */
export const templateList = (): { id: string; title: string; what: string }[] =>
  TEMPLATES.map(({ id, title, what }) => ({ id, title, what }));
