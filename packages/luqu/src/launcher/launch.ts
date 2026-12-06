import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, delimiter, dirname, join } from 'node:path';

function manifestVersion(): string | undefined {
  const manifest: unknown = JSON.parse(
    readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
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

function npmExecutable(): string | undefined {
  const npmExecPath = process.env.npm_execpath;
  const npmCli =
    npmExecPath &&
    ['npm-cli.js', 'npx-cli.js'].includes(basename(npmExecPath).toLowerCase()) &&
    basename(dirname(npmExecPath)).toLowerCase() === 'bin' &&
    basename(dirname(dirname(npmExecPath))).toLowerCase() === 'npm'
      ? join(dirname(npmExecPath), 'npm-cli.js')
      : undefined;
  return [
    npmCli,
    ...(process.platform === 'win32'
      ? [dirname(process.execPath), ...(process.env.PATH ?? '').split(delimiter)].map((path) =>
          join(path, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
        )
      : []),
  ].find((path) => path !== undefined && existsSync(path));
}

function forwardChild(child: ChildProcess): void {
  const interrupt = (): void => {
    child.kill('SIGINT');
  };
  const terminate = (): void => {
    child.kill('SIGTERM');
  };
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', terminate);
  child.once('error', (error) => {
    console.error(`Unable to run npm: ${error.message}`);
    process.exitCode = 1;
  });
  child.once('close', (code, signal) => {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', terminate);
    process.exitCode = code ?? (signal === 'SIGINT' ? 130 : signal === 'SIGTERM' ? 143 : 1);
  });
}

export function launch(args: readonly string[]): void {
  const version = manifestVersion();
  if (!version) {
    console.error('Luqu package manifest has no version.');
    process.exitCode = 1;
    return;
  }
  const npmPath = npmExecutable();
  if (process.platform === 'win32' && !npmPath) {
    console.error('Luqu requires npm, but npm-cli.js could not be found.');
    process.exitCode = 1;
    return;
  }
  const npmArgs = ['exec', '--yes', `--package=@luqu/cli@${version}`, '--', 'luqu-cli', ...args];
  forwardChild(
    spawn(npmPath ? process.execPath : 'npm', npmPath ? [npmPath, ...npmArgs] : npmArgs, {
      stdio: 'inherit',
    }),
  );
}
