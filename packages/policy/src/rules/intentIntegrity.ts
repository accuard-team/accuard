import { formatAmount } from '../format.ts';
import type { Finding, Rule } from './types.ts';
import { block } from './types.ts';

/**
 * Basic sanity of the intent itself: right chain, right wallet, and the agent's own description
 * of the transaction matches what the calldata really does.
 */
export const intentIntegrity: Rule = {
  name: 'intentIntegrity',
  evaluate({ intent, policy, analysis, tokenConfig }) {
    const findings: Finding[] = [];

    if (!policy.chainIds.includes(intent.chainId)) {
      findings.push(block('WRONG_CHAIN', `Chain ${intent.chainId} is not in this policy.`));
    }
    if (intent.from !== policy.agentAddress) {
      findings.push(
        block('WRONG_SENDER', `Sender ${intent.from} is not this policy's agent wallet.`),
      );
    }
    // On a smart account, a call to itself can change owners, modules or guards.
    if (intent.to === intent.from && intent.data !== '0x') {
      findings.push(block('SELF_CALL', 'The wallet is calling itself with calldata.'));
    }

    const { primary } = analysis;
    if (intent.token !== undefined && intent.token !== primary?.token) {
      findings.push(
        block(
          'DECLARED_TOKEN_MISMATCH',
          `The agent says this moves ${intent.token}, but the calldata moves ${primary?.token ?? 'something that cannot be read'}.`,
        ),
      );
    }
    if (intent.amount !== undefined && intent.amount !== primary?.amount) {
      findings.push(
        block(
          'DECLARED_AMOUNT_MISMATCH',
          `The agent says the amount is ${primary ? formatAmount(intent.amount, primary.token, tokenConfig(primary.token)) : intent.amount}, but the calldata says ${primary ? formatAmount(primary.amount, primary.token, tokenConfig(primary.token)) : 'something that cannot be read'}.`,
        ),
      );
    }
    return findings;
  },
};
