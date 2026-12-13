import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { goAnalyzerDistribution } from '../workspaces';

const root = resolve(import.meta.dirname, '../../../..');
const output = process.argv[2];
if (!output) throw new Error('Usage: bun run pack:go-analyzers <output-directory>');
const directory = resolve(output);
mkdirSync(directory, { recursive: true });
const { version, targets } = goAnalyzerDistribution(root);
const analyzer = join(root, 'packages/tinfra/analyzer');
const goEnv = { ...process.env, GOTOOLCHAIN: 'local', GOFLAGS: '', GOWORK: 'off' };
const goRoot = execFileSync('go', ['env', 'GOROOT'], { env: goEnv, encoding: 'utf8' }).trim();

function copyNotices(source: string, destination: string): void {
  mkdirSync(destination, { recursive: true });
  if (!existsSync(join(source, 'LICENSE'))) throw new Error(`Missing license in ${source}`);
  for (const file of ['LICENSE', 'PATENTS', 'NOTICE'])
    if (existsSync(join(source, file))) copyFileSync(join(source, file), join(destination, file));
}

function copyBinaryNotices(binary: string, notices: string): void {
  copyNotices(goRoot, join(notices, 'go'));
  const buildInfo = execFileSync('go', ['version', '-m', binary], {
    env: goEnv,
    encoding: 'utf8',
  });
  for (const line of buildInfo.split('\n')) {
    const [kind, name, embeddedVersion] = line.trim().split(/\s+/);
    if (kind !== 'dep') continue;
    if (!name || !embeddedVersion) throw new Error(`Invalid module metadata: ${line}`);
    const [moduleVersion, dir] = execFileSync(
      'go',
      ['list', '-m', '-f', '{{.Version}}\n{{.Dir}}', name],
      { cwd: analyzer, env: goEnv, encoding: 'utf8' },
    )
      .trim()
      .split('\n');
    if (moduleVersion !== embeddedVersion || !dir)
      throw new Error(`Cannot locate embedded module ${name}@${embeddedVersion}`);
    copyNotices(dir, join(notices, `${name}@${embeddedVersion}`));
  }
}

const temporary = mkdtempSync(join(tmpdir(), 'tinfra-go-pack-'));
try {
  for (const { os, cpu, goarch } of targets) {
    const name = `discovery-go-${os}-${cpu}`;
    const packageDir = join(temporary, name);
    mkdirSync(join(packageDir, 'bin'), { recursive: true });
    const binary = join(packageDir, 'bin/tinfra-go-discovery');
    execFileSync(
      'go',
      ['build', '-mod=readonly', '-trimpath', '-o', binary, './cmd/tinfra-go-discovery'],
      {
        cwd: analyzer,
        env: {
          ...goEnv,
          GOOS: os,
          GOARCH: goarch,
          CGO_ENABLED: '0',
        },
        stdio: 'inherit',
      },
    );
    chmodSync(binary, 0o755);
    copyFileSync(join(root, 'LICENSE'), join(packageDir, 'LICENSE'));
    copyBinaryNotices(binary, join(packageDir, 'licenses'));
    writeFileSync(
      join(packageDir, 'package.json'),
      JSON.stringify(
        {
          name: `@tinfra/${name}`,
          version,
          description: `Tinfra Go analyzer for ${os} ${cpu}.`,
          license: 'MIT',
          homepage: 'https://tinfra.luqueee.dev',
          repository: {
            type: 'git',
            url: 'git+https://github.com/Luqueee/tinfra.git',
            directory: 'tooling/distribution',
          },
          os: [os],
          cpu: [cpu],
          files: ['bin', 'licenses'],
          exports: { './bin/tinfra-go-discovery': './bin/tinfra-go-discovery' },
        },
        null,
        2,
      ),
    );
    execFileSync(
      'bun',
      ['pm', 'pack', '--filename', join(directory, `${name}-${version}.tgz`), '--ignore-scripts'],
      { cwd: packageDir, stdio: 'inherit' },
    );
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
