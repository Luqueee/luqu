export class DocumentError extends Error {
  constructor(cause: unknown) {
    super('Document source initialization failed', { cause });
    this.name = 'DocumentError';
  }
}
