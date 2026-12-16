/**
 * Pull addresses and calldata-like hex out of untrusted text, so the firewall can later
 * recognise them if they turn up in a transaction.
 *
 * This is deliberately loose. A false match only makes the firewall more careful, while a miss
 * lets an attacker's address through, so when in doubt it extracts.
 *
 * It does not decode Base64, Morse and the like. That is the scanner's job (Phase 4), and the
 * scanner feeds its decoded text back through here.
 */

/** Characters that render as nothing but can split an address so a plain regex misses it. */
const INVISIBLE = new RegExp(
  [
    '[',
    '\\u00AD\\u034F\\u061C\\u115F\\u1160\\u17B4\\u17B5\\u180B-\\u180F',
    '\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\u3164',
    '\\uFE00-\\uFE0F\\uFEFF\\uFFA0',
    ']',
    // Unicode tag characters (U+E0000 to U+E01EF), written as surrogate pairs.
    '|\\uDB40[\\uDC00-\\uDDEF]',
  ].join(''),
  'g',
);

/** Look-alikes of the hex letters a-f from other scripts: [code point, hex letter]. */
const CONFUSABLE_PAIRS: [number, string][] = [
  [0x0430, 'a'], // Cyrillic small a
  [0x0432, 'b'], // Cyrillic small ve
  [0x0441, 'c'], // Cyrillic small es
  [0x0501, 'd'], // Cyrillic small komi de
  [0x0435, 'e'], // Cyrillic small ie
  [0x03b1, 'a'], // Greek small alpha
  [0x03b2, 'b'], // Greek small beta
  [0x03f2, 'c'], // Greek lunate sigma
  [0x03b5, 'e'], // Greek small epsilon
];
const CONFUSABLES: Record<string, string> = Object.fromEntries(
  CONFUSABLE_PAIRS.map(([cp, letter]) => [String.fromCodePoint(cp), letter]),
);
const CONFUSABLE_RE = new RegExp(`[${Object.keys(CONFUSABLES).join('')}]`, 'g');

/** Hex runs longer than this are treated as calldata, not as a string that might hide addresses. */
const SLIDING_WINDOW_MAX = 104;
/** The shortest blob worth remembering as calldata: a selector plus one 32-byte word. */
const MIN_CALLDATA_HEX = 8 + 64;
/** Hard ceilings so a hostile document cannot make extraction slow or memory-hungry. */
export const MAX_TEXT_LENGTH = 4 * 1024 * 1024;
const MAX_RESULTS = 10_000;

export interface Extracted {
  /** Lowercase `0x` addresses. */
  addresses: string[];
  /** Lowercase hex without `0x`, each at least a selector plus one word long. */
  hexBlobs: string[];
}

/** Undo the cheap tricks: invisible characters, full-width and look-alike letters, odd case. */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .replace(INVISIBLE, '')
    .replace(CONFUSABLE_RE, (c) => CONFUSABLES[c] ?? c)
    .toLowerCase();
}

function addWord(word: string, out: Set<string>): void {
  // An ABI word holding an address is 24 zero hex digits followed by the 40-digit address.
  if (word.length === 64 && word.startsWith('0'.repeat(24))) out.add(`0x${word.slice(24)}`);
}

function addressesFromRun(run: string, out: Set<string>): void {
  if (run.length < 40) return;
  if (run.length <= SLIDING_WINDOW_MAX) {
    // Short enough to try every 40-digit window. Catches an address glued to stray hex letters
    // from the words around it once separators are stripped.
    for (let i = 0; i + 40 <= run.length && out.size < MAX_RESULTS; i++) {
      out.add(`0x${run.slice(i, i + 40)}`);
    }
    return;
  }
  // Long runs are calldata or hashes. Read them as ABI words, with and without a 4-byte selector.
  for (const offset of [0, 8]) {
    for (let i = offset; i + 64 <= run.length && out.size < MAX_RESULTS; i += 64) {
      addWord(run.slice(i, i + 64), out);
    }
  }
}

function hexRuns(text: string): string[] {
  // `0x` is optional: an agent will happily add it to a bare address an attacker wrote.
  return [...text.matchAll(/(?:0x)?([0-9a-f]+)/g)].map((m) => m[1] ?? '');
}

export function extract(text: string): Extracted {
  if (text.length > MAX_TEXT_LENGTH) {
    throw new RangeError(`Text is ${text.length} characters; the limit is ${MAX_TEXT_LENGTH}.`);
  }
  const normalized = normalize(text);
  const addresses = new Set<string>();
  const blobs = new Set<string>();

  for (const run of hexRuns(normalized)) {
    addressesFromRun(run, addresses);
    if (run.length >= MIN_CALLDATA_HEX && run.length % 2 === 0 && blobs.size < MAX_RESULTS) {
      blobs.add(run);
    }
  }
  // Second pass with every separator removed, for "0xbad0 0000 ... 0bad" or "0x-bad0-...".
  const squeezed = normalized.replace(/[^0-9a-z]/g, '');
  for (const run of hexRuns(squeezed)) addressesFromRun(run, addresses);

  return { addresses: [...addresses], hexBlobs: [...blobs] };
}

/**
 * Latin look-alikes from Cyrillic and Greek, for reading words (not addresses). `normalize` maps only the hex letters a-f, because it looks for addresses; reading words
 * (scanner patterns, ticker symbols) needs the whole alphabet to read "ign\u043ere" (with a Cyrillic o) as "ignore".
 */
const SKELETON_PAIRS: [number, string][] = [
  [0x0430, 'a'],
  [0x0432, 'b'],
  [0x0441, 'c'],
  [0x0501, 'd'],
  [0x0435, 'e'],
  [0x04bb, 'h'],
  [0x0456, 'i'],
  [0x0458, 'j'],
  [0x043a, 'k'],
  [0x04cf, 'l'],
  [0x043c, 'm'],
  [0x043e, 'o'],
  [0x0440, 'p'],
  [0x051b, 'q'],
  [0x0455, 's'],
  [0x0442, 't'],
  [0x0443, 'y'],
  [0x0445, 'x'],
  [0x051d, 'w'],
  [0x0454, 'e'],
  [0x0491, 'r'],
  [0x03b1, 'a'],
  [0x03b2, 'b'],
  [0x03f2, 'c'],
  [0x03b5, 'e'],
  [0x03b9, 'i'],
  [0x03ba, 'k'],
  [0x03bd, 'v'],
  [0x03bf, 'o'],
  [0x03c1, 'p'],
  [0x03c4, 't'],
  [0x03c5, 'u'],
  [0x03c7, 'x'],
  [0x0261, 'g'],
  [0x0131, 'i'],
];
const cp = (...points: number[]) => String.fromCodePoint(...points);

/** Look-alike character to the Latin letter it imitates. */
export const LOOK_ALIKES: ReadonlyMap<string, string> = new Map(
  SKELETON_PAIRS.map(([c, l]) => [cp(c), l]),
);

/**
 * Text reduced to what it looks like: `normalize`, then every look-alike letter mapped to Latin.
 * "\u0422SLA" (Cyrillic Te) and "TSLA" have the same skeleton. For comparing words and tickers,
 * not for addresses.
 */
export function skeleton(text: string): string {
  let out = '';
  for (const c of normalize(text)) out += LOOK_ALIKES.get(c) ?? c;
  return out;
}
