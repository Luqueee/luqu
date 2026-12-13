import { TinfraError } from '../../../resources';
import type { State } from './entries';

export interface Closure {
  /** Resources to acquire; the runtime adds whatever they reference. */
  readonly resources: readonly string[];
  /** Values to build, in declaration order. */
  readonly values: readonly string[];
}

/** The bindings that `names` need: the names themselves and, for values, the bindings in `needs`. */
export function closure(state: State, names: readonly string[]): Closure {
  const resources = new Set<string>();
  const values = new Set<string>();
  const visit = (name: string): void => {
    const entry = state.entries.get(name);
    if (!entry) throw new TinfraError('unknown_binding', `Unknown binding "${name}"`);
    if (entry.kind === 'resource') resources.add(name);
    else if (!values.has(name)) {
      entry.needs.forEach(visit);
      values.add(name);
    }
  };
  names.forEach(visit);
  return {
    resources: [...resources],
    values: [...state.entries.keys()].filter((name) => values.has(name)),
  };
}
