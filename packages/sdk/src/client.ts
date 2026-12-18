import type { IntentInput } from '@accuard/policy';

/**
 * Client for the Accuard HTTP API (apps/api), for agents that run apart from the firewall.
 * Same verbs as `Accuard`; results are the server's JSON, so big integers arrive as strings.
 *
 *   const accuard = new AccuardClient({ url: 'http://127.0.0.1:8787', key: process.env.ACCUARD_KEY });
 *   await accuard.read(post, 'x.com/@someone');
 *   const result = await accuard.send(intent);
 *
 * An owner uses the same class with the owner key, for `approve` and `reject` only.
 */

export class AccuardApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = 'AccuardApiError';
  }
}

export interface AccuardClientOptions {
  url: string;
  key: string;
  timeoutMs?: number;
}

type Json = Record<string, unknown>;

export class AccuardClient {
  #url: string;
  #key: string;
  #timeoutMs: number;

  constructor(options: AccuardClientOptions) {
    const url = new URL(options.url);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !local) {
      throw new Error('Use https for a remote Accuard API: the key travels in a header.');
    }
    this.#url = url.origin;
    this.#key = options.key;
    this.#timeoutMs = options.timeoutMs ?? 30_000;
  }

  async #call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Json> {
    const res = await fetch(`${this.#url}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.#key}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined
        ? { body: JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)) }
        : {}),
      signal: AbortSignal.timeout(this.#timeoutMs),
    });
    const json = (await res.json().catch(() => ({}))) as Json;
    if (!res.ok) {
      throw new AccuardApiError(
        res.status,
        String(json['error'] ?? res.statusText),
        json['code'] as string | undefined,
      );
    }
    return json;
  }

  read(text: string, source: string) {
    return this.#call('POST', '/v1/scan', { text, source });
  }
  check(intent: IntentInput) {
    return this.#call('POST', '/v1/check', { intent });
  }
  send(intent: IntentInput) {
    return this.#call('POST', '/v1/send', { intent });
  }
  sendApproved(seq: number) {
    return this.#call('POST', `/v1/execute/${seq}`, {});
  }
  /** Which wallet and chains this key acts for, and what the wallet holds. */
  info() {
    return this.#call('GET', '/v1/agent') as Promise<{
      agentId: string;
      agentAddress: `0x${string}`;
      chainId: number;
      chainIds: number[];
      /** Native coin held, in wei as a decimal string; `null` when the RPC could not say. */
      balance: string | null;
      native: { symbol: string; decimals: number };
    }>;
  }
  /** Sends waiting for the owner, newest first. Checks are never listed: they cannot be sent. */
  pending() {
    return this.#call('GET', '/v1/pending');
  }
  logs(limit = 50) {
    return this.#call('GET', `/v1/logs?limit=${limit}`);
  }
  approve(seq: number, approver: string) {
    return this.#call('POST', `/v1/approvals/${seq}`, { approved: true, approver });
  }
  reject(seq: number, approver: string) {
    return this.#call('POST', `/v1/approvals/${seq}`, { approved: false, approver });
  }
}
