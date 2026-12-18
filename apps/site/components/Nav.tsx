'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AccessLink } from '@/components/AccessLink';
import { brand, links } from '@/lib/content';

/** Sections of the home page, marked while they are read. */
const sections = [
  { id: 'install', label: 'Install' },
  { id: 'replay', label: 'Replay' },
  { id: 'lab', label: 'Attack lab' },
  { id: 'checks', label: 'How it works' },
  { id: 'tested', label: 'Tested' },
];

/** Pages of their own, marked when they are the page open. */
const pages = [
  { href: '/python', label: 'Python' },
  { href: '/docs', label: 'Docs' },
];

/** '/python/', '/python.html' and '/python' are the same page. */
function normalise(path: string): string {
  return path.replace(/\.html$/, '').replace(/\/+$/, '') || '/';
}

export function Nav() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const path = normalise(usePathname() ?? '/');

  // Once the page moves under it, the bar turns translucent and blurs what passes beneath.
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

  // Mark the section being read.
  useEffect(() => {
    const els = sections.flatMap((n) => document.getElementById(n.id) ?? []);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setCurrent(e.target.id);
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // The phone menu: Escape closes it, the page behind does not scroll, and it never stays
  // open on a wide screen.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const wide = matchMedia('(min-width: 860px)');
    const onWide = () => wide.matches && setOpen(false);
    document.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
      document.body.style.overflow = '';
    };
  }, [open]);

  const items = (
    <>
      {sections.map((n) => (
        <li key={n.id}>
          <a
            href={`/#${n.id}`}
            aria-current={path === '/' && current === n.id ? 'true' : undefined}
            onClick={() => setOpen(false)}
          >
            {n.label}
          </a>
        </li>
      ))}
      {pages.map((p) => (
        <li key={p.href}>
          <a
            href={p.href}
            aria-current={path === p.href ? 'page' : undefined}
            onClick={() => setOpen(false)}
          >
            {p.label}
          </a>
        </li>
      ))}
    </>
  );

  return (
    <header ref={bar} className="nav">
      <div className="wrap nav__in">
        <a href="/#top" className="nav__logo" onClick={() => setOpen(false)}>
          <Mark />
          {brand.name}
        </a>
        <nav aria-label="Main">
          <ul className="nav__links">{items}</ul>
        </nav>
        <div className="nav__actions">
          <AccessLink className="btn btn--quiet btn--sm nav__cta" />
          {links.app && (
            <a href={links.app} className="btn btn--primary btn--sm nav__app">
              Open app
            </a>
          )}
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
          {links.app && (
            <a href={links.app} className="btn btn--primary btn--xl menu__cta">
              Open app
            </a>
          )}
          <span onClick={() => setOpen(false)}>
            <AccessLink className="btn btn--quiet btn--xl menu__cta menu__cta--next" />
          </span>
        </nav>
      </div>
    </header>
  );
}

/** A gate: two posts and a bar across. */
function Mark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none">
      <path d="M5 3.5v17M19 3.5v17" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M5 12h14" stroke="var(--color-allow)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
