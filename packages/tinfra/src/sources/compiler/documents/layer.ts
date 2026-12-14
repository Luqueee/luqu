import { Effect, Layer } from 'effect';
import { DocumentError } from './errors';
import { Documents } from './load';
import { DocumentService } from './service';

export const DocumentLive = Layer.succeed(DocumentService, {
  open: (roots, prepare) =>
    Effect.tryPromise({
      try: () => Documents.create(roots, prepare),
      catch: (cause) => new DocumentError(cause),
    }),
});
