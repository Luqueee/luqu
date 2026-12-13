import { TinfraError, refTarget } from '../../resources';
import type { Environment } from '../../resources';
import { CycleError } from './errors';

function checkIsolated(environment: Environment): void {
  for (const [id, resource] of Object.entries(environment)) {
    if (resource.isolate === undefined) continue;
    const why = !resource.isolation
      ? 'this kind of resource cannot isolate itself'
      : resource.provider.ownership === 'borrowed'
        ? 'it is borrowed and Tinfra must not create anything on it'
        : resource.keep && !resource.isolation.keeps
          ? 'its copies cannot be kept'
          : undefined;
    if (why)
      throw new TinfraError('isolation_unsupported', `Resource "${id}" cannot be isolated: ${why}`);
  }
}

function dependencies(environment: Environment): Map<string, string[]> {
  checkIsolated(environment);
  const ids = new Map<object, string>(
    Object.entries(environment).map(([id, resource]) => [resource, id]),
  );
  const result = new Map<string, string[]>();
  for (const [id, resource] of Object.entries(environment)) {
    const deps: string[] = [];
    for (const [name, input] of Object.entries(resource.inputs)) {
      if (typeof input === 'string') continue;
      const target = refTarget(input, ids, environment);
      if (target === undefined)
        throw new Error(
          `${id}.inputs.${name} references output "${input.output}" of ${'binding' in input ? `binding "${input.binding}"` : `a "${input.resource.kind}" resource`} that is not in the environment`,
        );
      const dependency = environment[target];
      if (!dependency || !dependency.provider.outputs.includes(input.output))
        throw new Error(`Resource ${id} references unknown output ${target}.${input.output}`);
      if (dependency.isolate !== undefined)
        throw new TinfraError(
          'isolation_unsupported',
          `Resource "${id}" uses "${target}", which is isolated per ${dependency.isolate}: a running resource would keep using the shared one while the test uses its private copy`,
        );
      deps.push(target);
    }
    result.set(id, deps);
  }
  return result;
}

function checkCycles(deps: Map<string, string[]>): void {
  const visited = new Set<string>();
  const path: string[] = [];
  function visit(id: string): void {
    const start = path.indexOf(id);
    if (start !== -1) throw new CycleError([...path.slice(start), id]);
    if (visited.has(id)) return;
    path.push(id);
    for (const dep of deps.get(id) ?? []) visit(dep);
    path.pop();
    visited.add(id);
  }
  for (const id of deps.keys()) visit(id);
}

/**
 * Orders an environment into levels that can start in parallel.
 *
 * Nothing is started: use it to validate an environment, or to see what would start and when.
 *
 * @param environment - Resources by name.
 * @returns Levels of resource names; every resource appears after the ones it references, and
 * declaration order is kept inside a level.
 * @throws {@link CycleError} if resources reference each other in a loop.
 * @throws If a reference points at a resource, binding or output that does not exist; the
 * message names the referrer, the input and the output.
 * @example
 * ```ts
 * plan({ db, api }); // [['db'], ['api']]
 * ```
 */
export function plan(environment: Environment): readonly (readonly string[])[] {
  const deps = dependencies(environment);
  checkCycles(deps);
  const complete = new Set<string>();
  const levels: string[][] = [];
  while (complete.size < deps.size) {
    const level = [...deps]
      .filter(([id, refs]) => !complete.has(id) && refs.every((ref) => complete.has(ref)))
      .map(([id]) => id);
    levels.push(level);
    for (const id of level) complete.add(id);
  }
  return levels;
}
