import { Effect, Result } from 'effect';
import type { HttpContract } from '../../../contracts/http';
import { HttpStatusError } from './errors';
import { HttpResponseParseError, readResponseBody, validateResponseBody } from '../response';
import { HttpValidationError } from '../validation';
import type { HttpRawResult, HttpRequestOptions } from './types';

export type Send = (
  name: string,
  inputOrOptions?: unknown,
  maybeOptions?: HttpRequestOptions,
) => Effect.Effect<
  {
    operation: HttpContract[string];
    response: Response;
    requestValidation: HttpRawResult['requestValidation'];
  },
  unknown
>;

function isResponseError(
  error: unknown,
): error is HttpValidationError | HttpResponseParseError | HttpStatusError {
  return (
    error instanceof HttpValidationError ||
    error instanceof HttpResponseParseError ||
    error instanceof HttpStatusError
  );
}

function validateResponse(operation: HttpContract[string], response: Response, declared: boolean) {
  let body: string | undefined;
  return Effect.gen(function* () {
    const validation = yield* Effect.result(
      Effect.gen(function* () {
        yield* Effect.try({
          try: () => {
            if (
              operation.responses !== undefined &&
              !Object.hasOwn(operation.responses, response.status)
            )
              throw new HttpStatusError(response);
            if (!declared && !response.ok) throw new HttpStatusError(response);
          },
          catch: (error) => error,
        });
        const schema = declared ? operation.responses?.[response.status] : operation.response;
        const responseBody = yield* Effect.tryPromise({
          try: () => readResponseBody(response, declared),
          catch: (error) => error,
        });
        body = responseBody;
        return yield* Effect.tryPromise({
          try: () => validateResponseBody(response, responseBody, schema, declared),
          catch: (error) => error,
        });
      }),
    );
    if (Result.isFailure(validation)) {
      if (!isResponseError(validation.failure)) return yield* Effect.fail(validation.failure);
      return { body, responseValidation: { ok: false as const, error: validation.failure } };
    }
    return { body, responseValidation: { ok: true as const, data: validation.success } };
  });
}

export async function executeRequest(
  send: Send,
  name: string,
  inputOrOptions?: unknown,
  maybeOptions?: HttpRequestOptions,
): Promise<HttpRawResult & { readonly declared: boolean }> {
  const program = Effect.gen(function* () {
    const { operation, response, requestValidation } = yield* send(
      name,
      inputOrOptions,
      maybeOptions,
    );
    const declared = operation.responses !== undefined;
    const { body, responseValidation } = yield* validateResponse(operation, response, declared);
    return { response, body, requestValidation, responseValidation, declared };
  });
  const outcome = await Effect.runPromise(Effect.result(program));
  if (Result.isFailure(outcome)) throw outcome.failure;
  return outcome.success;
}
