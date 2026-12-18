'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BRAND } from '../brand.ts';
import { NAV } from '../lib/nav.ts';

/** The site's header: logo, the app's pages, a way back to the site, and a phone menu. */
export function Nav({ siteUrl }: { siteUrl: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // The phone menu: Escape closes it, the page behind does not scroll, and it never stays
  // open on a wide screen. The scroll lock is an attribute, not an inline style.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const wide = matchMedia('(min-width: 1080px)');
    const onWide = () => wide.matches && setOpen(false);
    document.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    document.body.toggleAttribute('data-menu-open', true);
    return () => {
      document.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
      document.body.toggleAttribute('data-menu-open', false);
    };
  }, [open]);

  // Once the page has scrolled, the bar turns translucent and blurs what passes under it.
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        bar.current?.toggleAttribute('data-scrolled', window.scrollY > 8);
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  const items = NAV.map((item) => {
    const current = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={current ? 'page' : undefined}
          onClick={() => setOpen(false)}
        >
          {item.label}
        </Link>
      </li>
    );
  });

  return (
    <header ref={bar} className="nav">
      <div className="wrap nav__in">
        <Link href="/" className="nav__logo" onClick={() => setOpen(false)}>
          <Mark />
          {BRAND.name}
        </Link>
        <nav aria-label="Main">
          <ul className="nav__links">{items}</ul>
        </nav>
        <div className="nav__actions">
          <a href={siteUrl} className="btn btn--quiet btn--sm nav__cta">
            Website
          </a>
          <button
            type="button"
            className="nav__toggle"
            aria-expanded={open}
            aria-controls="menu"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? 'Close' : 'Menu'}
          </button>
        </div>
      </div>
      <div id="menu" className="menu" hidden={!open}>
        <nav aria-label="Menu" className="wrap">
          <ul className="menu__links">{items}</ul>
          <a href={siteUrl} className="btn btn--quiet btn--xl menu__cta">
            {BRAND.name} website
          </a>
        </nav>
      </div>
    </header>
  );
}

/** A gate: two posts and a bar across. */
/** The Accuard mark: three pieces turning around a centre, in the brand green. */
function Mark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" width="24" height="24" focusable="false">
      <path
        className="nav__mark-bar"
        d="M28.31 95.67 36.55 95.79 63.07 77.91 70.30 78.03 60.53 84.88 97.95 84.88 77.53 71.18 41.88 71.18 28.18 80.44ZM28.05 23.74 27.55 24.00 23.49 30.72 25.52 62.81 21.84 68.90 20.82 56.85 1.92 89.20 24.25 78.29 42.01 47.97 40.87 31.23ZM46.32 4.08 44.67 28.82 62.18 59.13 77.53 66.62 90.47 59.01 86.41 51.78 57.48 37.57 54.44 32.24 54.31 31.48 65.10 36.55Z"
      />
    </svg>
  );
}
