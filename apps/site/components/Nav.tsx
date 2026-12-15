import { brand, links } from '@/lib/content';

const nav = [
  { href: '#replay', label: 'Replay' },
  { href: '#checks', label: 'Checks' },
  { href: '#approval', label: 'Approval' },
  { href: '#status', label: 'Status' },
];

export function Nav() {
  return (
    <header className="nav">
      <div className="wrap nav__in">
        <a href="#top" className="nav__logo">
          <Mark />
          {brand.name}
        </a>
        <nav aria-label="Main">
          <ul className="nav__links">
            {nav.map((n) => (
              <li key={n.href}>
                <a href={n.href}>{n.label}</a>
              </li>
            ))}
          </ul>
        </nav>
        <a
          href={links.earlyAccess}
          className="btn btn--primary btn--sm"
          target="_blank"
          rel="noreferrer"
        >
          Get early access
        </a>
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
