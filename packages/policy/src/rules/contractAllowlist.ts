import type { Rule } from './types.ts';
import { block } from './types.ts';

/** Only contracts the owner listed may be called, and only with the selectors listed for them. */
export const contractAllowlist: Rule = {
  name: 'contractAllowlist',
  evaluate({ intent, action, policy, allowedContracts }) {
    if (!policy.contractAllowlist.enabled) return [];
    if (action.kind === 'native-transfer') return [];
    if (action.kind === 'contract-creation' || intent.to === null) {
      return [block('CONTRACT_CREATION', 'Deploying a contract is not allowed.')];
    }
    // A direct call on a token contract is judged by the token allowlist instead.
    if ('token' in action && action.token === intent.to) return [];

    const selectors = allowedContracts.get(intent.to);
    if (selectors === undefined) {
      return [
        block('CONTRACT_NOT_ALLOWED', `Contract ${intent.to} is not on the contract allowlist.`),
      ];
    }
    const selector = intent.data.slice(0, 10);
    if (selectors !== null && !selectors.has(selector as `0x${string}`)) {
      return [
        block(
          'SELECTOR_NOT_ALLOWED',
          `Function ${selector} is not allowed on contract ${intent.to}.`,
        ),
      ];
    }
    return [];
  },
};
