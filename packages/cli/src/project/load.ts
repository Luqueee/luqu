import { resolve } from 'node:path';
import { loadConfigFromFile } from 'vite';
import type { PortableHttpContract } from '@luqu/contracts';
import type { SourceAdapter } from '@luqu/discovery';
import type { ArtifactInputs } from '@luqu/codegen';
import type { SourceContext } from '@luqu/discovery';
import { fiberSourceAdapter, ginSourceAdapter } from '@luqu/discovery-go';
import { expressSourceAdapter, fastifySourceAdapter } from '@luqu/discovery-ts';
import type { Bindings, Luqu } from 'luqu';
import { descriptorAdapter } from './descriptor';
import { webAdapter } from './web';
type PlanAdapter = {
  readonly kind: string;
  readonly plan: (
    source: unknown,
    context: SourceContext & { readonly name: string },
  ) => Promise<ArtifactInputs>;
};

type Adapter = SourceAdapter<PortableHttpContract> | PlanAdapter;
export type AdapterRegistry = ReadonlyMap<string, Adapter>;

export function isPlanAdapter(value: Adapter): value is PlanAdapter {
  return 'plan' in value;
}

function isConfiguredAdapter(value: unknown): value is Adapter {
  return (
    isAdapter(value) ||
    (typeof value === 'object' &&
      value !== null &&
      'kind' in value &&
      typeof value.kind === 'string' &&
      'plan' in value &&
      typeof value.plan === 'function')
  );
}
function isAdapter(value: unknown): value is SourceAdapter<PortableHttpContract> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    typeof value.kind === 'string' &&
    'version' in value &&
    typeof value.version === 'string' &&
    'discover' in value &&
    typeof value.discover === 'function' &&
    'fingerprint' in value &&
    typeof value.fingerprint === 'function'
  );
}

function configuredAdapters(value: unknown): { adapters: readonly Adapter[]; config: unknown } {
  if (typeof value !== 'object' || value === null || !('adapters' in value))
    return { adapters: [], config: value };
  const { adapters, ...config } = value;
  if (adapters === undefined) return { adapters: [], config };
  if (!Array.isArray(adapters) || !adapters.every(isConfiguredAdapter))
    throw new Error(
      'Config adapters must be an array of source adapters with kind, version, discover and fingerprint',
    );
  return { adapters, config };
}

function adapterRegistry(adapters: readonly Adapter[]): AdapterRegistry {
  const registry = new Map<string, Adapter>();
  for (const adapter of [
    expressSourceAdapter,
    fastifySourceAdapter,
    fiberSourceAdapter,
    ginSourceAdapter,
    descriptorAdapter,
    webAdapter,
    ...adapters,
  ]) {
    if (registry.has(adapter.kind))
      throw new Error(`Duplicate source adapter kind: ${adapter.kind}`);
    registry.set(adapter.kind, adapter);
  }
  return registry;
}

export function getAdapter(registry: AdapterRegistry, kind: string): Adapter {
  const adapter = registry.get(kind);
  if (!adapter)
    throw new Error(
      `Unknown source adapter kind: ${kind}; known kinds: ${[...registry.keys()].join(', ')}`,
    );
  return adapter;
}

function isLuqu(value: unknown): value is Luqu<Bindings> {
  return (
    typeof value === 'object' &&
    value !== null &&
    ['use', 'bind', 'with', 'start', 'session', 'host'].every(
      (method) => method in value && typeof Reflect.get(value, method) === 'function',
    )
  );
}

/** Loads the configuration and builds the source adapter registry. */
export async function projects(cwd: string, selected: string | undefined) {
  const file = resolve(cwd, 'luqu.config.ts');
  const loaded = await loadConfigFromFile({ command: 'serve', mode: 'test' }, file, cwd, 'silent');
  if (!loaded) throw new Error(`Cannot load ${file}`);
  if (!isLuqu(loaded.config))
    throw new Error('Legacy config was removed; migrate to the luqu object described in ADR 0012.');
  const { adapters } = configuredAdapters(loaded.config);
  if (selected !== undefined && !Object.hasOwn(loaded.config.sources(), selected))
    throw new Error(`Unknown source binding: ${selected}`);
  return { registry: adapterRegistry(adapters), luqu: loaded.config };
}
