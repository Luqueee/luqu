import { httpMethods } from '../../core';
import { Schema } from 'effect';

const location = Schema.Struct({ file: Schema.String, offset: Schema.Number });
const wire = Schema.Struct({ at: location, schema: Schema.Json });
const response = Schema.Struct({ status: Schema.Number, at: location, schema: Schema.Json });
const operation = Schema.Struct({
  id: Schema.String,
  method: Schema.Literals(httpMethods),
  path: Schema.String,
  route: location,
  params: Schema.optional(Schema.Array(Schema.Struct({ name: Schema.String, at: location }))),
  query: Schema.optional(
    Schema.Array(Schema.Struct({ name: Schema.String, at: location, required: Schema.Boolean })),
  ),
  body: Schema.optional(wire),
  headers: Schema.optional(
    Schema.Array(Schema.Struct({ name: Schema.String, at: location, required: Schema.Boolean })),
  ),
  responses: Schema.Array(response),
});
const report = Schema.Struct({
  version: Schema.Literal(3),
  sources: Schema.Array(Schema.Struct({ path: Schema.String, sha256: Schema.String })),
  operations: Schema.Array(operation),
});

export type GoReport = typeof report.Type;
export type GoLocation = typeof location.Type;
export const decodeReport = Schema.decodeUnknownSync(report, { onExcessProperty: 'error' });
