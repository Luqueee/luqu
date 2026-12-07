import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { docker, execute } from './docker';

function copySources(source: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name !== 'test' && entry.name !== 'testdata')
      copySources(join(source, entry.name), join(dest, entry.name));
    else if (entry.isFile() && entry.name.endsWith('.go') && !entry.name.endsWith('_test.go'))
      copyFileSync(join(source, entry.name), join(dest, entry.name));
  }
}

function goCache(): string {
  const env = spawnSync('go', ['env', 'GOMODCACHE'], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin',
      HOME: process.env.HOME ?? '/tmp',
      GOTOOLCHAIN: 'local',
    },
  });
  if (env.status !== 0 || !env.stdout.trim()) throw new Error('Go module cache is unavailable');
  return env.stdout.trim();
}

function stageGoToolchain(destination: string): void {
  const source = docker([
    'create',
    '--network',
    'none',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '--pids-limit',
    '32',
    '--memory',
    '128m',
    'golang:1.26.0-bookworm',
  ]).trim();
  try {
    docker(['cp', `${source}:/usr/local/go`, join(destination, 'go')], 300_000);
  } finally {
    docker(['rm', '-f', source], 15_000);
  }
}

/** Prepara el compilador fijado y únicamente módulos presentes en el lock del analizador. */
export function stageGo(root: string, destination: string): void {
  const cache = goCache();
  stageGoToolchain(destination);

  const analyzer = join(root, 'packages/discovery/go/analyzer');
  const target = join(destination, 'analyzer');
  mkdirSync(target, { recursive: true });
  for (const file of ['go.mod', 'go.sum']) copyFileSync(join(analyzer, file), join(target, file));
  for (const dir of ['cmd', 'internal']) copySources(join(analyzer, dir), join(target, dir));

  stageGoProxy(cache, destination, [join(analyzer, 'go.sum')]);
}

function stageEntry(cache: string, destination: string, line: string): void {
  const match = /^(\S+) (v[^\s/]+)(\/go\.mod)? h1:[A-Za-z0-9+/=]+$/.exec(line);
  if (!match) throw new Error('Invalid Go checksum lock');
  const [, module, version, mod] = match;
  if (
    !module ||
    !version ||
    !/^[A-Za-z0-9._~+/-]+$/.test(module) ||
    module.split('/').some((part) => !part || part === '.' || part === '..')
  )
    throw new Error('Invalid Go module in checksum lock');
  const escaped = module.replace(/[A-Z]/g, (letter) => `!${letter.toLowerCase()}`);
  const prefix = join(escaped, '@v', version);
  for (const extension of mod ? ['mod'] : ['zip', 'info']) {
    const source = join(cache, 'cache/download', `${prefix}.${extension}`);
    if (!existsSync(source)) continue;
    const dest = join(destination, 'go-proxy', `${prefix}.${extension}`);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(source, dest);
  }
}

/** Copia solo entradas del proxy cubiertas por los archivos go.sum. */
export function stageGoProxy(cache: string, destination: string, sums: readonly string[]): void {
  for (const sum of sums)
    for (const line of readFileSync(sum, 'utf8').trim().split('\n'))
      stageEntry(cache, destination, line);
}
export function testGrpcHealth(
  container: string,
  phase: (name: string) => void,
  generate: () => void,
): void {
  phase('go-service-build');
  execute(
    container,
    '/work/case/repo',
    ['go', 'build', '-mod=readonly', '-o', '/work/bin/external-service', '/work/case/health.go'],
    300_000,
  );
  phase('descriptor');
  execute(container, '/work/case', ['/work/bin/external-service', 'descriptor']);
  generate();
  execute(container, '/work/case', ['mkdir', '-p', 'node_modules']);
  execute(container, '/work/case', [
    'ln',
    '-s',
    '/work/packages/clients/node_modules/@bufbuild',
    'node_modules/@bufbuild',
  ]);
  phase('typecheck');
  execute(container, '/work/case', [
    'bun',
    '/work/node_modules/typescript/bin/tsc',
    '--project',
    'tsconfig.json',
  ]);
  phase('test');
  execute(container, '/work/case', ['bun', 'external-grpc-health.test.ts'], 120_000);
}
