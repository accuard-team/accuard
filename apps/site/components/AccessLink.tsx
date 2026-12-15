import { access } from '@/lib/content';

/** The page's main action. It leads to the form when there is one, and says so when not. */
export function AccessLink({ className }: { className: string }) {
  return (
    <a
      href={access.href}
      className={className}
      {...(access.external ? { target: '_blank', rel: 'noreferrer' } : {})}
    >
      {access.label}
    </a>
  );
}
