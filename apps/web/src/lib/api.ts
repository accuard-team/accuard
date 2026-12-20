import type { ApiError } from './types.ts';

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  /** `body` is the parsed response, for endpoints that explain a refusal in their own shape. */
  | { ok: false; status: number; error: ApiError; body: unknown };

/** Call the site's own API. Same origin only; the session cookie goes along automatically. */
export async function api<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {},
): Promise<ApiResult<T>> {
  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST');
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: options.body === undefined ? {} : { 'content-type': 'application/json' },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
  } catch {
    return { ok: false, status: 0, error: { error: 'Could not reach the server.' }, body: null };
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // fall through with a generic message
  }
  if (response.ok) return { ok: true, status: response.status, data: payload as T };
  const error =
    payload && typeof payload === 'object' && 'error' in payload
      ? (payload as ApiError)
      : { error: `Request failed (${response.status}).` };
  return { ok: false, status: response.status, error, body: payload };
}
