import type { Binding, Ref, Value } from '../manifest';

const reservedOutputs = ['host', 'port', 'address'];

/** The engines Tinfra has a resource for. */
export const supportedEngines = ['postgres', 'redis'];

function valuesOf(binding: Binding): Iterable<Value> {
  if (binding.kind === 'database') return [];
  return Object.values(binding.env ?? {});
}

/** The references a binding makes to other bindings, in its `env`. */
export function refsOf(binding: Binding): Ref[] {
  return [...valuesOf(binding)].filter(
    (value): value is Ref => typeof value === 'object' && value.kind === 'ref',
  );
}

/** The outputs a binding offers to the ones that depend on it. */
export function outputsOf(binding: Binding): string[] {
  if (binding.kind === 'service') return ['url'];
  if (binding.kind === 'database') return [...reservedOutputs, 'url'];
  return [...reservedOutputs, ...Object.keys(binding.expose ?? {})];
}

export function reservedOutput(name: string): boolean {
  return reservedOutputs.includes(name);
}

/** The names a binding depends on, sorted and without repeats. */
export function dependenciesOf(binding: Binding): string[] {
  return [...new Set(refsOf(binding).map((item) => item.binding))].toSorted();
}
