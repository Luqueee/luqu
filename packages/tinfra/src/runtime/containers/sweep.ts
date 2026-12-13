import { isGone, ownerLabel, parseOwner } from './owner';
import type { ContainerRuntime } from './model';

/**
 * Removes the containers that a session of a process that no longer exists left behind.
 *
 * Only containers whose `tinfra.owner` label names this host and a process that is provably gone are
 * removed: never one with a live owner, another host, no label, or an owner that cannot be read.
 *
 * @param runtime - The platform to list and remove from.
 * @param options - `signal`: cancels the sweep.
 * @returns The ids of the containers it removed.
 */
export async function reapOrphans(
  runtime: ContainerRuntime,
  options: { readonly signal: AbortSignal },
): Promise<readonly string[]> {
  const orphans: string[] = [];
  for (const { id, value } of await runtime.list(ownerLabel)) {
    const owner = parseOwner(value);
    if (owner && (await isGone(owner))) orphans.push(id);
  }
  await runtime.removeAll(orphans, options);
  return orphans;
}
