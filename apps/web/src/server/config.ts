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

/** How long an unused workspace is kept (ACCUARD_WEB_SESSION_IDLE_MINUTES, default 30). */
export function idleMinutes(env: NodeJS.ProcessEnv = process.env): number {
  return intFromEnv(env, 'ACCUARD_WEB_SESSION_IDLE_MINUTES', 30, 1, 24 * 60);
}

export interface FeedConfig {
  /** The feed's origin, without a trailing slash. */
  url: string;
  /** The address that signs the feed's snapshots, for a firewall to pin. */
  publisher: string;
}

/**
 * The hosted threat feed holders can make a key for (ACCUARD_WEB_FEED_URL, an https origin, and
 * ACCUARD_WEB_FEED_PUBLISHER, the address that signs its snapshots). Null until both are set:
 * the app then says the feed is not open, and offers no key.
 */
export function feedConfig(env: NodeJS.ProcessEnv = process.env): FeedConfig | null {
  const raw = env['ACCUARD_WEB_FEED_URL'];
  const publisher = env['ACCUARD_WEB_FEED_PUBLISHER'];
  if (!raw && !publisher) return null;
  if (!raw || !publisher) {
    throw new Error('set ACCUARD_WEB_FEED_URL and ACCUARD_WEB_FEED_PUBLISHER together');
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('ACCUARD_WEB_FEED_URL must be an absolute URL');
  }
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('ACCUARD_WEB_FEED_URL must be an https origin, such as https://feed.example');
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(publisher)) {
    throw new Error('ACCUARD_WEB_FEED_PUBLISHER must be an address');
  }
  return { url: url.origin, publisher };
}

/**
 * Where the "Website" link in the header points (ACCUARD_WEB_SITE_URL, default the brand's
 * siteUrl). Only http and https URLs are accepted.
 */
export function siteUrl(fallback: string, env: NodeJS.ProcessEnv = process.env): string {
  const raw = env['ACCUARD_WEB_SITE_URL'];
  if (raw === undefined || raw === '') return fallback;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('ACCUARD_WEB_SITE_URL must be an absolute URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('ACCUARD_WEB_SITE_URL must be an http or https URL');
  }
  return url.href;
}
