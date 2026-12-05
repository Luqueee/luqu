import type {
  checkGenerated,
  generateClient,
  importOpenApi,
  writeGenerated,
  GeneratedArtifacts,
  OpenApiImportOptions,
} from '@luqu/compiler';
import type {
  checkGenerated as codegenCheck,
  generateClient as codegenGenerate,
  writeGenerated as codegenWrite,
  GeneratedArtifacts as CodegenArtifacts,
  bundleSchemas,
  listKeys,
  mapKeys,
  scalarKeys,
  schemaKeys,
  generateOpenApi,
  generateServiceContract,
} from '@luqu/codegen';
import type {
  ContractImporter,
  ImportDiagnostic,
  ImportResult,
  SourceAdapter,
  SourceAdapterDefinition,
  SourceContext,
  defineSourceAdapter,
} from '@luqu/discovery';
import type {
  parseRoutePattern,
  RoutePattern,
  httpMethods,
  DiscoveryMethod,
} from '@luqu/discovery';
import type { OperationSelection, validateSelections, sha256, treeDigest } from '@luqu/discovery';
import type {
  ExpressSourceConfig as CoreExpressConfig,
  ExpressSourceOptions as CoreExpressOptions,
  FastifySourceConfig as CoreFastifyConfig,
  FastifySourceOptions as CoreFastifyOptions,
  FiberSourceConfig as CoreFiberConfig,
  FiberSourceOptions as CoreFiberOptions,
  GinSourceConfig as CoreGinConfig,
  GinSourceOptions as CoreGinOptions,
} from '@luqu/discovery';
import type { assembleHttpContract, ContractAssemblyError } from '@luqu/contracts';
import type { DiscoveredSchema, DiscoveredParameter, DiscoveredOperation } from '@luqu/contracts';
import type { validateHttpOperations, HttpOperationRules } from '@luqu/contracts';
import type {
  fiberSourceImporter,
  fiberSourceAdapter,
  FiberSourceConfig,
  resolveGoAnalyzer,
  FiberSourceOptions,
  FiberSourceError,
} from '@luqu/discovery-go';
import type {
  expressSourceImporter,
  expressSourceAdapter,
  ExpressSourceConfig,
  ExpressSourceOptions,
  ExpressSourceError,
  fastifySourceImporter,
  fastifySourceAdapter,
  FastifySourceConfig,
  FastifySourceOptions,
  FastifySourceError,
} from '@luqu/discovery-ts';
import type { LuquSources } from 'luqu';
import { createHttpClient, http } from '@luqu/http';
import type {
  HttpClient,
  HttpClientOptions,
  HttpOperationResult,
  HttpRawResult,
  HttpRequestOptions,
} from '@luqu/http';
import { defineHttpContract as contractDefinition } from '@luqu/contracts';
import type {
  GetOperation as ContractGetOperation,
  HttpContract as ContractHttpContract,
  HttpInput,
  HttpMethod,
  HttpOperation,
  JsonValue,
  PortableContract,
  PortableHttpContract,
  PortableHttpOperation,
  PortableHttpParameter,
  PortableHttpResponse,
  PortableSchema,
  PortableSource,
} from '@luqu/contracts';
import { defineHttpContract } from 'luqu';
import type { GetOperation, HttpContract } from 'luqu';
import type { HttpResponseParseError, HttpStatusError, HttpValidationError } from '@luqu/http';
import type { StandardSchemaV1 } from '@standard-schema/spec';

type Equal<TActual, TExpected> = 0 extends 1 & TActual
  ? false
  : [TActual] extends [TExpected]
    ? [TExpected] extends [TActual]
      ? true
      : false
    : false;
type Assert<TValue extends true> = TValue;

declare module 'luqu' {
  interface LuquSources {
    readonly custom: { readonly endpoint: string };
  }
}

export type CustomSource = Assert<Equal<LuquSources['custom'], { readonly endpoint: string }>>;

export type DiscoveryHelpers = [
  [typeof parseRoutePattern, RoutePattern, typeof httpMethods, DiscoveryMethod],
  [OperationSelection, typeof validateSelections, typeof sha256, typeof treeDigest],
  [typeof assembleHttpContract, ContractAssemblyError, DiscoveredSchema],
  [DiscoveredParameter, DiscoveredOperation, typeof validateHttpOperations, HttpOperationRules],
];
export type SourceAdapterExports = [
  LuquSources,
  SourceAdapter<PortableHttpContract>,
  SourceAdapterDefinition<unknown, PortableHttpContract>,
  SourceContext,
  typeof defineSourceAdapter,
  typeof fiberSourceAdapter,
  typeof expressSourceAdapter,
  typeof fastifySourceAdapter,
  FiberSourceConfig,
  ExpressSourceConfig,
  FastifySourceConfig,
];
export type ServiceContract = Assert<
  Equal<ReturnType<typeof generateServiceContract>, Promise<string>>
>;
export type OpenApiEmitter = Assert<
  Equal<ReturnType<typeof generateOpenApi>, { readonly files: Readonly<Record<string, string>> }>
>;
export type GoResolver = typeof resolveGoAnalyzer;
export type FiberOptions = Assert<
  Equal<Parameters<typeof fiberSourceImporter.load>[0], FiberSourceOptions>
>;
export type ExpressOptions = Assert<
  Equal<Parameters<typeof expressSourceImporter.load>[0], ExpressSourceOptions>
>;
export type FastifyOptions = Assert<
  Equal<Parameters<typeof fastifySourceImporter.load>[0], FastifySourceOptions>
>;
/** The parser packages re-export the shapes that live in `@luqu/discovery`. */
export type SourceShapes = [
  Assert<Equal<CoreExpressConfig, ExpressSourceConfig>>,
  Assert<Equal<CoreExpressOptions, ExpressSourceOptions>>,
  Assert<Equal<CoreFastifyConfig, FastifySourceConfig>>,
  Assert<Equal<CoreFastifyOptions, FastifySourceOptions>>,
  Assert<Equal<CoreFiberConfig, FiberSourceConfig>>,
  Assert<Equal<CoreFiberOptions, FiberSourceOptions>>,
  Assert<Equal<CoreGinConfig, LuquSources['gin']>>,
  CoreGinOptions,
];
export type DiscoveryErrors = FiberSourceError | ExpressSourceError | FastifySourceError;

export type CodegenPublicFunctions = [
  Assert<Equal<typeof codegenGenerate, typeof generateClient>>,
  Assert<Equal<typeof codegenCheck, typeof checkGenerated>>,
  Assert<Equal<typeof codegenWrite, typeof writeGenerated>>,
  Assert<Equal<CodegenArtifacts, GeneratedArtifacts>>,
];
export type DiscoveryResult = Assert<
  Equal<ImportResult<PortableHttpContract>['diagnostics'], readonly ImportDiagnostic[]>
>;
export type DiscoveryOptions = Assert<
  Equal<
    Parameters<ContractImporter<string, Promise<ImportResult<PortableHttpContract>>>['load']>[0],
    string
  >
>;
export type SchemaEntrypoint = [
  Parameters<typeof bundleSchemas>[0],
  typeof listKeys,
  typeof mapKeys,
  typeof scalarKeys,
  typeof schemaKeys,
];

const params: StandardSchemaV1<{ id: string }> = {
  '~standard': { version: 1, vendor: 'consumer', validate: () => ({ value: { id: '1' } }) },
};
const response: StandardSchemaV1<unknown, { name: string }> = {
  '~standard': { version: 1, vendor: 'consumer', validate: () => ({ value: { name: 'Ada' } }) },
};
const client = http.client({
  baseUrl: 'http://example.test/',
  contract: http.define({ user: { method: 'GET', path: '/:id', params, response } }),
});
const result = client.call('user', { id: '1' });
export type ResultIsExact = Assert<Equal<typeof result, Promise<{ name: string }>>>;
// @ts-expect-error input must match the declared schema
void client.call('user', { id: 1 });
// @ts-expect-error unknown operations are not callable
void client.call('missing', { id: '1' });
// @ts-expect-error required parameters cannot be omitted
void client.call('user');
export type FacadeContractMatchesOwner = Assert<Equal<HttpContract, ContractHttpContract>>;
export type FacadeOperationMatchesOwner = Assert<Equal<GetOperation, ContractGetOperation>>;
export type ClientMatchesFactory = Assert<Equal<typeof client, HttpClient<typeof clientContract>>>;
const clientContract = contractDefinition({
  user: { method: 'GET', path: '/:id', params, response },
});
const options: HttpClientOptions<typeof clientContract> = {
  baseUrl: 'http://example.test/',
  contract: clientContract,
};
const request: HttpRequestOptions = { signal: new AbortController().signal };
const directClient = createHttpClient(options);
void directClient.call('user', { id: '1' }, request);
void defineHttpContract(clientContract);
export type StatusResponse = Assert<Equal<HttpStatusError['response'], Response>>;
export type ParseResponse = Assert<Equal<HttpResponseParseError['response'], Response>>;
export type ValidationPhase = Assert<Equal<HttpValidationError['phase'], 'request' | 'response'>>;
export type SupportedHttpMethod = HttpMethod;
export type PortableExports =
  | HttpInput
  | HttpOperation
  | JsonValue
  | PortableContract
  | PortableHttpContract
  | PortableHttpOperation
  | PortableHttpParameter
  | PortableHttpResponse
  | PortableSchema
  | PortableSource
  | HttpOperationResult<typeof clientContract.user>
  | HttpRawResult;
export type CompilerFunctions =
  | typeof checkGenerated
  | typeof generateClient
  | typeof importOpenApi
  | typeof writeGenerated;
export type CompilerTypes = GeneratedArtifacts | OpenApiImportOptions;
