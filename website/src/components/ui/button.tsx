import type { ComponentProps } from 'react';

// shadcn/ui New York button variants shared by buttons and Astro links.
const variants = {
  default: 'rounded bg-site-action text-site-on-action hover:bg-site-action/90',
  outline: 'rounded border border-site-line hover:border-site-link',
  ghost: 'hover:bg-current/10',
};

export function buttonVariants(variant: keyof typeof variants = 'default') {
  return `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-mint motion-safe:transition-colors motion-safe:duration-200 ${variants[variant]}`;
}

export function Button({ className = '', ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      data-slot="button"
      data-variant="ghost"
      className={`${buttonVariants('ghost')} h-8 px-2.5 text-xs disabled:pointer-events-none disabled:opacity-50 ${className}`}
      {...props}
    />
  );
}
