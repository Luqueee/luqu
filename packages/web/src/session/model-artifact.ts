import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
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
  generator: Schema.Literal('luqu-web-model-2'),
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
  for (const [file, expected] of Object.entries(files)) {
    const content = await readFile(within(directory, file));
    if (hash(content) !== expected) throw new Error(`Modified artifact: ${file}`);
    if (file === 'web.json') model = content;
  }
  if (!model || !files['web.ts'] || !files['registry.d.ts'])
    throw new Error('Incomplete web model manifest');
  return model;
}

export async function loadModel(root: URL, name: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name)) throw new Error('Invalid web model key');
  const project = fileURLToPath(root);
  const directory = within(project, `.luqu/${name}`);
  try {
    const manifest = decodeManifest(
      JSON.parse(await readFile(within(directory, 'luqu-manifest.json'), 'utf8')) as unknown,
    );
    const model = await readModelFile(directory, manifest.files);
    if (!manifest.sources.length) throw new Error('Incomplete web model manifest');
    for (const source of manifest.sources) {
      if (hash(await readFile(within(project, source.id))) !== source.sha256)
        throw new Error(`Changed source: ${source.id}`);
    }
    return decodeModel(JSON.parse(new TextDecoder().decode(model)) as unknown);
  } catch (cause) {
    throw new Error(`Web model ${name} is missing, invalid or stale; run luqu generate ${name}`, {
      cause,
    });
  }
}
