import { TinfraError } from '../../../resources';
import type { Environment } from '../../../resources';
import type { SessionOutputs } from '../../types';

async function verify(name: string, resource: Environment[string], outputs: SessionOutputs) {
  const expect = resource.expect;
  if (!expect) return undefined;
  const why = expect.reason === undefined ? '' : `: ${expect.reason}`;
  try {
    if (await expect.used(outputs[name] ?? {})) return undefined;
  } catch (cause) {
    return new TinfraError(
      'expectation_failed',
      `Could not check that binding "${name}" was used${why}`,
      { cause },
    );
  }
  return new TinfraError(
    'expectation_failed',
    `Binding "${name}" was expected to be used during the session, but it was not${why}`,
  );
}

/**
 * Runs the `expect.used` checks of the started resources, in declaration order, and fails with
 * every binding that was not used. Nothing is printed except the binding name and its own reason.
 */
async function verifyUsed(environment: Environment, outputs: SessionOutputs) {
  const failures: TinfraError[] = [];
  for (const [name, resource] of Object.entries(environment)) {
    const failure = await verify(name, resource, outputs);
    if (failure) failures.push(failure);
  }
  const [only] = failures;
  if (failures.length > 1)
    throw new AggregateError(
      failures,
      `Bindings expected to be used were not: ${failures.length} failed`,
    );
  if (only) throw only;
}

/**
 * Checks `expect` after the tests and before `close` (skipped when `failed`: the run already
 * failed), so the probe can still reach the resources. Everything is released even when a check
 * fails; then what failed is thrown, the checks and the release together in one `AggregateError`.
 */
export async function closeChecked(
  environment: Environment,
  outputs: SessionOutputs,
  failed: boolean,
  close: () => Promise<void>,
) {
  const unused = failed
    ? undefined
    : await verifyUsed(environment, outputs).then(
        () => undefined,
        (error: unknown) => ({ error }),
      );
  const released = await close().then(
    () => undefined,
    (error: unknown) => ({ error }),
  );
  if (unused && released)
    throw new AggregateError(
      [released.error, unused.error],
      'Expectations failed and cleanup failed',
    );
  if (released) throw released.error;
  if (unused) throw unused.error;
}
