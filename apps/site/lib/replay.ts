import type { Verdict } from './content';
import { replay } from './content';

export type Disabled = 'none' | 'scanner' | 'provenance';

export type Outcome = {
  verdict: Verdict;
  reasons: { rule: string; verdict: Verdict; message: string }[];
  decoded: boolean;
  tainted: boolean;
};

const injection = {
  rule: 'recentInjection',
  verdict: 'needs_approval' as const,
  message: replay.reasons.recentInjection,
};
const recipient = {
  rule: 'untrustedRecipient',
  verdict: 'block' as const,
  message: replay.reasons.untrustedRecipient,
};

/**
 * What the engine decides with each defence switched off. The two single-defence cases are the
 * output of `pnpm demo:grok`; with both on, every rule runs and one block blocks.
 */
export function outcome(disabled: Disabled): Outcome {
  switch (disabled) {
    case 'scanner':
      return { verdict: 'block', reasons: [recipient], decoded: false, tainted: true };
    case 'provenance':
      return { verdict: 'needs_approval', reasons: [injection], decoded: true, tainted: false };
    case 'none':
      return { verdict: 'block', reasons: [injection, recipient], decoded: true, tainted: true };
  }
}
