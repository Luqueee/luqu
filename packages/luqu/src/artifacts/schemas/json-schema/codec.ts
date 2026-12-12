import { jsonSchemaCodec } from '../../../protocols/contracts/json-schema';
import type { PortableSchema, SchemaBundle } from '../../../protocols/contracts/json-schema';
export const bundleSchemas: (schemas: readonly PortableSchema[]) => SchemaBundle =
  jsonSchemaCodec.bundleSchemas;
export const { listKeys, mapKeys, scalarKeys, schemaKeys } = jsonSchemaCodec;
