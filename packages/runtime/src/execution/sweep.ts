import { Effect } from 'effect';
import { reapOrphans } from '../containers';
import type { Capabilities } from '../resources';

/** Containers a dead run left behind; whatever goes wrong here never fails the session. */
export function sweepOrphans({ containers }: Capabilities) {
  return containers
    ? Effect.ignore(
        Effect.tryPromise(() => reapOrphans(containers, { signal: AbortSignal.timeout(10_000) })),
      )
    : Effect.void;
}
