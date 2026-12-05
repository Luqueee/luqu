import { spawn } from 'node:child_process';
import { LuquError } from '@luqu/runtime';

/** Runs the migration command with the template's URL in `DATABASE_URL`. */
export function migrate(command: readonly string[], url: string, signal: AbortSignal) {
  const [program, ...args] = command;
  if (program === undefined) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const child = spawn(program, args, {
      stdio: 'inherit',
      signal,
      env: { ...process.env, DATABASE_URL: url },
    });
    child.once('error', (error) => reject(new LuquError('migration_failed', error.message)));
    child.once('exit', (code) =>
      code === 0
        ? resolve()
        : reject(new LuquError('migration_failed', `Migration command exited with code ${code}`)),
    );
  });
}
