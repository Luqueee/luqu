import { relative, resolve } from 'node:path';
import { assembleHttpContract, ContractAssemblyError } from '@luqu/contracts';
import type { DiscoveredSchema, PortableHttpContract } from '@luqu/contracts';
import { Effect, Schema } from 'effect';
import {
  defineSourceAdapter,
  httpMethods,
  parseRoutePattern,
  sha256,
  validateSelections,
} from '@luqu/discovery';
import type { ContractImporter, ImportResult } from '@luqu/discovery';
import { ExpressSourceError, sourceError } from './errors';
import type { ExpressProject, ExpressSchema, ExpressRoute, ExpressSourceOptions } from './model';
import { loadProject } from '../../project';
import { selectRoute } from './routes';
import { analyzeWire } from './wire';
import { expressFingerprint } from './cache/fingerprint';

function discoveredSchema(project: ExpressProject, value: ExpressSchema): DiscoveredSchema {
  return {
    file: relative(project.root, value.node.getSourceFile().fileName).replaceAll('\\', '/'),
    pointer: `/express/${value.node.getStart()}`,
    schema: value.schema,
  };
}

function routeWire(
  project: ExpressProject,
  route: ExpressRoute,
  operation: ExpressSourceOptions['operation'],
) {
  const method = operation.method ?? 'POST';
  let wire;
  try {
    wire = analyzeWire(route.handler, project.checker);
  } catch (error) {
    if (error instanceof ExpressSourceError)
      throw new ExpressSourceError(error.code, `${method} ${operation.path}: ${error.message}`, {
        cause: error,
      });
    throw error;
  }
  if (wire.body && (method === 'GET' || method === 'DELETE'))
    throw sourceError(
      'BODY_SCHEMA_UNKNOWN',
      wire.body.node,
      `${method} ${operation.path} cannot read a request body`,
    );
  if (wire.body && !route.jsonParser)
    throw sourceError(
      'BODY_SCHEMA_UNKNOWN',
      wire.body.node,
      'Cannot verify JSON parsing before the route',
    );
  return wire;
}

function discoveredOperation(
  project: ExpressProject,
  route: ExpressRoute,
  operation: ExpressSourceOptions['operation'],
) {
  const method = operation.method ?? 'POST';
  const pattern = parseRoutePattern(operation.path);
  if (!pattern)
    throw new ExpressSourceError(
      'UNRESOLVED_ROUTE',
      `Unsupported ${method} path: ${operation.path}`,
    );
  const wire = routeWire(project, route, operation);
  const file = relative(project.root, route.registration.getSourceFile().fileName).replaceAll(
    '\\',
    '/',
  );
  const pointer = `/express/${route.registration.getStart()}`;
  return {
    id: operation.id,
    method,
    path: pattern.template,
    file,
    pointer,
    parameters: [
      ...pattern.params.map((name, index) => ({
        name,
        in: 'path' as const,
        required: true,
        file,
        pointer: `${pointer}/path/${index}`,
        schema: { type: 'string' },
      })),
      ...wire.query.map((entry) => ({
        ...discoveredSchema(project, entry),
        name: entry.name,
        in: 'query' as const,
        required: entry.required,
        ...(entry.array ? { style: 'form' as const, explode: true as const } : {}),
      })),
    ],
    ...(wire.body ? { body: discoveredSchema(project, wire.body) } : {}),
    responses: wire.responses.map((response) => ({
      ...discoveredSchema(project, response),
      status: response.status,
    })),
  };
}

function importExpressSource(input: ExpressSourceOptions): PortableHttpContract {
  const { operation } = input;
  const problem = validateSelections([operation]);
  if (problem) throw new ExpressSourceError('INVALID_OPERATION', problem);
  const project = loadProject(input, (code, message) => new ExpressSourceError(code, message));
  const route = selectRoute(project, operation.path, operation.method ?? 'POST');
  try {
    return assembleHttpContract({
      sources: project.files.map((source) => ({
        file: relative(project.root, source.fileName).replaceAll('\\', '/'),
        sha256: sha256(source.text),
      })),
      operations: [discoveredOperation(project, route, operation)],
    });
  } catch (error) {
    if (error instanceof ContractAssemblyError)
      throw new ExpressSourceError('INVALID_OPERATION', error.message, { cause: error });
    throw error;
  }
}

export const expressSourceImporter = {
  id: 'luqu.express-source',
  version: '1',
  sourceFormat: 'express-source',
  requiredCapabilities: ['filesystem.read'],
  load: (options) =>
    Effect.runPromise(
      Effect.try({
        try: () => ({ contract: importExpressSource(options), diagnostics: [] }),
        catch: (cause) =>
          cause instanceof ExpressSourceError
            ? cause
            : new ExpressSourceError('EXPRESS_IMPORT_FAILED', 'Could not load Express source', {
                cause,
              }),
      }),
    ),
} satisfies ContractImporter<ExpressSourceOptions, Promise<ImportResult<PortableHttpContract>>>;

const expressSourceSchema = Schema.Struct({
  kind: Schema.Literal('express'),
  root: Schema.String,
  entry: Schema.String,
  operation: Schema.Struct({
    id: Schema.String,
    path: Schema.String,
    method: Schema.optionalKey(Schema.Literals(httpMethods)),
  }),
});
const decodeExpressSource = Schema.decodeUnknownSync(expressSourceSchema, {
  onExcessProperty: 'error',
});

export const expressSourceAdapter = defineSourceAdapter<ExpressSourceOptions, PortableHttpContract>(
  {
    kind: 'express',
    version: '1',
    decode: decodeExpressSource,
    discover: (input, context) =>
      expressSourceImporter.load({
        root: resolve(context.cwd, input.root),
        entry: input.entry,
        operation: input.operation,
      }),
    fingerprint: (input, context) => expressFingerprint(input, context.cwd),
  },
);
