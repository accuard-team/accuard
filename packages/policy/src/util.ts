import { keccak256, stringToHex } from 'viem';

export type Address = `0x${string}`;
export type Hex = `0x${string}`;
/** A token the wallet can spend: an ERC-20 contract address, or the chain's native coin. */
export type TokenId = Address | 'native';

export const MAX_UINT256 = 2n ** 256n - 1n;
export const ZERO_HASH: Hex = `0x${'00'.repeat(32)}`;

function sortValue(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const item = (value as Record<string, unknown>)[key];
      if (item !== undefined) out[key] = sortValue(item);
    }
    return out;
  }
  return value;
}

/** JSON with sorted keys and bigints as decimal strings, so equal values always give equal text. */
export function canonicalize(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

export function hashCanonical(value: unknown): Hex {
  return keccak256(stringToHex(canonicalize(value)));
}
