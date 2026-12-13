import { spawn } from 'node:child_process';

/**
 * What a migration command receives to find the database: `DATABASE_URL`, the same parts in
 * `DATABASE_HOST`, `_PORT`, `_USER`, `_PASSWORD` and `_NAME`, and the libpq variables (`PGHOST`…)
 * for a PostgreSQL URL.
 */
export function migrationEnv(url: string): Record<string, string> {
  const parsed = URL.canParse(url) ? new URL(url) : undefined;
  if (parsed === undefined) return { DATABASE_URL: url };
  const [user, password, name] = [parsed.username, parsed.password, parsed.pathname.slice(1)].map(
    decodeURIComponent,
  );
  const parts = {
    DATABASE_HOST: parsed.hostname,
    DATABASE_PORT: parsed.port,
    DATABASE_USER: user ?? '',
    DATABASE_PASSWORD: password ?? '',
    DATABASE_NAME: name ?? '',
  };
  const postgres = parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:';
  return {
    DATABASE_URL: url,
    ...parts,
    ...(postgres
      ? {
          PGHOST: parts.DATABASE_HOST,
          PGPORT: parts.DATABASE_PORT,
          PGUSER: parts.DATABASE_USER,
          PGPASSWORD: parts.DATABASE_PASSWORD,
          PGDATABASE: parts.DATABASE_NAME,
        }
      : {}),
  };
}

const failure = (message: string) =>
  Object.assign(new Error(message), { code: 'migration_failed' });

/**
 * Runs a migration command on the host against a database that is up, and resolves when it exits 0.
 * The command gets {@link migrationEnv}; aborting the signal stops it.
 *
 * @throws An error with code `migration_failed` when it cannot start or exits otherwise.
 */
export function runMigration(
  command: readonly string[],
  url: string,
  signal: AbortSignal,
): Promise<void> {
  const [program, ...args] = command;
  if (program === undefined) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, {
      stdio: 'inherit',
      signal,
      env: { ...process.env, ...migrationEnv(url) },
    });
    child.once('error', (error) => reject(failure(error.message)));
    child.once('exit', (code) =>
      code === 0 ? resolve() : reject(failure(`Migration command exited with code ${code}`)),
    );
  });
}
