'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { brand, links } from '@/lib/content';
import { docHref, docSections } from '@/lib/docs/nav';

/** '/docs/quickstart/', '/docs/quickstart.html' and '/docs/quickstart' are the same page. */
function normalise(path: string): string {
  return path.replace(/\.html$/, '').replace(/\/+$/, '') || '/';
}

/**
 * The docs' frame: a bar across the top and the table of contents down the left. On narrow
 * screens the contents fold behind a button, and open over the page.
 */
export function DocsChrome({ children }: { children: ReactNode }) {
  const path = normalise(usePathname() ?? '/docs');
  const [open, setOpen] = useState(false);

  // A new page closes the contents.
  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const wide = matchMedia('(min-width: 1000px)');
    const onWide = () => wide.matches && setOpen(false);
    document.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
    };
  }, [open]);

  return (
    <div className="docs" data-ground="paper">
      <a href="#doc" className="docs-skip">
        Skip to the page
      </a>
      <header className="docs-bar" data-ground="night">
        <div className="docs-bar__in">
          <Link href="/" className="docs-bar__logo">
            <Mark />
            {brand.name}
          </Link>
          <Link href="/docs" className="docs-bar__section">
            Docs
          </Link>
          <nav aria-label="Site" className="docs-bar__links">
            <Link href="/">Home</Link>
            <Link href="/docs/python">Python</Link>
            <a href={links.org} rel="noopener">
              GitHub
            </a>
            {links.app && (
              <a href={links.app} className="btn btn--primary btn--sm">
                Open app
              </a>
            )}
          </nav>
          <button
            type="button"
            className="docs-bar__toggle"
            aria-expanded={open}
            aria-controls="docs-contents"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? 'Close' : 'Contents'}
          </button>
        </div>
      </header>

      <div className="docs-body">
        <aside id="docs-contents" className="docs-side" data-open={open || undefined}>
          <nav aria-label="Docs">
            {docSections.map((section) => (
              <div key={section.title} className="docs-side__group">
                <p className="docs-side__title">{section.title}</p>
                <ul>
                  {section.pages.map((p) => {
                    const href = docHref(p.slug);
                    return (
                      <li key={p.slug}>
                        <Link href={href} aria-current={path === href ? 'page' : undefined}>
                          {p.title}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            <div className="docs-side__group docs-side__extra">
              <Link href="/">Back to the home page</Link>
              {links.app && <a href={links.app}>Open the app</a>}
            </div>
          </nav>
        </aside>
        {children}
      </div>
    </div>
  );
}

/** A gate: two posts and a bar across. Same mark as the home page's navbar. */
function Mark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none">
      <path d="M5 3.5v17M19 3.5v17" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M5 12h14" stroke="var(--color-allow)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
