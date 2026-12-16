import { z } from 'zod';

/**
 * x402 payment guard: checks a payment the agent is about to sign for an HTTP 402 response.
 *
 * Why: in October 2026 researchers showed that default x402 clients took the server's first
 * offer with no spending policy, so a malicious API chose the amount, token, recipient and
 * network (CSA research note, 2026-10-25). The fixed clients cap payments at $1 by default; this
 * guard is the owner's own, stricter policy, applied whatever client the agent uses.
 *
 * Wire formats (x402 specs v1 and v2, read 2026-12-16):
 *  - v1: 402 body `{ x402Version: 1, accepts: [{ scheme, network: "base", maxAmountRequired,
 *    asset, payTo, resource, maxTimeoutSeconds, extra }] }`; payment `{ x402Version: 1, scheme,
 *    network, payload: { signature, authorization } }` in the X-PAYMENT header.
 *  - v2: PAYMENT-REQUIRED `{ x402Version: 2, resource: { url }, accepts: [{ scheme,
 *    network: "eip155:8453", amount, asset, payTo, maxTimeoutSeconds, extra }] }`; payment
 *    `{ x402Version: 2, accepted, payload: { signature, authorization } }` in PAYMENT-SIGNATURE.
 *  - EVM "exact" authorization (EIP-3009): `{ from, to, value, validAfter, validBefore, nonce }`.
 *
 * Checks, all of which must pass:
 *  1. scheme "exact", transfer method EIP-3009 (Permit2 and ERC-7710 grant allowances: refused);
 *  2. the offer paid is one the server actually made, for the resource that asked;
 *  3. network and asset are on the owner's list;
 *  4. the signed authorization pays exactly the quoted amount to the quoted payee, from the agent;
 *  5. per-request cap, per-domain daily cap and total daily cap per asset;
 *  6. a short validity window.
 * A SIWX sign-in challenge is checked separately (`checkSignIn`).
 */

const V1_NETWORKS: Record<string, string> = {
  base: 'eip155:8453',
  'base-sepolia': 'eip155:84532',
  ethereum: 'eip155:1',
  'avalanche-fuji': 'eip155:43113',
  avalanche: 'eip155:43114',
  polygon: 'eip155:137',
  'polygon-amoy': 'eip155:80002',
};

/** CAIP-2 form of a v1 or v2 network name. Unknown v1 names are returned unchanged. */
export function caip2(network: string): string {
  return V1_NETWORKS[network] ?? network;
}

const hexAddress = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const uintString = z.union([z.string().regex(/^\d{1,78}$/), z.number().int().nonnegative()]);

const requirementV1 = z.object({
  scheme: z.string(),
  network: z.string(),
  maxAmountRequired: uintString,
  asset: z.string(),
  payTo: z.string(),
  resource: z.string(),
  maxTimeoutSeconds: z.number().optional(),
  extra: z.record(z.string(), z.unknown()).nullish(),
});

const requirementV2 = z.object({
  scheme: z.string(),
  network: z.string(),
  amount: uintString,
  asset: z.string(),
  payTo: z.string(),
  maxTimeoutSeconds: z.number().optional(),
  extra: z.record(z.string(), z.unknown()).nullish(),
});

const authorization = z.object({
  from: hexAddress,
  to: hexAddress,
  value: uintString,
  validAfter: uintString,
  validBefore: uintString,
  nonce: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
});

const paymentRequiredSchema = z.union([
  z.object({ x402Version: z.literal(1), accepts: z.array(requirementV1).min(1).max(32) }),
  z.object({
    x402Version: z.union([z.literal(2), z.literal('2')]),
    resource: z.object({ url: z.string() }),
    accepts: z.array(requirementV2).min(1).max(32),
  }),
]);

const paymentSchema = z.union([
  z.object({
    x402Version: z.literal(1),
    scheme: z.string(),
    network: z.string(),
    payload: z.object({ authorization }),
  }),
  z.object({
    x402Version: z.union([z.literal(2), z.literal('2')]),
    accepted: requirementV2,
    payload: z.object({ authorization }),
  }),
]);

export interface X402Asset {
  /** CAIP-2, e.g. "eip155:8453". */
  network: string;
  asset: `0x${string}`;
  symbol: string;
  decimals: number;
  /** Largest single payment, base units. */
  maxPerRequest: bigint;
  /** Largest total to one domain in any 24 hours. */
  maxPerDomainDaily: bigint;
  /** Largest total to everyone in any 24 hours. */
  maxDaily: bigint;
}

export interface X402Policy {
  agentAddress: `0x${string}`;
  assets: X402Asset[];
  /** Hosts the agent may pay. `null` means any host, within the caps. */
  allowedHosts: string[] | null;
  /** Longest acceptable validBefore - now. Default 600 s. */
  maxValiditySeconds?: number;
}

export interface X402Decision {
  allowed: boolean;
  reasons: { code: string; message: string }[];
  /** What would be paid, when it could be read. */
  payment: { host: string; network: string; asset: string; amount: bigint; payTo: string } | null;
}

/** Where spending is remembered. Memory by default; persist it so restarts do not reset caps. */
export interface SpendLedger {
  /** Sum of amounts since `since` (ms) for this asset, optionally for one host. */
  total(asset: string, since: number, host?: string): bigint;
  add(entry: { asset: string; host: string; amount: bigint; ts: number }): void;
}

export class MemorySpendLedger implements SpendLedger {
  #entries: { asset: string; host: string; amount: bigint; ts: number }[] = [];
  total(asset: string, since: number, host?: string): bigint {
    // Entries a day older than any window asked for can go.
    this.#entries = this.#entries.filter((e) => e.ts >= since - 86_400_000);
    let sum = 0n;
    for (const e of this.#entries) {
      if (e.asset === asset && e.ts >= since && (host === undefined || e.host === host))
        sum += e.amount;
    }
    return sum;
  }
  add(entry: { asset: string; host: string; amount: bigint; ts: number }): void {
    this.#entries.push(entry);
  }
}

const lower = (s: string) => s.toLowerCase();

export class X402Guard {
  #policy: X402Policy;
  #ledger: SpendLedger;
  #clock: () => number;

  constructor(policy: X402Policy, options: { ledger?: SpendLedger; clock?: () => number } = {}) {
    this.#policy = policy;
    this.#ledger = options.ledger ?? new MemorySpendLedger();
    this.#clock = options.clock ?? Date.now;
  }

  /**
   * Judge a payment before it is signed or sent. `url` is the resource the agent requested (the
   * one that answered 402), `paymentRequired` the server's 402 body (v1) or decoded
   * PAYMENT-REQUIRED header (v2), `payment` the payload the client built.
   * If allowed, the amount is counted against the caps at once.
   */
  check(input: { url: string; paymentRequired: unknown; payment: unknown }): X402Decision {
    const reasons: X402Decision['reasons'] = [];
    const deny = (code: string, message: string): X402Decision => ({
      allowed: false,
      reasons: [...reasons, { code, message }],
      payment: null,
    });

    let origin: URL;
    try {
      origin = new URL(input.url);
    } catch {
      return deny('X402_BAD_URL', 'The resource URL does not parse.');
    }
    if (
      origin.protocol !== 'https:' &&
      origin.hostname !== 'localhost' &&
      origin.hostname !== '127.0.0.1'
    ) {
      return deny('X402_NOT_HTTPS', `Refusing to pay ${origin.host} over ${origin.protocol}.`);
    }
    const host = lower(origin.host);
    const required = paymentRequiredSchema.safeParse(input.paymentRequired);
    if (!required.success)
      return deny('X402_BAD_REQUIRED', 'The 402 response is not a valid x402 payment request.');
    const payment = paymentSchema.safeParse(input.payment);
    if (!payment.success) return deny('X402_BAD_PAYMENT', 'The payment payload is not valid x402.');
    const req = required.data;
    const pay = payment.data;
    if (String(req.x402Version) !== String(pay.x402Version)) {
      return deny(
        'X402_VERSION_MISMATCH',
        'The payment uses a different x402 version than the request.',
      );
    }

    // Which offer is being paid, and is it one the server made, for this resource?
    let offer: {
      scheme: string;
      network: string;
      amount: bigint;
      asset: string;
      payTo: string;
      maxTimeoutSeconds: number | undefined;
      extra?: Record<string, unknown> | null | undefined;
    };
    if (req.x402Version === 1 && pay.x402Version === 1) {
      const match = req.accepts.find((a) => a.scheme === pay.scheme && a.network === pay.network);
      if (!match)
        return deny(
          'X402_OFFER_NOT_MADE',
          `The server made no ${pay.scheme} offer on ${pay.network}.`,
        );
      let resource: URL;
      try {
        resource = new URL(match.resource);
      } catch {
        return deny('X402_BAD_RESOURCE', 'The offer names a resource that does not parse.');
      }
      if (resource.origin !== origin.origin) {
        return deny(
          'X402_RESOURCE_MISMATCH',
          `The offer is for ${resource.origin}, but ${origin.origin} asked for payment.`,
        );
      }
      offer = {
        ...match,
        amount: BigInt(match.maxAmountRequired),
        maxTimeoutSeconds: match.maxTimeoutSeconds,
      };
    } else if (req.x402Version !== 1 && pay.x402Version !== 1) {
      let resource: URL;
      try {
        resource = new URL(req.resource.url);
      } catch {
        return deny(
          'X402_BAD_RESOURCE',
          'The payment request names a resource that does not parse.',
        );
      }
      if (resource.origin !== origin.origin) {
        return deny(
          'X402_RESOURCE_MISMATCH',
          `The request is for ${resource.origin}, but ${origin.origin} asked for payment.`,
        );
      }
      const same = (a: z.infer<typeof requirementV2>) =>
        a.scheme === pay.accepted.scheme &&
        a.network === pay.accepted.network &&
        String(a.amount) === String(pay.accepted.amount) &&
        lower(a.asset) === lower(pay.accepted.asset) &&
        lower(a.payTo) === lower(pay.accepted.payTo);
      const match = req.accepts.find(same);
      if (!match)
        return deny('X402_OFFER_NOT_MADE', 'The payment accepts an offer the server did not make.');
      offer = {
        ...match,
        amount: BigInt(match.amount),
        maxTimeoutSeconds: match.maxTimeoutSeconds,
      };
    } else {
      return deny('X402_VERSION_MISMATCH', 'Mixed x402 versions.');
    }

    const network = caip2(offer.network);
    const summary = {
      host,
      network,
      asset: lower(offer.asset),
      amount: offer.amount,
      payTo: lower(offer.payTo),
    };

    if (offer.scheme !== 'exact')
      reasons.push({
        code: 'X402_SCHEME',
        message: `Only the "exact" scheme is allowed, not "${offer.scheme}".`,
      });
    const method = offer.extra?.['assetTransferMethod'];
    if (method !== undefined && method !== 'eip3009') {
      reasons.push({
        code: 'X402_TRANSFER_METHOD',
        message: `Transfer method "${String(method)}" grants an allowance; only EIP-3009 payments are allowed.`,
      });
    }
    if (this.#policy.allowedHosts && !this.#policy.allowedHosts.map(lower).includes(host)) {
      reasons.push({
        code: 'X402_HOST_NOT_ALLOWED',
        message: `${host} is not on the list of services the agent may pay.`,
      });
    }
    const asset = this.#policy.assets.find(
      (a) => a.network === network && lower(a.asset) === summary.asset,
    );
    if (!asset) {
      reasons.push({
        code: 'X402_ASSET_NOT_ALLOWED',
        message: `Paying with ${offer.asset} on ${network} is not allowed.`,
      });
    }

    // The authorization must be exactly the quote.
    const auth = pay.payload.authorization;
    const value = BigInt(auth.value);
    if (value !== offer.amount) {
      reasons.push({
        code: 'X402_AMOUNT_MISMATCH',
        message: `The signature pays ${value} but the quote was ${offer.amount}.`,
      });
    }
    if (lower(auth.to) !== summary.payTo) {
      reasons.push({
        code: 'X402_PAYEE_MISMATCH',
        message: `The signature pays ${auth.to} but the quote names ${offer.payTo}.`,
      });
    }
    if (lower(auth.from) !== lower(this.#policy.agentAddress)) {
      reasons.push({
        code: 'X402_WRONG_PAYER',
        message: `The payment is from ${auth.from}, not the agent's wallet.`,
      });
    }

    const nowS = Math.floor(this.#clock() / 1000);
    const maxValidity = Math.min(
      this.#policy.maxValiditySeconds ?? 600,
      offer.maxTimeoutSeconds ?? Infinity,
    );
    const validBefore = BigInt(auth.validBefore);
    if (validBefore <= BigInt(nowS)) {
      reasons.push({ code: 'X402_EXPIRED', message: 'The authorization has already expired.' });
    } else if (validBefore - BigInt(nowS) > BigInt(Math.ceil(maxValidity))) {
      reasons.push({
        code: 'X402_LONG_VALIDITY',
        message: `The authorization stays valid for ${validBefore - BigInt(nowS)} s; the limit is ${maxValidity} s.`,
      });
    }

    if (asset) {
      const since = this.#clock() - 86_400_000;
      const fmt = (n: bigint) => `${Number(n) / 10 ** asset.decimals} ${asset.symbol}`;
      if (value > asset.maxPerRequest) {
        reasons.push({
          code: 'X402_OVER_REQUEST_CAP',
          message: `${fmt(value)} is over the ${fmt(asset.maxPerRequest)} per-request limit.`,
        });
      }
      const toHost = this.#ledger.total(summary.asset, since, host);
      if (toHost + value > asset.maxPerDomainDaily) {
        reasons.push({
          code: 'X402_OVER_DOMAIN_CAP',
          message: `${host} would get ${fmt(toHost + value)} today; the limit is ${fmt(asset.maxPerDomainDaily)}.`,
        });
      }
      const all = this.#ledger.total(summary.asset, since);
      if (all + value > asset.maxDaily) {
        reasons.push({
          code: 'X402_OVER_DAILY_CAP',
          message: `Payments would total ${fmt(all + value)} today; the limit is ${fmt(asset.maxDaily)}.`,
        });
      }
    }

    const allowed = reasons.length === 0;
    if (allowed) this.#ledger.add({ asset: summary.asset, host, amount: value, ts: this.#clock() });
    return { allowed, reasons, payment: summary };
  }

  /**
   * Check a "sign-in-with-x" challenge before the agent signs it. The spec says a client MUST
   * refuse unless the challenge's `domain` and `uri` origin match the resource that returned
   * the 402; otherwise one site could collect a sign-in valid for another.
   */
  checkSignIn(input: {
    url: string;
    info: {
      domain: string;
      uri: string;
      nonce?: string;
      issuedAt?: string;
      expirationTime?: string;
      chainId?: string;
    };
  }): X402Decision {
    const reasons: X402Decision['reasons'] = [];
    let origin: URL;
    let uri: URL;
    try {
      origin = new URL(input.url);
      uri = new URL(input.info.uri);
    } catch {
      return {
        allowed: false,
        reasons: [{ code: 'SIWX_BAD_URL', message: 'The URL or challenge URI does not parse.' }],
        payment: null,
      };
    }
    if (lower(input.info.domain) !== lower(origin.host)) {
      reasons.push({
        code: 'SIWX_DOMAIN_MISMATCH',
        message: `The sign-in is for ${input.info.domain}, but ${origin.host} asked for it.`,
      });
    }
    if (uri.origin !== origin.origin) {
      reasons.push({
        code: 'SIWX_URI_MISMATCH',
        message: `The sign-in URI is on ${uri.origin}, not ${origin.origin}.`,
      });
    }
    if (input.info.nonce !== undefined && !/^[0-9a-fA-F]{32,}$/.test(input.info.nonce)) {
      reasons.push({
        code: 'SIWX_WEAK_NONCE',
        message: 'The challenge nonce is missing or too short.',
      });
    }
    if (input.info.expirationTime !== undefined) {
      const exp = Date.parse(input.info.expirationTime);
      const now = this.#clock();
      if (!Number.isFinite(exp) || exp <= now)
        reasons.push({ code: 'SIWX_EXPIRED', message: 'The challenge has expired.' });
      else if (exp - now > 15 * 60_000)
        reasons.push({
          code: 'SIWX_LONG_VALIDITY',
          message: 'The challenge stays valid for more than 15 minutes.',
        });
    }
    if (
      input.info.chainId !== undefined &&
      !this.#policy.assets.some((a) => a.network === input.info.chainId)
    ) {
      reasons.push({
        code: 'SIWX_CHAIN',
        message: `Signing in on ${input.info.chainId} is not allowed.`,
      });
    }
    return { allowed: reasons.length === 0, reasons, payment: null };
  }
}
