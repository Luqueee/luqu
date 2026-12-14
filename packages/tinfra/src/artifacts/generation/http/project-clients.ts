import type { JsonValue } from '../../../protocols/contracts/json-schema';
import type {
  PortableHttpContract,
  PortableHttpOperation,
} from '../../../protocols/contracts/http';
import { bundleSchemas } from '../../schemas/json-schema';
import { operationInterface, schemaTypes, withoutAnnotations } from './service-types';
import { decodeContract } from './portable';

interface Bundle {
  readonly schema: { readonly $defs: Readonly<Record<string, JsonValue>> };
  readonly names: ReadonlyMap<string, string>;
}

function schemaName(bundle: Bundle, id: string): string {
  const name = bundle.names.get(id);
  if (name === undefined) throw new Error(`Unknown schema: ${id}`);
  return name;
}

/** Emit the validated parameter locations in the project manifest. */
function manifestOperation(operation: PortableHttpOperation, bundle: Bundle) {
  const params = operation.parameters.filter((parameter) => parameter.in === 'path');
  const query = operation.parameters.filter((parameter) => parameter.in === 'query');
  const headers = operation.parameters.filter((parameter) => parameter.in === 'header');
  return {
    id: operation.id,
    method: operation.method,
    path: operation.path,
    ...(operation.requestBody && {
      body: {
        required: operation.requestBody.required,
        schema: schemaName(bundle, operation.requestBody.schema),
      },
    }),
    ...(params.length > 0 && {
      params: params.map((parameter) => ({
        name: parameter.name,
        schema: schemaName(bundle, parameter.schema),
      })),
    }),
    ...(query.length > 0 && {
      query: query.map((parameter) => ({
        name: parameter.name,
        required: parameter.required,
        schema: schemaName(bundle, parameter.schema),
      })),
    }),
    ...(headers.length > 0 && {
      headers: headers.map((parameter) => ({
        name: parameter.name,
        required: parameter.required,
        schema: schemaName(bundle, parameter.schema),
      })),
    }),
    responses: operation.responses
      .toSorted((a, b) => a.status - b.status)
      .map((response) => ({
        status: response.status,
        ...(response.schema !== undefined && { schema: schemaName(bundle, response.schema) }),
      })),
  };
}

function locationField(
  operation: PortableHttpOperation,
  scope: string,
  location: 'path' | 'query' | 'header',
) {
  const parameters = operation.parameters.filter((parameter) => parameter.in === location);
  if (!parameters.length) return undefined;
  const key = location === 'header' ? 'headers' : location;
  const required = parameters.some((parameter) => parameter.required);
  return { required, field: `${key}${required ? '' : '?'}: ${scope}.GeneratedTypes['${key}']` };
}

function operationInput(operation: PortableHttpOperation, scope: string): string {
  const path = locationField(operation, scope, 'path');
  const query = locationField(operation, scope, 'query');
  const headers = locationField(operation, scope, 'header');
  const body = operation.requestBody;
  const bodyField = body && {
    required: body.required,
    field: `body${body.required ? '' : '?'}: ${scope}.GeneratedTypes['body']`,
  };
  const fields = [path, query, bodyField, headers].filter((field) => field !== undefined);
  if (!fields.length) return 'input?: undefined';
  const required = fields.some((field) => field.required);
  return `input${required ? '' : '?'}: { ${fields.map((field) => field.field).join('; ')} }`;
}

function responseUnion(operation: PortableHttpOperation, scope: string): string {
  return operation.responses
    .toSorted((a, b) => a.status - b.status)
    .map((response) => {
      const data =
        response.schema === undefined
          ? 'undefined'
          : `${scope}.GeneratedTypes['r${response.status}']`;
      return `{ status: ${response.status}; ok: ${response.status >= 200 && response.status < 300}; data: ${data}; body: string | undefined; response: Response }`;
    })
    .join(' | ');
}

function operationDeclaration(operation: PortableHttpOperation, scope: string): string {
  return `/** ${operation.method} ${operation.path}. Declared statuses resolve; unexpected statuses and invalid payloads reject. */\nreadonly ${JSON.stringify(operation.id)}: (${operationInput(operation, scope)}, signal?: AbortSignal) => Promise<${responseUnion(operation, scope)}>;`;
}

async function serviceClients(contract: PortableHttpContract, serviceIndex: number) {
  const decoded = decodeContract(contract, true);
  const schemas = decoded.schemas.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const operations = decoded.operations.toSorted((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  const bundle = bundleSchemas(schemas);
  const manifest = {
    definitions: Object.fromEntries(
      Object.entries(bundle.schema.$defs).map(([key, schema]) => [key, withoutAnnotations(schema)]),
    ),
    operations: operations.map((item) => manifestOperation(item, bundle)),
  };
  const typesScope = `TinfraService${serviceIndex}Schemas`;
  const scopes: string[] = [
    `declare namespace ${typesScope} {\n${await schemaTypes(bundle.schema.$defs)}\n}`,
  ];
  const declarations: string[] = [];
  for (const [index, operation] of operations.entries()) {
    const scope = `TinfraService${serviceIndex}Operation${index}`;
    scopes.push(
      `declare namespace ${scope} {\n${operationInterface(operation, bundle.names, typesScope)}\n}`,
    );
    declarations.push(operationDeclaration(operation, scope));
  }
  return { manifest, scopes, declaration: `{ ${declarations.join('\n')} }` };
}

/** The manifest as JSON with one definition and one operation per line: reviewable and 3 times smaller than indented. */
function manifestText(manifest: {
  readonly definitions: Readonly<Record<string, JsonValue>>;
  readonly operations: readonly unknown[];
}): string {
  const definitions = Object.entries(manifest.definitions).map(
    ([key, schema]) => `    ${JSON.stringify(key)}: ${JSON.stringify(schema)}`,
  );
  const operations = manifest.operations.map((item) => `    ${JSON.stringify(item)}`);
  return `{\n  "definitions": {\n${definitions.join(',\n')}\n  },\n  "operations": [\n${operations.join(',\n')}\n  ]\n}`;
}

/**
 * Generate a TypeScript contract for a bound service.
 *
 * @param name - Binding name used in the generated header and errors.
 * @param contract - Discovered portable HTTP contract.
 * @returns The complete generated TypeScript file, ending with a newline.
 * @throws If the contract cannot be represented by a generated client.
 * @example
 * ```ts
 * const text = await generateServiceContract('api', portableContract);
 * ```
 */
export async function generateServiceContract(
  name: string,
  contract: PortableHttpContract,
): Promise<string> {
  try {
    const service = await serviceClients(contract, 0);
    return `// Generated by tinfra for ${JSON.stringify(name)}; do not edit.\nimport { generated } from 'tinfra';\n${service.scopes.join('\n')}\nexport interface Client ${service.declaration}\nexport const contract = generated<Client>(${manifestText(service.manifest)});\n`;
  } catch (error) {
    throw new Error(`Failed to generate contract for binding ${JSON.stringify(name)}`, {
      cause: error,
    });
  }
}
