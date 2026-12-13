import type { PortableHttpContract } from '../../../protocols/contracts/http';
import { validateSelections } from '../../core';
import type { ContractImporter, ImportResult } from '../../core';
import { Effect } from 'effect';
import { loadProject } from '../../ts/project';
import { FastifySourceError } from './model';
import type { FastifySourceOptions } from './model';
import { portable } from './portable';
import { selectRoute } from './routes';

function importSource(input: FastifySourceOptions): PortableHttpContract {
  const problem = validateSelections(input.operations);
  if (problem) throw new FastifySourceError('INVALID_OPERATION', problem);
  const project = loadProject(input, (code, message) => new FastifySourceError(code, message));
  return portable(
    project,
    input.operations.map((selection) => ({ selection, route: selectRoute(project, selection) })),
  );
}

export const fastifySourceImporter = {
  id: 'tinfra.fastify-source',
  version: '1',
  sourceFormat: 'fastify-source',
  requiredCapabilities: ['filesystem.read'],
  load: (options) =>
    Effect.runPromise(
      Effect.try({
        try: () => ({ contract: importSource(options), diagnostics: [] }),
        catch: (cause) =>
          cause instanceof FastifySourceError
            ? cause
            : new FastifySourceError('FASTIFY_IMPORT_FAILED', 'Could not load Fastify source', {
                cause,
              }),
      }),
    ),
} satisfies ContractImporter<FastifySourceOptions, Promise<ImportResult<PortableHttpContract>>>;
