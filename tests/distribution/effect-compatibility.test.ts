import { expect, it } from '@effect/vitest';
import { Context, Effect, Layer, Schema } from 'effect';

class GreetingError extends Schema.TaggedError<GreetingError>()('GreetingError', {
  message: Schema.String,
}) {}

class Greeter extends Context.Service<
  Greeter,
  {
    readonly greet: (name: string) => Effect.Effect<string, GreetingError>;
  }
>()('@tinfra/test/Greeter') {}

class Person extends Schema.Class<Person>('Person')({ name: Schema.String }) {}

const GreeterTest = Layer.succeed(Greeter, {
  greet: (name) =>
    name.length > 0
      ? Effect.succeed(`Hello, ${name}`)
      : Effect.fail(new GreetingError({ message: 'A name is required' })),
});

it.effect('composes Effect 4 services, schemas, typed errors, layers, and scoped cleanup', () =>
  Effect.gen(function* () {
    let acquired = 0;
    let released = 0;
    const decoded = Schema.decodeUnknownSync(Person)({ name: 'Ada' });
    const greeting = yield* Effect.scoped(
      Effect.gen(function* () {
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            acquired += 1;
            return 'resource';
          }),
          () =>
            Effect.sync(() => {
              released += 1;
            }),
        );
        return yield* Effect.provide(
          Greeter.use((greeter) => greeter.greet(decoded.name)),
          GreeterTest,
        );
      }),
    );
    const failure = yield* Effect.flip(
      Effect.provide(
        Greeter.use((greeter) => greeter.greet('')),
        GreeterTest,
      ),
    );

    expect(greeting).toBe('Hello, Ada');
    expect(failure).toBeInstanceOf(GreetingError);
    expect(failure.message).toBe('A name is required');
    expect(acquired).toBe(1);
    expect(released).toBe(1);
  }),
);
