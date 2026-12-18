import { createHmac } from 'node:crypto';
import type { PendingApproval } from '@accuard/sdk';

/**
 * Tell people a payment is waiting. A held payment expires in minutes, so an approver who has
 * to keep a page open would miss most of them.
 *
 * Two kinds of target: a webhook (JSON, signed with HMAC-SHA256 if a secret is set) and a
 * Telegram chat. Sending never fails the request that caused it: an error is logged and one
 * retry is made, nothing more.
 */

export type NotifyTarget =
  | { type: 'webhook'; url: string; secret?: string }
  | { type: 'telegram'; botToken: string; chatId: string; apiBase?: string };

export interface ApprovalEvent {
  type: 'approval.requested' | 'approval.resolved';
  agentId: string;
  seq: number;
  /** Unix ms. */
  sentAt: number;
  /** Where an approver answers. */
  link: string;
  /** `approval.requested` only. */
  expiresAt?: number;
  card?: PendingApproval['card'];
  /** `approval.resolved` only. */
  status?: 'approved' | 'rejected';
  approver?: string;
}

export interface NotifierOptions {
  fetch?: typeof fetch;
  log?: (line: string) => void;
  timeoutMs?: number;
}

/** Signature header value for a webhook body: `sha256=<hex>` over `<timestamp>.<body>`. */
export function signWebhook(secret: string, timestamp: string, body: string): string {
  return `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
}

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** Plain text, no markup: the card holds words chosen by the agent and by token contracts. */
export function telegramText(event: ApprovalEvent): string {
  const head = `Accuard · agent ${event.agentId} · decision ${event.seq}`;
  if (event.type === 'approval.resolved') {
    return cut(
      `${head}\n${event.status === 'approved' ? 'Approved' : 'Rejected'} by ${event.approver ?? 'unknown'}.`,
      3500,
    );
  }
  const lines = [head, 'A payment is waiting for approval.'];
  const card = event.card;
  if (card) {
    lines.push('', `Agent says: ${cut(card.agentSays, 300)}`, 'Will happen:');
    for (const l of card.willHappen.slice(0, 10)) lines.push(`- ${cut(l, 300)}`);
    if (card.warnings.length) {
      lines.push('Warnings:');
      for (const l of card.warnings.slice(0, 10)) lines.push(`- ${cut(l, 300)}`);
    }
  }
  if (event.expiresAt !== undefined) {
    lines.push('', `Expires ${new Date(event.expiresAt).toISOString().slice(11, 16)} UTC.`);
  }
  lines.push(`Answer: ${event.link}`);
  return cut(lines.join('\n'), 3500);
}

export class Notifier {
  readonly #targets: NotifyTarget[];
  readonly #fetch: typeof fetch;
  readonly #log: (line: string) => void;
  readonly #timeoutMs: number;

  constructor(targets: NotifyTarget[], options: NotifierOptions = {}) {
    this.#targets = targets;
    this.#fetch = options.fetch ?? fetch;
    this.#log = options.log ?? ((line) => console.error(line));
    this.#timeoutMs = options.timeoutMs ?? 5000;
  }

  get size(): number {
    return this.#targets.length;
  }

  /** Send to every target. Resolves when all have been tried; never rejects. */
  async send(event: ApprovalEvent): Promise<void> {
    await Promise.all(this.#targets.map((t) => this.#deliver(t, event)));
  }

  async #deliver(target: NotifyTarget, event: ApprovalEvent): Promise<void> {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await this.#post(target, event);
        if (res.ok) return;
        // A 4xx will not get better by asking again.
        if (res.status < 500 || attempt === 2) {
          this.#log(`accuard-api: ${target.type} notification refused (HTTP ${res.status})`);
          return;
        }
      } catch (error) {
        if (attempt === 2) {
          // The URL may hold a bot token: name the target kind and the error class only.
          this.#log(
            `accuard-api: ${target.type} notification failed (${(error as Error).name ?? 'error'})`,
          );
        }
      }
    }
  }

  #post(target: NotifyTarget, event: ApprovalEvent): Promise<Response> {
    const init = {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(this.#timeoutMs),
    } as const;
    if (target.type === 'telegram') {
      const base = target.apiBase ?? 'https://api.telegram.org';
      return this.#fetch(`${base}/bot${target.botToken}/sendMessage`, {
        ...init,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat_id: target.chatId,
          text: telegramText(event),
          disable_web_page_preview: true,
        }),
      });
    }
    const body = JSON.stringify(event);
    const timestamp = String(event.sentAt);
    return this.#fetch(target.url, {
      ...init,
      headers: {
        'content-type': 'application/json',
        'user-agent': 'accuard-api',
        'x-accuard-timestamp': timestamp,
        ...(target.secret
          ? { 'x-accuard-signature': signWebhook(target.secret, timestamp, body) }
          : {}),
      },
      body,
    });
  }
}
