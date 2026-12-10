import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { distributionPackages, goAnalyzerDistribution, packageClosure } from '../workspaces';
import { checkConsumerCoverage } from './consumer-coverage';

const root = resolve(import.meta.dirname, '../../../..');
const output = process.argv[2] ? resolve(process.argv[2]) : undefined;
const packages = distributionPackages(root).filter((item) => !item.private);
const facadePackages = new Set(packageClosure(packages, 'luqu').map((item) => item.name));
checkConsumerCoverage(
  root,
  packages,
  [
    'consumer.ts',
    'web/consumer-web.ts',
    'rpc/consumer-rpc.ts',
    'consumer-gin.ts',
    'consumer-cli.ts',
    'consumer-resources.ts',
    'consumer-databases.ts',
  ]
    .map((name) => readFileSync(resolve(root, 'tests/distribution', name), 'utf8'))
    .join('\n'),
  [
    'consumer.mjs',
    'web/consumer-web.mjs',
    'rpc/consumer-rpc.mjs',
    'consumer-resources.mjs',
    'consumer-databases.mjs',
  ]
    .map((name) => readFileSync(resolve(root, 'tests/distribution', name), 'utf8'))
    .join('\n'),
);
function checkImportGraph(graph: string): void {
  const modules = new Set(readFileSync(graph, 'utf8').trim().split('\n'));
  for (const url of modules) {
    if (
      /\/node_modules\/(?:@luqu\/(?:http|compiler|codegen|discovery(?:-go|-typescript)?|web)|(?:docker|playwright|puppeteer))(?:\/|$)/.test(
        url,
      )
    ) {
      throw new Error(`Optional dependency loaded by facade: ${url}`);
    }
  }
  console.log(`Cold import graph: ${modules.size} distinct resolved modules`);
}

/** The library's declarations must not name a parser package: only `@luqu/cli` needs those. */
function checkDeclarations(isolated: string): void {
  const dist = join(isolated, 'node_modules', 'luqu', 'dist');
  const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((file) =>
    file.endsWith('.d.ts'),
  );
  for (const file of files)
    if (/@luqu\/discovery-/.test(readFileSync(join(dist, file), 'utf8')))
      throw new Error(`luqu/dist/${file} references a discovery package`);
  console.log(`Declarations: ${files.length} files free of parser packages`);
}

const { version, targets } = goAnalyzerDistribution(root);
const temp = mkdtempSync(join(tmpdir(), 'luqu-distribution-'));
try {
  const archives = packages.map((item, index) => {
    const name = output
      ? `${item.name.replace(/^@/, '').replace('/', '-')}-${version}.tgz`
      : `package-${index}.tgz`;
    const path = join(temp, name);
    execFileSync('bun', ['pm', 'pack', '--filename', path, '--ignore-scripts'], {
      cwd: resolve(root, item.path),
      stdio: 'inherit',
    });
    if (output) {
      const staging = join(temp, `stage-${index}`);
      mkdirSync(staging);
      execFileSync('tar', ['-xzf', path, '-C', staging]);
      copyFileSync(join(root, 'LICENSE'), join(staging, 'package/LICENSE'));
      execFileSync('tar', ['-czf', path, '-C', staging, 'package']);
      rmSync(staging, { recursive: true, force: true });
    }
    return { name: item.name, path };
  });
  execFileSync('bun', ['run', 'pack:go-analyzers', temp], { cwd: root, stdio: 'inherit' });
  const target = `${process.platform}-${process.arch}`;
  if (!targets.some(({ os, cpu }) => `${os}-${cpu}` === target))
    throw new Error(`No distribution smoke helper for ${target}`);
  const binaryArchive = join(temp, `discovery-go-${target}-${version}.tgz`);
  if (!existsSync(binaryArchive)) throw new Error(`No distribution smoke helper for ${target}`);
  const fakeBin = join(temp, 'fake-bin');
  mkdirSync(fakeBin);
  const goMarker = join(temp, 'go-invoked');
  writeFileSync(join(fakeBin, 'go'), `#!/bin/sh\nprintf invoked > "$LUQU_GO_MARKER"\nexit 1\n`);
  chmodSync(join(fakeBin, 'go'), 0o755);
  const isolated = mkdtempSync(join(tmpdir(), 'luqu-facade-'));
  try {
    writeFileSync(
      join(isolated, 'package.json'),
      JSON.stringify({ private: true, type: 'module' }),
    );
    execFileSync(
      'npm',
      [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        ...archives.filter((item) => facadePackages.has(item.name)).map((item) => item.path),
      ],
      { cwd: isolated, stdio: 'inherit' },
    );
    for (const name of ['cold-import', 'import-graph']) {
      execFileSync(
        'bun',
        [
          'build',
          resolve(root, 'tests/distribution', `${name}.ts`),
          '--target=node',
          '--format=esm',
          '--packages=external',
          `--outfile=${join(isolated, `${name}.mjs`)}`,
        ],
        { cwd: root, stdio: 'inherit' },
      );
    }
    execFileSync('node', ['cold-import.mjs'], { cwd: isolated, stdio: 'inherit' });
    const graph = join(isolated, 'import-graph.txt');
    execFileSync('node', ['--experimental-loader', './import-graph.mjs', 'cold-import.mjs'], {
      cwd: isolated,
      env: { ...process.env, LUQU_IMPORT_GRAPH: graph },
      stdio: 'inherit',
    });
    checkImportGraph(graph);
    checkDeclarations(isolated);
  } finally {
    rmSync(isolated, { recursive: true, force: true });
  }
  writeFileSync(join(temp, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  execFileSync(
    'npm',
    [
      'install',
      '--foreground-scripts',
      '--no-audit',
      '--no-fund',
      '--save-exact',
      'ajv@8.17.1',
      'vitest@5.1.2',
      '@types/node@26.6.11',
      ...archives.map((item) => item.path),
      binaryArchive,
    ],
    {
      cwd: temp,
      env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}`, LUQU_GO_MARKER: goMarker },
      stdio: 'inherit',
    },
  );
  if (existsSync(goMarker)) throw new Error('Installing packages unexpectedly invoked Go');
  const sample = join(temp, 'sample');
  mkdirSync(sample);
  for (const name of ['package.json', 'server.js'])
    copyFileSync(resolve(root, 'examples/kit/sample', name), join(sample, name));
  execFileSync('npm', ['exec', '--offline', '--', 'luqu', 'add', 'sample', '--yes'], {
    cwd: temp,
    stdio: 'inherit',
  });
  if (readFileSync(join(temp, '.env.example'), 'utf8').trim() !== 'GREETING=')
    throw new Error('The installed luqu command did not generate the sample environment template');
  for (const runtime of ['node', 'bun']) {
    execFileSync(
      runtime,
      [
        '--input-type=module',
        '-e',
        "import { resolveGoAnalyzer } from '@luqu/discovery-go'; import { accessSync, constants } from 'node:fs'; accessSync(resolveGoAnalyzer(), constants.X_OK)",
      ],
      { cwd: temp, stdio: 'inherit' },
    );
  }
  cpSync(resolve(root, 'packages/clients/test/client/fixtures'), join(temp, 'clients-tls'), {
    recursive: true,
  });
  copyFileSync(
    resolve(root, 'packages/compiler/test/importers/descriptors/fixtures/complete.pb'),
    join(temp, 'clients-tls/complete.pb'),
  );
  mkdirSync(join(temp, 'rpc'));
  mkdirSync(join(temp, 'web'));
  for (const name of [
    'consumer.mjs',
    'web/consumer-web.mjs',
    'web/consumer-include.mjs',
    'rpc/consumer-rpc.mjs',
    'consumer-resources.mjs',
    'consumer-databases.mjs',
    'consumer-openapi.json',
    'consumer-runner.mjs.txt',
    'consumer.ts',
    'web/consumer-web.ts',
    'rpc/consumer-rpc.ts',
    'consumer-gin.ts',
    'consumer-cli.ts',
    'consumer-resources.ts',
    'consumer-databases.ts',
    'tsconfig.json',
  ]) {
    copyFileSync(resolve(root, 'tests/distribution', name), join(temp, name));
  }
  copyFileSync(
    resolve(root, 'packages/clients/test/client/clients-tls.mjs'),
    join(temp, 'clients-tls.mjs'),
  );
  execFileSync('node', ['consumer.mjs'], { cwd: temp, stdio: 'inherit' });
  execFileSync('bun', ['consumer.mjs'], { cwd: temp, stdio: 'inherit' });
  for (const runtime of ['node', 'bun'])
    execFileSync(runtime, ['clients-tls.mjs'], { cwd: temp, stdio: 'inherit' });
  for (const runner of ['node', 'bun'])
    for (const script of [
      'rpc/consumer-rpc.mjs',
      'web/consumer-web.mjs',
      'web/consumer-include.mjs',
      'consumer-resources.mjs',
      'consumer-databases.mjs',
    ])
      execFileSync(runner, [script], { cwd: temp, stdio: 'inherit' });
  execFileSync(resolve(root, 'node_modules/.bin/tsc'), ['--project', join(temp, 'tsconfig.json')], {
    cwd: temp,
    stdio: 'inherit',
  });
  if (output) {
    mkdirSync(output, { recursive: true });
    for (const path of [
      ...archives.map((item) => item.path),
      ...targets.map(({ os, cpu }) => join(temp, `discovery-go-${os}-${cpu}-${version}.tgz`)),
    ])
      copyFileSync(path, join(output, path.slice(temp.length + 1)));
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
