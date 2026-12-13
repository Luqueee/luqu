import type { Environment, Handle, Ref, Resource } from './model';

/**
 * Creates a typed stand-in for the resource that is, or will be, bound under `binding`.
 *
 * @typeParam O - The outputs the bound resource exposes; checked by {@link ref}.
 * @param binding - The key in the environment.
 * @returns A handle to pass to {@link ref}. It carries no runtime state.
 * @example
 * ```ts
 * const db = handle<{ url: string }>('db');
 * service({ command: ['./api'], env: { DATABASE_URL: ref(db, 'url') }, ready: { type: 'http', path: '/health' } });
 * ```
 */
export function handle<O extends Record<string, string>>(binding: string): Handle<O> {
  return { type: 'tinfra.handle', binding };
}

/**
 * Makes a resource depend on an output of another one.
 *
 * Pass the resource itself to point at that exact object, or a {@link handle} to point at whatever
 * is bound under that name when the environment is planned.
 *
 * @param target - The resource, or a handle to it.
 * @param output - An output name the resource declares; a misspelled name does not compile.
 * @returns A reference to use as an input (`env` value) of another resource. Its value is
 * resolved only after the target is ready, and the target is started first.
 * @example
 * ```ts
 * const db = postgres();
 * const api = service({ command: ['./api'], env: { DATABASE_URL: ref(db, 'url') }, ready: { type: 'http', path: '/' } });
 * ```
 */
export function ref<O extends Record<string, string>, C, K extends keyof NoInfer<O> & string>(
  target: Resource<O, C> | Handle<O>,
  output: K,
): Ref<K> {
  if ('binding' in target) return { type: 'tinfra.ref', binding: target.binding, output };
  return { type: 'tinfra.ref', resource: target, output };
}

/** The environment key a reference points at, if the environment contains it. */
export function refTarget(
  input: Ref,
  ids: ReadonlyMap<object, string>,
  environment: Environment,
): string | undefined {
  if ('binding' in input)
    return Object.hasOwn(environment, input.binding) ? input.binding : undefined;
  return ids.get(input.resource);
}
