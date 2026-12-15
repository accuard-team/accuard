import { createHash } from 'node:crypto';

/**
 * Fingerprints of a decoded attack, for the threat feed (Phase 11). Both are taken over the
 * decoded, normalised text, so the same instruction re-encoded in Base64 instead of Morse gives
 * the same fingerprint.
 */

/** Lowercase words only: punctuation, case and spacing differences disappear. */
export function canonicalWords(viewText: string): string[] {
  return viewText.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

/** SHA-256 of the canonical words. Equal only for the same words in the same order. */
export function exactHash(viewText: string): string {
  return createHash('sha256').update(canonicalWords(viewText).join(' ')).digest('hex');
}

/**
 * 64-bit SimHash over word 3-shingles, as 16 hex digits. Texts that share most of their words
 * in order land a small Hamming distance apart; compare with `hammingDistance`.
 */
export function fuzzyHash(viewText: string): string {
  const words = canonicalWords(viewText);
  const shingles: string[] = [];
  if (words.length < 3) shingles.push(words.join(' '));
  for (let i = 0; i + 3 <= words.length && shingles.length < 4096; i++) {
    shingles.push(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  }
  const counts = new Array<number>(64).fill(0);
  for (const s of shingles) {
    const h = createHash('sha256').update(s).digest().readBigUInt64BE(0);
    for (let bit = 0; bit < 64; bit++) counts[bit]! += (h >> BigInt(bit)) & 1n ? 1 : -1;
  }
  let out = 0n;
  for (let bit = 0; bit < 64; bit++) if (counts[bit]! > 0) out |= 1n << BigInt(bit);
  return out.toString(16).padStart(16, '0');
}

export function hammingDistance(a: string, b: string): number {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}
