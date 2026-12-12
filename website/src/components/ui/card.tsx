import type { ComponentProps } from 'react';

// shadcn/ui New York Card, with a semantic article option for toolkit entries.
export function Card({
  as: Element = 'div',
  className = '',
  ...props
}: ComponentProps<'div'> & { as?: 'div' | 'article' }) {
  return (
    <Element
      data-slot="card"
      className={`min-w-0 overflow-hidden rounded-xl border border-site-line bg-site-panel ${className}`}
      {...props}
    />
  );
}
