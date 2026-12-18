'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/Logo';
import { Btn, EASE } from '@/components/night/motion';
import { brand, links } from '@/lib/content';

const main = [
  { label: 'How it works', href: '#how' },
  { label: 'Checks', href: '#checks' },
  { label: 'Developers', href: '#install' },
  { label: 'Playground', href: '#playground' },
  { label: 'Python', href: '/python' },
  { label: 'Token', href: '/token' },
];

/** The docs, as the menu lists them. Every link is a page that exists under app/docs. */
export const docs = [
  {
    title: 'Start',
    items: [
      ['Quickstart', '/docs/quickstart'],
      ['How it works', '/docs/how-it-works'],
      ['Verdicts', '/docs/verdicts'],
      ['Security', '/docs/security'],
    ],
  },
  {
    title: 'Checks',
    items: [
      ['Scanner', '/docs/scanner'],
      ['Provenance', '/docs/provenance'],
      ['Simulation', '/docs/simulation'],
      ['Policy', '/docs/policy'],
      ['Rules', '/docs/rules'],
    ],
  },
  {
    title: 'Install',
    items: [
      ['TypeScript SDK', '/docs/sdk'],
      ['MCP server', '/docs/mcp'],
      ['HTTP API', '/docs/http-api'],
      ['Python', '/docs/python'],
    ],
  },
  {
    title: 'More',
    items: [
      ['Guards', '/docs/guards'],
      ['Stock tokens', '/docs/stock-tokens'],
      ['All docs', '/docs'],
    ],
  },
] as const;

export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState(false);

  // This page's address never carries a fragment. A link to one of its sections scrolls
  // there and leaves the address alone; arriving with a fragment (from another page, or an
  // old link) goes to the section and then drops it.
  useEffect(() => {
    const clean = () => history.replaceState(null, '', location.pathname + location.search);
    const go = (id: string) => {
      const el = id ? document.getElementById(id) : null;
      if (el) {
        el.scrollIntoView();
        // The skip link is for the keyboard: focus has to follow it.
        if (id === 'main') {
          el.setAttribute('tabindex', '-1');
          el.focus({ preventScroll: true });
        }
      } else if (!id || id === 'top') {
        window.scrollTo({ top: 0 });
      }
      return Boolean(el) || !id || id === 'top';
    };
    if (location.hash) {
      let id = location.hash.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        /* Not a valid fragment: keep it as written. */
      }
      go(id);
      clean();
    }
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || !a.hash) return;
      if (a.origin !== location.origin || a.pathname !== location.pathname) return;
      if (!go(decodeURIComponent(a.hash.slice(1)))) return;
      e.preventDefault();
      if (location.hash) clean();
    };
    document.addEventListener('click', click);
    return () => document.removeEventListener('click', click);
  }, []);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  useEffect(() => {
    if (!menu && !open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false);
        setOpen(false);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [menu, open]);

  return (
    <motion.header
      className="n-nav"
      data-scrolled={scrolled || undefined}
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8, ease: EASE }}
    >
      <nav className="n-wrap n-nav__in" aria-label="Main">
        <a
          href="/"
          className="n-nav__logo"
          onClick={(e) => {
            // Already on this page: go to the top without reloading.
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            window.scrollTo({ top: 0 });
          }}
        >
          <Logo size={22} />
          {brand.name}
        </a>

        <ul className="n-nav__links">
          {main.map((l) => (
            <li key={l.href}>
              <a href={l.href}>{l.label}</a>
            </li>
          ))}
          <li onMouseEnter={() => setMenu(true)} onMouseLeave={() => setMenu(false)}>
            <button
              type="button"
              aria-expanded={menu}
              aria-controls="n-docs"
              onClick={() => setMenu((m) => !m)}
              onFocus={() => setMenu(true)}
            >
              Docs
              <svg viewBox="0 0 12 12" width="12" height="12" fill="none" aria-hidden="true" data-open={menu || undefined}>
                <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <AnimatePresence>
              {menu && (
                <motion.div
                  id="n-docs"
                  className="n-mega"
                  initial={{ opacity: 0, y: 8, scale: 0.98, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, y: 6, scale: 0.985, filter: 'blur(4px)' }}
                  transition={{ duration: 0.28, ease: EASE }}
                >
                  {docs.map((col) => (
                    <div key={col.title}>
                      <p>{col.title}</p>
                      <ul>
                        {col.items.map(([label, href]) => (
                          <li key={href}>
                            <a href={href}>{label}</a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </li>
        </ul>

        <div className="n-nav__end">
          <a href={links.org} className="n-nav__quiet" rel="noopener">
            GitHub
          </a>
          {links.app && (
            <Btn href={links.app} kind="dark">
              Open app
            </Btn>
          )}
          <button
            type="button"
            className="n-nav__burger"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            data-open={open || undefined}
          >
            <i />
            <i />
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div
            className="n-sheet"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.4, ease: EASE }}
          >
            <ul className="n-wrap">
              {[...main, { label: 'Docs', href: '/docs' }, { label: 'GitHub', href: links.org }].map((l, i) => (
                <motion.li
                  key={l.href}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.04 * i, ease: EASE }}
                >
                  <a href={l.href} onClick={() => setOpen(false)}>
                    {l.label}
                  </a>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
