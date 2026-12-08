import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Effect } from 'effect';
import { distributionPackages, packageClosure } from '../workspaces';

const root = resolve(import.meta.dirname, '../../../..');
const packages = distributionPackages(root).filter((item) => !item.private);
const needed = new Set(
  [...packageClosure(packages, 'luqu'), ...packageClosure(packages, '@luqu/clients')].map(
    (item) => item.name,
  ),
);

function packArchives(temp: string): Record<string, string> {
  return Object.fromEntries(
    packages
      .filter((item) => needed.has(item.name))
      .map((item, index) => {
        const path = join(temp, `package-${index}.tgz`);
        execFileSync('bun', ['pm', 'pack', '--filename', path, '--ignore-scripts'], {
          cwd: resolve(root, item.path),
          stdio: 'inherit',
        });
        return [item.name, `file:${path}`];
      }),
  );
}

function localArchive(entry: unknown, path: string, consumer: string, local: Set<string>): string {
  if (typeof entry !== 'object' || entry === null || !('resolved' in entry))
    throw new Error(`Non-local Luqu package in npm lock: ${path}`);
  const resolved: unknown = entry.resolved;
  if (
    typeof resolved !== 'string' ||
    !resolved.startsWith('file:') ||
    !local.has(resolve(consumer, resolved.slice(5)))
  )
    throw new Error(`Non-local Luqu package in npm lock: ${path} ${String(resolved)}`);
  return resolve(consumer, resolved.slice(5));
}

function npmEntries(lock: string): [string, unknown][] {
  const parsed: unknown = JSON.parse(lock);
  if (typeof parsed !== 'object' || parsed === null || !('packages' in parsed))
    throw new Error('Invalid npm lock');
  const lockPackages = parsed.packages;
  if (typeof lockPackages !== 'object' || lockPackages === null)
    throw new Error('Invalid npm lock');
  return Object.entries(lockPackages);
}

function checkNpmLock(lock: string, consumer: string, archives: Record<string, string>): void {
  const entries = npmEntries(lock);
  const local = new Set(
    Object.values(archives).map((archive) => resolve(consumer, archive.slice(5))),
  );
  const installed = new Set<string>();
  for (const [path, entry] of entries) {
    if (
      path !== 'node_modules/luqu' &&
      !path.endsWith('/node_modules/luqu') &&
      !path.includes('node_modules/@luqu/')
    )
      continue;
    installed.add(localArchive(entry, path, consumer, local));
  }
  if (installed.size !== local.size) throw new Error('Missing local Luqu package in npm lock');
}

function checkPnpmLock(lock: string, archives: Record<string, string>): void {
  for (const archive of Object.values(archives)) {
    if (!lock.includes(archive)) throw new Error(`Missing local archive in pnpm lock: ${archive}`);
  }
  if (/(?:^|\n)\s*['"]?(?:@luqu\/[^@\s]+|luqu)@\d/m.test(lock))
    throw new Error('Registry Luqu package in pnpm lock');
}

function runConsumer(temp: string, manager: string, archives: Record<string, string>): void {
  const consumer = join(temp, manager);
  mkdirSync(consumer);
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify({
      private: true,
      type: 'module',
      dependencies: {
        ...archives,
        '@bufbuild/protobuf': '2.10.2',
        '@grpc/grpc-js': '1.14.3',
        effect: '4.2.0',
      },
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
  execFileSync(
    manager,
    manager === 'npm'
      ? ['install', '--ignore-scripts', '--no-audit', '--no-fund']
      : ['install', '--ignore-scripts'],
    { cwd: consumer, stdio: 'inherit' },
  );
  const lock = readFileSync(
    join(consumer, manager === 'npm' ? 'package-lock.json' : 'pnpm-lock.yaml'),
    'utf8',
  );
  if (manager === 'npm') checkNpmLock(lock, consumer, archives);
  else checkPnpmLock(lock, archives);
  for (const name of ['multiprotocol-consumer.mjs', 'multiprotocol-server.mjs'])
    copyFileSync(join(root, 'packages/clients/test/client', name), join(consumer, name));
  copyFileSync(
    join(root, 'packages/compiler/test/importers/descriptors/fixtures/complete.pb'),
    join(consumer, 'complete.pb'),
  );
  execFileSync('node', ['multiprotocol-consumer.mjs'], { cwd: consumer, stdio: 'inherit' });
}

await Effect.runPromise(
  Effect.scoped(
    Effect.gen(function* () {
      const temp = yield* Effect.acquireRelease(
        Effect.sync(() => mkdtempSync(join(tmpdir(), 'luqu-multiprotocol-'))),
        (path) => Effect.sync(() => rmSync(path, { recursive: true, force: true })),
      );
      const archives = packArchives(temp);
      for (const manager of ['npm', 'pnpm']) runConsumer(temp, manager, archives);
    }),
  ),
);
