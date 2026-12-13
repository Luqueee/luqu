export class OpenApiImportError extends Error {
  constructor(cause: unknown) {
    super('OpenAPI import failed', { cause });
    this.name = 'OpenApiImportError';
  }
}
