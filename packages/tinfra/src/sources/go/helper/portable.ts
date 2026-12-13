import { assembleHttpContract, ContractAssemblyError } from '../../../protocols/contracts/assembly';
import type {
  DiscoveredOperation,
  DiscoveredParameter,
  DiscoveredSchema,
} from '../../../protocols/contracts/assembly';
import type { PortableHttpContract } from '../../../protocols/contracts/http';
import { parseRoutePattern } from '../../core';
import type { GoLocation, GoReport } from './report';

function pointer(at: GoLocation, prefix: string): string {
  return `/${prefix}/${at.offset}`;
}

function discoveredSchema(
  value: { readonly at: GoLocation; readonly schema: DiscoveredSchema['schema'] },
  suffix: string,
  prefix: string,
): DiscoveredSchema {
  return {
    file: value.at.file,
    pointer: `${pointer(value.at, prefix)}/${suffix}`,
    schema: value.schema,
  };
}

function parameters(
  operation: GoReport['operations'][number],
  prefix: string,
): DiscoveredParameter[] {
  const entries = [
    ...(operation.params ?? []).map((param) => ({
      ...param,
      in: 'path' as const,
      required: true,
      suffix: 'param',
    })),
    ...(operation.query ?? []).map((param) => ({
      ...param,
      in: 'query' as const,
      suffix: 'query',
    })),
    ...(operation.headers ?? []).map((param) => ({
      ...param,
      in: 'header' as const,
      suffix: 'header',
    })),
  ];
  return entries.map((param) => ({
    ...discoveredSchema(
      { at: param.at, schema: { type: 'string' } },
      `${param.suffix}/${operation.id}/${param.name}`,
      prefix,
    ),
    name: param.name,
    in: param.in,
    required: param.required,
  }));
}

function discoveredOperation(
  operation: GoReport['operations'][number],
  prefix: string,
): DiscoveredOperation {
  const body = operation.body && discoveredSchema(operation.body, `body/${operation.id}`, prefix);
  return {
    id: operation.id,
    method: operation.method,
    path: parseRoutePattern(operation.path, { trailingSlash: true })?.template ?? operation.path,
    file: operation.route.file,
    pointer: pointer(operation.route, prefix),
    parameters: parameters(operation, prefix),
    ...(body && { body }),
    responses: operation.responses.map((response) => ({
      ...discoveredSchema(response, `response/${operation.id}/${response.status}`, prefix),
      status: response.status,
    })),
  };
}

export function portableContract(
  report: GoReport,
  prefix: string,
  makeError: (error: ContractAssemblyError) => Error,
): PortableHttpContract {
  try {
    return assembleHttpContract({
      sources: report.sources.map(({ path, sha256 }) => ({ file: path, sha256 })),
      operations: report.operations.map((operation) => discoveredOperation(operation, prefix)),
    });
  } catch (error) {
    if (error instanceof ContractAssemblyError) throw makeError(error);
    throw error;
  }
}
