import ts from 'typescript';
import type { JsonValue } from '../../../protocols/contracts/json-schema';
import { literal, objectExpression, properties } from './schema/literals';

export interface FastifySchemaNode {
  readonly schema: JsonValue;
  readonly node: ts.Node;
}
export interface FastifyRouteSchema {
  readonly body?: FastifySchemaNode;
  readonly querystring?: FastifySchemaNode;
  readonly params?: FastifySchemaNode;
  readonly headers?: FastifySchemaNode;
  readonly responses: readonly (FastifySchemaNode & { readonly status: number })[];
}
export type FastifyFail = (node: ts.Node, message: string) => never;

type Property = { readonly name: string; readonly value: ts.Expression; readonly node: ts.Node };
type Reader = { readonly checker: ts.TypeChecker; readonly fail: FastifyFail };
const documentation: Record<string, true> = {
  tags: true,
  summary: true,
  description: true,
  deprecated: true,
};

function schemaNode(value: ts.Expression, reader: Reader): FastifySchemaNode {
  const node = objectExpression(value, reader.checker, reader.fail);
  return { schema: literal(value, reader.checker, reader.fail), node };
}

function responses(value: ts.Expression, reader: Reader): FastifyRouteSchema['responses'] {
  const object = objectExpression(value, reader.checker, reader.fail);
  const seen = new Set<number>();
  const result = properties(object, reader.fail).map((property) => {
    const status = Number(property.name);
    if (
      !/^[0-9]+$/.test(property.name) ||
      !Number.isInteger(status) ||
      status < 200 ||
      status > 599
    )
      return reader.fail(property.node, `Invalid response status ${property.name}`);
    if (seen.has(status)) return reader.fail(property.node, `Duplicate response status ${status}`);
    seen.add(status);
    return { status, ...schemaNode(property.value, reader) };
  });
  return result.toSorted((a, b) => a.status - b.status);
}

function assignLocation(
  result: {
    body?: FastifySchemaNode;
    querystring?: FastifySchemaNode;
    params?: FastifySchemaNode;
    headers?: FastifySchemaNode;
  },
  property: Property,
  reader: Reader,
): void {
  const name = property.name === 'query' ? 'querystring' : property.name;
  if (name !== 'body' && name !== 'querystring' && name !== 'params' && name !== 'headers')
    return reader.fail(property.node, `Unknown schema key ${name}`);
  result[name] = schemaNode(property.value, reader);
}

function readProperties(entries: readonly Property[], reader: Reader): FastifyRouteSchema {
  const result: {
    body?: FastifySchemaNode;
    querystring?: FastifySchemaNode;
    params?: FastifySchemaNode;
    headers?: FastifySchemaNode;
    responses: FastifyRouteSchema['responses'];
  } = { responses: [] };
  const seen = new Set<string>();
  for (const property of entries) {
    const name = property.name === 'query' ? 'querystring' : property.name;
    if (seen.has(name))
      reader.fail(
        property.node,
        `Duplicate schema key ${name} (query and querystring cannot coexist)`,
      );
    seen.add(name);
    if (Object.hasOwn(documentation, name)) {
      literal(property.value, reader.checker, reader.fail);
      continue;
    }
    if (name === 'response') {
      result.responses = responses(property.value, reader);
      continue;
    }
    assignLocation(result, property, reader);
  }
  return result;
}

export function readRouteSchema(
  options: ts.ObjectLiteralExpression | undefined,
  checker: ts.TypeChecker,
  fail: FastifyFail,
): FastifyRouteSchema {
  if (!options) return { responses: [] };
  const schemas = options.properties.filter(
    (property) =>
      property.name &&
      (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
      property.name.text === 'schema',
  );
  if (schemas.length === 0) return { responses: [] };
  if (schemas.length > 1) return fail(schemas[1] ?? options, 'Duplicate schema key');
  const property = schemas[0];
  if (
    !property ||
    (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property))
  )
    return fail(property ?? options, 'Expected schema property');
  const value = ts.isPropertyAssignment(property) ? property.initializer : property.name;
  const object = objectExpression(value, checker, fail);
  return readProperties(properties(object, fail), { checker, fail });
}
