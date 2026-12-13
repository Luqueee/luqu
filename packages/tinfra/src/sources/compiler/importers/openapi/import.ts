import type {
  PortableHttpContract,
  PortableHttpOperation,
} from '../../../../protocols/contracts/http';
import { jsonSchemaCodec } from '../../../../protocols/contracts/json-schema';
import { Schemas } from '../../schemas/json-schema';
import { Documents, type DocumentSession, record } from '../../documents';
import { operation } from './operation';
import { only } from './components';
import type { ImportContext } from './components';

export interface OpenApiImportOptions {
  readonly roots: readonly string[];
}
function validatePath(path: string): void {
  if (
    !path.startsWith('/') ||
    /[:?#]/.test(path) ||
    /[{}]/.test(path.replaceAll(/\{[A-Za-z0-9_]+\}/g, ''))
  )
    throw new Error(`Unsupported path: ${path}`);
}

export async function importOpenApi(
  path: string,
  options: OpenApiImportOptions,
): Promise<PortableHttpContract> {
  return importDocuments(path, await Documents.create(options.roots));
}

export async function importDocuments(
  path: string,
  documents: DocumentSession,
): Promise<PortableHttpContract> {
  const document = await documents.load(path);
  const root = record(document.value, document.id);
  only(root, ['openapi', 'info', 'paths', 'components', 'tags', 'externalDocs'], document.id);
  if (typeof root.openapi !== 'string' || !/^3\.1\.\d+$/.test(root.openapi))
    throw new Error('Only OpenAPI 3.1 is supported');
  validateComponents(root.components, document.id);
  const paths = record(root.paths, `${document.id}#/paths`);
  const schemas = new Schemas(documents);
  const operations: PortableHttpOperation[] = [];
  await importPaths(paths, { documents, schemas, document }, operations);
  if (new Set(operations.map((item) => item.id)).size !== operations.length)
    throw new Error('Duplicate operationId');
  const contract: PortableHttpContract = {
    version: 1,
    protocol: 'http',
    sources: documents.sources(),
    schemas: schemas.all(),
    operations,
  };
  if (operations.length > 20 || contract.schemas.length > 128)
    throw new Error('Compiler slice limit exceeded: maximum 20 operations and 128 schemas');
  jsonSchemaCodec.bundleSchemas(contract.schemas);
  return contract;
}

function validateComponents(value: unknown, documentId: string): void {
  if (value === undefined) return;
  const components = record(value, `${documentId}#/components`);
  only(
    components,
    ['schemas', 'parameters', 'responses', 'requestBodies'],
    `${documentId}#/components`,
  );
}

async function importPaths(
  paths: Record<string, unknown>,
  context: ImportContext,
  operations: PortableHttpOperation[],
): Promise<void> {
  for (const [pathName, value] of Object.entries(paths).toSorted(([a], [b]) =>
    a.localeCompare(b),
  )) {
    validatePath(pathName);
    const pathItem = record(value, pathName);
    only(pathItem, ['get', 'post', 'put', 'patch', 'delete', 'summary', 'description'], pathName);
    const operationCount = operations.length;
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const methodValue = pathItem[method.toLowerCase()];
      if (methodValue !== undefined)
        operations.push(await operation(context, pathName, method, methodValue));
    }
    if (operations.length === operationCount)
      throw new Error(`${pathName}: path item must contain a supported operation`);
  }
}
