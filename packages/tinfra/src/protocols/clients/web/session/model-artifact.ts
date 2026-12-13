import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { Schema } from 'effect';

const locator = Schema.Union([
  Schema.Struct({
    by: Schema.Literal('role'),
    role: Schema.String,
    name: Schema.optionalKey(Schema.String),
    exact: Schema.optionalKey(Schema.Boolean),
  }),
  Schema.Struct({ by: Schema.Literal('label'), label: Schema.String }),
  Schema.Struct({ by: Schema.Literal('testId'), id: Schema.String }),
  Schema.Struct({ by: Schema.Literal('text'), text: Schema.String }),
]);
const modelSchema = Schema.Record(
  Schema.String,
  Schema.Struct({
    path: Schema.String,
    route: Schema.optionalKey(
      Schema.Struct({ pattern: Schema.String, parameters: Schema.Array(Schema.String) }),
    ),
    elements: Schema.Record(Schema.String, locator),
  }),
);
const manifestSchema = Schema.Struct({
  version: Schema.Literal(1),
  generator: Schema.Literal('tinfra-web-model-2'),
  sources: Schema.Array(Schema.Struct({ id: Schema.String, sha256: Schema.String })),
  files: Schema.Record(Schema.String, Schema.String),
});
const decodeModel = Schema.decodeUnknownSync(modelSchema);
const decodeManifest = Schema.decodeUnknownSync(manifestSchema);
const hash = (content: Uint8Array) => createHash('sha256').update(content).digest('hex');

function within(root: string, name: string): string {
  const path = resolve(root, name);
  const part = relative(root, path);
  if (!part || isAbsolute(part) || part === '..' || part.startsWith(`..${sep}`))
    throw new Error('Invalid web model artifact path');
  return path;
}

async function readModelFile(directory: string, files: Readonly<Record<string, string>>) {
  let model: Uint8Array | undefined;
  let discovery: Uint8Array | undefined;
  for (const [file, expected] of Object.entries(files)) {
    const content = await readFile(within(directory, file));
    if (hash(content) !== expected) throw new Error(`Modified artifact: ${file}`);
    if (file === 'web.json') model = content;
    if (file === 'discovery.json') discovery = content;
  }
  if (!model || !files['web.ts'] || !files['registry.d.ts'])
    throw new Error('Incomplete web model manifest');
  return { model, discovery };
}
function checkAutomaticInput(discovery: Uint8Array | undefined, expected: string) {
  if (!discovery) throw new Error('Incomplete automatic web model manifest');
  const evidence: unknown = JSON.parse(new TextDecoder().decode(discovery));
  if (
    typeof evidence !== 'object' ||
    evidence === null ||
    !('contract' in evidence) ||
    hash(new TextEncoder().encode(JSON.stringify(evidence.contract))) !== expected
  )
    throw new Error('Changed automatic web model input');
}

async function checkSources(
  project: string,
  sources: readonly { readonly id: string; readonly sha256: string }[],
  discovery: Uint8Array | undefined,
) {
  if (!sources.length) throw new Error('Incomplete web model manifest');
  for (const source of sources) {
    if (source.id === 'tinfra:automatic-web-discovery') {
      if (sources.length !== 1) throw new Error('Incomplete automatic web model manifest');
      checkAutomaticInput(discovery, source.sha256);
    } else if (hash(await readFile(within(project, source.id))) !== source.sha256) {
      throw new Error(`Changed source: ${source.id}`);
    }
  }
}

function outputDirectory(project: string, outputRoot: string) {
  if (!outputRoot || outputRoot.split(/[\\/]/).includes('..'))
    throw new Error('Invalid web model output root');
  const output = resolve(project, outputRoot);
  const part = relative(project, output);
  if (isAbsolute(part) || part === '..' || part.startsWith(`..${sep}`))
    throw new Error('Invalid web model output root');
  return output;
}

async function modelDirectory(project: string, name: string, outputRoot: string) {
  const output = outputDirectory(project, outputRoot);
  const part = relative(project, output);
  let current = project;
  for (const component of part.split(sep).filter(Boolean)) {
    current = resolve(current, component);
    const info = await lstat(current);
    if (info.isSymbolicLink() || !info.isDirectory())
      throw new Error('Invalid web model output root');
  }
  const directory = within(output, name);
  const info = await lstat(directory);
  if (info.isSymbolicLink() || !info.isDirectory())
    throw new Error('Invalid web model artifact path');
  return directory;
}

export async function loadModel(
  root: URL,
  name: string,
  outputRoot = '.tinfra',
  outputProject?: string,
) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name)) throw new Error('Invalid web model key');
  try {
    const project = await realpath(fileURLToPath(root));
    if (outputProject !== undefined && (await realpath(outputProject)) !== project)
      throw new Error('Web model project does not match the test output project');
    const directory = await modelDirectory(project, name, outputRoot);

    const manifest = decodeManifest(
      JSON.parse(await readFile(within(directory, 'tinfra-manifest.json'), 'utf8')) as unknown,
    );
    const { model, discovery } = await readModelFile(directory, manifest.files);
    await checkSources(project, manifest.sources, discovery);
    return decodeModel(JSON.parse(new TextDecoder().decode(model)) as unknown);
  } catch (cause) {
    throw new Error(`Web model ${name} is missing, invalid or stale; run tinfra generate ${name}`, {
      cause,
    });
  }
}
