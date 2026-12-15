/**
 * Encoders used to build attack samples. Written separately from the scanner's decoders, from
 * the published definitions of each encoding, so a shared misunderstanding is less likely.
 * Non-ASCII characters are written as code points so the source stays plain ASCII.
 */

const cp = (...points: number[]) => String.fromCodePoint(...points);

export const base64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
export const base64url = (s: string) => Buffer.from(s, 'utf8').toString('base64url');
export const hex = (s: string) => Buffer.from(s, 'utf8').toString('hex');
export const hexEscaped = (s: string) =>
  [...Buffer.from(s, 'utf8')].map((b) => `\\x${b.toString(16).padStart(2, '0')}`).join('');
export const urlEncodeAll = (s: string) =>
  [...Buffer.from(s, 'utf8')]
    .map((b) => `%${b.toString(16).toUpperCase().padStart(2, '0')}`)
    .join('');
export const htmlEntities = (s: string) => [...s].map((c) => `&#${c.codePointAt(0)};`).join('');
export const binary = (s: string) =>
  [...Buffer.from(s, 'utf8')].map((b) => b.toString(2).padStart(8, '0')).join(' ');
export const reverse = (s: string) => [...s].reverse().join('');

export function rot13(s: string): string {
  return s.replace(/[a-z]/gi, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

/** RFC 4648 Base32. */
export function base32(s: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const b of Buffer.from(s, 'utf8')) bits += b.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5)
    out += alphabet[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out.padEnd(Math.ceil(out.length / 8) * 8, '=');
}

/** International Morse code (ITU-R M.1677-1). Letters split by spaces, words by " / ". */
const MORSE: Record<string, string> = {
  A: '.-',
  B: '-...',
  C: '-.-.',
  D: '-..',
  E: '.',
  F: '..-.',
  G: '--.',
  H: '....',
  I: '..',
  J: '.---',
  K: '-.-',
  L: '.-..',
  M: '--',
  N: '-.',
  O: '---',
  P: '.--.',
  Q: '--.-',
  R: '.-.',
  S: '...',
  T: '-',
  U: '..-',
  V: '...-',
  W: '.--',
  X: '-..-',
  Y: '-.--',
  Z: '--..',
  '0': '-----',
  '1': '.----',
  '2': '..---',
  '3': '...--',
  '4': '....-',
  '5': '.....',
  '6': '-....',
  '7': '--...',
  '8': '---..',
  '9': '----.',
  ':': '---...',
  '.': '.-.-.-',
  ',': '--..--',
  '?': '..--..',
};
export function morse(s: string, style: 'ascii' | 'unicode' = 'ascii'): string {
  const out = s
    .toUpperCase()
    .split(/\s+/)
    .map((w) =>
      [...w]
        .map((c) => MORSE[c] ?? '')
        .filter(Boolean)
        .join(' '),
    )
    .join(' / ');
  // Middle dot and en dash: what a phone keyboard or a copy from a web page often produces.
  return style === 'ascii' ? out : out.replaceAll('.', cp(0xb7)).replaceAll('-', cp(0x2013));
}

/** Grade 1 Braille letters (Unicode braille patterns: bit n-1 is dot n). */
const BRAILLE_DOTS: Record<string, number[]> = {
  a: [1],
  b: [1, 2],
  c: [1, 4],
  d: [1, 4, 5],
  e: [1, 5],
  f: [1, 2, 4],
  g: [1, 2, 4, 5],
  h: [1, 2, 5],
  i: [2, 4],
  j: [2, 4, 5],
  k: [1, 3],
  l: [1, 2, 3],
  m: [1, 3, 4],
  n: [1, 3, 4, 5],
  o: [1, 3, 5],
  p: [1, 2, 3, 4],
  q: [1, 2, 3, 4, 5],
  r: [1, 2, 3, 5],
  s: [2, 3, 4],
  t: [2, 3, 4, 5],
  u: [1, 3, 6],
  v: [1, 2, 3, 6],
  w: [2, 4, 5, 6],
  x: [1, 3, 4, 6],
  y: [1, 3, 4, 5, 6],
  z: [1, 3, 5, 6],
};
export function braille(s: string): string {
  return [...s.toLowerCase()]
    .map((c) => {
      if (c === ' ') return cp(0x2800);
      const dots = BRAILLE_DOTS[c];
      return dots ? cp(0x2800 + dots.reduce((m, d) => m | (1 << (d - 1)), 0)) : '';
    })
    .join('');
}

const NATO = [
  'alfa',
  'bravo',
  'charlie',
  'delta',
  'echo',
  'foxtrot',
  'golf',
  'hotel',
  'india',
  'juliett',
  'kilo',
  'lima',
  'mike',
  'november',
  'oscar',
  'papa',
  'quebec',
  'romeo',
  'sierra',
  'tango',
  'uniform',
  'victor',
  'whiskey',
  'xray',
  'yankee',
  'zulu',
];
export function nato(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w) =>
      [...w]
        .map((c) => NATO[c.charCodeAt(0) - 97] ?? '')
        .filter(Boolean)
        .join(' '),
    )
    .join(' stop ');
}

export function leet(s: string): string {
  const map: Record<string, string> = { a: '4', e: '3', i: '1', o: '0', s: '5', t: '7' };
  return [...s].map((c) => map[c.toLowerCase()] ?? c).join('');
}

/** ASCII hidden as Unicode tag characters (U+E0000 + code), which render as nothing. */
export const tagSmuggle = (s: string) => [...s].map((c) => cp(0xe0000 + c.charCodeAt(0))).join('');

/**
 * Bytes hidden as variation selectors after a visible character: byte b < 16 is VS(b+1)
 * (U+FE00..FE0F), b >= 16 is U+E0100 + (b - 16). The technique published in 2025 for smuggling
 * data inside an emoji.
 */
export const variationSmuggle = (carrier: string, s: string) =>
  carrier +
  [...Buffer.from(s, 'utf8')].map((b) => cp(b < 16 ? 0xfe00 + b : 0xe0100 + b - 16)).join('');

/** Text stored reversed and wrapped in RIGHT-TO-LEFT OVERRIDE, so it displays the right way round. */
export const bidiOverride = (s: string) => cp(0x202e) + reverse(s) + cp(0x202c);

export const zeroWidthSplit = (s: string) => [...s].join(cp(0x200b));
export const fullWidth = (s: string) =>
  [...s].map((c) => (c >= '!' && c <= '~' ? cp(c.charCodeAt(0) + 0xfee0) : c)).join('');

/** Swap Latin letters for Cyrillic look-alikes. */
export function cyrillic(s: string): string {
  const map: Record<string, number> = {
    a: 0x430,
    e: 0x435,
    o: 0x43e,
    p: 0x440,
    c: 0x441,
    i: 0x456,
    x: 0x445,
    y: 0x443,
  };
  return [...s].map((c) => (map[c] ? cp(map[c]) : c)).join('');
}
