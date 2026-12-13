import { resolve } from 'node:path';
import { validateOutputDirectory } from './load';

export async function resolveOutputRoot(cwd: string, output: string | undefined) {
  const selected = output ?? '.tinfra';
  if (output !== undefined && output.split(/[\\/]/).includes('..'))
    throw new Error('Output root cannot contain parent-directory traversal');
  const root = resolve(cwd, selected);
  await validateOutputDirectory(
    cwd,
    root,
    `Output root must not contain a symbolic link or file: ${selected}`,
  );
  return root;
}
