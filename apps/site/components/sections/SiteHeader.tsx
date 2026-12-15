import { Button } from '@/components/ui/Button';
import { brand, links } from '@/lib/content';

const nav = [
  { href: '#replay', label: 'The replay' },
  { href: '#how', label: 'How it works' },
  { href: '#status', label: 'Status' },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line/40 bg-ink/85 backdrop-blur-md">
      <div className="wrap flex h-16 items-center justify-between gap-4">
        <a href="#top" className="flex items-center gap-2.5 font-display text-xl font-bold">
          <Mark />
          {brand.name}
        </a>
        <nav aria-label="Main" className="hidden md:block">
          <ul className="flex gap-7 text-[0.95rem] text-dim">
            {nav.map((n) => (
              <li key={n.href}>
                <a href={n.href} className="transition-colors duration-200 hover:text-chalk">
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <Button href={links.earlyAccess} className="min-h-10 px-4 text-sm">
          Get early access
        </Button>
      </div>
    </header>
  );
}

/** A gate: two posts and a bar. Decorative; the name next to it carries the meaning. */
function Mark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none">
      <path d="M5 4v16M19 4v16" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M5 11h14" stroke="var(--color-block)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
