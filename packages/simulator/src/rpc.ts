import { fallback, http } from 'viem';
import type { HttpTransportConfig, Transport } from 'viem';

/** One RPC, or several to try in the order given. */
export type RpcUrls = string | readonly string[];

/** The URLs as a list, in order and without repeats. Throws when there is none. */
export function rpcList(urls: RpcUrls): string[] {
  const given = typeof urls === 'string' ? [urls] : urls;
  const list = [...new Set(given.map((url) => url.trim()).filter(Boolean))];
  if (list.length === 0) throw new Error('give at least one RPC URL');
  return list;
}

/** The URLs in a comma-separated setting, such as an environment variable. */
export function rpcListFromSetting(setting: string): string[] {
  return rpcList(setting.split(','));
}

/**
 * A transport for one RPC or several. With several, each request goes to the first, and to the
 * next only when that one fails or is refused (a 429, a timeout, a dropped connection). They are
 * never ranked by speed: the order given is the order used.
 */
export function rpcTransport(urls: RpcUrls, config: HttpTransportConfig = {}): Transport {
  const [first, ...rest] = rpcList(urls);
  if (rest.length === 0) return http(first, config);
  return fallback(
    [first!, ...rest].map((url) => http(url, config)),
    // Each RPC already retries as `config` says; going round the whole list again only adds delay.
    { rank: false, retryCount: 0 },
  );
}
