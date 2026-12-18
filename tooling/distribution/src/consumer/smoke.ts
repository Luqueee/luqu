import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { distributionPackages, goAnalyzerDistribution } from '../workspaces';
import { verifyColdConsumers } from './cold-consumer';
import { checkConsumerCoverage } from './consumer-coverage';

const root = resolve(import.meta.dirname, '../../../..');
const output = process.argv[2] ? resolve(process.argv[2]) : undefined;
const packages = distributionPackages(root).filter((item) => !item.private);
const consumerTypes = [
  'consumer.ts',
  'web/consumer-web.ts',
  'rpc/consumer-rpc.ts',
  'project/types.ts',
  'project/api.ts',
  'consumer-gin.ts',
  'consumer-resources.ts',
  'consumer-databases.ts',
  'project/consumer-container-options.ts',
  'project/consumer-expect.ts',
  'project/consumer-pipe.ts',
  'project/consumer-sweep.ts',
  'project/consumer-sandbox.ts',
];
const consumerScripts = [
  'consumer.mjs',
  'web/consumer-web.mjs',
  'web/consumer-include.mjs',
  'rpc/consumer-rpc.mjs',
  'project/consumer.mjs',
  'consumer-resources.mjs',
  'consumer-databases.mjs',
  'project/consumer-container-options.mjs',
  'project/consumer-expect.mjs',
  'project/consumer-pipe.mjs',
  'project/consumer-sweep.mjs',
  'project/consumer-sandbox.mjs',
];
const consumerSources = (names: readonly string[]) =>
  names.map((name) => readFileSync(resolve(root, 'tests/distribution', name), 'utf8')).join('\n');
checkConsumerCoverage(
  root,
  packages,
  consumerSources(consumerTypes),
  consumerSources(consumerScripts),
);
const { version, targets } = goAnalyzerDistribution(root);
const temp = mkdtempSync(join(tmpdir(), 'tinfra-distribution-'));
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
  writeFileSync(join(fakeBin, 'go'), `#!/bin/sh\nprintf invoked > "$TINFRA_GO_MARKER"\nexit 1\n`);
  chmodSync(join(fakeBin, 'go'), 0o755);
  verifyColdConsumers(root, packages, archives);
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
      'nestlet@0.3.0',
      '@types/node@26.6.11',
      ...archives.map((item) => item.path),
      binaryArchive,
    ],
    {
      cwd: temp,
      env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}`, TINFRA_GO_MARKER: goMarker },
      stdio: 'inherit',
    },
  );
  if (existsSync(goMarker)) throw new Error('Installing packages unexpectedly invoked Go');
  const sample = join(temp, 'sample');
  mkdirSync(sample);
  for (const name of ['package.json', 'server.js'])
    copyFileSync(resolve(root, 'examples/kit/sample', name), join(sample, name));
  execFileSync('npm', ['exec', '--offline', '--', 'tinfra', 'add', 'sample', '--yes'], {
    cwd: temp,
    stdio: 'inherit',
  });
  if (readFileSync(join(temp, '.env.example'), 'utf8').trim() !== 'GREETING=')
    throw new Error(
      'The installed tinfra command did not generate the sample environment template',
    );
  for (const runtime of ['node', 'bun']) {
    execFileSync(
      runtime,
      [
        '--input-type=module',
        '-e',
        "import { resolveGoAnalyzer } from 'tinfra'; import { accessSync, constants } from 'node:fs'; accessSync(resolveGoAnalyzer(), constants.X_OK)",
      ],
      { cwd: temp, stdio: 'inherit' },
    );
  }
  cpSync(
    resolve(root, 'packages/tinfra/test/protocols/clients/rpc/fixtures'),
    join(temp, 'clients-tls'),
    {
      recursive: true,
    },
  );
  copyFileSync(
    resolve(root, 'packages/tinfra/test/sources/compiler/fixtures/descriptors/complete.pb'),
    join(temp, 'clients-tls/complete.pb'),
  );
  for (const dir of ['rpc', 'web', 'project']) mkdirSync(join(temp, dir));
  for (const name of [
    ...consumerTypes,
    ...consumerScripts,
    'consumer-openapi.json',
    'consumer-runner.mjs.txt',
    'tsconfig.json',
  ]) {
    copyFileSync(resolve(root, 'tests/distribution', name), join(temp, name));
  }
  copyFileSync(
    resolve(root, 'packages/tinfra/test/protocols/clients/rpc/client/clients-tls.mjs'),
    join(temp, 'clients-tls.mjs'),
  );
  for (const runner of ['node', 'bun'])
    for (const script of [...consumerScripts, 'clients-tls.mjs'])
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
