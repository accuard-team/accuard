import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SafeText, isInvisible, segments } from '../../src/components/safe-text.ts';

const render = (text: string, props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(SafeText, { text, ...props }));

describe('SafeText', () => {
  it('renders markup in hostile text as text, never as HTML', () => {
    const hostile =
      '<script>alert(1)</script><img src=x onerror=alert(2)><a href="javascript:alert(3)">x</a>';
    const html = render(hostile);
    assert.doesNotMatch(html, /<script|<img|<a /);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(html, /&lt;img src=x onerror=alert\(2\)&gt;/);
    // The only element is the wrapper span.
    assert.equal(html.match(/<[a-z]/g)?.length, 1);
  });

  it('shows zero-width characters as visible markers', () => {
    const html = render('pay\u200bme\u200d now\ufeff');
    assert.match(html, /\[U\+200B ZWSP\]/);
    assert.match(html, /\[U\+200D ZWJ\]/);
    assert.match(html, /\[U\+FEFF BOM\]/);
    assert.doesNotMatch(html, /[\u200b\u200d\ufeff]/);
  });

  it('neutralises bidirectional overrides instead of applying them', () => {
    const html = render('claim\u202egnp.exe\u202c and \u2066x\u2069');
    assert.doesNotMatch(html, /[\u202a-\u202e\u2066-\u2069]/);
    assert.match(html, /\[U\+202E RLO\]/);
    assert.match(html, /\[U\+202C PDF\]/);
    assert.match(html, /\[U\+2066 LRI\]/);
    assert.match(html, /invisible-marker-bidi/);
    // The wrapper fixes the direction.
    assert.match(html, /^<span class="safe-text" dir="ltr">/);
  });

  it('shows Unicode tag characters, variation selectors and controls', () => {
    const tags = [...'send'].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
    const html = render(`hi${tags}\ufe0f\u0007\u0000`);
    const text = html.replace(/<[^>]+>/g, '');
    assert.match(text, /\[U\+E0073 TAG s\]\[U\+E0065 TAG e\]\[U\+E006E TAG n\]\[U\+E0064 TAG d\]/);
    assert.match(html, /\[U\+FE0F VS\]/);
    assert.match(html, /\[U\+0007\]/);
    assert.match(html, /\[U\+0000\]/);
  });

  it('keeps tabs, newlines and ordinary non-Latin text', () => {
    assert.deepEqual(segments('a\tb\nc Ψ 日本 مرحبا'), [
      { kind: 'text', value: 'a\tb\nc Ψ 日本 مرحبا' },
    ]);
    assert.equal(isInvisible('A'.codePointAt(0)!), false);
  });

  it('cuts very long text and very many markers', () => {
    const html = render('x'.repeat(50), { maxChars: 10 });
    assert.match(html, /40 more characters not shown/);
    const many = render('\u200b'.repeat(30), { maxMarkers: 5 });
    assert.equal(many.match(/\[U\+200B/g)?.length, 5);
    assert.match(many, /25 more invisible characters/);
  });
});

describe('source rules', () => {
  const root = fileURLToPath(new URL('../../src/', import.meta.url));
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(name)) files.push(path);
    }
  };
  walk(root);

  it('never injects HTML or evaluates strings', () => {
    assert.ok(files.length > 20);
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      assert.doesNotMatch(
        source,
        /dangerouslySetInnerHTML|\.innerHTML|outerHTML|insertAdjacentHTML|\beval\(|new Function\(/,
        file,
      );
    }
  });

  it('contains no literal invisible or bidirectional characters (write them as escapes)', () => {
    const hidden =
      /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufe00-\ufe0f\ufeff\u{e0000}-\u{e007f}]/u;
    const tests = fileURLToPath(new URL('../', import.meta.url));
    const all = [...files];
    for (const dir of ['server', 'render']) {
      for (const name of readdirSync(join(tests, dir))) all.push(join(tests, dir, name));
    }
    for (const file of all) assert.doesNotMatch(readFileSync(file, 'utf8'), hidden, file);
  });

  it('loads nothing from another origin', () => {
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      // Links to the repository are fine; scripts, styles, fonts and images from elsewhere are not.
      assert.doesNotMatch(source, /<(script|link|img|iframe)[^>]+(src|href)=["']https?:/i, file);
      assert.doesNotMatch(source, /next\/font\/google|@import\s+url\(/, file);
    }
  });
});
