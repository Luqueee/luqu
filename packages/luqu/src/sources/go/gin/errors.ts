export class GinSourceError extends Error {
  override readonly name = 'GinSourceError';

  constructor(
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
