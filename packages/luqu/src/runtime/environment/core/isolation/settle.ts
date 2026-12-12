import type { Fork } from '../../../resources';

/** How long creating a private copy may take when the resource declares no `timeoutMs`. */
export const forkTimeoutMs = 60_000;
const removeTimeoutMs = 30_000;

/**
 * Removes a copy, or, when its scope failed and the binding asked for `keep`, leaves it and says
 * where it is.
 */
export async function settle(
  name: string,
  copy: Fork,
  failed: { readonly name?: string } | undefined,
  keep: boolean,
): Promise<void> {
  if (!failed || !keep || !copy.keep)
    return copy.release({ signal: AbortSignal.timeout(removeTimeoutMs) });
  const owner = failed.name === undefined ? 'a failed scope' : `test "${failed.name}"`;
  console.error(`Kept "${name}" of ${owner}: ${copy.keep()}`);
}
