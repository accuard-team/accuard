import 'server-only';
import { z } from 'zod';
import { LIMITS, utf8Bytes } from '../lib/limits.ts';
import { LISTING_NAME } from './registry.ts';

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

const wallet = z
  .string()
  .trim()
  .regex(/^0x[0-9a-fA-F]{40}$/, 'address must be 0x followed by 40 hex characters');

export const challengeBody = z.strictObject({ address: wallet });

export const holderVerifyBody = z.strictObject({
  address: wallet,
  // An account's signature is 65 bytes; a contract wallet's can be longer.
  signature: z
    .string()
    .trim()
    .regex(/^0x([0-9a-fA-F]{2}){65,2048}$/, 'signature must be hex'),
});

const signature = z
  .string()
  .trim()
  .regex(/^0x([0-9a-fA-F]{2}){65,2048}$/, 'signature must be hex');

export const listingBody = z.strictObject({
  agent: wallet,
  name: z
    .string()
    .trim()
    .regex(
      LISTING_NAME,
      'name must be 1 to 60 letters, digits, spaces or plain punctuation, starting with a letter or digit',
    ),
});

export const listingSignBody = z.strictObject({ signature });

export const listingRemoveBody = z.strictObject({ agent: wallet });

/** What the state endpoints carry: everything this server keeps that must outlive a restart. */
export const stateBody = z.strictObject({
  version: z.literal(1),
  registry: z
    .array(
      z.strictObject({
        agent: wallet,
        name: z.string().regex(LISTING_NAME),
        owner: wallet,
        listedAt: z.number().int().nonnegative(),
        message: z.string().max(2000),
        signature,
      }),
    )
    .max(5000),
});

/** The most addresses a workspace's threat list holds. */
export const THREAT_LIST_MAX = 200;

export const packBody = z.strictObject({
  id: z.literal('threat-list'),
  on: z.boolean(),
  addresses: z
    .array(wallet)
    .max(THREAT_LIST_MAX, `the list holds at most ${THREAT_LIST_MAX} addresses`),
});

export function issues(error: z.ZodError): string[] {
  return error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message));
}
