import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { packageClosure } from '../workspaces';
import type { DistributionPackage } from '../workspaces';

type Archive = { readonly name: string; readonly path: string };

function checkImportGraph(graph: string): void {
  const modules = new Set(readFileSync(graph, 'utf8').trim().split('\n'));
  for (const url of modules) {
    if (
      /\/node_modules\/(?:@apidevtools\/swagger-parser|@balena\/dockerignore|@bufbuild\/protoc-gen-es|@grpc\/grpc-js|@tinfra\/(?:cli|kit|workspaces|discovery-go-[^/]+)|@openclaw\/fs-safe|@puppeteer\/browsers|dockerode|testcontainers|playwright-core|puppeteer-core|json-schema-to-typescript|typescript|vite|vitest|yaml|ioredis|mysql2|pg)(?:\/|$)/.test(
        url,
      )
    ) {
      throw new Error(`SDK or unrelated package loaded by facade: ${url}`);
    }
  }
  console.log(`Cold import graph: ${modules.size} distinct resolved modules`);
}

function checkDeclarations(isolated: string): void {
  const dist = join(isolated, 'node_modules', 'tinfra', 'dist');
  const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((file) =>
    file.endsWith('.d.ts'),
  );
  for (const file of files)
    if (/@tinfra\/discovery-/.test(readFileSync(join(dist, file), 'utf8')))
      throw new Error(`tinfra/dist/${file} references a discovery package`);
  console.log(`Declarations: ${files.length} files free of parser packages`);
}

function installClosure(
  cwd: string,
  packages: DistributionPackage[],
  archives: readonly Archive[],
  name: string,
): void {
  const names = new Set(packageClosure(packages, name).map((item) => item.name));
  execFileSync(
    'npm',
    [
      'install',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      ...archives.filter((item) => names.has(item.name)).map((item) => item.path),
    ],
    { cwd, stdio: 'inherit' },
  );
}

/** Installs each companion package alone and imports it from a clean directory. */
function verifyCompanions(
  isolated: string,
  packages: DistributionPackage[],
  archives: readonly Archive[],
): void {
  installClosure(isolated, packages, archives, '@tinfra/kit');
  execFileSync(
    'node',
    ['--input-type=module', '-e', "import { inspect } from '@tinfra/kit'; await inspect('.');"],
    { cwd: isolated, stdio: 'inherit' },
  );
  // The Nestlet client is an optional peer: absent here, and only a started workspace needs it.
  installClosure(isolated, packages, archives, '@tinfra/workspaces');
  execFileSync(
    'node',
    [
      '--input-type=module',
      '-e',
      "import { nestlet } from '@tinfra/workspaces'; const connect = nestlet({ socketPath: '/run/nestlet.sock' }).connect(); await connect.then(() => { throw new Error('connected without the client'); }, (error) => { if (!String(error?.message).includes('Missing optional dependency \"@nestlet/client\"')) throw error; });",
    ],
    { cwd: isolated, stdio: 'inherit' },
  );
}

export function verifyColdConsumers(
  root: string,
  packages: DistributionPackage[],
  archives: readonly Archive[],
): void {
  const isolated = mkdtempSync(join(tmpdir(), 'tinfra-facade-'));
  try {
    writeFileSync(
      join(isolated, 'package.json'),
      JSON.stringify({ private: true, type: 'module' }),
    );
    installClosure(isolated, packages, archives, 'tinfra');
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
      env: { ...process.env, TINFRA_IMPORT_GRAPH: graph },
      stdio: 'inherit',
    });
    checkImportGraph(graph);
    checkDeclarations(isolated);
    execFileSync(
      'node',
      ['--input-type=module', '-e', "import { projectPlan } from 'tinfra'; projectPlan();"],
      { cwd: isolated, stdio: 'inherit' },
    );
    verifyCompanions(isolated, packages, archives);
  } finally {
    rmSync(isolated, { recursive: true, force: true });
  }
}
