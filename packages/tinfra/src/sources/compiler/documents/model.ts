import type { PortableSource } from '../../../protocols/contracts/portable';
import type { Document } from './load';

export interface DocumentSession {
  readonly load: (path: string) => Promise<Document>;
  readonly reference: (
    from: Document,
    reference: string,
  ) => Promise<{ readonly document: Document; readonly fragment: string; readonly value: unknown }>;
  readonly sources: () => readonly PortableSource[];
}
