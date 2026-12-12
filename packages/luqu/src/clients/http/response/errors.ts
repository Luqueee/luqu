export class HttpResponseParseError extends Error {
  readonly response: Response;

  constructor(response: Response, cause: unknown) {
    super('HTTP response was not valid JSON', { cause });
    this.name = 'HttpResponseParseError';
    this.response = response;
  }
}
