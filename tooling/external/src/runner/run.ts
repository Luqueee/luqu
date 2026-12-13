import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { cases, parseCase } from './case';
import { artifact, createContainer, docker, execute, executeRetrying, retry } from './docker';
import type { ExternalCase } from './case';
import { dirty, revision, stage } from './stage';
import { stageGo, testGrpcHealth } from './go';
import { bindings, withoutContract } from './generation';

const root = resolve(import.meta.dirname, '../../../..');
const git = [
  'git',
  '-c',
  'protocol.allow=never',
  '-c',
  'protocol.https.allow=always',
  '-c',
  'http.followRedirects=false',
  '-c',
  'core.hooksPath=/dev/null',
];

// The registry and the remote repository are reached over the network, which fails now and then.
const install = ['bun', 'install', '--frozen-lockfile', '--ignore-scripts'];
const fetchArgs = (commit: string) => [...git, 'fetch', '--depth=1', 'origin', commit];

// A busy Docker daemon can take longer than a few seconds to remove a finished container.
function removeContainer(container: string): boolean {
  try {
    retry(3, () => docker(['rm', '-f', container], 60_000));
    return true;
  } catch {
    return false;
  }
}

function cleanup(container: string, temporary: string): boolean {
  const success = !container || removeContainer(container);
  if (temporary) rmSync(temporary, { recursive: true, force: true });
  return success;
}

interface Context {
  container: string;
  id: string;
  resultDirectory: string;
  result: Record<string, unknown>;
  phase: (name: string) => void;
  save: () => void;
}

function prepareSource(context: Context, spec: ExternalCase): void {
  const { container, phase, result } = context;
  phase('dependencies');
  executeRetrying(container, '/work', install, 300_000);
  phase('clone');
  execute(container, '/work/case', [...git, 'init', '--template=/dev/null', 'repo']);
  execute(container, '/work/case/repo', [...git, 'remote', 'add', 'origin', spec.repository]);
  executeRetrying(container, '/work/case/repo', fetchArgs(spec.commit), 300_000);
  execute(container, '/work/case/repo', [...git, 'checkout', '--detach', 'FETCH_HEAD']);
  const resolved = execute(container, '/work/case/repo', [...git, 'rev-parse', 'HEAD']).trim();
  if (resolved !== spec.commit) throw new Error('Fetched commit mismatch');
  result.resolvedCommit = resolved;
  if (spec.toolchain === 'go1.26.0') {
    phase('go-dependencies');
    const module = join('/work/case/repo', spec.goModule ?? '.');
    execute(container, module, [...git, 'ls-files', '--error-unmatch', '--', 'go.mod', 'go.sum']);
    execute(
      container,
      module,
      [
        'env',
        'GOPROXY=https://proxy.golang.org',
        'GONOPROXY=none',
        'GONOSUMDB=none',
        'go',
        'mod',
        'download',
      ],
      300_000,
    );
    execute(container, module, [...git, 'diff', '--exit-code', '--', 'go.mod', 'go.sum']);
  }
  phase('isolation');
  docker(['network', 'disconnect', 'bridge', container]);
  if (spec.toolchain === 'go1.26.0' && context.id !== 'externalGrpcHealth') {
    phase('go-helper');
    execute(
      container,
      '/work/analyzer',
      ['go', 'build', '-o', '/work/bin/tinfra-go-discovery', './cmd/tinfra-go-discovery'],
      300_000,
    );
  }
}

function generate(context: Context): void {
  const { container, result, phase } = context;
  phase('generate');
  const start = performance.now();
  try {
    execute(container, '/work/case', ['sh', '-c', withoutContract], 300_000);
  } finally {
    result.generationDurationMs = performance.now() - start;
  }
}

function testCase(context: Context, spec: ExternalCase): void {
  const { container, id, resultDirectory, result, phase, save } = context;
  generate(context);
  phase('artifacts');
  const hashes: Record<string, string> = {};
  for (const file of ['contract.ts']) {
    const data = artifact(container, bindings[id] ?? id, file);
    writeFileSync(join(resultDirectory, file), data);
    hashes[file] = createHash('sha256').update(data).digest('hex');
    result.artifacts = hashes;
    save();
  }
  phase('typecheck');
  execute(
    container,
    '/work/case',
    ['bun', '/work/node_modules/typescript/bin/tsc', '--project', 'tsconfig.json'],
    120_000,
  );
  if (spec.mode === 'e2e') {
    if (spec.toolchain === 'go1.26.0') {
      phase('go-service-build');
      execute(
        container,
        join('/work/case/repo', spec.goModule ?? '.'),
        [
          'go',
          'build',
          '-mod=readonly',
          '-o',
          '/work/bin/external-service',
          spec.goPackage ? `./${spec.goPackage}` : '.',
        ],
        300_000,
      );
    }
    phase('test');
    execute(
      container,
      '/work/case',
      [
        'bun',
        '/work/packages/cli/dist/commands/bin.js',
        'test',
        `${id.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}.test.ts`,
      ],
      300_000,
    );
  }
}

function createReport(id: string) {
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

function prepareStage(directory: string, temporary: string, spec: ExternalCase): void {
  const destination = join(temporary, 'stage');
  stage(root, destination, directory);
  if (spec.toolchain === 'go1.26.0') {
    stageGo(root, destination);
    mkdirSync(join(destination, 'bin'), { recursive: true });
  }
}

export function run(id: string): void {
  const selected = cases[id];
  if (!Object.hasOwn(cases, id) || !selected) throw new Error('Unknown external case');
  const directory = join(root, selected);
  const { resultDirectory, result, save, phase } = createReport(id);
  let container = '';
  let temporary = '';
  let failure: unknown;
  save();
  try {
    const spec = parseCase(JSON.parse(readFileSync(join(directory, 'case.json'), 'utf8')));
    result.repository = spec.repository;
    result.commit = spec.commit;
    phase('staging');
    temporary = mkdtempSync(join(tmpdir(), 'tinfra-external-'));
    prepareStage(directory, temporary, spec);
    phase('container');
    container = createContainer(temporary);
    docker(['cp', '-a', `${temporary}/stage`, `${container}:/work`]);
    docker(['cp', join(temporary, 'bun'), `${container}:/usr/local/bin/bun`]);
    docker(['start', container]);
    const context = { container, id, resultDirectory, result, phase, save };
    prepareSource(context, spec);
    if (id === 'externalGrpcHealth') testGrpcHealth(container, phase, () => generate(context));
    else testCase(context, spec);
    result.status = 'passed';
    phase('complete');
  } catch (error) {
    failure = error;
    result.error =
      error instanceof Error && error.message.startsWith('Docker command failed')
        ? error.message
        : 'Case or execution failed';
  } finally {
    if (!cleanup(container, temporary)) {
      result.status = 'failed';
      result.phase = 'cleanup';
      result.error = 'Container cleanup failed';
      failure ??= new Error('Container cleanup failed');
    }
    save();
  }
  if (failure)
    throw new Error(`External case failed in ${String(result.phase)}; result: ${resultDirectory}`, {
      cause: failure,
    });
  console.log(`External case passed; result: ${resultDirectory}`);
}
