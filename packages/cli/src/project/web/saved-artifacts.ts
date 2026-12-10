import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { decodeWebContract } from '@luqu/contracts';
import type { WebContract } from '@luqu/contracts';
import { Schema } from 'effect';
import type { ResolvedWebModel } from './discover';

const manifestSchema = Schema.Struct({
  version: Schema.Literal(1),
  generator: Schema.Literal('luqu-web-model-2'),
  dependencies: Schema.Record(Schema.String, Schema.String),
  sources: Schema.Array(Schema.Struct({ id: Schema.String, sha256: Schema.String })),
  files: Schema.Record(Schema.String, Schema.String),
});
const decodeManifest = Schema.decodeUnknownSync(manifestSchema, { onExcessProperty: 'error' });
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const expected = ['discovery.json', 'registry.d.ts', 'web.json', 'web.ts'];

function localEvidenceMatches(
  previous: { readonly candidates: unknown },
  contract: WebContract,
  model: ResolvedWebModel,
) {
  return (
    JSON.stringify(previous.candidates) === JSON.stringify(model.candidates) &&
    JSON.stringify(contract.routeEvidence ?? []) ===
      JSON.stringify(model.contract.routeEvidence ?? [])
  );
}

function parseEvidence(recorded: string): unknown {
  try {
    return JSON.parse(recorded);
  } catch {
    return undefined;
  }
}

async function checkSavedFiles(
  cwd: string,
  directory: string,
  files: Readonly<Record<string, string>>,
  readOwned: (path: string) => Promise<string | undefined>,
) {
  const missing: string[] = [];
  const stale: string[] = [];
  for (const name of expected) {
    const path = `${directory}${name}`;
    const content = await readOwned(resolve(cwd, path));
    if (content === undefined) missing.push(path);
    else if (digest(content) !== files[name]) stale.push(path);
  }
  return { missing, stale: [...missing, ...stale] };
}

function savedManifest(previous: object, text: string, model: ResolvedWebModel) {
  try {
    if (!('contract' in previous) || !('candidates' in previous)) return undefined;
    const contract = decodeWebContract(previous.contract);
    const manifest = decodeManifest(JSON.parse(text));
    if (
      text !== `${JSON.stringify(manifest, null, 2)}\n` ||
      JSON.stringify(Object.keys(manifest.files).toSorted()) !== JSON.stringify(expected) ||
      Object.keys(manifest.dependencies).length !== 0 ||
      JSON.stringify(manifest.sources) !==
        JSON.stringify([
          { id: 'luqu:automatic-web-discovery', sha256: digest(JSON.stringify(contract)) },
        ]) ||
      !localEvidenceMatches(previous, contract, model)
    )
      return undefined;
    return manifest;
  } catch {
    return undefined;
  }
}

/** Validate saved evidence, not the current state of the running application. */
export async function checkObservedArtifacts(
  cwd: string,
  paths: readonly string[],
  model: ResolvedWebModel,
  readOwned: (path: string) => Promise<string | undefined>,
) {
  const discoveryPath = paths.find((path) => path.endsWith('/discovery.json'));
  if (!discoveryPath) return { unknown: true, missing: paths, stale: paths };
  const recorded = await readOwned(resolve(cwd, discoveryPath));
  if (!recorded) return { unknown: true, missing: paths, stale: paths };
  const previous = parseEvidence(recorded);
  if (typeof previous !== 'object' || previous === null || !('observed' in previous))
    return { unknown: true, missing: [], stale: paths };
  if (previous.observed === false) return { unknown: false, missing: [], stale: [] };
  if (previous.observed !== true) return { unknown: true, missing: [], stale: paths };
  const directory = discoveryPath.slice(0, -'discovery.json'.length);
  const text = await readOwned(resolve(cwd, directory, 'luqu-manifest.json'));
  const manifest = text && savedManifest(previous, text, model);
  if (!manifest) return { unknown: true, missing: [], stale: paths };
  return { unknown: true, ...(await checkSavedFiles(cwd, directory, manifest.files, readOwned)) };
}
