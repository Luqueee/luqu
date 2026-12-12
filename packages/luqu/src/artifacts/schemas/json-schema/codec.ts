import { jsonSchemaCodec } from '@luqu/contracts';
import type { PortableSchema, SchemaBundle } from '@luqu/contracts';
export const bundleSchemas: (schemas: readonly PortableSchema[]) => SchemaBundle =
  jsonSchemaCodec.bundleSchemas;
export const { listKeys, mapKeys, scalarKeys, schemaKeys } = jsonSchemaCodec;
