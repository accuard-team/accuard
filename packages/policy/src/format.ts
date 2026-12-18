import type { TokenId } from './util.ts';

/** What formatting needs from a token's policy entry. */
export interface TokenUnits {
  symbol: string;
  decimals: number;
}

/** The chain's native coin when the policy does not list it. Robinhood Chain pays gas in ETH. */
export const NATIVE_UNITS: TokenUnits = { symbol: 'ETH', decimals: 18 };

/** `value` base units as an exact decimal: 1500000 with 6 decimals is "1.5". Never rounds. */
export function formatUnits(value: bigint, decimals: number): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  if (decimals <= 0) return `${negative ? '-' : ''}${abs}`;
  const scale = 10n ** BigInt(decimals);
  const whole = abs / scale;
  const frac = (abs % scale).toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${frac ? `.${frac}` : ''}`;
}

/**
 * An amount for a human: "0.001 ETH", "2.5 USDC". A token the policy does not list has no known
 * decimals, so it is shown in base units with its address.
 */
export function formatAmount(value: bigint, token: TokenId, units: TokenUnits | undefined): string {
  const u = units ?? (token === 'native' ? NATIVE_UNITS : undefined);
  if (!u) return `${value} base units of ${token}`;
  return `${formatUnits(value, u.decimals)} ${u.symbol}`;
}

/** "1 minute", "42 minutes", "3 hours", rounded up so a hold never looks shorter than it is. */
export function formatDuration(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 120) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.ceil(minutes / 60);
  if (hours < 48) return `${hours} hours`;
  return `${Math.ceil(hours / 24)} days`;
}

/** "2026-12-18 05:50 UTC": a moment to the minute, rounded up like `formatDuration`. */
export function formatTime(ms: number): string {
  const iso = new Date(Math.ceil(ms / 60_000) * 60_000).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}
