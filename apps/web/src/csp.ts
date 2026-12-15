/**
 * Content-Security-Policy for pages. Scripts and styles run only with this request's nonce (Next
 * adds it to its own tags); nothing loads from another origin; nothing may frame the site.
 */
export function pageCsp(nonce: string, dev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // Development tooling injects unhashed styles; production allows only nonce'd ones.
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'none'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

/** For JSON responses: nothing in them may ever run or load. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";
