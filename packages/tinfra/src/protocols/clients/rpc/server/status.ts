/** Fails a call with a gRPC status; throw it from a handler. */
export class GrpcStatusError extends Error {
  readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.name = 'GrpcStatusError';
    this.code = code;
  }
}

/** The status a handler failure becomes: its own for `GrpcStatusError`, `INTERNAL` (13) otherwise. */
export function statusOf(error: unknown): { readonly code: number; readonly details: string } {
  if (error instanceof GrpcStatusError) return { code: error.code, details: error.message };
  return { code: 13, details: error instanceof Error ? error.message : String(error) };
}
