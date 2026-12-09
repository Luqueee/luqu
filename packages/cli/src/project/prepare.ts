import { mkdir, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import type { PortableHttpContract } from '@luqu/contracts';
import { generateServiceContract } from '@luqu/codegen';
import type { SourceContext } from '@luqu/discovery';
import { sourceKey, readCached, readOwned, writeCached, writeChanged } from './cache';
import { isOpenApiStale, openApiDocument, writeOpenApi } from './openapi';
import type { OpenApiDocument } from './openapi';
import { getAdapter, isPlanAdapter } from './load';
import type { AdapterRegistry } from './load';
import { prepareArtifacts } from './artifact-output';

async function ownedDirectory(parent: string, name: string): Promise<string> {
  const directory = resolve(parent, name);
  await mkdir(directory, { recursive: true });
  if ((await realpath(directory)) !== directory)
    throw new Error('Generated client directory cannot be a symbolic link');
  return directory;
}

async function prepareService(
  context: SourceContext,
  directory: string,
  service: string,
  config: {
    readonly source: { readonly kind: string };
    readonly registry: AdapterRegistry;
    readonly write: boolean;
  },
): Promise<PortableHttpContract> {
  const { source, registry, write } = config;
  const adapter = getAdapter(registry, source.kind);
  if (isPlanAdapter(adapter)) throw new Error('Artifact adapters do not provide HTTP contracts');
  const cache = resolve(
    directory,
    `source-${createHash('sha256').update(service).digest('hex')}.json`,
  );
  const key = await sourceKey(adapter, source, context);
  const cached = key ? await readCached(cache, key) : undefined;
  if (cached) return cached;
  const { contract } = await adapter.discover(source, context);
  if (!contract.operations.length) throw new Error('Service has no selected operations');
  if (write && key && key === (await sourceKey(adapter, source, context)))
    await writeCached(cache, key, contract);
  return contract;
}

async function prepareOpenApi(
  cwd: string,
  document: OpenApiDocument | undefined,
  write: boolean,
): Promise<readonly string[]> {
  if (!document) return [];
  if (write) {
    await writeOpenApi(cwd, document);
    return [document.output];
  }
  return (await isOpenApiStale(cwd, document)) ? [document.output] : [];
}

/** Generates or compares the contract of one source-backed binding. */
export async function prepareBinding(options: {
  readonly cwd: string;
  readonly name: string;
  readonly source: { readonly kind: string };
  readonly openapi?: string;
  readonly registry: AdapterRegistry;
  readonly signal: AbortSignal;
  readonly write: boolean;
}): Promise<readonly string[]> {
  const { cwd, name, source, openapi, registry, signal, write } = options;
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name)) throw new Error(`Invalid binding name: ${name}`);
  const directory = write
    ? await ownedDirectory(await ownedDirectory(cwd, '.luqu'), name)
    : resolve(cwd, '.luqu', name);
  const adapter = getAdapter(registry, source.kind);
  if (isPlanAdapter(adapter)) {
    if (openapi !== undefined) throw new Error('OpenAPI output requires an HTTP source');
    const plan = await adapter.plan(source, { cwd, signal, name });
    return prepareArtifacts(plan, directory, `.luqu/${name}/`, write);
  }
  let contract: PortableHttpContract;
  try {
    contract = await prepareService({ cwd, signal }, directory, name, { source, registry, write });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`Cannot generate ${name}: ${message}`, { cause });
  }
  const content = await generateServiceContract(name, contract);
  const file = resolve(directory, 'contract.ts');
  const document = openapi === undefined ? undefined : openApiDocument(openapi, name, contract);
  const files = await prepareOpenApi(cwd, document, write);
  if (write) {
    await writeChanged(file, content);
    return [`.luqu/${name}/contract.ts`, ...files];
  }
  return (await readOwned(file)) !== content ? [`.luqu/${name}/contract.ts`, ...files] : files;
}
