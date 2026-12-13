import { Effect, Result } from 'effect';
import { attempt, closeLifetime, run } from '../lifetime';
import type { Lifetime } from '../lifetime';
import type { State } from '../state';
import type { CloseOptions, ScopeKind } from '../../types';
import type { ScopedPlan } from '../hosting';
import type { SessionOutputs } from '../../types';

export type Values = Map<string, unknown>;

/** The untyped half of a scope; `tinfra.ts` gives it its public type. */
export interface Open {
  readonly kind: ScopeKind;
  readonly state: State;
  readonly all: Values;
  readonly plan: ScopedPlan;
  readonly outputs: SessionOutputs;
  readonly names: readonly string[];
  readonly children: Set<Open>;
  fail(options: CloseOptions): void;
  close(options?: CloseOptions): Promise<void>;
}

export interface Parts {
  readonly kind: ScopeKind;
  readonly state: State;
  readonly all: Values;
  readonly plan: ScopedPlan;
  readonly outputs: SessionOutputs;
  readonly names: readonly string[];
  readonly lifetime: Lifetime;
  readonly parent?: Open;
}

export function assemble(parts: Parts): Open {
  const children = new Set<Open>();
  let closed: Promise<void> | undefined;
  const open: Open = {
    kind: parts.kind,
    state: parts.state,
    all: parts.all,
    plan: parts.plan,
    outputs: parts.outputs,
    names: parts.names,
    children,
    fail(options) {
      parts.lifetime.failed = options;
      parts.parent?.fail(options);
    },
    close(options) {
      if (options?.failed) open.fail(options);
      closed ??= run(
        Effect.gen(function* () {
          parts.parent?.children.delete(open);
          for (const child of children) {
            const result = yield* Effect.result(attempt(() => child.close()));
            if (Result.isFailure(result)) parts.lifetime.errors.push(result.failure.cause);
          }
          yield* closeLifetime(parts.lifetime);
        }),
      );
      return closed;
    },
  };
  parts.parent?.children.add(open);
  return open;
}
