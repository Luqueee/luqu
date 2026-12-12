import type { PortableHttpOperation } from '../http';
import { ContractAssemblyError } from './model';

export interface HttpOperationRules {
  /**
   * ADR 0006 rules (default): response statuses 200 to 599 and no request body on DELETE.
   * `false` accepts what importers may emit: statuses 100 to 599 and DELETE bodies.
   */
  readonly strict?: boolean;
}

type Fail = (message: string) => never;

/** Check the invariants every portable HTTP operation must hold, whoever produced it. */
export function validateHttpOperations(
  operations: readonly PortableHttpOperation[],
  { strict = true }: HttpOperationRules = {},
): void {
  const ids = new Set<string>();
  for (const operation of operations) {
    const fail: Fail = (message) => {
      throw new ContractAssemblyError(`${message}: ${operation.id}`, operation.id);
    };
    if (ids.has(operation.id)) fail('Duplicate operation ID');
    ids.add(operation.id);
    validatePath(operation, fail);
    validateParameters(operation, fail);
    if (
      operation.requestBody &&
      (operation.method === 'GET' || (strict && operation.method === 'DELETE'))
    )
      fail(`${operation.method} request bodies are unsupported`);
    validateResponses(operation, strict, fail);
  }
}

function validatePath(operation: PortableHttpOperation, fail: Fail): void {
  const { path } = operation;
  if (
    !path.startsWith('/') ||
    /[:?#]/.test(path) ||
    /[{}]/.test(path.replaceAll(/\{[A-Za-z0-9_]+\}/g, ''))
  )
    fail('Unsupported path');
}

function validateParameters(operation: PortableHttpOperation, fail: Fail): void {
  const keys = new Set<string>();
  for (const parameter of operation.parameters) {
    const name = parameter.in === 'header' ? parameter.name.toLowerCase() : parameter.name;
    if (keys.has(`${parameter.in}:${name}`)) fail('Duplicate parameter');
    keys.add(`${parameter.in}:${name}`);
    validateParameter(parameter, fail);
  }
  const placeholders = [...operation.path.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]);
  const pathNames = operation.parameters.filter((entry) => entry.in === 'path');
  if (
    new Set(placeholders).size !== placeholders.length ||
    placeholders.length !== pathNames.length ||
    pathNames.some((entry) => !placeholders.includes(entry.name))
  )
    fail('Path parameters do not match placeholders');
}

function validateParameter(
  parameter: PortableHttpOperation['parameters'][number],
  fail: Fail,
): void {
  if (!/^[A-Za-z0-9_-]+$/.test(parameter.name)) fail('Invalid parameter name');
  if (
    parameter.in !== 'query' &&
    (parameter.style !== undefined || parameter.explode !== undefined)
  )
    fail('Serialization applies to query parameters only');
  if (parameter.in === 'path' && !parameter.required) fail('Path parameter must be required');
}

function validateResponses(operation: PortableHttpOperation, strict: boolean, fail: Fail): void {
  const statuses = new Set<number>();
  for (const { status } of operation.responses) {
    if (
      !Number.isInteger(status) ||
      status < (strict ? 200 : 100) ||
      status > 599 ||
      statuses.has(status)
    )
      fail('Invalid response status');
    statuses.add(status);
  }
  if (!operation.responses.some(({ status }) => status >= 200 && status < 300))
    fail('Missing success response');
}
