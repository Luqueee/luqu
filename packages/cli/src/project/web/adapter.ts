import { constants } from 'node:fs';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, relative, sep } from 'node:path';
import { generateWebModel } from '@luqu/codegen';
import type { SourceContext } from '@luqu/discovery';

function sourcePath(source: unknown): string {
  if (
    typeof source !== 'object' ||
    source === null ||
    !('path' in source) ||
    typeof source.path !== 'string'
  )
    throw new Error('Web source requires a JSON contract path');
  return source.path;
}

function projectPath(cwd: string, source: string): { path: string; name: string } {
  const path = resolve(cwd, source);
  const name = relative(cwd, path);
  if (!name || isAbsolute(name) || name === '..' || name.startsWith(`..${sep}`))
    throw new Error('Web contract path must be inside the project');
  return { path, name };
}

export const webAdapter = {
  kind: 'web',
  async plan(source: unknown, context: SourceContext & { readonly name: string }) {
    const { path, name } = projectPath(context.cwd, sourcePath(source));
    if (!(await lstat(path)).isFile() || (await realpath(path)) !== path)
      throw new Error('Web contract must be a regular file without symbolic links');
    const bytes = await readFile(path, {
      signal: context.signal,
      flag: constants.O_RDONLY | constants.O_NOFOLLOW,
    });
    return generateWebModel({ id: name.split(sep).join('/'), model: context.name, bytes });
  },
};
