'use client';

import { useEffect, useState } from 'react';

type Heading = { id: string; text: string };

/**
 * "On this page": the page's second-level headings, read from the page itself so the list can
 * never drift from the text. The heading being read is marked.
 */
export function Toc() {
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [current, setCurrent] = useState('');

  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>('#doc h2[id]')];
    setHeadings(els.map((el) => ({ id: el.id, text: el.textContent ?? '' })));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setCurrent(e.target.id);
      },
      { rootMargin: '-80px 0px -70% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  if (headings.length < 2) return <div className="docs-toc" />;
  return (
    <nav className="docs-toc" aria-label="On this page">
      <p className="docs-toc__title">On this page</p>
      <ul>
        {headings.map((h) => (
          <li key={h.id}>
            <a href={`#${h.id}`} aria-current={current === h.id ? 'true' : undefined}>
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
