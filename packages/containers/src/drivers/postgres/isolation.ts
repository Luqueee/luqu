import { randomUUID } from 'node:crypto';
import { Effect } from 'effect';
import { LuquError } from '@luqu/runtime';
import type { Isolation } from '@luqu/runtime';
import type { Client } from 'pg';
import { adminClient, quote, settle, urlOf } from './admin';
import { migrate } from './migrate';

const minimumVersion = 130000;
const busy = '55006';
const tag = (id: string) => id.replaceAll('-', '').slice(0, 16);

function url(outputs: Readonly<Record<string, string>>): string {
  const value = outputs['url'];
  if (value === undefined)
    throw new LuquError('missing_output', 'A PostgreSQL resource needs a url');
  return value;
}

const query = <R extends object>(client: Client, text: string, values?: unknown[]) =>
  Effect.tryPromise({
    try: () => client.query<R>(text, values),
    catch: (cause) => cause,
  });

const unsupported = (message: string) =>
  Effect.fail(new LuquError('isolation_unsupported', message));

const check = (client: Client) =>
  Effect.gen(function* () {
    const version = yield* query<{ n: number }>(
      client,
      `SELECT current_setting('server_version_num')::int AS n`,
    );
    if ((version.rows[0]?.n ?? 0) < minimumVersion)
      return yield* unsupported('Isolating a database needs PostgreSQL 13 or later');
    const role = yield* query<{ ok: boolean }>(
      client,
      `SELECT rolcreatedb OR rolsuper AS ok FROM pg_roles WHERE rolname = current_user`,
    );
    if (role.rows[0]?.ok !== true)
      return yield* unsupported('The database role needs the CREATEDB privilege to isolate tests');
    return undefined;
  });

const create = (client: Client, name: string, template?: string) =>
  query(
    client,
    `CREATE DATABASE ${quote(name)}${template === undefined ? '' : ` TEMPLATE ${quote(template)}`}`,
  ).pipe(
    Effect.catch((error) =>
      typeof error === 'object' && error !== null && Reflect.get(error, 'code') === busy
        ? Effect.fail(
            new LuquError(
              'isolation_unsupported',
              'The template database must have no other connections while it is copied',
              { cause: error },
            ),
          )
        : Effect.fail(error),
    ),
  );

const names = (client: Client, prefix: string, template?: string) =>
  query<{ datname: string }>(
    client,
    template === undefined
      ? 'SELECT datname FROM pg_database WHERE starts_with(datname, $1)'
      : 'SELECT datname FROM pg_database WHERE starts_with(datname, $1) AND datname <> $2 ORDER BY datname',
    template === undefined ? [prefix] : [prefix, template],
  ).pipe(Effect.map(({ rows }) => rows.map(({ datname }) => datname)));

const drop = (client: Client, name: string) =>
  query(client, `DROP DATABASE IF EXISTS ${quote(name)} WITH (FORCE)`);

/** Drops every database whose name starts with `prefix`, forcing their connections closed. */
const sweep = (server: string, prefix: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const admin = yield* adminClient(server);
      for (const name of yield* names(admin, prefix)) yield* drop(admin, name);
    }),
  );

/** The URLs of the copies that still exist: the ones kept after a failure, or left by a dead worker. */
const remaining = (server: string, prefix: string, template: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const admin = yield* adminClient(server);
      const found = yield* names(admin, prefix, template);
      return found.map((name) => urlOf(server, name));
    }),
  ).pipe(Effect.timeout('30 seconds'));

const prepareTemplate = (server: string, prefix: string, command?: readonly string[]) => {
  const template = `${prefix}template`;
  const build = Effect.gen(function* () {
    yield* Effect.scoped(
      Effect.gen(function* () {
        const admin = yield* adminClient(server);
        yield* check(admin);
        yield* create(admin, template);
      }),
    );
    if (command) yield* migrate(command, urlOf(server, template));
  });
  // A half-built template is removed before the original failure is reported.
  return build.pipe(
    Effect.onError(() => sweep(server, prefix).pipe(Effect.timeout('30 seconds'), Effect.ignore)),
  );
};

/**
 * Gives each test or test file its own PostgreSQL database, copied from a template that Luqu
 * migrates once per session; see `Resource.isolation`.
 *
 * @param command - The migration command to run on the template, if the project declared one.
 * @returns The isolation port of a PostgreSQL resource.
 * @remarks Every database it creates starts with `luqu_<session>_`, so everything left behind by a
 * worker that died is dropped when the session ends. Needs PostgreSQL 13 or later and a role that
 * may create databases. Messages never include the connection URL.
 */
export function postgresIsolation(command?: readonly string[]): Isolation {
  return {
    keeps: true,
    async prepare(outputs, { session, signal }) {
      const server = url(outputs);
      const prefix = `luqu_${tag(session)}_`;
      const template = `${prefix}template`;
      await settle(prepareTemplate(server, prefix, command), signal);
      return {
        outputs: { ...outputs, template },
        release: ({ signal: cleanup }) => settle(sweep(server, prefix), cleanup),
        kept: () => settle(remaining(server, prefix, template)),
      };
    },
    async fork(outputs, { signal }) {
      const server = url(outputs);
      const template = outputs['template'];
      if (template === undefined)
        throw new LuquError(
          'missing_output',
          'The host did not prepare this database for isolation',
        );
      const name = `${template.slice(0, -'template'.length)}${randomUUID().replaceAll('-', '').slice(0, 12)}`;
      await settle(
        Effect.scoped(
          Effect.flatMap(adminClient(server), (admin) => create(admin, name, template)),
        ),
        signal,
      );
      const shared = Object.entries(outputs).filter(([key]) => key !== 'template');
      return {
        outputs: { ...Object.fromEntries(shared), url: urlOf(server, name) },
        keep: () => urlOf(server, name),
        release: ({ signal: cleanup }) =>
          settle(
            Effect.scoped(Effect.flatMap(adminClient(server), (admin) => drop(admin, name))),
            cleanup,
          ).then(() => undefined),
      };
    },
  };
}
