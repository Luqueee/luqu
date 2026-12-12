import type { ComponentProps } from 'react';

// Adapted from the shadcn/ui Radix Code Block registry item; Shiki runs at build time.
export function CodeBlock(props: ComponentProps<'div'>) {
  return (
    <div
      data-slot="code-block"
      className="relative flex h-full w-full min-w-0 flex-col overflow-hidden border border-white/10 bg-[#181a1f] text-sm text-white"
      {...props}
    />
  );
}

export function CodeBlockHeader(props: ComponentProps<'div'>) {
  return (
    <div
      data-slot="code-block-header"
      className="flex min-h-11 min-w-0 shrink-0 items-center gap-x-3 border-b border-white/10 bg-[#20232a] px-4 sm:px-5"
      {...props}
    />
  );
}

export function CodeBlockTitle(props: ComponentProps<'div'>) {
  return (
    <div
      data-slot="code-block-title"
      className="min-w-0 wrap-anywhere font-mono text-xs text-white/85"
      {...props}
    />
  );
}

export function CodeBlockActions(props: ComponentProps<'div'>) {
  return (
    <div data-slot="code-block-actions" className="ms-auto flex shrink-0 items-center" {...props} />
  );
}

export function CodeBlockContent({ html }: { html: string }) {
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
