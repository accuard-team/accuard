import 'server-only';
import { z } from 'zod';
import { LIMITS, utf8Bytes } from '../lib/limits.ts';

const boundedText = (maxBytes: number, what: string) =>
  z
    .string()
    .min(1, `${what} is empty`)
    .refine((s) => utf8Bytes(s) <= maxBytes, `${what} is larger than ${maxBytes / 1024} KiB`);

const source = z
  .string()
  .trim()
  .min(1, 'source is empty')
  .max(LIMITS.sourceChars, `source is longer than ${LIMITS.sourceChars} characters`);

export const scanBody = z.strictObject({
  text: boundedText(LIMITS.textBytes, 'text'),
  source: source.default('pasted text'),
  useSession: z.boolean().default(false),
});

export const untrustedBody = z.strictObject({
  text: boundedText(LIMITS.textBytes, 'text'),
  source,
});

export const policyBody = z.strictObject({
  policyText: boundedText(LIMITS.policyBytes, 'policy'),
  apply: z.boolean().default(false),
});

/**
 * The transaction form. Sizes and shapes only: whether the values make sense is the engine's
 * call, and it explains what is wrong in its own words.
 */
export const checkBody = z.strictObject({
  to: z.string().trim().max(100, 'to is too long').nullable(),
  value: z.string().trim().max(80, 'value is too long').default('0'),
  data: z
    .string()
    .trim()
    .max(LIMITS.calldataChars, `calldata is longer than ${LIMITS.calldataChars} characters`)
    .default('0x'),
  reason: z.string().max(LIMITS.reasonChars).optional(),
  token: z.string().trim().max(100).optional(),
  amount: z.string().trim().max(80).optional(),
  simulate: z.boolean().default(false),
});

export const approveBody = z.strictObject({
  seq: z.number().int().positive().max(1_000_000_000),
  approved: z.boolean(),
});

export function issues(error: z.ZodError): string[] {
  return error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message));
}
