'use client';

import { useState } from 'react';

/**
 * A block of code or terminal output, with a copy button. No syntax colours: on this site colour
 * means a verdict, and nothing else.
 */
export function Code({ children, title }: { children: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  const text = children.replace(/^\n+|\s+$/g, '');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // No clipboard (insecure context or permission refused): the text can still be selected.
    }
  }

  return (
    <figure className="docs-code" data-ground="night">
      <figcaption className="docs-code__bar">
        <span>{title ?? ''}</span>
        <button type="button" onClick={copy} className="docs-code__copy">
          {copied ? 'Copied' : 'Copy'}
        </button>
      </figcaption>
      <pre tabIndex={0}>
        <code>{text}</code>
      </pre>
    </figure>
  );
}
