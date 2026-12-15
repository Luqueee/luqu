import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Pins the generated Go analyzer packages to the version of the library, so the manifests and
 * the release agree: `optionalDependencies` of the CLI and `peerDependencies` of the library.
 * Run by `changeset version` through `bun run version-packages` and by the release workflow.
 */
const root = resolve(import.meta.dirname, '../../../..');
const names = ['@tinfra/discovery-go-linux-x64', '@tinfra/discovery-go-darwin-arm64'];

function update(path: string, field: 'optionalDependencies' | 'peerDependencies', version: string) {
  const file = resolve(root, path);
  const manifest = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, string>>;
  const section = manifest[field];
  if (!section) throw new Error(`${path} has no ${field}`);
  for (const name of names) section[name] = version;
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
}

const library = JSON.parse(readFileSync(resolve(root, 'packages/tinfra/package.json'), 'utf8')) as {
  version: string;
};
update('packages/cli/package.json', 'optionalDependencies', library.version);
update('packages/tinfra/package.json', 'peerDependencies', library.version);
