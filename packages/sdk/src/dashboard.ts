import type { Decision } from '@accuard/policy';

/*
 * Reports the firewall's decisions to the owner's holder dashboard.
 *
 * What leaves the machine is deliberately little: the agent's id, the verdict, the codes of the
 * rules that fired, the chain and the address acted on. Never calldata, amounts, messages or
 * anything the agent read. The dashboard refuses any other field.
 *
 * Reporting never changes a decision and never delays one: decisions are queued and sent in the
 * background, and a dashboard that is down or refuses the key costs nothing but the report.
 */

export interface DashboardOptions {
  /** An agent key from the dashboard (`acd1.…`). It can add decisions and nothing else. */
  key: string;
  /** Where the dashboard is. Default https://app.accuard.sh. https only, except on this machine. */
  url?: string;
  /** How long decisions wait to be sent together, in ms. Default 2000. */
  flushMs?: number;
  /** Told why a report was dropped. Never given the key. Default: nothing is done. */
  onError?: (why: string) => void;
  fetch?: typeof fetch;
}

export interface DashboardEvent {
  at: number;
  agent: string;
  verdict: 'allow' | 'block' | 'needs_approval';
  kind: 'send' | 'check';
  codes: string[];
  chainId?: number;
  to?: string;
}

const DEFAULT_URL = 'https://app.accuard.sh';
const BATCH = 50;
/** Decisions held while the dashboard cannot be reached. Past this the oldest are dropped. */
const MAX_QUEUED = 500;
const CODE = /^[A-Z][A-Z0-9_]{0,47}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** The part of a decision the dashboard is given. `intent` is what the agent asked to do. */
export function dashboardEvent(decision: Decision, intent?: unknown): DashboardEvent {
  const asked = (typeof intent === 'object' && intent !== null ? intent : {}) as Record<
    string,
    unknown
  >;
  const chainId = Number(asked['chainId']);
  const to = asked['to'];
  return {
    at: Math.floor(decision.timestamp / 1000),
    agent: decision.agentId,
    // What the rules concluded, also in shadow mode, where the caller is told "allow".
    verdict: decision.verdict,
    kind: decision.purpose,
    codes: [...new Set(decision.reasons.map((r) => r.code).filter((c) => CODE.test(c)))].slice(
      0,
      8,
    ),
    ...(Number.isSafeInteger(chainId) && chainId > 0 ? { chainId } : {}),
    ...(typeof to === 'string' && ADDRESS.test(to) ? { to: to.toLowerCase() } : {}),
  };
}

function endpoint(raw: string): string {
  const url = new URL(raw);
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new TypeError('the dashboard URL must be https');
  }
  return `${url.origin}/api/dashboard/events`;
}

export class DashboardReporter {
  readonly #url: string;
  readonly #key: string;
  readonly #flushMs: number;
  readonly #onError: (why: string) => void;
  readonly #fetch: typeof fetch;
  #queue: DashboardEvent[] = [];
  #timer: ReturnType<typeof setTimeout> | null = null;
  #sending: Promise<void> = Promise.resolve();
  #closed = false;

  /** Throws TypeError on a bad URL or key, before anything is sent. */
  constructor(options: DashboardOptions) {
    if (!/^acd1\.[A-Za-z0-9_-]{20,1000}$/.test(options.key)) {
      throw new TypeError('the dashboard key is not an agent key (acd1.…)');
    }
    this.#url = endpoint(options.url ?? DEFAULT_URL);
    this.#key = options.key;
    this.#flushMs = options.flushMs ?? 2000;
    this.#onError = options.onError ?? (() => undefined);
    this.#fetch = options.fetch ?? fetch;
  }

  /** Queue a decision. Never throws and never waits. */
  report(decision: Decision, intent?: unknown): void {
    if (this.#closed) return;
    try {
      this.#queue.push(dashboardEvent(decision, intent));
    } catch {
      return;
    }
    if (this.#queue.length > MAX_QUEUED) this.#queue.splice(0, this.#queue.length - MAX_QUEUED);
    if (this.#timer === null) {
      this.#timer = setTimeout(() => {
        this.#timer = null;
        void this.flush();
      }, this.#flushMs);
      // A pending report must not keep the agent's process alive.
      this.#timer.unref?.();
    }
  }

  /** Send what is queued now. Resolves when the attempt is over, whatever its outcome. */
  flush(): Promise<void> {
    this.#sending = this.#sending.then(() => this.#send());
    return this.#sending;
  }

  /** Send what is queued and stop taking more. */
  async close(): Promise<void> {
    this.#closed = true;
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
    await this.flush();
  }

  async #send(): Promise<void> {
    while (this.#queue.length > 0) {
      const batch = this.#queue.slice(0, BATCH);
      let status: number;
      try {
        const response = await this.#fetch(this.#url, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${this.#key}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ events: batch }),
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        });
        status = response.status;
        await response.body?.cancel().catch(() => undefined);
      } catch {
        // Not reachable: keep the queue, the next decision tries again.
        this.#onError('the dashboard could not be reached');
        return;
      }
      if (status === 429 || status >= 500) {
        this.#onError(`the dashboard answered ${status}; will try again`);
        return;
      }
      // Sent, or refused for good (a bad key, a wallet below the minimum): either way these
      // decisions are done with. They are still in the agent's own audit log.
      this.#queue.splice(0, batch.length);
      if (status !== 200) {
        this.#onError(`the dashboard refused the report (${status})`);
        if (status === 401 || status === 403) {
          this.#queue = [];
          return;
        }
      }
    }
  }
}
