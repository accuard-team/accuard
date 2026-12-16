import { createPublicKey, verify } from 'node:crypto';
import { skeleton } from '@accuard/provenance';
import { z } from 'zod';
import type { Address } from './util.ts';
import { canonicalize } from './util.ts';

/**
 * The canonical list of real stock tokens, signed. Anything that looks like a listed ticker but
 * is not at a listed address is a fake (rule `fakeStockToken`).
 *
 * Built from Robinhood's public asset API and Chainlink's feed directory by
 * scripts/build-registry.ts, then signed with Ed25519. The policy pins the public keys it
 * accepts, so a registry edited after signing, or signed by anyone else, is refused.
 */

const address = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((s) => s.toLowerCase() as Address);

export const registryPayloadSchema = z.strictObject({
  format: z.literal('stock-registry/1'),
  chainId: z.number().int().positive(),
  issuedAt: z.string().max(40),
  sources: z.array(z.string().max(300)).max(10),
  /**
   * Jurisdictions (ISO 3166 alpha-2) whose residents may not acquire these tokens, as decided by
   * whoever signs the registry. Robinhood's docs do not publish such a list.
   */
  restrictedJurisdictions: z.array(z.string().regex(/^[A-Z]{2}$/)).max(300),
  tokens: z
    .array(
      z.strictObject({
        symbol: z.string().min(1).max(20),
        name: z.string().max(200),
        isin: z.string().max(12).nullable(),
        address,
        /** Chainlink feed for the regular (24/5) price, if Chainlink lists one. */
        feed: address.nullable(),
        /** Chainlink 24/7 feed, if any. */
        feed247: address.nullable(),
        /** Sessions Robinhood marks the token tradable in. */
        tradable: z.strictObject({
          regular: z.boolean(),
          extended: z.boolean(),
          overnight: z.boolean(),
        }),
      }),
    )
    .max(5000),
});
export type RegistryPayload = z.infer<typeof registryPayloadSchema>;
export type RegistryToken = RegistryPayload['tokens'][number];

export const signedRegistrySchema = z.strictObject({
  payload: z.unknown(),
  signatures: z
    .array(
      z.strictObject({
        alg: z.literal('ed25519'),
        publicKey: z.string().regex(/^[0-9a-f]{64}$/),
        signature: z.string().regex(/^[0-9a-f]{128}$/),
      }),
    )
    .min(1)
    .max(8),
});

/** DER prefix that turns a raw 32-byte Ed25519 public key into SPKI. */
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

export function ed25519PublicKey(rawHex: string) {
  return createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(rawHex, 'hex')]),
    format: 'der',
    type: 'spki',
  });
}

/** The exact bytes that are signed: canonical JSON of the payload. */
export function registrySigningBytes(payload: unknown): Buffer {
  return Buffer.from(canonicalize(payload), 'utf8');
}

export class RegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RegistryError';
  }
}

export class StockRegistry {
  readonly chainId: number;
  readonly restrictedJurisdictions: ReadonlySet<string>;
  readonly issuedAt: string;
  readonly signedBy: string;
  readonly #byAddress = new Map<Address, RegistryToken>();
  /** Skeleton of each symbol and name, to spot look-alikes. */
  readonly #symbols = new Map<string, RegistryToken>();
  readonly #names = new Map<string, RegistryToken>();

  private constructor(payload: RegistryPayload, signedBy: string) {
    this.chainId = payload.chainId;
    this.restrictedJurisdictions = new Set(payload.restrictedJurisdictions);
    this.issuedAt = payload.issuedAt;
    this.signedBy = signedBy;
    for (const t of payload.tokens) {
      if (this.#byAddress.has(t.address))
        throw new RegistryError(`token listed twice: ${t.address}`);
      this.#byAddress.set(t.address, t);
      this.#symbols.set(tickerKey(t.symbol), t);
      this.#names.set(tickerKey(t.name), t);
    }
  }

  /**
   * Verify and load a signed registry. Throws `RegistryError` unless at least one signature is
   * valid and made by a key in `trustedKeys` (raw Ed25519 public keys, hex).
   */
  static load(raw: unknown, trustedKeys: readonly string[]): StockRegistry {
    const signed = signedRegistrySchema.safeParse(raw);
    if (!signed.success)
      throw new RegistryError(`registry file is malformed: ${signed.error.message}`);
    const bytes = registrySigningBytes(signed.data.payload);
    const trusted = new Set(trustedKeys.map((k) => k.toLowerCase()));
    const good = signed.data.signatures.find(
      (s) =>
        trusted.has(s.publicKey) &&
        verify(null, bytes, ed25519PublicKey(s.publicKey), Buffer.from(s.signature, 'hex')),
    );
    if (!good) throw new RegistryError('registry is not signed by a trusted key');
    const payload = registryPayloadSchema.safeParse(signed.data.payload);
    if (!payload.success)
      throw new RegistryError(`registry payload is malformed: ${payload.error.message}`);
    return new StockRegistry(payload.data, good.publicKey);
  }

  get(token: Address): RegistryToken | undefined {
    return this.#byAddress.get(token);
  }

  get size(): number {
    return this.#byAddress.size;
  }

  /**
   * The listed token that `symbol` or `name` imitates, if any, judged by how the text looks
   * (case, look-alike letters, spacing and punctuation ignored).
   */
  imitated(symbol: string | null, name: string | null): RegistryToken | undefined {
    if (symbol) {
      const hit = this.#symbols.get(tickerKey(symbol));
      if (hit) return hit;
    }
    if (name) {
      const hit = this.#names.get(tickerKey(name));
      if (hit) return hit;
    }
    return undefined;
  }
}

/** What a ticker or name looks like: skeleton, letters and digits only. */
export function tickerKey(text: string): string {
  return skeleton(text).replace(/[^\p{L}\p{N}]/gu, '');
}
