import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const packages = ['tinfra', 'cli', 'kit', 'workspaces'];

export function copyCaseFiles(casePath: string, target: string): void {
  const destinations = new Set<string>();
  for (const entry of readdirSync(casePath, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const name = entry.name.endsWith('.ts.txt') ? entry.name.slice(0, -4) : entry.name;
    if (name !== 'case.json' && !name.endsWith('.ts') && !name.endsWith('.go')) continue;
    if (destinations.has(name)) throw new Error('Duplicate staged case file');
    destinations.add(name);
    cpSync(join(casePath, entry.name), join(target, name));
  }
}

export function stage(root: string, destination: string, casePath: string): void {
  mkdirSync(destination, { recursive: true });
  for (const file of ['package.json', 'bun.lock', 'bunfig.toml'])
    cpSync(join(root, file), join(destination, file));
  cpSync(join(root, 'patches'), join(destination, 'patches'), { recursive: true });
  for (const name of packages) {
    const source = join(root, 'packages', name);
    const target = join(destination, 'packages', name);
    mkdirSync(target, { recursive: true });
    cpSync(join(source, 'package.json'), join(target, 'package.json'));
    cpSync(join(source, 'dist'), join(target, 'dist'), { recursive: true, dereference: false });
  }
  const target = join(destination, 'case');
  mkdirSync(target, { recursive: true });
  copyCaseFiles(casePath, target);
  const config = {
    compilerOptions: {
      strict: true,
      noEmit: true,
      skipLibCheck: false,
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      types: ['node'],
    },
    include: ['./*.ts', './.tinfra/**/*.ts'],
    exclude: ['./repo'],
  };
  writeFileSync(join(target, 'tsconfig.json'), JSON.stringify(config));
}

export function dirty(root: string): boolean | null {
  const result = spawnSync(
    'git',
    ['-C', root, 'status', '--porcelain', '--untracked-files=normal'],
    {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH ?? '/usr/bin:/bin',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
        HOME: '/tmp',
      },
    },
  );
  return result.status === 0 ? result.stdout.length > 0 : null;
}

export function revision(root: string): string {
  const result = spawnSync('git', ['-C', root, 'rev-parse', '--verify', 'HEAD'], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      HOME: '/tmp',
    },
  });
  const value = result.stdout?.trim();
  return result.status === 0 && value && /^[a-f0-9]{40}$/.test(value) ? value : 'unavailable';
}

export function createReport(root: string, id: string) {
  const resultDirectory = join(
    root,
    'build',
    'external-results',
    id,
    `${Date.now()}-${randomUUID()}`,
  );
  mkdirSync(resultDirectory, { recursive: true });
  const toolchain = {
    bun: '1.4.2',
    bunImage: 'oven/bun:1.4.2',
    node: '24.21.0',
    image: 'node:24.21.0-bookworm',
    docker: 'unix socket',
    ...(id === 'externalFiber' || id === 'externalGin' || id === 'externalGrpcHealth'
      ? { go: '1.26.0', goImage: 'golang:1.26.0-bookworm' }
      : {}),
  };
  const result: Record<string, unknown> = {
    case: id,
    status: 'failed',
    phase: 'case',
    tinfraRevision: revision(root),
    tinfraDirty: dirty(root),
    toolchain,
    artifacts: {},
  };
  const save = (): void =>
    writeFileSync(join(resultDirectory, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
  const phase = (name: string): void => {
    result.phase = name;
    save();
  };
  return { resultDirectory, result, save, phase };
}
