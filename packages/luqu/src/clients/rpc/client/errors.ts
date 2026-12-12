import type { UnaryResult } from './model';

export class UnaryCallError extends Error {
  constructor(readonly result: UnaryResult<unknown>) {
    super(result.status.message, { cause: 'error' in result ? result.error : undefined });
    this.name = 'UnaryCallError';
  }
}
