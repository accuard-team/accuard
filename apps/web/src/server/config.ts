import 'server-only';

export function intFromEnv(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${name} must be an integer from ${min} to ${max}`);
  }
  return n;
}

/** How long an unused workspace is kept (DRAWLET_WEB_SESSION_IDLE_MINUTES, default 30). */
export function idleMinutes(env: NodeJS.ProcessEnv = process.env): number {
  return intFromEnv(env, 'DRAWLET_WEB_SESSION_IDLE_MINUTES', 30, 1, 24 * 60);
}

/**
 * Where the "Website" link in the header points (DRAWLET_WEB_SITE_URL, default the brand's
 * siteUrl). Only http and https URLs are accepted.
 */
export function siteUrl(fallback: string, env: NodeJS.ProcessEnv = process.env): string {
  const raw = env['DRAWLET_WEB_SITE_URL'];
  if (raw === undefined || raw === '') return fallback;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('DRAWLET_WEB_SITE_URL must be an absolute URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('DRAWLET_WEB_SITE_URL must be an http or https URL');
  }
  return url.href;
}
