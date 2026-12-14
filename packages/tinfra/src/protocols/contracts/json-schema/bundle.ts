import Ajv2020 from 'ajv/dist/2020.js';
import type { JsonValue, PortableSchema } from './model';
import { listKeys, mapKeys, schemaKeys, supportedKeyword } from './keywords';

export interface SchemaBundle {
  readonly schema: { readonly $defs: Readonly<Record<string, JsonValue>> };
  readonly names: ReadonlyMap<string, string>;
}

function jsonArray(value: JsonValue): value is readonly JsonValue[] {
  return Array.isArray(value);
}

function rewriteNested(
  key: string,
  child: JsonValue,
  names: ReadonlyMap<string, string>,
): JsonValue {
  if (Object.hasOwn(schemaKeys, key)) return rewrite(child, names);
  if (Object.hasOwn(listKeys, key) && jsonArray(child))
    return child.map((item) => rewrite(item, names));
  if (
    Object.hasOwn(mapKeys, key) &&
    child !== null &&
    typeof child === 'object' &&
    !Array.isArray(child)
  ) {
    return Object.fromEntries(
      Object.entries(child).map(([name, item]) => [name, rewrite(item, names)]),
    );
  }
  return child;
}

function rewrite(value: JsonValue, names: ReadonlyMap<string, string>): JsonValue {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => {
      if (!supportedKeyword(key)) throw new Error(`Unsupported schema keyword: ${key}`);
      if (key === '$ref' && Object.keys(value).length !== 1)
        throw new Error('Schema $ref siblings are unsupported');
      if (key === '$ref') {
        if (typeof child !== 'string') throw new Error('Schema reference must be a string');
        if (!names.has(child)) throw new Error(`Unknown schema reference: ${child}`);
        return [key, `#/$defs/${names.get(child)}`];
      }
      return [key, rewriteNested(key, child, names)];
    }),
  );
}

export function bundleSchemas(schemas: readonly PortableSchema[]): SchemaBundle {
  const names = new Map(schemas.map((schema, index) => [schema.id, `schema${index}`]));
  const definitions = Object.fromEntries(
    schemas.map((item) => {
      const name = names.get(item.id);
      if (name === undefined) throw new Error(`Missing schema: ${item.id}`);
      return [name, rewrite(item.schema, names)];
    }),
  );
  const schema = { $defs: definitions };
  const ajv = new Ajv2020({ strict: true, allErrors: true, validateFormats: false });
  for (const name of names.values()) ajv.compile({ ...schema, $ref: `#/$defs/${name}` });
  return { schema, names };
}
