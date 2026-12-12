import type { HttpContract } from '../../../contracts/http';
import { HttpStatusError } from './errors';
import { executeRequest, type Send } from './execute';
import type {
  HttpOperationResult,
  HttpRawResult,
  HttpRequestOptions,
  OperationArguments,
  OperationOutput,
} from './types';

export function createRaw(send: Send) {
  return async function raw(
    name: string,
    inputOrOptions?: unknown,
    maybeOptions?: HttpRequestOptions,
  ): Promise<HttpRawResult> {
    const { response, body, requestValidation, responseValidation } = await executeRequest(
      send,
      name,
      inputOrOptions,
      maybeOptions,
    );
    return { response, body, requestValidation, responseValidation };
  };
}

export function createResult<TContract extends HttpContract>(send: Send) {
  function result<TKey extends keyof TContract & string>(
    name: TKey,
    ...args: OperationArguments<TContract[TKey]>
  ): Promise<HttpOperationResult<TContract[TKey]>>;
  async function result(
    name: string,
    inputOrOptions?: unknown,
    maybeOptions?: HttpRequestOptions,
  ): Promise<unknown> {
    const outcome = await executeRequest(send, name, inputOrOptions, maybeOptions);
    if (!outcome.responseValidation.ok) {
      if (!outcome.declared && outcome.responseValidation.error instanceof HttpStatusError) {
        return {
          ok: false,
          status: outcome.response.status,
          data: undefined,
          response: outcome.response,
          body: outcome.body,
        };
      }
      throw outcome.responseValidation.error;
    }
    return {
      ok: outcome.response.ok,
      status: outcome.response.status,
      data: outcome.responseValidation.data,
      response: outcome.response,
      body: outcome.body,
    };
  }
  return result;
}

export function createCall<TContract extends HttpContract>(send: Send) {
  function call<TKey extends keyof TContract & string>(
    name: TKey,
    ...args: OperationArguments<TContract[TKey]>
  ): Promise<OperationOutput<TContract[TKey]>>;
  async function call(
    name: string,
    inputOrOptions?: unknown,
    maybeOptions?: HttpRequestOptions,
  ): Promise<unknown> {
    const outcome = await executeRequest(send, name, inputOrOptions, maybeOptions);
    if (!outcome.responseValidation.ok) throw outcome.responseValidation.error;
    if (!outcome.response.ok)
      throw new HttpStatusError(outcome.response, outcome.responseValidation.data);
    return outcome.responseValidation.data;
  }
  return call;
}
