import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { SessionOutputs } from '../../runtime/environment';

export const defaultKeptRuns = 10;

// Only directories named like this are ever removed, so foreign files in the folder stay safe.
const runName = /^\d{8}-\d{6}$/;

/**
 * Copies the log of every service and job in `outputs` to `<dir>/<run id>/<name>.log`, then keeps
 * only the newest `keep` runs in `dir`. Call it before the resources are released.
 */
export async function keepLogs(
  outputs: SessionOutputs,
  options: { readonly dir: string; readonly keep?: number; readonly now?: Date },
): Promise<void> {
  const { dir, keep = defaultKeptRuns, now = new Date() } = options;
  const logs = Object.entries(outputs).flatMap(([name, values]) =>
    values.log === undefined ? [] : [[name.replaceAll(/[^\w.-]/g, '_'), values.log] as const],
  );
  // shortcut: two runs that start within the same second share a folder, so the later one overwrites; add a suffix if that matters.
  // The run id is a sortable UTC timestamp such as `20261217-154501`.
  const target = join(
    dir,
    now.toISOString().slice(0, 19).replaceAll(/[-:]/g, '').replace('T', '-'),
  );
  await mkdir(target, { recursive: true });
  for (const [name, log] of logs)
    await copyFile(log, join(target, `${name}.log`)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error; // the resource was released and removed its log
    });
  const runs = (await readdir(dir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && runName.test(entry.name))
    .map((entry) => entry.name)
    .toSorted();
  for (const old of runs.slice(0, Math.max(0, runs.length - keep)))
    await rm(join(dir, old), { recursive: true, force: true });
}
