import { acquire } from '../hosting';
import { closure, environment } from '../state';
import type { State } from '../state';
import type { Host, StartOptions } from '../../types';

/** Acquires the resources of `names` (all of them by default) in this process; see `Luqu.host`. */
export async function hostState(
  state: State,
  names: readonly string[] | undefined,
  options: Pick<StartOptions, 'signal' | 'onProgress'>,
): Promise<Host> {
  const { entries, capabilities } = state;
  const roots =
    names === undefined
      ? [...entries].filter(([, entry]) => entry.kind === 'resource').map(([name]) => name)
      : closure(state, names).resources;
  const acquired = await acquire(environment(state), roots, {
    capabilities,
    ...(options.signal ? { signal: options.signal } : {}),
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),
  });
  let closed: Promise<void> | undefined;
  const close = () => (closed ??= acquired.release());
  return { outputs: acquired.outputs, kept: acquired.kept, close, [Symbol.asyncDispose]: close };
}
