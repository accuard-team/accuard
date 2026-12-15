import type { AnchorHTMLAttributes, ReactNode } from 'react';

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  variant?: 'primary' | 'quiet';
  children: ReactNode;
};

/** Every call to action on a marketing page is a link, so this renders an <a>. */
export function Button({ variant = 'primary', className = '', children, ...rest }: Props) {
  const base =
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[0.95rem] font-medium transition-colors duration-200 cursor-pointer';
  const styles =
    variant === 'primary'
      ? 'bg-chalk text-ink hover:bg-white'
      : 'text-chalk ring-1 ring-inset ring-line hover:bg-plate';
  const external = rest.href.startsWith('http');
  return (
    <a
      className={`${base} ${styles} ${className}`}
      {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
      {...rest}
    >
      {children}
    </a>
  );
}
