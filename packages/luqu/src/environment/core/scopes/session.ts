import { Effect, Exit, Scope } from 'effect';
import type { Environment } from '@luqu/runtime';
import { acquire, attach } from '../hosting';
import { attempt, closeLifetime, disposeOf, own, run, SessionError } from '../lifetime';
import type { Lifetime } from '../lifetime';
import { closure, environment } from '../state';
import type { State } from '../state';
import type { StartOptions } from '../../types';
import { fill } from './values';
import type { Open, Values } from './open';

export function withClients(
  state: State,
  resources: Environment,
  outputs: Readonly<Record<string, Readonly<Record<string, string>>>>,
  lifetime: Lifetime,
) {
  return Effect.gen(function* () {
    const all: Values = new Map();
    for (const [name, ownOutputs] of Object.entries(outputs)) {
      const entry = state.entries.get(name);
      const resource = resources[name];
      if (entry?.kind !== 'resource' || !entry.client || entry.isolate || !resource) {
        all.set(name, ownOutputs);
        continue;
      }
      const clientFactory = entry.client;
      const client = yield* own(
        lifetime,
        attempt(() => clientFactory(ownOutputs, resource)),
        disposeOf,
      );
      all.set(name, { ...ownOutputs, client });
    }
    return all;
  });
}

/** The session scope: acquires the resources the names need and builds the session values. */
export async function openSession(
  state: State,
  names: readonly string[],
  options: StartOptions,
): Promise<Open> {
  const program = Effect.gen(function* () {
    const lifetime: Lifetime = { scope: yield* Scope.make(), errors: [] };
    return yield* Effect.gen(function* () {
      const { needed, resources } = yield* Effect.try({
        try: () => ({ needed: closure(state, names), resources: environment(state) }),
        catch: (cause) => new SessionError({ cause }),
      });
      const acquired = yield* own(
        lifetime,
        attempt(async () =>
          options.outputs
            ? attach(resources, needed.resources, options.outputs)
            : acquire(resources, needed.resources, {
                capabilities: state.capabilities,
                ...(options.signal ? { signal: options.signal } : {}),
                ...(options.onProgress ? { onProgress: options.onProgress } : {}),
              }),
        ),
        (value) => value.release(),
      );
      const all = yield* withClients(state, resources, acquired.outputs, lifetime);
      return yield* fill({ kind: 'session', state, all, names, lifetime }, needed.values);
    }).pipe(
      Effect.onExit((exit) =>
        Exit.isFailure(exit) ? Effect.asVoid(Effect.result(closeLifetime(lifetime))) : Effect.void,
      ),
    );
  });
  return run(program, options.signal);
}
