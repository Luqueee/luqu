import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('Invalid bundle metadata');
  return Object.fromEntries(Object.entries(value));
}

function packageDirectory(input: string): string {
  let dir = dirname(input);
  while (dir !== dirname(dir)) {
    const manifest = join(dir, 'package.json');
    if (existsSync(manifest)) {
      const info = object(JSON.parse(readFileSync(manifest, 'utf8')));
      if (typeof info.name === 'string' && typeof info.version === 'string') return dir;
    }
    dir = dirname(dir);
  }
  throw new Error(`Missing bundled dependency manifest: ${input}`);
}

function copyLicenses(root: string, metafile: string, packagePath: string): void {
  const meta = object(JSON.parse(readFileSync(metafile, 'utf8')));
  const packages = new Set<string>();
  for (const input of Object.keys(object(meta.inputs))) {
    if (!input.includes('node_modules/')) continue;
    packages.add(packageDirectory(resolve(root, input)));
  }
  for (const dir of packages) {
    const info = object(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')));
    if (typeof info.name !== 'string' || typeof info.version !== 'string')
      throw new Error(`Invalid bundled dependency manifest: ${dir}`);
    const licenses = readdirSync(dir).filter((name) =>
      /^(license|notice|copying)(\.|$)/i.test(name),
    );
    if (!licenses.length) throw new Error(`Missing bundled dependency license: ${info.name}`);
    const dest = resolve(
      root,
      packagePath,
      'dist/licenses',
      `${encodeURIComponent(info.name)}@${info.version}`,
    );
    mkdirSync(dest, { recursive: true });
    for (const name of licenses) copyFileSync(join(dir, name), join(dest, name));
  }
}

export function finishClientsBundle(
  root: string,
  output: readonly string[],
  metafile: string,
  packagePath: string,
): void {
  const grpc = realpathSync(resolve(root, packagePath, 'node_modules/@grpc/grpc-js'));
  const credentials = readFileSync(join(grpc, 'build/src/channel-credentials.js'), 'utf8');
  if (!credentials.includes('net_1.isIP)(remoteHost)'))
    throw new Error('The required grpc-js IP SNI patch is not installed');
  const original = JSON.stringify(join(grpc, 'build/src'));
  const assets = resolve(root, packagePath, 'dist/grpc/build/src');
  let replaced = 0;
  for (const file of output) {
    const path = resolve(root, file);
    const bundle = readFileSync(path, 'utf8');
    const parts = bundle.split(original);
    if (parts.length === 1) continue;
    replaced += parts.length - 1;
    const assetPath = JSON.stringify(relative(dirname(path), assets).replaceAll('\\', '/'));
    writeFileSync(
      path,
      `import { fileURLToPath as __tinfraFileURLToPath } from 'node:url';\n` +
        parts.join(`__tinfraFileURLToPath(new URL(${assetPath}, import.meta.url))`),
    );
  }
  if (replaced !== 2) throw new Error('Unexpected grpc-js bundled asset paths');
  cpSync(join(grpc, 'proto'), resolve(root, packagePath, 'dist/grpc/proto'), {
    recursive: true,
  });
  copyLicenses(root, metafile, packagePath);
  rmSync(metafile);
}
