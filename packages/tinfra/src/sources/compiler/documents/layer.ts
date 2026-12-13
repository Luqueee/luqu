import { Effect, Layer } from 'effect';
import { DocumentError } from './errors';
import { Documents } from './load';
import { DocumentService } from './service';

export const DocumentLive = Layer.succeed(DocumentService, {
  open: (roots) =>
    Effect.tryPromise({
      try: () => Documents.create(roots),
      catch: (cause) => new DocumentError(cause),
    }),
});
