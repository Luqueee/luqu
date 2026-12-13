import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);

interface PackageManifest {
  readonly name: string;
  readonly version: string;
}

function packageManifest(source: string): PackageManifest {
  const value: unknown = JSON.parse(source);
  assert(value && typeof value === 'object' && 'name' in value && 'version' in value);
  assert(typeof value.name === 'string' && typeof value.version === 'string');
  return { ...value, name: value.name, version: value.version };
}

const output = resolve(process.argv[2] ?? '');
const version = (await readFile(join(output, 'VERSION'), 'utf8')).trim();
// A prerelease is installed from its tag; a stable version is the default `latest`.
const tag = version.includes('-') ? 'alpha' : 'latest';
const packages = new Map<
  string,
  {
    manifest: PackageManifest;
    file: string;
    integrity: string;
  }
>();
const archives = new Map<string, string>();
for (const file of await readdir(output)) {
  if (!file.endsWith('.tgz')) continue;
  const archive = join(output, file);
  const manifest = packageManifest(
    execFileSync('tar', ['-xOf', archive, 'package/package.json'], { encoding: 'utf8' }),
  );
  assert.equal(manifest.version, version, manifest.name);
  const integrity = createHash('sha512')
    .update(await readFile(archive))
    .digest('base64');
  assert(!packages.has(manifest.name), `Duplicate package ${manifest.name}`);
  packages.set(manifest.name, { manifest, file, integrity });
  archives.set(file, archive);
}
assert(packages.has('tinfra') && packages.has('@tinfra/cli'), 'Missing demo release packages');

const registry = createServer((request, response) => {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? '127.0.0.1'}`);
  const name = decodeURIComponent(url.pathname.slice(1));
  const archive = archives.get(name);
  if (archive) {
    const stream = createReadStream(archive);
    stream.on('error', (error) => response.destroy(error));
    stream.pipe(response);
    return;
  }
  const entry = packages.get(name);
  if (entry) {
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        name,
        'dist-tags': { [tag]: version },
        versions: {
          [version]: {
            ...entry.manifest,
            dist: {
              tarball: `${url.origin}/${entry.file}`,
              integrity: `sha512-${entry.integrity}`,
            },
          },
        },
      }),
    );
    return;
  }
  if (name === 'tinfra' || name.startsWith('@tinfra/')) {
    response.writeHead(404).end();
    return;
  }
  response
    .writeHead(302, { location: `https://registry.npmjs.org${url.pathname}${url.search}` })
    .end();
});

async function run(
  [bin, ...args]: readonly [string, ...string[]],
  cwd: string,
  env: NodeJS.ProcessEnv,
) {
  console.log(`> ${[bin, ...args].join(' ')}`);
  const { stdout, stderr } = await exec(bin, args, { cwd, env, timeout: 90_000, encoding: 'utf8' });
  console.log(stdout);
  if (stderr) console.error(stderr);
  assert.match(stdout, /^(?:ok \d+ -|✔) greets over HTTP\b/m);
}

const matrix = [
  [['npx', '--yes', `tinfra@${tag}`, 'create', 'demo'], 'package-lock.json', ['npm', 'test']],
  [['pnpm', 'dlx', `tinfra@${tag}`, 'create', 'demo'], 'pnpm-lock.yaml', ['pnpm', 'test']],
  [['bunx', `tinfra@${tag}`, 'create', 'demo'], 'bun.lock', ['bun', 'run', 'test']],
] as const;
const temporary = await mkdtemp(join(tmpdir(), 'tinfra-alpha-demo-'));
try {
  const ready = once(registry, 'listening');
  registry.listen(0, '127.0.0.1');
  await ready;
  const address = registry.address();
  assert(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}/`;
  for (const [command, lockfile, rerun] of matrix) {
    const cwd = join(temporary, command[0]);
    const temporaryCache = join(cwd, 'tmp');
    await mkdir(temporaryCache, { recursive: true });
    const npmrc = join(cwd, '.npmrc');
    await writeFile(npmrc, `registry=${url}\n`);
    const env = {
      ...process.env,
      HOME: cwd,
      TMPDIR: temporaryCache,
      XDG_CACHE_HOME: join(cwd, 'cache'),
      BUN_INSTALL_CACHE_DIR: join(cwd, 'bun-cache'),
      npm_config_registry: url,
      npm_config_userconfig: npmrc,
      npm_config_cache: join(cwd, 'npm-cache'),
      npm_config_audit: 'false',
    };
    await run(command, cwd, env);
    const demo = join(cwd, 'tinfra-demo');
    assert((await readdir(demo)).includes(lockfile), `Missing ${lockfile}`);
    const installed = packageManifest(
      await readFile(join(demo, 'node_modules/tinfra/package.json'), 'utf8'),
    );
    assert.equal(installed.version, version);
    await run(rerun, demo, env);
  }
} finally {
  registry.close();
  registry.closeAllConnections();
  await rm(temporary, { recursive: true, force: true });
}
