export class FiberSourceError extends Error {
  override readonly name = 'FiberSourceError';

  constructor(
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
