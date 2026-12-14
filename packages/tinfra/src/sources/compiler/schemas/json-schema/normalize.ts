import type { JsonValue, PortableSchema } from '../../../../protocols/contracts/json-schema';
import { type DocumentSession, type Document, record } from '../../documents';

import { jsonSchemaCodec } from '../../../../protocols/contracts/json-schema';
const { scalarKeys, schemaKeys, listKeys, mapKeys } = jsonSchemaCodec;
function json(value: unknown, where: string, depth = 0): JsonValue {
  if (depth > 100) throw new Error(`${where}: maximum nesting exceeded`);
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map((item) => json(item, where, depth + 1));
  const object = record(value, where);
  return Object.fromEntries(
    Object.entries(object).map(([key, item]) => [key, json(item, where, depth + 1)]),
  );
}

export class Schemas {
  private readonly entries = new Map<string, PortableSchema>();
  private readonly active = new Set<string>();
  constructor(private readonly documents: DocumentSession) {}

  async add(document: Document, pointer: string, input: unknown): Promise<string> {
    const id = `${document.id}#${pointer}`;
    if (this.entries.has(id) || this.active.has(id)) return id;
    this.active.add(id);
    const schema = await this.normalize(document, input, id, 0);
    this.active.delete(id);
    this.entries.set(id, { id, source: document.id, pointer, schema });
    return id;
  }

  private async normalize(
    document: Document,
    input: unknown,
    where: string,
    depth: number,
  ): Promise<JsonValue> {
    if (depth > 100) throw new Error(`${where}: maximum schema nesting exceeded`);
    if (typeof input === 'boolean') return input;
    const object = record(input, where);
    // JSON Schema 2020-12 (OpenAPI 3.1) lets `$ref` sit next to other keywords: both must hold.
    if (typeof object.$ref === 'string' && Object.keys(object).length > 1) {
      const { $ref, ...siblings } = object;
      return {
        allOf: [
          await this.normalize(document, { $ref }, where, depth + 1),
          await this.normalize(document, siblings, where, depth + 1),
        ],
      };
    }
    const output: Record<string, JsonValue> = {};
    for (const [key, value] of Object.entries(object)) {
      output[key] = await this.normalizeKeyword({ document, object, where, depth }, key, value);
    }
    return output;
  }

  private async normalizeKeyword(
    context: { document: Document; object: Record<string, unknown>; where: string; depth: number },
    key: string,
    value: unknown,
  ): Promise<JsonValue> {
    const { document, object, where, depth } = context;
    if (key === '$ref') {
      if (typeof value !== 'string' || Object.keys(object).length !== 1)
        throw new Error(`${where}: $ref must be a string without siblings`);
      const target = await this.documents.reference(document, value);
      return this.add(target.document, target.fragment, target.value);
    }
    if (Object.hasOwn(scalarKeys, key)) return json(value, `${where}/${key}`);
    if (Object.hasOwn(schemaKeys, key))
      return this.normalize(document, value, `${where}/${key}`, depth + 1);
    if (Object.hasOwn(listKeys, key)) {
      if (!Array.isArray(value)) throw new Error(`${where}/${key}: expected an array`);
      const items: JsonValue[] = [];
      for (const item of value) items.push(await this.normalize(document, item, where, depth + 1));
      return items;
    }
    if (Object.hasOwn(mapKeys, key)) return this.normalizeMap(context, value, key);
    throw new Error(`${where}: unsupported schema keyword ${key}`);
  }
  private async normalizeMap(
    context: { document: Document; where: string; depth: number },
    value: unknown,
    key: string,
  ): Promise<JsonValue> {
    const { document, where, depth } = context;
    const children = record(value, `${where}/${key}`);
    const pairs: [string, JsonValue][] = [];
    for (const [name, child] of Object.entries(children))
      pairs.push([name, await this.normalize(document, child, where, depth + 1)]);
    return Object.fromEntries(pairs);
  }
  get(id: string): PortableSchema | undefined {
    return this.entries.get(id);
  }

  all(): readonly PortableSchema[] {
    return [...this.entries.values()].toSorted((a, b) => a.id.localeCompare(b.id));
  }
}
