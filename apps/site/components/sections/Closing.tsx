import { Button } from '@/components/ui/Button';
import { brand, links } from '@/lib/content';

export function Closing() {
  return (
    <section aria-labelledby="closing-title" className="border-t border-line/50 py-24">
      <div className="wrap">
        <h2 id="closing-title" className="max-w-4xl text-[length:var(--text-h2)] font-bold">
          Building an agent that holds a wallet? Test {brand.name} with us before launch.
        </h2>
        <div className="mt-9 flex flex-wrap gap-3">
          <Button href={links.earlyAccess}>Get early access</Button>
          <Button href={links.security} variant="quiet">
            Report a vulnerability
          </Button>
        </div>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line/50 py-10 text-sm text-dim">
      <div className="wrap flex flex-wrap items-center justify-between gap-4">
        <p>
          {brand.name}, a firewall for AI agents on Robinhood Chain. Pre-release; not affiliated
          with Robinhood.
        </p>
        <a href={links.org} target="_blank" rel="noreferrer" className="hover:text-chalk">
          GitHub
        </a>
      </div>
    </footer>
  );
}
