import {
  decodeReport,
  goFingerprint,
  portableContract,
  resolveGoAnalyzer,
  runAnalyzer,
  validateOptions,
  validateReport,
} from '../helper';
import { resolve } from 'node:path';
import type { PortableHttpContract } from '../../../protocols/contracts/http';
import { Effect, Schema } from 'effect';
import { defineSourceAdapter, httpMethods } from '../../core';
import type { ContractImporter, ImportResult } from '../../core';
import { GinSourceError } from './errors';
import type { GinSourceOptions } from './model';

async function importGinSource(
  input: GinSourceOptions,
  signal: AbortSignal,
): Promise<PortableHttpContract> {
  validateOptions(input);
  const output = await runAnalyzer(
    'gin',
    input,
    signal,
    (message, cause) => new GinSourceError('GIN_ANALYZER_FAILED', message, { cause }),
  );
  const report = decodeReport(JSON.parse(output));
  validateReport(report, input);
  return portableContract(
    report,
    'gin',
    (error) => new GinSourceError('GIN_IMPORT_FAILED', error.message, { cause: error }),
  );
}

export const ginSourceImporter = {
  id: 'tinfra.gin-source',
  version: '1',
  sourceFormat: 'gin-source',
  requiredCapabilities: ['filesystem.read'],
  load: (options) =>
    Effect.runPromise(
      Effect.tryPromise({
        try: async (signal) => ({
          contract: await importGinSource(options, signal),
          diagnostics: [],
        }),
        catch: (cause) =>
          cause instanceof GinSourceError
            ? cause
            : new GinSourceError(
                'GIN_IMPORT_FAILED',
                cause instanceof Error
                  ? `Could not load Gin source: ${cause.message}`
                  : 'Could not load Gin source',
                { cause },
              ),
      }),
    ),
} satisfies ContractImporter<GinSourceOptions, Promise<ImportResult<PortableHttpContract>>>;

const ginSourceSchema = Schema.Struct({
  kind: Schema.Literal('gin'),
  root: Schema.String,
  analyzer: Schema.optionalKey(Schema.String),
  operations: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      path: Schema.String,
      method: Schema.optionalKey(Schema.Literals(httpMethods)),
    }),
  ),
});
const decodeGinSource = Schema.decodeUnknownSync(ginSourceSchema, {
  onExcessProperty: 'error',
});

export const ginSourceAdapter = defineSourceAdapter<GinSourceOptions, PortableHttpContract>({
  kind: 'gin',
  version: '1',
  decode: decodeGinSource,
  discover: (input, context) =>
    ginSourceImporter.load({
      root: resolve(context.cwd, input.root),
      analyzer: resolveGoAnalyzer(
        input.analyzer ? resolve(context.cwd, input.analyzer) : undefined,
      ),
      operations: input.operations,
    }),
  fingerprint: (input, context) => goFingerprint(input, context.cwd),
});
