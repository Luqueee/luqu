import type { ComponentProps } from 'react';

// shadcn/ui New York Table with the landing's forest and mint accents.
export function Table(props: ComponentProps<'table'>) {
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto">
      <table data-slot="table" className="w-full text-sm" {...props} />
    </div>
  );
}

export function TableHead(props: ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      data-slot="table-head"
      className="border-b border-site-line px-2 py-2.5 text-left font-semibold text-site-link"
      {...props}
    />
  );
}

export function TableCell(props: ComponentProps<'td'>) {
  return (
    <td
      data-slot="table-cell"
      className="border-b border-site-line px-2 py-2.5 align-top"
      {...props}
    />
  );
}
