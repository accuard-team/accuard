import 'server-only';

export interface BucketOptions {
  /** Most tokens a key can hold (the burst). */
  capacity: number;
  /** Tokens added back per second. */
  refillPerSecond: number;
  /** Most keys remembered; the least recently used is forgotten first. */
  maxKeys?: number;
  clock?: () => number;
}

export type TakeResult = { ok: true; remaining: number } | { ok: false; retryAfterSeconds: number };

interface Bucket {
  tokens: number;
  at: number;
}

/** In-memory token buckets, one per key (a session id or a client address). */
export class RateLimiter {
  readonly #capacity: number;
  readonly #refill: number;
  readonly #maxKeys: number;
  readonly #clock: () => number;
  readonly #buckets = new Map<string, Bucket>();

  constructor(options: BucketOptions) {
    if (options.capacity <= 0 || options.refillPerSecond <= 0) {
      throw new RangeError('capacity and refillPerSecond must be positive');
    }
    this.#capacity = options.capacity;
    this.#refill = options.refillPerSecond;
    this.#maxKeys = options.maxKeys ?? 10_000;
    this.#clock = options.clock ?? Date.now;
  }

  take(key: string, cost = 1): TakeResult {
    const now = this.#clock();
    const previous = this.#buckets.get(key);
    const elapsed = previous ? Math.max(0, now - previous.at) / 1000 : 0;
    const tokens = previous
      ? Math.min(this.#capacity, previous.tokens + elapsed * this.#refill)
      : this.#capacity;

    this.#buckets.delete(key); // re-insert below to mark as most recently used
    if (tokens < cost) {
      this.#buckets.set(key, { tokens, at: now });
      return {
        ok: false,
        retryAfterSeconds: Math.max(1, Math.ceil((cost - tokens) / this.#refill)),
      };
    }
    this.#buckets.set(key, { tokens: tokens - cost, at: now });
    while (this.#buckets.size > this.#maxKeys) {
      this.#buckets.delete(this.#buckets.keys().next().value!);
    }
    return { ok: true, remaining: Math.floor(tokens - cost) };
  }

  get size(): number {
    return this.#buckets.size;
  }
}
