import { Context } from 'effect';
import type { Effect } from 'effect';
import type { JsonValue } from '../../../protocols/contracts/json-schema';
import type { DocumentError } from './errors';
import type { DocumentSession } from './model';

export class DocumentService extends Context.Service<
  DocumentService,
  {
    readonly open: (
      roots: readonly string[],
      prepare?: (value: JsonValue) => JsonValue,
    ) => Effect.Effect<DocumentSession, DocumentError>;
  }
>()('tinfra/DocumentService') {}
