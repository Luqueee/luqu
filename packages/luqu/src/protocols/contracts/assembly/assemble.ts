import type { PortableHttpContract, PortableHttpOperation } from '../http';
import type { PortableSchema } from '../json-schema';
import { ContractAssemblyError } from './model';
import type { DiscoveredOperation, DiscoveredSchema } from './model';
import { validateHttpOperations } from './validate';

function addSchema(
  value: DiscoveredSchema,
  schemas: PortableSchema[],
  ids: Set<string>,
  operation: string,
): string {
  const source = `root0/${value.file}`;
  const id = `${source}#${value.pointer}`;
  if (ids.has(id)) throw new ContractAssemblyError(`Duplicate schema ID: ${id}`, operation);
  ids.add(id);
  schemas.push({ id, source, pointer: value.pointer, schema: value.schema });
  return id;
}

function assembleOperation(
  operation: DiscoveredOperation,
  schemas: PortableSchema[],
  ids: Set<string>,
): PortableHttpOperation {
  const add = (value: DiscoveredSchema) => addSchema(value, schemas, ids, operation.id);
  const parameters = operation.parameters.map(
    ({ name, in: location, required, style, explode, ...value }) => ({
      name,
      in: location,
      required,
      schema: add(value),
      ...(style !== undefined && { style }),
      ...(explode !== undefined && { explode }),
    }),
  );
  const body = operation.body && { required: true, schema: add(operation.body) };
  const responses = operation.responses.map((response) => ({
    status: response.status,
    schema: add(response),
  }));
  return {
    id: operation.id,
    method: operation.method,
    path: operation.path,
    parameters,
    ...(body && { requestBody: body }),
    responses,
    source: `root0/${operation.file}`,
    pointer: operation.pointer,
  };
}

export function assembleHttpContract(input: {
  readonly sources: readonly { readonly file: string; readonly sha256: string }[];
  readonly operations: readonly DiscoveredOperation[];
}): PortableHttpContract {
  const schemas: PortableSchema[] = [];
  const schemaIds = new Set<string>();
  const operations = input.operations.map((operation) =>
    assembleOperation(operation, schemas, schemaIds),
  );
  validateHttpOperations(operations);
  return {
    version: 1,
    protocol: 'http',
    sources: input.sources
      .map(({ file, sha256 }) => ({ id: `root0/${file}`, sha256 }))
      .toSorted((a, b) => a.id.localeCompare(b.id)),
    schemas,
    operations,
  };
}
