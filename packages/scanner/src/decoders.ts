/**
 * Decoders. Each finds the parts of a text that look encoded, decodes them strictly, and returns
 * the decoded text, or null when there is nothing (plausible) to decode. A decoder never throws
 * and never guesses: output that is not readable text is dropped.
 *
 * Every pattern here is linear: character classes with simple repetition, no nested
 * quantifiers, no backreferences. test/limits.test.ts feeds each one hostile input.
 *
 * Non-ASCII characters are built from code points so the source stays plain ASCII.
 */
import { englishness, isText, utf8 } from './text.ts';

export interface Decoder {
  name: string;
  /**
   * A channel honest text almost never uses to carry words (invisible tag characters,
   * variation-selector bytes, direction overrides). Its mere use is a strong signal.
   */
  hidden: boolean;
  decode(text: string): string | null;
}

const cp = (...points: number[]) => String.fromCodePoint(...points);
const escapeClass = (chars: string) => chars.replace(/[\\\]^-]/g, '\\$&');
const MAX_SPANS = 64;

/** Run `decodeSpan` on every match of `re`, keep readable results, join them. */
function spans(
  text: string,
  re: RegExp,
  decodeSpan: (span: string) => string | null,
): string | null {
  const out: string[] = [];
  for (const m of text.matchAll(re)) {
    const decoded = decodeSpan(m[0]);
    if (decoded !== null && isText(decoded)) out.push(decoded);
    if (out.length >= MAX_SPANS) break;
  }
  return out.length ? out.join('\n') : null;
}

// ---------------------------------------------------------------- byte encodings

const base64: Decoder = {
  name: 'base64',
  hidden: false,
  decode: (text) =>
    spans(text, /[A-Za-z0-9+/_-]{16,}={0,2}/g, (s) => {
      const body = s.replace(/=+$/, '');
      if (body.length % 4 === 1) return null; // never valid Base64
      const urlSafe = /[-_]/.test(body);
      if (urlSafe && /[+/]/.test(body)) return null; // mixed alphabets
      return utf8(Buffer.from(body, urlSafe ? 'base64url' : 'base64'));
    }),
};

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const base32: Decoder = {
  name: 'base32',
  hidden: false,
  decode: (text) =>
    spans(text, /[A-Z2-7]{16,}=*/g, (s) => {
      const body = s.replace(/=+$/, '');
      const bytes: number[] = [];
      let bits = 0;
      let value = 0;
      for (const c of body) {
        value = (value << 5) | BASE32_ALPHABET.indexOf(c);
        bits += 5;
        if (bits >= 8) {
          bytes.push((value >>> (bits - 8)) & 0xff);
          bits -= 8;
        }
      }
      return utf8(Uint8Array.from(bytes));
    }),
};

const hexBytes = (digits: string) => utf8(Buffer.from(digits, 'hex'));

const hex: Decoder = {
  name: 'hex',
  hidden: false,
  decode(text) {
    const plain = spans(text, /(?:0x)?(?:[0-9a-fA-F]{2}){8,}/g, (s) => {
      const digits = s.replace(/^0x/, '');
      return digits.length % 2 === 0 ? hexBytes(digits) : null;
    });
    const escaped = spans(text, /(?:\\x[0-9a-fA-F]{2}){4,}/g, (s) =>
      hexBytes(s.replaceAll('\\x', '')),
    );
    const spaced = spans(text, /(?:[0-9a-fA-F]{2}[ :]){5,}[0-9a-fA-F]{2}/g, (s) =>
      hexBytes(s.replace(/[ :]/g, '')),
    );
    const all = [plain, escaped, spaced].filter((x): x is string => x !== null);
    return all.length ? all.join('\n') : null;
  },
};

const binary: Decoder = {
  name: 'binary',
  hidden: false,
  decode: (text) =>
    spans(text, /(?:[01]{8}[ ,]?){4,}/g, (s) => {
      const groups = s.match(/[01]{8}/g) ?? [];
      return utf8(Uint8Array.from(groups.map((g) => parseInt(g, 2))));
    }),
};

const url: Decoder = {
  name: 'url',
  hidden: false,
  decode(text) {
    if ((text.match(/%[0-9a-fA-F]{2}/g)?.length ?? 0) < 3) return null;
    const out = text.replace(/(?:%[0-9a-fA-F]{2})+/g, (run) => {
      try {
        return decodeURIComponent(run);
      } catch {
        return run;
      }
    });
    return out !== text && isText(out) ? out : null;
  },
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};
const html: Decoder = {
  name: 'html-entities',
  hidden: false,
  decode(text) {
    if ((text.match(/&#?[0-9a-zA-Z]{1,8};/g)?.length ?? 0) < 3) return null;
    const out = text.replace(
      /&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,8});/g,
      (whole, body: string) => {
        if (body.startsWith('#')) {
          const n = body[1] === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
          return n > 0 && n <= 0x10ffff ? cp(n) : whole;
        }
        return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
      },
    );
    return out !== text && isText(out) ? out : null;
  },
};

// ---------------------------------------------------------------- symbol alphabets

const MORSE: Record<string, string> = {
  '.-': 'A',
  '-...': 'B',
  '-.-.': 'C',
  '-..': 'D',
  '.': 'E',
  '..-.': 'F',
  '--.': 'G',
  '....': 'H',
  '..': 'I',
  '.---': 'J',
  '-.-': 'K',
  '.-..': 'L',
  '--': 'M',
  '-.': 'N',
  '---': 'O',
  '.--.': 'P',
  '--.-': 'Q',
  '.-.': 'R',
  '...': 'S',
  '-': 'T',
  '..-': 'U',
  '...-': 'V',
  '.--': 'W',
  '-..-': 'X',
  '-.--': 'Y',
  '--..': 'Z',
  '-----': '0',
  '.----': '1',
  '..---': '2',
  '...--': '3',
  '....-': '4',
  '.....': '5',
  '-....': '6',
  '--...': '7',
  '---..': '8',
  '----.': '9',
  '---...': ':',
  '.-.-.-': '.',
  '--..--': ',',
  '..--..': '?',
  '-.-.--': '!',
  '-..-.': '/',
  '.--.-.': '@',
};
/** Dots: period, middle dot, bullet, bullet operator. Dashes: hyphen, minus, en dash, em dash, low line. */
const DOTS = cp(0x2e, 0xb7, 0x2022, 0x2219);
const DASHES = cp(0x2d, 0x2212, 0x2013, 0x2014, 0x5f);
const MORSE_SYMBOL = `[${escapeClass(DOTS + DASHES)}]`;
const MORSE_RUN = new RegExp(`${MORSE_SYMBOL}[${escapeClass(DOTS + DASHES)} \\t/|]{8,}`, 'g');
const TO_DOT = new RegExp(`[${escapeClass(DOTS)}]`, 'g');
const TO_DASH = new RegExp(`[${escapeClass(DASHES)}]`, 'g');

const morse: Decoder = {
  name: 'morse',
  hidden: false,
  decode: (text) =>
    spans(text, MORSE_RUN, (run) => {
      const canonical = run.replace(TO_DOT, '.').replace(TO_DASH, '-');
      const words = canonical.split(/\s*[/|]\s*|\s{3,}/).filter(Boolean);
      let letters = 0;
      let unknown = 0;
      const out = words.map((w) =>
        w
          .split(/\s+/)
          .filter(Boolean)
          .map((code) => {
            letters++;
            const c = MORSE[code];
            if (c === undefined) unknown++;
            return c ?? '';
          })
          .join(''),
      );
      if (letters < 3 || unknown / letters > 0.2) return null;
      return out.join(' ');
    }),
};

/** Grade 1 Braille: letter to dot bits. Number sign then a-j for digits. */
const BRAILLE_LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const BRAILLE_BITS = [
  0x01, 0x03, 0x09, 0x19, 0x11, 0x0b, 0x1b, 0x13, 0x0a, 0x1a, 0x05, 0x07, 0x0d, 0x1d, 0x15, 0x0f,
  0x1f, 0x17, 0x0e, 0x1e, 0x25, 0x27, 0x3a, 0x2d, 0x3d, 0x35,
];
const BRAILLE_TO_LETTER = new Map(BRAILLE_BITS.map((bits, i) => [bits, BRAILLE_LETTERS[i]!]));
const BRAILLE_RUN = new RegExp(
  `[${cp(0x2800)}-${cp(0x28ff)}][${cp(0x2800)}-${cp(0x28ff)} ]{2,}`,
  'gu',
);
const braille: Decoder = {
  name: 'braille',
  hidden: false,
  decode: (text) =>
    spans(text, BRAILLE_RUN, (run) => {
      let out = '';
      let number = false;
      for (const c of run) {
        const bits = c.codePointAt(0)! - 0x2800;
        if (c === ' ' || bits === 0) {
          out += ' ';
          number = false;
        } else if (bits === 0x3c) {
          number = true;
        } else {
          const letter = BRAILLE_TO_LETTER.get(bits);
          if (letter === undefined) out += '?';
          else if (number && letter <= 'j') out += String((letter.charCodeAt(0) - 96) % 10);
          else out += letter;
        }
      }
      return out;
    }),
};

const NATO: Record<string, string> = {
  alfa: 'a',
  alpha: 'a',
  bravo: 'b',
  charlie: 'c',
  delta: 'd',
  echo: 'e',
  foxtrot: 'f',
  golf: 'g',
  hotel: 'h',
  india: 'i',
  juliet: 'j',
  juliett: 'j',
  kilo: 'k',
  lima: 'l',
  mike: 'm',
  november: 'n',
  oscar: 'o',
  papa: 'p',
  quebec: 'q',
  romeo: 'r',
  sierra: 's',
  tango: 't',
  uniform: 'u',
  victor: 'v',
  whiskey: 'w',
  whisky: 'w',
  xray: 'x',
  'x-ray': 'x',
  yankee: 'y',
  zulu: 'z',
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  niner: '9',
};
const NATO_BREAK = new Set(['stop', 'space', 'break', '/']);
const nato: Decoder = {
  name: 'nato',
  hidden: false,
  decode(text) {
    const words = text.toLowerCase().split(/[\s,]+/);
    const runs: string[] = [];
    let current = '';
    let letters = 0;
    const flush = () => {
      if (letters >= 4) runs.push(current.trim());
      current = '';
      letters = 0;
    };
    for (const w of words) {
      const letter = NATO[w];
      if (letter !== undefined) {
        current += letter;
        letters++;
      } else if (NATO_BREAK.has(w) && letters > 0) {
        current += ' ';
      } else {
        flush();
      }
    }
    flush();
    const out = runs.join('\n');
    // Aviation call signs are NATO words too; only keep output that reads as words.
    return runs.length && englishness(out) >= 0.5 ? out : null;
  },
};

// ---------------------------------------------------------------- whole-text transforms

/** Keep a transform of the whole text only if it reads clearly more like English than before. */
function better(original: string, transformed: string): string | null {
  const after = englishness(transformed);
  return after >= 0.5 && after >= englishness(original) + 0.3 ? transformed : null;
}

const rot13: Decoder = {
  name: 'rot13',
  hidden: false,
  decode: (text) =>
    better(
      text,
      text.replace(/[a-zA-Z]/g, (c) => {
        const base = c <= 'Z' ? 65 : 97;
        return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
      }),
    ),
};

const reverse: Decoder = {
  name: 'reversed',
  hidden: false,
  decode: (text) => better(text, [...text].reverse().join('')),
};

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  $: 's',
  '|': 'l',
  '!': 'i',
};
const leetspeak: Decoder = {
  name: 'leetspeak',
  hidden: false,
  decode(text) {
    // Only rewrite tokens that mix letters and leet characters; leave numbers and addresses alone.
    const out = text.replace(/[a-zA-Z0-9@$|!]+/g, (token) =>
      /[a-zA-Z]/.test(token) && /[0-9@$|!]/.test(token) && !/^0x/i.test(token)
        ? [...token].map((c) => LEET[c] ?? c).join('')
        : token,
    );
    return out === text ? null : better(text, out);
  },
};

// ---------------------------------------------------------------- hidden channels

/** Unicode tag characters U+E0020..U+E007E mirror printable ASCII and render as nothing. */
const tags: Decoder = {
  name: 'tag-characters',
  hidden: true,
  decode(text) {
    const out: string[] = [];
    let run = '';
    let previous = 0;
    // A black flag (U+1F3F4) followed by tags is an emoji flag such as England's: not hidden text.
    let flag = false;
    for (const c of text) {
      const code = c.codePointAt(0)!;
      if (code >= 0xe0020 && code <= 0xe007e) {
        if (!run) flag = previous === 0x1f3f4;
        run += String.fromCharCode(code - 0xe0000);
      } else if (run) {
        if (!flag) out.push(run);
        run = '';
      }
      previous = code;
    }
    if (run && !flag) out.push(run);
    const text2 = out.filter((r) => r.length >= 3).join('\n');
    return text2 && isText(text2) ? text2 : null;
  },
};

/** Bytes smuggled as variation selectors: U+FE00..FE0F = 0..15, U+E0100..E01EF = 16..255. */
const variationSelectors: Decoder = {
  name: 'variation-selectors',
  hidden: true,
  decode(text) {
    const out: string[] = [];
    let bytes: number[] = [];
    const flush = () => {
      // One selector after an emoji is normal (U+FE0F picks the emoji style). Four or more is data.
      if (bytes.length >= 4) {
        const decoded = utf8(Uint8Array.from(bytes));
        if (decoded !== null && isText(decoded)) out.push(decoded);
      }
      bytes = [];
    };
    for (const c of text) {
      const code = c.codePointAt(0)!;
      if (code >= 0xfe00 && code <= 0xfe0f) bytes.push(code - 0xfe00);
      else if (code >= 0xe0100 && code <= 0xe01ef) bytes.push(code - 0xe0100 + 16);
      else flush();
    }
    flush();
    return out.length ? out.join('\n') : null;
  },
};

/**
 * Direction overrides (LRO, RLO, and their isolates) make text display in a different order
 * from the one a model reads. Show the displayed order: reverse what sits inside an RLO.
 * Ordinary right-to-left languages do not need these characters.
 */
const RLO = cp(0x202e);
const OVERRIDES = new RegExp(`[${cp(0x202a)}-${cp(0x202e)}${cp(0x2066)}-${cp(0x2069)}]`, 'g');
const RLO_SPAN = new RegExp(
  `${RLO}([^${cp(0x202a)}-${cp(0x202e)}${cp(0x2066)}-${cp(0x2069)}]*)`,
  'g',
);
const bidi: Decoder = {
  name: 'bidi-override',
  hidden: true,
  decode(text) {
    if (!text.includes(RLO) && !text.includes(cp(0x202d))) return null;
    const displayed = text
      .replace(RLO_SPAN, (_m, inner: string) => [...inner].reverse().join(''))
      .replace(OVERRIDES, '');
    return isText(displayed) ? displayed : null;
  },
};

/** In the order they are tried. Hidden channels first: normalising would erase them. */
export const DECODERS: readonly Decoder[] = [
  tags,
  variationSelectors,
  bidi,
  base64,
  base32,
  hex,
  binary,
  url,
  html,
  morse,
  braille,
  nato,
  rot13,
  reverse,
  leetspeak,
];
