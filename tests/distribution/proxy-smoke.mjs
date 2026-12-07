import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const temp = mkdtempSync(join(tmpdir(), 'luqu-proxy-consumer-'));
try {
  const archive = join(temp, 'clients.tgz');
  execFileSync('bun', ['pm', 'pack', '--filename', archive, '--ignore-scripts'], {
    cwd: join(root, 'packages/clients'),
    stdio: 'inherit',
  });
  for (const manager of ['npm', 'pnpm']) {
    const consumer = join(temp, manager);
    mkdirSync(consumer);
    writeFileSync(
      join(consumer, 'package.json'),
      JSON.stringify({ private: true, type: 'module' }),
    );
    execFileSync(
      manager,
      manager === 'npm'
        ? [
            'install',
            '--ignore-scripts',
            '--no-audit',
            '--no-fund',
            archive,
            '@bufbuild/protobuf@2.10.2',
          ]
        : ['add', '--ignore-scripts', archive, '@bufbuild/protobuf@2.10.2'],
      { cwd: consumer, stdio: 'inherit' },
    );
    copyFileSync(
      join(root, 'packages/clients/test/client/clients-proxy.mjs'),
      join(consumer, 'proxy-consumer.mjs'),
    );
    for (const runtime of ['node', 'bun']) {
      execFileSync(
        runtime,
        [
          'proxy-consumer.mjs',
          join(root, 'packages/compiler/test/importers/descriptors/fixtures/complete.pb'),
          join(root, 'packages/clients/test/client/fixtures/localhost-cert.pem'),
          join(root, 'packages/clients/test/client/fixtures/localhost-key.pem'),
        ],
        { cwd: consumer, stdio: 'inherit', timeout: 30000 },
      );
    }
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
