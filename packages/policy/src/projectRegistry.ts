import { verify } from 'node:crypto';
import { z } from 'zod';
import {
  RegistryError,
  ed25519PublicKey,
  registrySigningBytes,
  signedRegistrySchema,
} from './registry.ts';
import type { Address, Hex } from './util.ts';

/**
 * The Accuard project registry: contracts whose owners applied, proved who they are, and were
 * checked on the chain. Built and signed in github.com/accuard-team/accuard-registry.
 *
 * A listing says who a contract is and which of its functions an agent is meant to call. It is
 * not a promise that the contract is safe, and it never moves funds on its own: an owner has to
 * turn `policy.projects` on, and then a listed contract only stands in for an entry in the
 * contract allowlist. It does not become a trusted recipient or spender, and limits, provenance,
 * the threat feed and simulation all still apply.
 */

const address = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((s) => s.toLowerCase() as Address);

const hash = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform((s) => s.toLowerCase() as Hex);

export const PROJECT_TIERS = ['listed', 'reviewed'] as const;
export type ProjectTier = (typeof PROJECT_TIERS)[number];

export const PROJECT_CATEGORIES = [
  'dex',
  'lending',
  'bridge',
  'token',
  'launchpad',
  'payments',
  'wallet',
  'infrastructure',
  'other',
] as const;
export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];

export const projectRegistryPayloadSchema = z.strictObject({
  format: z.literal('project-registry/1'),
  chainId: z.number().int().positive(),
  /** Goes up by one with every signed snapshot, so an older file can be told from a newer one. */
  sequence: z.number().int().min(1),
  issuedAt: z.iso.datetime(),
  /** After this the snapshot counts for nothing: a firewall that cannot refresh fails closed. */
  expiresAt: z.iso.datetime(),
  projects: z
    .array(
      z.strictObject({
        slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/),
        name: z.string().min(1).max(80),
        category: z.enum(PROJECT_CATEGORIES),
        website: z.string().max(200),
        /** `listed`: the automated checks passed. `reviewed`: a person also reviewed it. */
        tier: z.enum(PROJECT_TIERS),
        /** A suspended project stays in the file, so its name shows, but allows nothing. */
        status: z.enum(['active', 'suspended']),
        contracts: z
          .array(
            z.strictObject({
              address,
              label: z.string().max(100),
              /** keccak256 of the code at `address` when the snapshot was signed. */
              codeHash: hash,
              /** The EIP-1967 implementation behind a proxy, and its code hash. */
              implementation: address.nullable(),
              implementationCodeHash: hash.nullable(),
              /** The functions an agent is meant to call. Nothing else is allowed by a listing. */
              functions: z
                .array(
                  z.strictObject({
                    selector: z
                      .string()
                      .regex(/^0x[0-9a-fA-F]{8}$/)
                      .transform((s) => s.toLowerCase() as Hex),
                    signature: z.string().max(300),
                    description: z.string().max(300),
                  }),
                )
                .max(64),
            }),
          )
          .min(1)
          .max(64),
      }),
    )
    .max(5000),
});
export type ProjectRegistryPayload = z.infer<typeof projectRegistryPayloadSchema>;
export type RegistryProject = ProjectRegistryPayload['projects'][number];
export type RegistryContract = RegistryProject['contracts'][number];

/** What the owner accepts from the registry. Mirrors `policy.projects`. */
export interface ProjectFilter {
  minTier: ProjectTier;
  /** Empty means any category. */
  categories: readonly string[];
  /** Project slugs. Empty means any project. */
  projects: readonly string[];
}

export interface ProjectMatch {
  project: RegistryProject;
  contract: RegistryContract;
  selectors: ReadonlySet<Hex>;
}

export class ProjectRegistry {
  readonly chainId: number;
  readonly sequence: number;
  readonly issuedAt: string;
  readonly expiresAt: string;
  readonly signedBy: string;
  readonly #expiresAtMs: number;
  readonly #byAddress = new Map<Address, ProjectMatch>();
  readonly #projects: readonly RegistryProject[];

  private constructor(payload: ProjectRegistryPayload, signedBy: string) {
    this.chainId = payload.chainId;
    this.sequence = payload.sequence;
    this.issuedAt = payload.issuedAt;
    this.expiresAt = payload.expiresAt;
    this.signedBy = signedBy;
    this.#expiresAtMs = Date.parse(payload.expiresAt);
    this.#projects = payload.projects;
    const slugs = new Set<string>();
    for (const project of payload.projects) {
      if (slugs.has(project.slug)) throw new RegistryError(`project listed twice: ${project.slug}`);
      slugs.add(project.slug);
      for (const contract of project.contracts) {
        if (this.#byAddress.has(contract.address))
          throw new RegistryError(`contract listed twice: ${contract.address}`);
        this.#byAddress.set(contract.address, {
          project,
          contract,
          selectors: new Set(contract.functions.map((f) => f.selector)),
        });
      }
    }
  }

  /**
   * Verify and load a signed project registry. Throws `RegistryError` unless at least one
   * signature is valid and made by a key in `trustedKeys` (raw Ed25519 public keys, hex).
   */
  static load(raw: unknown, trustedKeys: readonly string[]): ProjectRegistry {
    const signed = signedRegistrySchema.safeParse(raw);
    if (!signed.success)
      throw new RegistryError(`project registry file is malformed: ${signed.error.message}`);
    const bytes = registrySigningBytes(signed.data.payload);
    const trusted = new Set(trustedKeys.map((k) => k.toLowerCase()));
    const good = signed.data.signatures.find(
      (s) =>
        trusted.has(s.publicKey) &&
        verify(null, bytes, ed25519PublicKey(s.publicKey), Buffer.from(s.signature, 'hex')),
    );
    if (!good) throw new RegistryError('project registry is not signed by a trusted key');
    const payload = projectRegistryPayloadSchema.safeParse(signed.data.payload);
    if (!payload.success)
      throw new RegistryError(`project registry payload is malformed: ${payload.error.message}`);
    return new ProjectRegistry(payload.data, good.publicKey);
  }

  get size(): number {
    return this.#projects.length;
  }

  expired(now: number): boolean {
    return now >= this.#expiresAtMs;
  }

  /** Who the registry says `contract` is, whatever its tier or status. For display only. */
  identify(contract: Address): ProjectMatch | undefined {
    return this.#byAddress.get(contract);
  }

  /**
   * The listing for `contract` if it may stand in for a contract-allowlist entry right now:
   * the snapshot has not expired, the project is active, and it passes the owner's filter.
   */
  allowed(contract: Address, filter: ProjectFilter, now: number): ProjectMatch | undefined {
    if (this.expired(now)) return undefined;
    const match = this.#byAddress.get(contract);
    if (!match || match.project.status !== 'active') return undefined;
    const { project } = match;
    if (PROJECT_TIERS.indexOf(project.tier) < PROJECT_TIERS.indexOf(filter.minTier))
      return undefined;
    if (filter.categories.length > 0 && !filter.categories.includes(project.category))
      return undefined;
    if (filter.projects.length > 0 && !filter.projects.includes(project.slug)) return undefined;
    return match;
  }
}
