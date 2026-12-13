import type { JsonValue } from '../../../protocols/contracts/json-schema';
import type {
  PortableHttpContract,
  PortableHttpOperation,
} from '../../../protocols/contracts/http';
import { createRequire } from 'node:module';
import type { stringify as StringifyYaml } from 'yaml';
import { listKeys, mapKeys, schemaKeys } from '../../schemas/json-schema';

function object(value: JsonValue): value is { readonly [key: string]: JsonValue } {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function schema(value: JsonValue, names: ReadonlyMap<string, string>): JsonValue {
  if (!object(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, child]) => {
        if (key === '$ref') {
          if (typeof child !== 'string' || !names.has(child))
            throw new Error(`Unknown schema reference: ${JSON.stringify(child)}`);
          return [key, `#/components/schemas/${names.get(child)}`];
        }
        if (Object.hasOwn(schemaKeys, key)) return [key, schema(child, names)];
        if (Object.hasOwn(listKeys, key) && Array.isArray(child))
          return [key, child.map((item: JsonValue) => schema(item, names))];
        if (Object.hasOwn(mapKeys, key) && object(child))
          return [
            key,
            Object.fromEntries(
              Object.entries(child)
                .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
                .map(([name, item]) => [name, schema(item, names)]),
            ),
          ];
        return [key, child];
      }),
  );
}

function reference(id: string, names: ReadonlyMap<string, string>) {
  const name = names.get(id);
  if (name === undefined) throw new Error(`Unknown schema reference: ${id}`);
  return { $ref: `#/components/schemas/${name}` };
}

function operation(item: PortableHttpOperation, names: ReadonlyMap<string, string>) {
  return {
    operationId: item.id,
    ...(item.parameters.length
      ? {
          parameters: item.parameters.map((parameter) => ({
            name: parameter.name,
            in: parameter.in,
            required: parameter.required,
            ...(parameter.style === undefined ? {} : { style: parameter.style }),
            ...(parameter.explode === undefined ? {} : { explode: parameter.explode }),
            schema: reference(parameter.schema, names),
          })),
        }
      : {}),
    ...(item.requestBody
      ? {
          requestBody: {
            required: item.requestBody.required,
            content: { 'application/json': { schema: reference(item.requestBody.schema, names) } },
          },
        }
      : {}),
    responses: Object.fromEntries(
      item.responses
        .toSorted((a, b) => a.status - b.status)
        .map((response) => [
          String(response.status),
          {
            description: `HTTP ${response.status}`,
            ...(response.schema === undefined
              ? {}
              : { content: { 'application/json': { schema: reference(response.schema, names) } } }),
          },
        ]),
    ),
  };
}

export function generateOpenApi(
  contract: PortableHttpContract,
  title: string,
): { readonly files: Readonly<Record<string, string>> } {
  const schemas = contract.schemas.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const names = new Map(schemas.map((item, index) => [item.id, `schema${index}`]));
  if (names.size !== schemas.length) throw new Error('Duplicate schema ID');
  const paths: Record<string, Record<string, object>> = {};
  for (const item of contract.operations.toSorted((a, b) =>
    a.path < b.path
      ? -1
      : a.path > b.path
        ? 1
        : a.method < b.method
          ? -1
          : a.method > b.method
            ? 1
            : 0,
  )) {
    const path = (paths[item.path] ??= {});
    const method = item.method.toLowerCase();
    if (Object.hasOwn(path, method))
      throw new Error(`Duplicate operation: ${item.method} ${item.path}`);
    path[method] = operation(item, names);
  }
  const document = {
    openapi: '3.1.0',
    info: { title, version: '1.0.0' },
    paths,
    components: {
      schemas: Object.fromEntries(
        schemas.map((item, index) => [`schema${index}`, schema(item.schema, names)]),
      ),
    },
  };
  // OpenAPI generation alone needs the optional YAML serializer.
  const yaml: unknown = createRequire(import.meta.url)('yaml');
  if (!isYamlSerializer(yaml)) throw new Error('Unsupported yaml module');
  const { stringify } = yaml;
  return { files: { 'openapi.yaml': stringify(document, { lineWidth: 0 }) } };
}
function isYamlSerializer(value: unknown): value is { readonly stringify: typeof StringifyYaml } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'stringify' in value &&
    typeof value.stringify === 'function'
  );
}
