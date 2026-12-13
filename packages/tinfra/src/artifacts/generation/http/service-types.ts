import type { compile as compileType } from 'json-schema-to-typescript';
import type { JsonValue } from '../../../protocols/contracts/json-schema';
import type { PortableHttpOperation } from '../../../protocols/contracts/http';

/**
 * Every schema of a service as TypeScript, once. The compiler emits the named types that the
 * schemas share and an interface `Schemas` with one member per definition, so an operation points
 * at a definition by key (`Schemas["Schema19"]`) whatever name the compiler gave its type.
 */
export async function schemaTypes(
  definitions: Readonly<Record<string, JsonValue>>,
): Promise<string> {
  const names = Object.keys(definitions);
  const input: Parameters<typeof compileType>[0] = {
    type: 'object',
    properties: Object.fromEntries(names.map((name) => [name, { $ref: `#/$defs/${name}` }])),
    required: names,
    additionalProperties: false,
    $defs: { ...definitions },
  };
  // The optional generator is needed only for HTTP type generation.
  const { compile } = await import('json-schema-to-typescript');
  return compile(input, 'Schemas', {
    bannerComment: '',
    format: false,
    additionalProperties: true,
    unknownAny: true,
    $refOptions: { resolve: { file: false, http: false } },
  });
}

/** The inputs and responses of one operation, as members of the shared `Schemas` interface. */
export function operationInterface(
  operation: PortableHttpOperation,
  names: ReadonlyMap<string, string>,
  schemas: string,
): string {
  const type = (id: string) => {
    const name = names.get(id);
    if (name === undefined) throw new Error(`Unknown schema: ${id}`);
    return `${schemas}.Schemas[${JSON.stringify(name)}]`;
  };
  const members: string[] = [];
  for (const [location, key] of [
    ['path', 'path'],
    ['query', 'query'],
    ['header', 'headers'],
  ] as const) {
    const parameters = operation.parameters.filter((item) => item.in === location);
    if (!parameters.length) continue;
    const fields = parameters.map(
      (item) => `${JSON.stringify(item.name)}${item.required ? '' : '?'}: ${type(item.schema)}`,
    );
    members.push(`${key}: { ${fields.join('; ')} }`);
  }
  if (operation.requestBody) members.push(`body: ${type(operation.requestBody.schema)}`);
  for (const { status, schema } of operation.responses)
    if (schema !== undefined) members.push(`r${status}: ${type(schema)}`);
  return `export interface GeneratedTypes {\n${members.map((member) => `  ${member};`).join('\n')}\n}`;
}

const annotations = new Set(['description', 'title', 'examples', 'deprecated', '$comment']);
/** Keys whose value is a map of names, or data: their keys are never keywords. */
const named = new Set(['properties', 'patternProperties', '$defs']);
const data = new Set(['enum', 'const', 'default']);

/**
 * A schema without the keywords that describe but do not validate (`description`, `title`,
 * `examples`, `deprecated`). The runtime manifest does not need them: the types carry them.
 */
export function withoutAnnotations(value: JsonValue, keepKeys = false): JsonValue {
  if (Array.isArray(value)) return value.map((item: JsonValue) => withoutAnnotations(item));
  if (typeof value !== 'object' || value === null) return value;
  const result: Record<string, JsonValue> = {};
  for (const [key, child] of Object.entries(value)) {
    if (!keepKeys && annotations.has(key)) continue;
    result[key] = data.has(key) ? child : withoutAnnotations(child, named.has(key));
  }
  return result;
}
