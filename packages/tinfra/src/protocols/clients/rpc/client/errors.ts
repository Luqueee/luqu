import type { UnaryResult } from './model';

export class UnaryCallError extends Error {
  constructor(readonly result: UnaryResult<unknown>) {
    super(result.status.message, { cause: 'error' in result ? result.error : undefined });
    this.name = 'UnaryCallError';
  }
}

/** A stream call ended with a status other than OK (or could not be completed). */
export class StreamCallError extends Error {
  constructor(
    readonly status: { readonly code: number; readonly message: string },
    readonly trailers: Readonly<Record<string, readonly (string | Uint8Array)[]>> = {},
    cause?: unknown,
  ) {
    super(status.message, { cause });
    this.name = 'StreamCallError';
  }
}
