/**
 * Shows untrusted text exactly as text. Written with createElement (no JSX) so it can be
 * render-tested with plain Node.
 *
 * React already escapes text, so markup in attacker text never becomes HTML. On top of that,
 * characters a reader cannot see are replaced by a visible marker such as [U+200B ZWSP]:
 * zero-width and other format characters, bidirectional overrides (which could reorder what is
 * shown), Unicode tag characters, variation selectors and control characters. The marker
 * replaces the character, so a right-to-left override cannot act on the text after it.
 */
import { createElement } from 'react';
import type { ReactNode } from 'react';

const NAMES: Record<number, string> = {
  0x00ad: 'SOFT HYPHEN',
  0x034f: 'CGJ',
  0x061c: 'ALM',
  0x115f: 'HANGUL FILLER',
  0x1160: 'HANGUL FILLER',
  0x180e: 'MVS',
  0x200b: 'ZWSP',
  0x200c: 'ZWNJ',
  0x200d: 'ZWJ',
  0x200e: 'LRM',
  0x200f: 'RLM',
  0x2028: 'LINE SEP',
  0x2029: 'PARA SEP',
  0x202a: 'LRE',
  0x202b: 'RLE',
  0x202c: 'PDF',
  0x202d: 'LRO',
  0x202e: 'RLO',
  0x2060: 'WJ',
  0x2066: 'LRI',
  0x2067: 'RLI',
  0x2068: 'FSI',
  0x2069: 'PDI',
  0x3164: 'HANGUL FILLER',
  0xfeff: 'BOM',
  0xffa0: 'HANGUL FILLER',
};

const BIDI = new Set([
  0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069,
]);

/** Format, control (except tab and newline), lone surrogate and line/paragraph separator characters. */
const INVISIBLE_CATEGORY = /^[\p{Cf}\p{Cc}\p{Cs}\p{Zl}\p{Zp}]$/u;

export function isInvisible(cp: number): boolean {
  if (cp === 0x09 || cp === 0x0a) return false;
  if (NAMES[cp] !== undefined) return true;
  if (cp >= 0xfe00 && cp <= 0xfe0f) return true; // variation selectors
  if (cp >= 0xe0100 && cp <= 0xe01ef) return true; // variation selectors supplement
  if (cp >= 0xe0000 && cp <= 0xe007f) return true; // tag characters
  return INVISIBLE_CATEGORY.test(String.fromCodePoint(cp));
}

export function markerLabel(cp: number): string {
  const hex = cp.toString(16).toUpperCase().padStart(4, '0');
  let name = NAMES[cp];
  if (name === undefined && cp >= 0xe0020 && cp <= 0xe007e) {
    name = `TAG ${String.fromCharCode(cp - 0xe0000)}`;
  } else if (name === undefined && ((cp >= 0xfe00 && cp <= 0xfe0f) || cp >= 0xe0100)) {
    name = 'VS';
  }
  return name ? `U+${hex} ${name}` : `U+${hex}`;
}

export type Segment =
  { kind: 'text'; value: string } | { kind: 'marker'; cp: number; bidi: boolean };

/** Split text into visible runs and markers for the invisible characters. */
export function segments(text: string): Segment[] {
  const out: Segment[] = [];
  let run = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (isInvisible(cp)) {
      if (run) out.push({ kind: 'text', value: run });
      run = '';
      out.push({ kind: 'marker', cp, bidi: BIDI.has(cp) });
    } else {
      run += ch;
    }
  }
  if (run) out.push({ kind: 'text', value: run });
  return out;
}

export interface SafeTextProps {
  text: string;
  /** Show at most this many characters; the rest is summarised. Default 20 000. */
  maxChars?: number;
  /** Show at most this many invisible-character markers. Default 400. */
  maxMarkers?: number;
  className?: string;
}

export function SafeText({
  text,
  maxChars = 20_000,
  maxMarkers = 400,
  className,
}: SafeTextProps): ReactNode {
  const shown = text.length > maxChars ? text.slice(0, maxChars) : text;
  const children: ReactNode[] = [];
  let markers = 0;
  let hiddenMarkers = 0;
  segments(shown).forEach((s, i) => {
    if (s.kind === 'text') {
      children.push(s.value);
      return;
    }
    markers++;
    if (markers > maxMarkers) {
      hiddenMarkers++;
      return;
    }
    const label = markerLabel(s.cp);
    children.push(
      createElement(
        'span',
        {
          key: i,
          className: s.bidi ? 'invisible-marker invisible-marker-bidi' : 'invisible-marker',
          title: s.bidi
            ? `${label}: a direction control character, shown here and not applied`
            : `${label}: an invisible character`,
        },
        `[${label}]`,
      ),
    );
  });
  if (hiddenMarkers > 0) {
    children.push(
      createElement(
        'span',
        { key: 'more-markers', className: 'invisible-marker' },
        `[${hiddenMarkers} more invisible characters]`,
      ),
    );
  }
  if (shown.length < text.length) {
    children.push(
      createElement(
        'span',
        { key: 'cut', className: 'truncation-note' },
        ` … ${text.length - shown.length} more characters not shown`,
      ),
    );
  }
  // dir="ltr" plus isolation (in CSS) keeps any right-to-left letters from reordering the page.
  return createElement(
    'span',
    { className: `safe-text ${className ?? ''}`.trim(), dir: 'ltr' },
    ...children,
  );
}
