import { spawn } from 'node:child_process';
import { Effect } from 'effect';
import { LuquError } from '../../resources';

/**
 * Runs the migration command with the template's URL in `DATABASE_URL`. Interrupting the program
 * stops the child.
 */
export function migrate(command: readonly string[], url: string) {
  const [program, ...args] = command;
  if (program === undefined) return Effect.void;
  return Effect.callback<void, LuquError>((resume) => {
    const stop = new AbortController();
    const child = spawn(program, args, {
      stdio: 'inherit',
      signal: stop.signal,
      env: { ...process.env, DATABASE_URL: url },
    });
    child.once('error', (error) =>
      resume(Effect.fail(new LuquError('migration_failed', error.message))),
    );
    child.once('exit', (code) =>
      resume(
        code === 0
          ? Effect.void
          : Effect.fail(
              new LuquError('migration_failed', `Migration command exited with code ${code}`),
            ),
      ),
    );
    return Effect.sync(() => stop.abort());
  });
}
