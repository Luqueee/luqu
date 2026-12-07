import { Data } from 'effect';

/** A database operation failed; `cause` is the driver's own error. */
export class DatabaseError extends Data.TaggedError('DatabaseError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}
