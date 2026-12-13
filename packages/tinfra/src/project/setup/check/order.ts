import type { Manifest } from '../manifest';
import { dependenciesOf } from './references';

/** Bindings ordered so each comes after what it depends on (ties by name), or a cycle that prevents it. */
export type Ordering =
  | { readonly ok: true; readonly order: readonly string[] }
  | { readonly ok: false; readonly cycle: readonly string[] };

function findCycle(graph: ReadonlyMap<string, readonly string[]>, from: string): string[] {
  const path: string[] = [];
  const visit = (name: string): string[] | undefined => {
    const at = path.indexOf(name);
    if (at >= 0) return [...path.slice(at), name];
    path.push(name);
    for (const next of graph.get(name) ?? []) {
      const found = visit(next);
      if (found) return found;
    }
    path.pop();
    return undefined;
  };
  return visit(from) ?? [from];
}

/**
 * The order to bind a manifest's bindings in: dependencies first, ties broken by name so the same
 * manifest always gives the same order. References to names that do not exist are ignored here
 * (`validate` reports them).
 */
export function dependencyOrder(manifest: Manifest): Ordering {
  const names = new Set(manifest.bindings.map((binding) => binding.name));
  const graph = new Map(
    manifest.bindings.map((binding) => [
      binding.name,
      dependenciesOf(binding).filter((name) => names.has(name)),
    ]),
  );
  const done: string[] = [];
  const pending = new Set(graph.keys());
  while (pending.size > 0) {
    const ready = [...pending]
      .filter((name) => (graph.get(name) ?? []).every((dependency) => done.includes(dependency)))
      .toSorted();
    const [next] = ready;
    if (next === undefined)
      return { ok: false, cycle: findCycle(graph, [...pending].toSorted()[0] ?? '') };
    done.push(next);
    pending.delete(next);
  }
  return { ok: true, order: done };
}
