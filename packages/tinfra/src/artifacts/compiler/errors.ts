export class HttpGenerationError extends Error {
  constructor(cause: unknown) {
    super('HTTP client generation failed', { cause });
    this.name = 'HttpGenerationError';
  }
}
