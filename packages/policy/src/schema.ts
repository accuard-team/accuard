import { isAddress } from 'viem';
import { z } from 'zod';
import type { Address, Hex } from './util.ts';
import { MAX_UINT256 } from './util.ts';

/** Largest calldata the engine will look at (64 KiB). Bigger inputs are rejected outright. */
const MAX_DATA_BYTES = 65_536;

const addressSchema = z
  .string()
  .refine((s) => isAddress(s), 'not a valid address (bad length, characters or checksum)')
  .transform((s) => s.toLowerCase() as Address);

/** A uint256 given as a bigint or a decimal string. JSON numbers are refused: they lose precision. */
const uintSchema = z
  .union([z.bigint(), z.string().regex(/^(0|[1-9]\d{0,77})$/, 'must be a decimal integer string')])
  .transform((v) => BigInt(v))
  .refine((v) => v >= 0n && v <= MAX_UINT256, 'outside the uint256 range');

const dataSchema = z
  .string()
  .max(2 + MAX_DATA_BYTES * 2, 'calldata too large')
  .regex(/^0x([0-9a-fA-F]{2})*$/, 'must be 0x-prefixed hex with whole bytes')
  .transform((s) => s.toLowerCase() as Hex);

const tokenIdSchema = z.union([z.literal('native'), addressSchema]);

const selectorSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{8}$/, 'must be a 4-byte selector')
  .transform((s) => s.toLowerCase() as Hex);

/**
 * Where a field's value came from, as the agent reports it. The firewall only lets these make it
 * stricter: `untrusted` adds scrutiny, `owner` and `chain-verified` never remove any.
 */
const provenanceSchema = z.strictObject({
  label: z.enum(['owner', 'chain-verified', 'untrusted']),
  source: z.string().max(500).optional(),
});

/** Same field names as `PROVENANCE_FIELDS` in @accuard/provenance. A typo is an error, not a no-op. */
const provenanceMapSchema = z.strictObject({
  to: provenanceSchema.optional(),
  recipient: provenanceSchema.optional(),
  spender: provenanceSchema.optional(),
  token: provenanceSchema.optional(),
  amount: provenanceSchema.optional(),
  value: provenanceSchema.optional(),
  data: provenanceSchema.optional(),
});

/**
 * What the agent says an opaque call will do. Only consulted when calldata cannot be read, and
 * then checked against the simulation. See effects.ts.
 */
const statedEffectSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('send'),
    token: tokenIdSchema,
    amount: uintSchema,
    to: addressSchema.optional(),
  }),
  z.strictObject({
    type: z.literal('approve'),
    token: addressSchema,
    spender: addressSchema,
    amount: uintSchema,
  }),
  z.strictObject({
    type: z.literal('swap'),
    tokenIn: tokenIdSchema,
    tokenOut: tokenIdSchema,
    maxIn: uintSchema,
  }),
]);

/**
 * A transaction the agent wants to send.
 *
 * `chainId`, `from`, `to`, `value` and `data` are what would be signed. The engine judges those.
 * `token`, `amount` and `reason` are the agent's own description. They are claims, checked
 * against the decoded calldata, and never trusted on their own.
 */
export const intentSchema = z.strictObject({
  chainId: z.number().int().positive(),
  from: addressSchema,
  /** `null` means contract creation. */
  to: addressSchema.nullable(),
  value: uintSchema,
  data: dataSchema,
  token: tokenIdSchema.optional(),
  amount: uintSchema.optional(),
  reason: z.string().max(2000).optional(),
  provenance: provenanceMapSchema.optional(),
  statedEffects: z.array(statedEffectSchema).max(16).optional(),
  /**
   * The stock-token multipliers (ERC-8056 `uiMultiplier`, 18 decimals) the agent used to size
   * this trade. If one no longer matches the chain, the trade was sized on stale data.
   */
  observedMultipliers: z
    .array(z.strictObject({ token: addressSchema, uiMultiplier: uintSchema }))
    .max(16)
    .optional(),
});

export type Intent = z.infer<typeof intentSchema>;
export type IntentInput = z.input<typeof intentSchema>;

const tokenPolicySchema = z.strictObject({
  address: tokenIdSchema,
  symbol: z.string().min(1).max(32),
  decimals: z.number().int().min(0).max(36),
  /** Largest amount one transaction may move or approve, in the token's base units. */
  maxPerTx: uintSchema,
  /** Largest total over any rolling 24 hours, in base units. */
  dailyCap: uintSchema,
  /**
   * Largest amount that may go to an untrusted recipient in one transaction, even with a human's
   * approval. Above this the transaction is blocked. Default 0: nothing goes to an untrusted
   * address until the owner allowlists it or approves it.
   */
  untrustedMaxPerTx: uintSchema.default(0n),
});

export const policySchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    agentId: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
    agentAddress: addressSchema,
    chainIds: z.array(z.number().int().positive()).min(1),
    /** `shadow` logs what would happen but tells the caller to allow everything. */
    mode: z.enum(['enforce', 'shadow']),
    /** What to do when calldata cannot tell us how much is at risk. Simulation (Phase 3) narrows this. */
    undeterminedAmount: z.enum(['block', 'needs_approval']),
    /** The token allowlist and the spending limits in one list: no token can be allowed without limits. */
    tokens: z.array(tokenPolicySchema),
    addressAllowlist: z.strictObject({
      enabled: z.boolean(),
      /** Each entry is an address, or `{ address, label }` to remember who it is. */
      addresses: z.array(
        z.preprocess(
          (entry) => (typeof entry === 'string' ? { address: entry, label: '' } : entry),
          z.strictObject({ address: addressSchema, label: z.string().max(100) }),
        ),
      ),
    }),
    contractAllowlist: z.strictObject({
      enabled: z.boolean(),
      contracts: z.array(
        z.strictObject({
          address: addressSchema,
          label: z.string().max(100),
          /** If given, only these function selectors may be called on the contract. */
          selectors: z.array(selectorSchema).optional(),
        }),
      ),
    }),
    noUnlimitedApprove: z.strictObject({ enabled: z.boolean() }),
    rateLimit: z.strictObject({
      enabled: z.boolean(),
      maxPerMinute: z.number().int().min(1).max(10_000),
    }),
    newAddressDelay: z.strictObject({
      enabled: z.boolean(),
      /** After a human approves a new address, how long further sends to it still need approval. */
      delaySeconds: z
        .number()
        .int()
        .min(0)
        .max(30 * 86_400),
    }),
    simulation: z.strictObject({
      enabled: z.boolean(),
      /** What to do when no simulation result is available, or the simulation failed. */
      onFailure: z.enum(['block', 'needs_approval']),
      /** Block if any single token's balance would drop by more than this share. 100 = off. */
      maxLossPercent: z.number().min(0).max(100),
      /** What to do when the transaction runs code in a contract nobody listed. */
      unknownCallees: z.enum(['block', 'needs_approval', 'ignore']),
      /** Contracts the transaction may run code in, besides listed tokens and contracts. */
      allowedCallees: z.array(addressSchema),
      /**
       * Let a successful simulation stand in for calldata the engine cannot read (unknown
       * functions, opaque router calls). Limits then apply to what the simulation saw.
       */
      resolvesUndetermined: z.boolean(),
    }),
    /**
     * Stock-token safety pack (Phase 5). Needs a signed stock registry passed to the engine.
     * Optional so older policies still load; off by default.
     */
    stocks: z
      .strictObject({
        enabled: z.boolean(),
        /** Raw Ed25519 public keys (hex) whose signature on the stock registry is accepted. */
        registryKeys: z.array(z.string().regex(/^[0-9a-fA-F]{64}$/)).max(8),
        /** No market data, data for another intent, or a reading that failed. */
        onMarketDataFailure: z.enum(['block', 'needs_approval']),
        /** The token's oracle is paused for a corporate action. */
        onOraclePause: z.enum(['block', 'needs_approval']),
        /** Oldest acceptable price, in seconds of chain time. Chainlink's stock heartbeat is 24 h. */
        maxFeedAgeSeconds: z
          .number()
          .int()
          .min(60)
          .max(7 * 86_400),
        multiplier: z.strictObject({
          /** Hold trades this long before a scheduled multiplier change. */
          holdBeforeChangeSeconds: z
            .number()
            .int()
            .min(0)
            .max(7 * 86_400),
          /** And this long after one took effect, so quotes catch up. */
          holdAfterChangeSeconds: z
            .number()
            .int()
            .min(0)
            .max(7 * 86_400),
        }),
        /** Largest gap between the trade's price and the oracle price, in basis points. */
        maxDeviationBps: z.number().int().min(0).max(10_000),
        offHours: z.strictObject({
          /** Deviation limit outside the regular session. */
          maxDeviationBps: z.number().int().min(0).max(10_000),
          /** Share of the token's `maxPerTx` allowed outside the regular session. */
          maxPerTxPercent: z.number().min(0).max(100),
          /** When the market is closed (weekends, holidays) or the token is not tradable now. */
          closedAction: z.enum(['allow', 'needs_approval', 'block']),
        }),
        /** Where the owner lives (ISO 3166 alpha-2), as the owner declares it. */
        jurisdiction: z
          .string()
          .regex(/^[A-Z]{2}$/)
          .nullable(),
        /** Added to the registry's own restricted list. */
        restrictedJurisdictions: z.array(z.string().regex(/^[A-Z]{2}$/)).max(300),
        launchpad: z.strictObject({
          enabled: z.boolean(),
          /** Buying a token younger than this is blocked (Pons snipe tax starts at 99%). */
          minAgeSeconds: z
            .number()
            .int()
            .min(0)
            .max(30 * 86_400),
          /** Share of the paying token's `maxPerTx` one buy of an unlisted, young-ish token may use. */
          maxPerTxPercent: z.number().min(0).max(100),
        }),
        /** USD feeds for the tokens stock tokens are traded against (ETH, USDC, USDG, ...). */
        quoteFeeds: z.array(z.strictObject({ token: tokenIdSchema, feed: addressSchema })).max(32),
      })
      .default({
        enabled: false,
        registryKeys: [],
        onMarketDataFailure: 'block',
        onOraclePause: 'block',
        maxFeedAgeSeconds: 90_000,
        multiplier: { holdBeforeChangeSeconds: 3600, holdAfterChangeSeconds: 3600 },
        maxDeviationBps: 200,
        offHours: { maxDeviationBps: 100, maxPerTxPercent: 25, closedAction: 'needs_approval' },
        jurisdiction: null,
        restrictedJurisdictions: [],
        launchpad: { enabled: false, minAgeSeconds: 3600, maxPerTxPercent: 10 },
        quoteFeeds: [],
      }),
    /**
     * The Accuard project registry (github.com/accuard-team/accuard-registry). When on, and the
     * engine was given a signed registry, a listed contract may be called through the functions
     * its listing declares, as if the owner had put it in `contractAllowlist`. It does not become
     * a trusted recipient or spender, and every other rule still applies. Off by default.
     */
    projects: z
      .strictObject({
        enabled: z.boolean(),
        /** Raw Ed25519 public keys (hex) whose signature on the project registry is accepted. */
        registryKeys: z.array(z.string().regex(/^[0-9a-fA-F]{64}$/)).max(8),
        /** `reviewed`: only projects a person reviewed. `listed`: automated checks are enough. */
        minTier: z.enum(['listed', 'reviewed']),
        /** Only these categories, such as `dex`. Empty means any. */
        categories: z.array(z.string().max(40)).max(32),
        /** Only these projects, by slug. Empty means any. */
        projects: z.array(z.string().max(40)).max(500),
      })
      .default({
        enabled: false,
        registryKeys: [],
        minTier: 'reviewed',
        categories: [],
        projects: [],
      }),
    /**
     * What the firewall does after the agent reads text the injection scanner flagged
     * (reported through `recordUntrustedInput(text, source, scanReport)`). Optional so policies
     * written before Phase 4 still load; the default holds transactions for 10 minutes after a
     * malicious-looking input.
     */
    scanner: z
      .strictObject({
        enabled: z.boolean(),
        /** How long after a flagged input every transaction is held (or blocked). */
        holdSeconds: z
          .number()
          .int()
          .min(0)
          .max(7 * 86_400),
        /** Which verdicts start the hold. */
        holdOn: z.enum(['malicious', 'suspicious']),
        /** What happens to transactions during the hold. */
        action: z.enum(['needs_approval', 'block']),
      })
      .default({ enabled: true, holdSeconds: 600, holdOn: 'malicious', action: 'needs_approval' }),
    provenance: z.strictObject({
      enabled: z.boolean(),
      /**
       * How long an address or calldata seen in untrusted text stays suspect. Long on purpose:
       * memory-injection attacks act days after the text was read.
       */
      taintWindowSeconds: z
        .number()
        .int()
        .min(60)
        .max(90 * 86_400),
    }),
  })
  .superRefine((policy, ctx) => {
    const seen = new Set<string>();
    for (const token of policy.tokens) {
      if (seen.has(token.address)) {
        ctx.addIssue({ code: 'custom', message: `token listed twice: ${token.address}` });
      }
      seen.add(token.address);
      if (token.maxPerTx > token.dailyCap) {
        ctx.addIssue({
          code: 'custom',
          message: `${token.symbol}: maxPerTx is larger than dailyCap, so it could never be reached`,
        });
      }
      if (token.untrustedMaxPerTx > token.maxPerTx) {
        ctx.addIssue({
          code: 'custom',
          message: `${token.symbol}: untrustedMaxPerTx is larger than maxPerTx`,
        });
      }
    }
  });

export type Policy = z.infer<typeof policySchema>;
export type TokenPolicy = Policy['tokens'][number];

export function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join('.');
    return path ? `${path}: ${issue.message}` : issue.message;
  });
}

/**
 * What the injection scanner reports about one untrusted text (`ScanResult.report` in
 * @accuard/scanner). Supplied by the agent's side, so it can only add strictness: a "clean"
 * report changes nothing, and decoded layers only add taint.
 */
export const scanReportSchema = z.strictObject({
  verdict: z.enum(['clean', 'suspicious', 'malicious']),
  score: z.number().min(0).max(100),
  layers: z.array(z.string().max(4 * 1024 * 1024)).max(64),
  encodings: z.array(z.string().max(40)).max(32),
  fuzzyHash: z.string().regex(/^[0-9a-f]{16}$/),
});
export type ScanReport = z.infer<typeof scanReportSchema>;
