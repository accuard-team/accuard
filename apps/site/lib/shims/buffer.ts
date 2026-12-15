/**
 * Browser stand-in for the one thing @accuard/scanner asks of Node's `Buffer`: turning Base64,
 * URL-safe Base64 or hex text into bytes. Like Node, it skips characters outside the alphabet
 * instead of throwing.
 */
function fromBase64(text: string): Uint8Array {
  const clean = text
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .replace(/[^A-Za-z0-9+/]/g, '');
  // Node drops a dangling single character; atob would throw on it.
  const usable = clean.length % 4 === 1 ? clean.slice(0, -1) : clean;
  const bin = atob(usable + '='.repeat((4 - (usable.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function fromHex(text: string): Uint8Array {
  // Node stops at the first pair that is not hex.
  const pairs = /^(?:[0-9a-fA-F]{2})*/.exec(text)![0];
  const out = new Uint8Array(pairs.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(pairs.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export const Buffer = {
  from(text: string, encoding?: string): Uint8Array {
    if (encoding === 'base64' || encoding === 'base64url') return fromBase64(text);
    if (encoding === 'hex') return fromHex(text);
    return new TextEncoder().encode(text);
  },
};
