/** Input limits, shared by the forms (to warn early) and the server (to enforce). */
export const LIMITS = {
  /** Untrusted or scanned text, in UTF-8 bytes. */
  textBytes: 64 * 1024,
  /** Policy JSON, in UTF-8 bytes. */
  policyBytes: 64 * 1024,
  /** Calldata, as a 0x-prefixed hex string (characters). */
  calldataChars: 32 * 1024,
  /** Source label for untrusted text. */
  sourceChars: 200,
  /** The agent's stated reason (the engine's own limit). */
  reasonChars: 2000,
  /** Whole request body. Above the field limits to leave room for JSON escaping. */
  bodyBytes: 256 * 1024,
} as const;

export const utf8Bytes = (s: string): number => new TextEncoder().encode(s).length;
