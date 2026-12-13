import type { StandardSchemaV1 } from '@standard-schema/spec';

export class HttpValidationError extends Error {
  readonly phase: 'request' | 'response';
  readonly issues: readonly StandardSchemaV1.Issue[];

  constructor(phase: 'request' | 'response', issues: readonly StandardSchemaV1.Issue[]) {
    super(`HTTP ${phase} did not match its declared schema`);
    this.name = 'HttpValidationError';
    this.phase = phase;
    this.issues = issues;
  }
}
