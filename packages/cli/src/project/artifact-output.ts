import { lstat, realpath } from 'node:fs/promises';
import { checkArtifacts, writeArtifacts } from '@luqu/codegen';
import type { ArtifactInputs } from '@luqu/codegen';

export async function prepareArtifacts(
  plan: ArtifactInputs,
  directory: string,
  prefix: string,
  write: boolean,
): Promise<readonly string[]> {
  const names = [...Object.keys(plan.files), 'luqu-manifest.json'];
  if (write) {
    await writeArtifacts(plan, directory);
    return names.map((file) => prefix + file).toSorted();
  }
  let exists = true;
  try {
    const info = await lstat(directory);
    if (info.isSymbolicLink() || !info.isDirectory() || (await realpath(directory)) !== directory)
      throw new Error('Generated client directory must be a real directory');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') exists = false;
    else throw error;
  }
  const drift = exists ? await checkArtifacts(plan, directory) : names;
  return drift.map((file) => prefix + file).toSorted();
}
