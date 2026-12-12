import assert from 'node:assert/strict';
import { Effect, Exit, Scope } from 'effect';
import lq from './luqu.config';

if (!process.env.LUQU_NESTLET_INPUT) throw new Error('Set LUQU_NESTLET_INPUT for the KVM smoke.');

const session = Effect.acquireRelease(
  Effect.tryPromise(() => lq.start(['api'])),
  (running) => Effect.promise(() => running[Symbol.asyncDispose]()),
);

function greeting(url: string) {
  return Effect.tryPromise(async (signal) => {
    const response = await fetch(url, { signal, redirect: 'error' });
    assert.equal(response.status, 200);
    assert.equal(await response.json(), 'hello from Luqu');
  });
}

const smoke = Effect.gen(function* () {
  const firstScope = yield* Effect.acquireRelease(Scope.make(), (scope) =>
    Scope.close(scope, Exit.void),
  );
  const [first, second] = yield* Effect.all(
    [Effect.provideService(session, Scope.Scope, firstScope), session],
    { concurrency: 2 },
  );
  assert.notEqual(new URL(first.api.url).port, new URL(second.api.url).port);
  yield* greeting(first.api.url);
  yield* greeting(second.api.url);
  yield* Scope.close(firstScope, Exit.void);
  yield* Effect.tryPromise(() => assert.rejects(fetch(first.api.url)));
  yield* greeting(second.api.url);
  return second.api.url;
});

const lastUrl = await Effect.runPromise(Effect.scoped(smoke));
await assert.rejects(fetch(lastUrl));
console.log('Parallel KVM sessions used distinct HTTP endpoints and released both.');
