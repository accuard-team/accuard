import type { Rule } from './types.ts';
import { block } from './types.ts';

/** Only tokens the owner listed may be moved, approved or bought. */
export const tokenAllowlist: Rule = {
  name: 'tokenAllowlist',
  evaluate({ analysis, tokenConfig }) {
    return analysis.tokensTouched
      .filter((token) => tokenConfig(token) === undefined)
      .map((token) => block('TOKEN_NOT_ALLOWED', `Token ${token} is not on the token allowlist.`));
  },
};
