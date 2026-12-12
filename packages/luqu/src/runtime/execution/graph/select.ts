import { refTarget } from '../../resources';
import type { Environment } from '../../resources';

/**
 * The part of an environment needed by some resources: those, plus everything they reference.
 *
 * @param environment - Resources by name.
 * @param names - The resources to keep.
 * @returns A new environment in declaration order, ready for `plan` or `withSession`.
 * @throws If a name, or a binding referenced along the way, is not in the environment.
 */
export function select(environment: Environment, names: readonly string[]): Environment {
  const ids = new Map<object, string>(
    Object.entries(environment).map(([id, resource]) => [resource, id]),
  );
  const wanted = new Set<string>();
  const visit = (id: string, from?: string): void => {
    const resource = environment[id];
    if (!resource || !Object.hasOwn(environment, id))
      throw new Error(from ? `${from} references unknown binding ${id}` : `Unknown binding ${id}`);
    if (wanted.has(id)) return;
    wanted.add(id);
    for (const input of Object.values(resource.inputs)) {
      if (typeof input === 'string') continue;
      const target = refTarget(input, ids, environment);
      if (target !== undefined) visit(target, id);
      else if ('binding' in input) visit(input.binding, id);
    }
  };
  for (const name of names) visit(name);
  return Object.fromEntries(Object.entries(environment).filter(([id]) => wanted.has(id)));
}
