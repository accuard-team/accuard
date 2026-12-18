import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { brand, verdictLabel, type Verdict, ogAlt } from '@/lib/content';
import { docHref, docPage, docSections, neighbours } from '@/lib/docs/nav';
import { Toc } from './Toc';

/** Title and description for a docs page, from the docs' table of contents. */
export function docMeta(slug: string): Metadata {
  const page = docPage(slug);
  const title = slug ? `${page.title} · ${brand.name} docs` : `${brand.name} docs`;
  return {
    title,
    description: page.summary,
    alternates: { canonical: docHref(slug) },
    openGraph: {
      title,
      description: page.summary,
      url: docHref(slug),
      images: [{ url: '/og.jpg', width: 1200, height: 630, type: 'image/jpeg', alt: ogAlt }],
    },
    twitter: { card: 'summary_large_image', title, description: page.summary, images: ['/og.jpg'] },
  };
}

/**
 * One docs page: its section, title and one-line summary, the text, then the way on. The title
 * and summary come from lib/docs/nav.ts so the sidebar, the docs home and the page agree.
 */
export function DocPage({ slug, children }: { slug: string; children: ReactNode }) {
  const page = docPage(slug);
  const section = docSections.find((s) => s.pages.includes(page))!;
  const { prev, next } = neighbours(slug);
  return (
    <>
      <main id="doc" className="docs-main" tabIndex={-1}>
        <article className="docs-article">
          <p className="docs-kicker">{section.title}</p>
          <h1>{page.title}</h1>
          <p className="docs-lead">{page.summary}</p>
          {children}
        </article>
        <nav className="docs-pager" aria-label="Previous and next page">
          {prev ? (
            <Link href={docHref(prev.slug)} className="docs-pager__link">
              <span>Previous</span>
              {prev.title}
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={docHref(next.slug)} className="docs-pager__link docs-pager__link--next">
              <span>Next</span>
              {next.title}
            </Link>
          )}
        </nav>
      </main>
      <Toc />
    </>
  );
}

/** A section heading people can link to. */
export function H2({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id}>
      <a href={`#${id}`} className="docs-anchor">
        {children}
      </a>
    </h2>
  );
}

export function H3({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3 id={id}>
      <a href={`#${id}`} className="docs-anchor">
        {children}
      </a>
    </h3>
  );
}

/** A short aside. `warn` is for things that can cost money if missed. */
export function Note({
  kind = 'note',
  title,
  children,
}: {
  kind?: 'note' | 'warn';
  title?: string;
  children: ReactNode;
}) {
  return (
    <aside className="docs-note" data-kind={kind}>
      <p className="docs-note__title">{title ?? (kind === 'warn' ? 'Careful' : 'Note')}</p>
      <div>{children}</div>
    </aside>
  );
}

/** A verdict, in its colour. Colour is only ever used for these three. */
export function V({ v }: { v: Verdict }) {
  return (
    <span className="docs-verdict" data-v={v}>
      {verdictLabel[v]}
    </span>
  );
}

/** Wide tables scroll sideways on phones instead of squeezing the text. */
export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="docs-table" tabIndex={0}>
      <table>{children}</table>
    </div>
  );
}

/** Inline code: names, fields, commands. */
export function C({ children }: { children: ReactNode }) {
  return <code className="docs-c">{children}</code>;
}

/** A link to another docs page. */
export function DocLink({
  slug,
  hash,
  children,
}: {
  slug: string;
  hash?: string;
  children: ReactNode;
}) {
  return <Link href={docHref(slug) + (hash ? `#${hash}` : '')}>{children}</Link>;
}

/** Numbered steps, for things done in order. */
export function Steps({ children }: { children: ReactNode }) {
  return <ol className="docs-steps">{children}</ol>;
}

/** Cards leading to other pages. */
export function Cards({ slugs }: { slugs: string[] }) {
  return (
    <ul className="docs-cards">
      {slugs.map((slug) => {
        const p = docPage(slug);
        return (
          <li key={slug}>
            <Link href={docHref(slug)}>
              <strong>{p.title}</strong>
              <span>{p.summary}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
