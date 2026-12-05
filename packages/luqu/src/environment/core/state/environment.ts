import { handle, LuquError } from '@luqu/runtime';
import type { Environment, Handle, Ref, Resource } from '@luqu/runtime';
import type { State } from './entries';
import { ownSettings } from './settings';

export function repoint(
  inputs: Resource['inputs'],
  replaced: ReadonlyMap<object, string>,
): Resource['inputs'] {
  const result: Record<string, string | Ref> = {};
  for (const [key, value] of Object.entries(inputs)) {
    if (typeof value === 'string' || !('resource' in value)) {
      result[key] = value;
      continue;
    }
    const binding = replaced.get(value.resource);
    result[key] =
      binding === undefined ? value : { type: 'luqu.ref', binding, output: value.output };
  }
  return result;
}

export function isResource(value: unknown): value is Resource {
  return (
    typeof value === 'object' &&
    value !== null &&
    'provider' in value &&
    'inputs' in value &&
    'kind' in value
  );
}

/** Evaluates every resource definition, giving each the handles of the resources declared before it. */
export function environment(state: State): Environment {
  const handles: Record<string, Handle> = {};
  const result: Record<string, Resource> = {};
  const replaced = new Map<object, string>();
  let copied = false;
  for (const [name, entry] of state.entries) {
    if (entry.kind !== 'resource') continue;
    const built = entry.build({ ...handles });
    if (!isResource(built))
      throw new LuquError(
        'invalid_binding',
        `Binding "${name}" is a resource but its factory returned something else; pass { scope } to bind a value`,
      );
    replaced.set(built, name);
    const own = ownSettings(entry);
    const carries = Object.keys(own).length > 0;
    copied ||= carries;
    result[name] = carries ? { ...built, ...own } : built;
    handles[name] = handle(name);
  }
  if (copied) {
    for (const [name, resource] of Object.entries(result)) {
      result[name] = { ...resource, inputs: repoint(resource.inputs, replaced) };
    }
  }
  return result;
}
