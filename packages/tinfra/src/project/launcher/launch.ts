import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

function manifestVersion(): string | undefined {
  const manifest: unknown = JSON.parse(
    readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
  );
  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    !('version' in manifest) ||
    typeof manifest.version !== 'string' ||
    !manifest.version
  ) {
    return undefined;
  }
  return manifest.version;
}

/**
 * The CLI built next to this package when the launcher runs from a checkout of the Tinfra repository
 * (`packages/cli` beside `packages/tinfra`). Its unreleased code matches this package; the published
 * CLI of the same version may be older. Elsewhere, including an installed `tinfra`, there is none.
 */
export function workspaceCli(
  cliRoot = new URL('../../../../cli/', import.meta.url),
): string | undefined {
  const manifest = new URL('package.json', cliRoot);
  const bin = new URL('dist/commands/bin.js', cliRoot);
  if (!existsSync(manifest) || !existsSync(bin)) return undefined;
  const parsed: unknown = JSON.parse(readFileSync(manifest, 'utf8'));
  const name =
    typeof parsed === 'object' && parsed !== null && 'name' in parsed ? parsed.name : undefined;
  return name === '@tinfra/cli' ? fileURLToPath(bin) : undefined;
}

function npmEntryFromEnvironment(): string | undefined {
  const npmExecPath = process.env.npm_execpath;
  const npmCli =
    npmExecPath &&
    ['npm-cli.js', 'npx-cli.js'].includes(basename(npmExecPath).toLowerCase()) &&
    basename(dirname(npmExecPath)).toLowerCase() === 'bin' &&
    basename(dirname(dirname(npmExecPath))).toLowerCase() === 'npm'
      ? join(dirname(npmExecPath), 'npm-cli.js')
      : undefined;
  return npmCli && existsSync(npmCli) ? npmCli : undefined;
}

type PackageManager = 'npm' | 'pnpm' | 'bun';

function packageManager(npmEntry: string | undefined): PackageManager {
  if (process.env.npm_lifecycle_event === 'bunx') return 'bun';
  const agent = process.env.npm_config_user_agent ?? '';
  if (agent.startsWith('pnpm/')) return 'pnpm';
  return !npmEntry && agent.startsWith('bun/') ? 'bun' : 'npm';
}

function managerExecutable(manager: PackageManager, npmPath: string | undefined): string {
  if (npmPath) return process.execPath;
  const bunPath = process.env.npm_execpath;
  return manager === 'bun' && bunPath && /^bun(?:\.exe)?$/i.test(basename(bunPath))
    ? bunPath
    : manager;
}

function managerArgs(manager: PackageManager, version: string, args: readonly string[]): string[] {
  const packageName = `@tinfra/cli@${version}`;
  if (manager === 'pnpm') return [`--package=${packageName}`, 'dlx', 'tinfra-cli', ...args];
  if (manager === 'bun') return ['x', '--package', packageName, 'tinfra-cli', ...args];
  return ['exec', '--yes', `--package=${packageName}`, '--', 'tinfra-cli', ...args];
}

function forwardChild(child: ChildProcess, manager: string): void {
  const interrupt = (): void => {
    child.kill('SIGINT');
  };
  const terminate = (): void => {
    child.kill('SIGTERM');
  };
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', terminate);
  child.once('error', (error) => {
    console.error(`Unable to run ${manager}: ${error.message}`);
    process.exitCode = 1;
  });
  child.once('close', (code, signal) => {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', terminate);
    process.exitCode = code ?? (signal === 'SIGINT' ? 130 : signal === 'SIGTERM' ? 143 : 1);
  });
}

function resolveManager(): { manager: PackageManager; npmPath: string | undefined } | undefined {
  const npmEntry = npmEntryFromEnvironment();
  const manager = packageManager(npmEntry);
  const npmPath =
    manager !== 'npm'
      ? undefined
      : (npmEntry ??
        (process.platform === 'win32'
          ? [dirname(process.execPath), ...(process.env.PATH ?? '').split(delimiter)]
              .map((path) => join(path, 'node_modules', 'npm', 'bin', 'npm-cli.js'))
              .find((path) => existsSync(path))
          : undefined));
  if (manager === 'npm' && process.platform === 'win32' && !npmPath) {
    console.error('Tinfra requires npm, but npm-cli.js could not be found.');
    process.exitCode = 1;
    return undefined;
  }
  return { manager, npmPath };
}

export function launch(args: readonly string[]): void {
  const version = manifestVersion();
  if (!version) {
    console.error('Tinfra package manifest has no version.');
    process.exitCode = 1;
    return;
  }
  const resolved = resolveManager();
  if (!resolved) return;
  const { manager, npmPath } = resolved;
  const executable = managerExecutable(manager, npmPath);
  const commandArgs = managerArgs(manager, version, args);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    TINFRA_PACKAGE_MANAGER: manager,
    TINFRA_PACKAGE_MANAGER_EXECUTABLE: executable,
  };
  delete env.TINFRA_PACKAGE_MANAGER_ENTRY;
  if (npmPath) env.TINFRA_PACKAGE_MANAGER_ENTRY = npmPath;
  const local = workspaceCli();
  if (local) {
    forwardChild(
      spawn(process.execPath, [local, ...args], { stdio: 'inherit', env }),
      'tinfra-cli',
    );
    return;
  }
  forwardChild(
    spawn(executable, npmPath ? [npmPath, ...commandArgs] : commandArgs, {
      stdio: 'inherit',
      env,
    }),
    manager,
  );
}
