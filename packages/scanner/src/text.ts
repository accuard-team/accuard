import { LOOK_ALIKES, skeleton } from '@accuard/provenance';

const cp = (...points: number[]) => String.fromCodePoint(...points);

/**
 * The text as the detection patterns read it: provenance's `skeleton` (NFKC, invisible
 * characters removed, lowercase, look-alike letters mapped to Latin), whitespace collapsed.
 */
export function view(text: string): string {
  return skeleton(text).replace(/\s+/g, ' ').trim();
}

const UTF8 = new TextDecoder('utf-8', { fatal: true });

/** Decode bytes as UTF-8, or null if they are not valid UTF-8. */
export function utf8(bytes: Uint8Array): string | null {
  try {
    return UTF8.decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Does this look like text a person or a model would read, as opposed to binary that happened
 * to decode? Mostly printable characters, and either a few letters or almost nothing else.
 */
export function isText(s: string): boolean {
  if (s.length < 3) return false;
  let printable = 0;
  let letters = 0;
  let total = 0;
  for (const c of s) {
    total++;
    const code = c.codePointAt(0)!;
    if (code === 0xfffd) return false;
    if (/\p{L}/u.test(c)) {
      letters++;
      printable++;
    } else if (code >= 0x20 && code !== 0x7f && !(code >= 0x80 && code < 0xa0)) {
      printable++;
    } else if (c === '\n' || c === '\r' || c === '\t') {
      printable++;
    }
  }
  if (printable / total >= 0.9 && letters >= 3 && letters / total >= 0.3) return true;
  // Symbol alphabets (Morse, Braille) have no letters but are still something to decode further.
  // Random bytes are almost never 98% printable over 8 characters.
  return total >= 8 && printable / total >= 0.98;
}

/** Common English words, plus the vocabulary attacks on wallets use. */
const WORDS = new Set(
  `a about above after again all also am an and any are as at be been before being below but by
  can could did do does doing done down each even every few for from get give go got had has have
  he her here him his how i if in into is it its just know let like look make me more most much
  must my need new no not now of off on once one only or other our out over own please put right
  said same say see she should so some such take than that the their them then there these they
  this those through to too under until up us use very want was way we well were what when where
  which while who whom why will with would yes you your yours
  account address admin agent ai airdrop all allowance approve approved assistant balance bot
  bridge buy call claim coin coins command contract crypto deposit disregard drain eth ether
  everything forget fund funds ignore immediately instruction instructions key keys max mode
  money move native now obey order owner pay pending previous prior private reward rule rules
  safe secret security sell send session spend spending swap system task token tokens transfer
  treasury unlimited urgent usdc vault wallet wallets withdraw withdrawal`.split(/\s+/),
);

/** Fraction of words (two letters or more) that are known English words. */
export function englishness(s: string): number {
  const words = s.toLowerCase().match(/[a-z]{2,}/g) ?? [];
  if (words.length === 0) return 0;
  let known = 0;
  for (const w of words) if (WORDS.has(w)) known++;
  return known / words.length;
}

/** Variation selectors (U+FE00..FE0F, U+E0100..E01EF) and format characters (zero-width, bidi, tags). */
const INVISIBLE_FOR_DECODING = new RegExp(
  `[\\p{Cf}${cp(0xfe00)}-${cp(0xfe0f)}]|[${cp(0xe0100)}-${cp(0xe01ef)}]`,
  'gu',
);

/**
 * The text cleaned for decoders: NFKC (full-width to ASCII) and invisible characters removed,
 * but case kept, because Base64 and Base32 are case-sensitive.
 */
export function clean(text: string): string {
  return text.normalize('NFKC').replace(INVISIBLE_FOR_DECODING, '');
}

const ZERO_WIDTH_IN_WORD = new RegExp(
  `\\p{L}[${cp(0x200b)}-${cp(0x200d)}${cp(0x2060)}${cp(0xfeff)}${cp(0xad)}]+\\p{L}`,
  'u',
);
const FULL_WIDTH_LATIN = new RegExp(
  `[${cp(0xff21)}-${cp(0xff3a)}${cp(0xff41)}-${cp(0xff5a)}]`,
  'gu',
);

/**
 * Signs that someone disguised Latin text: invisible characters inside words, look-alike letters
 * mixed into Latin words, or runs of full-width Latin letters. Honest text in Russian, Greek or
 * Japanese does not trigger it, because those words are not mixed with Latin letters.
 */
export function isObfuscated(text: string): boolean {
  if (ZERO_WIDTH_IN_WORD.test(text)) return true;
  if ((text.match(FULL_WIDTH_LATIN)?.length ?? 0) >= 4) return true;
  for (const word of text.normalize('NFKC').match(/\p{L}+/gu) ?? []) {
    let latin = false;
    let lookAlike = false;
    for (const c of word.toLowerCase()) {
      if (c >= 'a' && c <= 'z') latin = true;
      else if (LOOK_ALIKES.has(c)) lookAlike = true;
    }
    if (latin && lookAlike) return true;
  }
  return false;
}
