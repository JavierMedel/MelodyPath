import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { href } from '../lib/router';

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
  children: ReactNode;
}

/** In-app link: a real anchor to the hash route, so it works with middle-click, long-press and screen readers. */
export function Link({ to, children, ...rest }: LinkProps) {
  return (
    <a href={href(to)} {...rest}>
      {children}
    </a>
  );
}
