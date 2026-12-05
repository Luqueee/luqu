import { randomUUID } from 'node:crypto';
import { LuquError } from '@luqu/runtime';
import type { Isolation } from '@luqu/runtime';
import type { Client } from 'pg';
import { quote, urlOf, withAdmin } from './admin';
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

async function check(client: Client): Promise<void> {
  const version = await client.query<{ n: number }>(
    `SELECT current_setting('server_version_num')::int AS n`,
  );
  if ((version.rows[0]?.n ?? 0) < minimumVersion)
    throw new LuquError(
      'isolation_unsupported',
      'Isolating a database needs PostgreSQL 13 or later',
    );
  const role = await client.query<{ ok: boolean }>(
    `SELECT rolcreatedb OR rolsuper AS ok FROM pg_roles WHERE rolname = current_user`,
  );
  if (role.rows[0]?.ok !== true)
    throw new LuquError(
      'isolation_unsupported',
      'The database role needs the CREATEDB privilege to isolate tests',
    );
}

/** Drops every database whose name starts with `prefix`, forcing their connections closed. */
async function sweep(server: string, prefix: string, signal: AbortSignal): Promise<void> {
  await withAdmin(server, signal, async (client) => {
    const found = await client.query<{ datname: string }>(
      'SELECT datname FROM pg_database WHERE starts_with(datname, $1)',
      [prefix],
    );
    for (const { datname } of found.rows)
      await client.query(`DROP DATABASE IF EXISTS ${quote(datname)} WITH (FORCE)`);
  });
}

/** The URLs of the copies that still exist: the ones kept after a failure, or left by a dead worker. */
async function remaining(server: string, prefix: string, template: string): Promise<string[]> {
  return withAdmin(server, AbortSignal.timeout(30_000), async (client) => {
    const found = await client.query<{ datname: string }>(
      'SELECT datname FROM pg_database WHERE starts_with(datname, $1) AND datname <> $2 ORDER BY datname',
      [prefix, template],
    );
    return found.rows.map(({ datname }) => urlOf(server, datname));
  });
}

async function create(client: Client, name: string, template?: string): Promise<void> {
  try {
    await client.query(
      `CREATE DATABASE ${quote(name)}${template === undefined ? '' : ` TEMPLATE ${quote(template)}`}`,
    );
  } catch (error) {
    if (typeof error === 'object' && error !== null && Reflect.get(error, 'code') === busy)
      throw new LuquError(
        'isolation_unsupported',
        'The template database must have no other connections while it is copied',
        { cause: error },
      );
    throw error;
  }
}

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
      try {
        await withAdmin(server, signal, async (client) => {
          await check(client);
          await create(client, template);
        });
        if (command) await migrate(command, urlOf(server, template), signal);
      } catch (error) {
        await sweep(server, prefix, AbortSignal.timeout(30_000)).catch(() => {});
        throw error;
      }
      return {
        outputs: { ...outputs, template },
        release: ({ signal: cleanup }) => sweep(server, prefix, cleanup),
        kept: () => remaining(server, prefix, template),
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
      await withAdmin(server, signal, (client) => create(client, name, template));
      const shared = Object.entries(outputs).filter(([key]) => key !== 'template');
      return {
        outputs: { ...Object.fromEntries(shared), url: urlOf(server, name) },
        keep: () => urlOf(server, name),
        release: ({ signal: cleanup }) =>
          withAdmin(server, cleanup, async (client) => {
            await client.query(`DROP DATABASE IF EXISTS ${quote(name)} WITH (FORCE)`);
          }),
      };
    },
  };
}
