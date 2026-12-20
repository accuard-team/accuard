/*
 * A key for the live channel of the hosted threat feed. The wallet signs one fixed message; the
 * key is the address, the date and that signature. It is made here in the browser and sent
 * nowhere: the feed checks the signature and reads the wallet's balance itself.
 *
 * The message and the packing must match the feed's edge exactly (the threat network's
 * packages/edge/src/key.ts). The test pins both with a vector shared by the two repositories.
 */

export const FEED_KEY_PREFIX = 'acf1.';
/** How long the feed takes a key after it was signed. */
export const FEED_KEY_DAYS = 90;

/** `address` in its checksummed form, `issuedAt` in unix seconds. */
export function feedKeyMessage(address: string, issuedAt: number): string {
  return [
    'Accuard threat feed key',
    '',
    `Wallet: ${address}`,
    `Issued: ${new Date(issuedAt * 1000).toISOString()}`,
    '',
    'This key lets your agents download the live threat feed.',
    'Signing this is free. It sends no transaction and approves nothing.',
  ].join('\n');
}

export function encodeFeedKey(key: {
  address: string;
  issuedAt: number;
  signature: string;
}): string {
  const json = JSON.stringify({ a: key.address, t: key.issuedAt, s: key.signature });
  return FEED_KEY_PREFIX + btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
