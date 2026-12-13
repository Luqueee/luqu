export class HttpStatusError extends Error {
  readonly response: Response;
  readonly data: unknown;

  constructor(response: Response, data?: unknown) {
    super(`HTTP request failed with status ${response.status}`);
    this.name = 'HttpStatusError';
    this.response = response;
    this.data = data;
  }
}
