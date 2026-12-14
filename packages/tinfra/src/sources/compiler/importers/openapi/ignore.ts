import type { JsonValue } from '../../../../protocols/contracts/json-schema';

/**
 * Parts of an OpenAPI document that describe more than the wire contract. The importer rejects them
 * by default; a caller that has decided they do not matter for its client lists them in `ignore`.
 *
 * - `extensions`: `x-*` fields, anywhere (names of properties, examples and enum values are kept).
 * - `security`: `security` requirements and `components.securitySchemes`. The client does not apply
 *   them: send the credentials as headers.
 * - `headers`: response `headers` and `components.headers`. Response headers are not typed.
 */
export type OpenApiIgnorable = 'extensions' | 'security' | 'headers';

type Json = Record<string, JsonValue>;
type Flags = { readonly security: boolean; readonly headers: boolean };

const methods = ['get', 'post', 'put', 'patch', 'delete'] as const;
/** Keys whose value is a map of user-chosen names, or data: their own keys are never extensions. */
const named = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
]);
const data = new Set(['example', 'examples', 'enum', 'const', 'default']);

function isObject(value: JsonValue | undefined): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function without(object: Json, keys: readonly string[]): Json {
  return Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));
}

function mapValues(object: Json, change: (value: JsonValue) => JsonValue): Json {
  const result: Json = {};
  for (const [key, value] of Object.entries(object)) result[key] = change(value);
  return result;
}

function stripExtensions(value: JsonValue, keepKeys = false): JsonValue {
  if (Array.isArray(value)) return value.map((item: JsonValue) => stripExtensions(item));
  if (!isObject(value)) return value;
  const result: Json = {};
  for (const [key, child] of Object.entries(value)) {
    if (!keepKeys && key.startsWith('x-')) continue;
    result[key] = data.has(key) ? child : stripExtensions(child, named.has(key));
  }
  return result;
}

function withoutResponseHeaders(responses: JsonValue | undefined): JsonValue | undefined {
  if (!isObject(responses)) return responses;
  return mapValues(responses, (response) =>
    isObject(response) ? without(response, ['headers']) : response,
  );
}

function cleanOperation(operation: Json, { security, headers }: Flags): Json {
  const result: Json = security ? without(operation, ['security']) : { ...operation };
  const responses = headers ? withoutResponseHeaders(result.responses) : undefined;
  if (responses !== undefined) result.responses = responses;
  return result;
}

function cleanPathItem(item: JsonValue, flags: Flags): JsonValue {
  if (!isObject(item)) return item;
  const result: Json = { ...item };
  for (const method of methods) {
    const operation = result[method];
    if (isObject(operation)) result[method] = cleanOperation(operation, flags);
  }
  return result;
}

function cleanComponents(components: Json, { security, headers }: Flags): Json {
  const result = without(components, [
    ...(security ? ['securitySchemes'] : []),
    ...(headers ? ['headers'] : []),
  ]);
  const responses = headers ? withoutResponseHeaders(result.responses) : undefined;
  if (responses !== undefined) result.responses = responses;
  return result;
}

function cleanDocument(document: Json, flags: Flags): Json {
  const result: Json = flags.security ? without(document, ['security']) : { ...document };
  if (isObject(result.components)) result.components = cleanComponents(result.components, flags);
  if (isObject(result.paths))
    result.paths = mapValues(result.paths, (item) => cleanPathItem(item, flags));
  return result;
}

/** Removes only the listed parts, and only from the places OpenAPI defines for them. */
export function ignoring(ignore: readonly OpenApiIgnorable[]): (document: JsonValue) => JsonValue {
  const flags: Flags = {
    security: ignore.includes('security'),
    headers: ignore.includes('headers'),
  };
  return (document) => {
    const stripped = ignore.includes('extensions') ? stripExtensions(document) : document;
    return isObject(stripped) ? cleanDocument(stripped, flags) : stripped;
  };
}
