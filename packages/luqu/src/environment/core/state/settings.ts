import { LuquError } from '@luqu/runtime';
import type { Entry, ResourceEntry, State } from './entries';

export type Settings = Pick<
  ResourceEntry,
  'timeoutMs' | 'isolate' | 'fresh' | 'keep' | 'source' | 'openapi'
>;

export function checkSource(options?: Settings) {
  if (options?.openapi !== undefined && options.source === undefined)
    throw new LuquError('invalid_binding', 'OpenAPI output requires a source');
  if (options?.fresh !== undefined && options.isolate !== undefined)
    throw new LuquError(
      'invalid_binding',
      '`fresh` and `isolate` are alternatives: choose a new instance or a private copy',
    );
  if (options?.keep !== undefined && options.isolate === undefined)
    throw new LuquError(
      'invalid_binding',
      '`keep` needs `isolate`: only a private copy can be kept',
    );
}

export type OwnSettings = Pick<Settings, 'timeoutMs' | 'isolate' | 'fresh' | 'keep'>;

/** What the resource itself carries: the part of the binding options the runtime reads. */
export function ownSettings(options?: Settings): OwnSettings {
  return {
    ...(options?.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options?.isolate === undefined ? {} : { isolate: options.isolate }),
    ...(options?.fresh === undefined ? {} : { fresh: options.fresh }),
    ...(options?.keep === undefined ? {} : { keep: options.keep }),
  };
}

export function settings(options?: Settings): Settings {
  return {
    ...ownSettings(options),
    ...(options?.source === undefined ? {} : { source: options.source }),
    ...(options?.openapi === undefined ? {} : { openapi: options.openapi }),
  };
}

export function keepClient(
  entry: ResourceEntry,
): Pick<ResourceEntry, 'client' | 'clientScope'> & Settings {
  return {
    ...(entry.client ? { client: entry.client } : {}),
    ...(entry.clientScope ? { clientScope: entry.clientScope } : {}),
    ...settings(entry),
  };
}

/**
 * The same state without `isolate`, to read the shared resource as introspection does: a template
 * and its migration would be wasted work.
 */
export function withoutIsolation(state: State): State {
  const entries = [...state.entries].map(([name, entry]): [string, Entry] => {
    if (entry.kind !== 'resource' || entry.isolate === undefined) return [name, entry];
    const { isolate: _isolate, ...shared } = entry;
    return [name, shared];
  });
  return { ...state, entries: new Map(entries) };
}
