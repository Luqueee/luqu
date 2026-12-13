import type {
  PortableHttpOperation,
  PortableHttpParameter,
  PortableHttpResponse,
} from '../../../../protocols/contracts/http';
import { record } from '../../documents';
import { only, parameter, requestBody, response, type ImportContext } from './components';

const token = (value: string): string => value.replaceAll('~', '~0').replaceAll('/', '~1');

function validateParameters(
  path: string,
  pointer: string,
  parameters: readonly PortableHttpParameter[],
): void {
  const names = parameters.filter((entry) => entry.in === 'path').map((entry) => entry.name);
  const keys = parameters.map(
    (entry) => `${entry.in}:${entry.in === 'header' ? entry.name.toLowerCase() : entry.name}`,
  );
  const placeholders = [...path.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]);
  if (
    new Set(keys).size !== keys.length ||
    placeholders.some((name) => name === undefined || !names.includes(name)) ||
    names.some((name) => !placeholders.includes(name))
  ) {
    throw new Error(`${pointer}: path parameters must match path placeholders exactly`);
  }
}

export async function operation(
  context: ImportContext,
  path: string,
  method: PortableHttpOperation['method'],
  input: unknown,
): Promise<PortableHttpOperation> {
  const { document } = context;
  const pointer = `/paths/${token(path)}/${method.toLowerCase()}`;
  const item = record(input, pointer);
  only(
    item,
    [
      'operationId',
      'summary',
      'description',
      'tags',
      'deprecated',
      'parameters',
      'requestBody',
      'responses',
    ],
    pointer,
  );
  if (typeof item.operationId !== 'string' || !/^[A-Za-z_$][\w$]*$/.test(item.operationId))
    throw new Error(`${pointer}: valid operationId is required`);
  const parameters = await operationParameters(context, path, pointer, item.parameters);
  const responses = await operationResponses(context, pointer, item.responses);
  if (method === 'GET' && item.requestBody !== undefined)
    throw new Error(`${pointer}: GET request bodies are unsupported`);
  const body =
    item.requestBody === undefined
      ? undefined
      : await requestBody(context, `${pointer}/requestBody`, item.requestBody);
  return {
    id: item.operationId,
    method,
    path,
    parameters,
    responses,
    ...(body === undefined ? {} : { requestBody: body }),
    source: document.id,
    pointer,
  };
}

async function operationParameters(
  context: ImportContext,
  path: string,
  pointer: string,
  input: unknown,
): Promise<PortableHttpParameter[]> {
  const list = input ?? [];
  if (!Array.isArray(list)) throw new Error(`${pointer}: parameters must be an array`);
  const parameters: PortableHttpParameter[] = [];
  for (const [index, value] of list.entries())
    parameters.push(await parameter(context, `${pointer}/parameters/${index}`, value));
  validateParameters(path, pointer, parameters);
  return parameters;
}

async function operationResponses(
  context: ImportContext,
  pointer: string,
  input: unknown,
): Promise<PortableHttpResponse[]> {
  const responsesObject = record(input, `${pointer}/responses`);
  const responses: PortableHttpResponse[] = [];
  for (const [status, value] of Object.entries(responsesObject))
    responses.push(await response(context, `${pointer}/responses/${token(status)}`, status, value));
  if (!responses.some(({ status }) => status >= 200 && status < 300))
    throw new Error(`${pointer}: a successful response is required`);
  responses.sort((a, b) => a.status - b.status);
  return responses;
}
