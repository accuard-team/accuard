'use client';

import { useEffect, useRef, useState } from 'react';
import { token } from '@/lib/content';

const brief = `${token.address.slice(0, 6)}…${token.address.slice(-4)}`;

/** Puts the text on the clipboard, also where the page has no clipboard permission. */
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    box.setAttribute('readonly', '');
    box.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(box);
    box.select();
    box.setSelectionRange(0, text.length);
    let done = false;
    try {
      done = document.execCommand('copy');
    } catch {
      done = false;
    }
    box.remove();
    return done;
  }
}

/**
 * The token's contract address. The symbol leads to the page that says what the token is for;
 * pressing the address copies all of it; the last link opens the token's page on Pons. On a phone, and with `short`, the middle of the address is left out.
 */
export function Ca({ short = false }: { short?: boolean }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div
      className={`n-ca${short ? ' n-ca--short' : ''}`}
      role="group"
      aria-label={`${token.symbol} contract address on ${token.chain}`}
    >
      <a className="n-ca__sym" href="/token" title={`What ${token.symbol} is for`}>
        {token.symbol}
      </a>
      <button
        type="button"
        className="n-ca__copy"
        data-copied={copied}
        title="Copy the contract address"
        aria-label={`Copy the ${token.symbol} contract address ${token.address}`}
        onClick={async () => {
          if (!(await copy(token.address))) return;
          setCopied(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setCopied(false), 1800);
        }}
      >
        <span className="n-ca__label">CA</span>
        <span className="n-ca__addr">
          <span className="n-ca__full">{token.address}</span>
          <span className="n-ca__short">{brief}</span>
        </span>
        <span className="n-ca__ico" aria-hidden="true">
          {copied ? (
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none">
              <path
                d="M3 8.5l3.2 3.2L13 4.8"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none">
              <rect
                x="5.5"
                y="5.5"
                width="8"
                height="8"
                rx="1.8"
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <path
                d="M10.5 3.4V3.3A1.8 1.8 0 0 0 8.7 1.5H4.3A1.8 1.8 0 0 0 2.5 3.3v4.4a1.8 1.8 0 0 0 1.8 1.8h.1"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
          )}
        </span>
      </button>
      <a className="n-ca__link" href={token.url} target="_blank" rel="noopener noreferrer">
        <span>
          <span className="n-ca__view">View on </span>
          {token.venue}
        </span>
        <svg viewBox="0 0 12 12" width="11" height="11" fill="none" aria-hidden="true">
          <path
            d="M3.5 8.5l5-5M4.5 3.5h4v4"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </a>
      <span className="sr-only" role="status">
        {copied ? 'Contract address copied' : ''}
      </span>
    </div>
  );
}
