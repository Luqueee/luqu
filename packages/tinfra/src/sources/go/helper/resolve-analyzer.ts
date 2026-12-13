import { accessSync, constants, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute } from 'node:path';

/** Resolve the installed platform helper, or use an explicit absolute executable path. */
export function resolveGoAnalyzer(analyzer?: string): string {
  if (analyzer !== undefined) {
    if (!isAbsolute(analyzer)) throw new Error('Analyzer must be an absolute path');
    try {
      accessSync(analyzer, constants.X_OK);
      if (!statSync(analyzer).isFile()) throw new Error('Not a file');
    } catch (cause) {
      throw new Error(
        `Go analyzer at ${analyzer} is missing or not executable; build a helper or choose another source.analyzer`,
        { cause },
      );
    }
    return analyzer;
  }
  const target = `${process.platform}-${process.arch}`;
  if (target !== 'linux-x64' && target !== 'darwin-arm64')
    throw new Error(
      `No Go analyzer is available for ${target}; build a helper and set source.analyzer to its path`,
    );
  try {
    const require = createRequire(import.meta.url);
    const path =
      target === 'linux-x64'
        ? require.resolve('@tinfra/discovery-go-linux-x64/bin/tinfra-go-discovery')
        : require.resolve('@tinfra/discovery-go-darwin-arm64/bin/tinfra-go-discovery');
    accessSync(path, constants.X_OK);
    if (!statSync(path).isFile()) throw new Error('Not a file');
    return path;
  } catch (cause) {
    throw new Error(
      `Go analyzer for ${target} is missing or not executable; install @tinfra/discovery-go-${target} or build a helper and set source.analyzer to its path`,
      { cause },
    );
  }
}
