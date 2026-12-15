import 'server-only';
import { API_CSP } from '../csp.ts';
import type { ApiError } from '../lib/types.ts';

/** An error whose message is safe to show the client. Anything else becomes "Internal error". */
export class HttpError extends Error {
  readonly status: number;
  readonly details: string[] | undefined;
  readonly headers: Record<string, string>;
  constructor(
    status: number,
    message: string,
    details?: string[],
    headers: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
    this.headers = headers;
  }
}

/** JSON with big integers as decimal strings. */
export function toJson(data: unknown): string {
  return JSON.stringify(data, (_key, value: unknown) =>
    typeof value === 'bigint' ? value.toString() : value,
  );
}

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(toJson(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': API_CSP,
      'x-content-type-options': 'nosniff',
      ...extra,
    },
  });
}

export function errorResponse(error: ApiError, status: number, extra: Record<string, string> = {}) {
  return json(error, status, extra);
}

/**
 * Read a JSON request body, refusing anything that is not declared as JSON or is larger than
 * `maxBytes`. The size is enforced while reading, so a lying Content-Length does not help.
 */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  const type = request.headers.get('content-type') ?? '';
  if (!/^application\/json(\s*;|$)/i.test(type)) {
    throw new HttpError(415, 'Send the request body as application/json.');
  }
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new HttpError(413, `Request body is larger than ${maxBytes} bytes.`);
  }
  if (!request.body) throw new HttpError(400, 'Request body is empty.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new HttpError(413, `Request body is larger than ${maxBytes} bytes.`);
    }
    chunks.push(value);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(400, 'Request body is not valid JSON.');
  }
}

/**
 * Refuse state-changing requests that come from another site. SameSite=Lax already keeps the
 * session cookie off cross-site POSTs; this is the second lock.
 */
export function checkSameOrigin(request: Request, env: NodeJS.ProcessEnv = process.env): void {
  if (request.method === 'GET' || request.method === 'HEAD') return;
  const site = request.headers.get('sec-fetch-site');
  if (site !== null && site !== 'same-origin' && site !== 'none') {
    throw new HttpError(403, 'Cross-site requests are not accepted.');
  }
  const origin = request.headers.get('origin');
  if (origin !== null) {
    const forwardedHost =
      env['DRAWLET_WEB_TRUST_PROXY'] === '1' ? request.headers.get('x-forwarded-host') : null;
    const host = forwardedHost ?? request.headers.get('host');
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      throw new HttpError(403, 'Cross-site requests are not accepted.');
    }
    if (host === null || originHost !== host) {
      throw new HttpError(403, 'Cross-site requests are not accepted.');
    }
  }
}

export const COOKIE_SECURE_NAME = '__Host-ws';
export const COOKIE_PLAIN_NAME = 'ws';

/** Production cookies are Secure and use the __Host- prefix (no Domain, Path=/, HTTPS only). */
export function cookieName(secure: boolean): string {
  return secure ? COOKIE_SECURE_NAME : COOKIE_PLAIN_NAME;
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get('cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}

/**
 * A browser-session cookie (no Max-Age): it goes when the browser closes, and the server forgets
 * the workspace after it has been idle for the configured time anyway.
 */
export function sessionCookie(id: string, secure: boolean): string {
  return [
    `${cookieName(secure)}=${id}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

/**
 * The client's address for rate limiting. Only when DRAWLET_WEB_TRUST_PROXY=1 is the
 * X-Forwarded-For header believed (its last entry, the one the proxy added). Otherwise Route
 * Handlers cannot see the peer address, so every client shares one "direct" bucket, which then
 * acts as a global limit.
 */
export function clientKey(request: Request, env: NodeJS.ProcessEnv = process.env): string {
  if (env['DRAWLET_WEB_TRUST_PROXY'] === '1') {
    const forwarded = request.headers.get('x-forwarded-for');
    const last = forwarded?.split(',').at(-1)?.trim();
    if (last && last.length <= 64) return `ip:${last}`;
  }
  return 'direct';
}
