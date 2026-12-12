import * as TabsPrimitive from '@radix-ui/react-tabs';
import type { ComponentProps } from 'react';

// shadcn/ui New York tabs with a text-only active state.
export const Tabs = TabsPrimitive.Root;

export function TabsList(props: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className="flex min-w-0 flex-wrap gap-x-4"
      {...props}
    />
  );
}

export function TabsTrigger({
  onPointerDown,
  onKeyDown,
  onBlur,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className="py-2.5 font-mono text-xs text-white/70 hover:text-white focus-visible:outline-2 focus-visible:outline-brand-mint data-[state=active]:font-semibold data-[state=active]:text-white data-pointer-focus:focus-visible:outline-none pointer-coarse:[-webkit-tap-highlight-color:transparent]"
      {...props}
      onPointerDown={(event) => {
        event.currentTarget.setAttribute('data-pointer-focus', '');
        onPointerDown?.(event);
      }}
      onKeyDown={(event) => {
        event.currentTarget.removeAttribute('data-pointer-focus');
        onKeyDown?.(event);
      }}
      onBlur={(event) => {
        event.currentTarget.removeAttribute('data-pointer-focus');
        onBlur?.(event);
      }}
    />
  );
}

export function TabsContent(props: ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className="focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-mint"
      {...props}
    />
  );
}
