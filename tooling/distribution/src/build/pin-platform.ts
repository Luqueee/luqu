import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Pins the generated Go analyzer packages to the version of the library, so the manifests and
 * the release agree: `optionalDependencies` of the CLI and `peerDependencies` of the library.
 * Run by `changeset version` through `bun run version-packages` and by the release workflow.
 */
const root = resolve(import.meta.dirname, '../../../..');
const names = ['@tinfra/discovery-go-linux-x64', '@tinfra/discovery-go-darwin-arm64'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readManifest(path: string): Record<string, unknown> {
  const value: unknown = JSON.parse(readFileSync(resolve(root, path), 'utf8'));
  if (!isRecord(value)) throw new Error(`${path} is not a manifest`);
  return value;
}

function pin(path: string, field: 'optionalDependencies' | 'peerDependencies', version: string) {
  const manifest = readManifest(path);
  const section = manifest[field];
  if (!isRecord(section)) throw new Error(`${path} has no ${field}`);
  for (const name of names) section[name] = version;
  writeFileSync(resolve(root, path), `${JSON.stringify(manifest, null, 2)}\n`);
}

const { version } = readManifest('packages/tinfra/package.json');
if (typeof version !== 'string') throw new Error('packages/tinfra/package.json has no version');
pin('packages/cli/package.json', 'optionalDependencies', version);
pin('packages/tinfra/package.json', 'peerDependencies', version);
