import { readFileSync, statSync } from 'node:fs';
import type { Policy } from './schema.ts';
import { formatIssues, policySchema } from './schema.ts';
import type { Hex } from './util.ts';
import { hashCanonical } from './util.ts';

export interface LoadedPolicy {
  policy: Policy;
  /** Hash of the policy's contents. Every decision records the version it was made under. */
  version: Hex;
}

export class PolicyError extends Error {
  issues: string[];
  constructor(message: string, issues: string[] = []) {
    super(issues.length > 0 ? `${message}\n  - ${issues.join('\n  - ')}` : message);
    this.name = 'PolicyError';
    this.issues = issues;
  }
}

/**
 * Validate a policy object. Unknown keys are rejected, not ignored: a typo such as `maxPerTX`
 * must fail loudly instead of silently leaving a limit unset.
 */
export function parsePolicy(raw: unknown): LoadedPolicy {
  const result = policySchema.safeParse(raw);
  if (!result.success) throw new PolicyError('Policy is not valid', formatIssues(result.error));
  return { policy: result.data, version: hashCanonical(result.data) };
}

/** Load a policy from disk. Refuses a file that other users on the machine could edit. */
export function loadPolicyFile(path: string): LoadedPolicy {
  const mode = statSync(path).mode;
  if ((mode & 0o022) !== 0) {
    throw new PolicyError(
      `Policy file ${path} is writable by group or others. Run: chmod 600 "${path}"`,
    );
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new PolicyError(`Policy file ${path} is not valid JSON: ${(error as Error).message}`);
  }
  return parsePolicy(raw);
}
