import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const output = resolve(process.argv[2] ?? '');
/** @type {unknown} */
const manifest = JSON.parse(readFileSync(join(root, 'packages/tinfra/package.json'), 'utf8'));
if (
  !manifest ||
  typeof manifest !== 'object' ||
  !('version' in manifest) ||
  typeof manifest.version !== 'string'
)
  throw new Error('Missing Tinfra package version');
const version = manifest.version;
const archives = {
  tinfra: `file:${join(output, `tinfra-${version}.tgz`)}`,
};
const temp = mkdtempSync(join(tmpdir(), 'tinfra-proxy-consumer-'));
try {
  for (const manager of ['npm', 'pnpm']) {
    const consumer = join(temp, manager);
    mkdirSync(consumer);
    writeFileSync(
      join(consumer, 'package.json'),
      JSON.stringify({
        private: true,
        type: 'module',
        dependencies: { ...archives, '@bufbuild/protobuf': '2.10.2' },
      }),
    );
    if (manager === 'pnpm') {
      writeFileSync(
        join(consumer, 'pnpm-workspace.yaml'),
        `overrides:\n${Object.entries(archives)
          .map(([name, archive]) => `  ${JSON.stringify(name)}: ${JSON.stringify(archive)}\n`)
          .join('')}`,
      );
    }
    const flags = manager === 'npm' ? ['--no-audit', '--no-fund'] : [];
    execFileSync(manager, ['install', '--ignore-scripts', ...flags], {
      cwd: consumer,
      stdio: 'inherit',
    });
    copyFileSync(
      join(root, 'packages/tinfra/test/protocols/clients/rpc/client/clients-proxy.mjs'),
      join(consumer, 'proxy-consumer.mjs'),
    );
    for (const runtime of ['node', 'bun']) {
      execFileSync(
        runtime,
        [
          'proxy-consumer.mjs',
          join(root, 'packages/tinfra/test/sources/compiler/fixtures/descriptors/complete.pb'),
          join(root, 'packages/tinfra/test/protocols/clients/rpc/fixtures/localhost-cert.pem'),
          join(root, 'packages/tinfra/test/protocols/clients/rpc/fixtures/localhost-key.pem'),
        ],
        { cwd: consumer, stdio: 'inherit', timeout: 30000 },
      );
    }
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
