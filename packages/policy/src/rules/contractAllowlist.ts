import type { Rule } from './types.ts';
import { block } from './types.ts';

/**
 * Only contracts the owner listed may be called, and only with the selectors listed for them.
 * If the owner turned `policy.projects` on, a contract in the signed project registry may also
 * be called, through the functions its listing declares.
 */
export const contractAllowlist: Rule = {
  name: 'contractAllowlist',
  evaluate({ intent, action, policy, allowedContracts, listedProject, projectRegistryExpired }) {
    if (!policy.contractAllowlist.enabled) return [];
    if (action.kind === 'native-transfer') return [];
    if (action.kind === 'contract-creation' || intent.to === null) {
      return [block('CONTRACT_CREATION', 'Deploying a contract is not allowed.')];
    }
    // A direct call on a token contract is judged by the token allowlist instead.
    if ('token' in action && action.token === intent.to) return [];

    const selector = intent.data.slice(0, 10);
    const selectors = allowedContracts.get(intent.to);
    if (selectors === undefined) {
      // Not listed by the owner. A project-registry listing can stand in, for the functions it
      // declares and nothing else.
      const listing = listedProject(intent.to);
      if (!listing) {
        return [
          block(
            'CONTRACT_NOT_ALLOWED',
            projectRegistryExpired
              ? `Contract ${intent.to} is not on the contract allowlist, and the project registry snapshot has expired.`
              : `Contract ${intent.to} is not on the contract allowlist.`,
          ),
        ];
      }
      if (!listing.selectors.has(selector as `0x${string}`)) {
        return [
          block(
            'SELECTOR_NOT_LISTED',
            `Function ${selector} is not one that ${listing.project.name} declares for contract ${intent.to} in the project registry.`,
          ),
        ];
      }
      return [];
    }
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
