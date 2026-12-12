import type { ColumnType, DatabaseSchema } from '../../../runtime/databases';
import type { Client } from 'pg';

type Column = {
  table_name: string;
  column_name: string;
  data_type: string;
  is_nullable: string;
  column_default?: string | null;
  is_identity?: string;
  identity_generation?: string | null;
  is_generated?: string;
};
type Key = { table_name: string; column_name: string };

function columnType(type: string): ColumnType {
  if (['smallint', 'integer', 'real', 'double precision'].includes(type)) return 'number';
  if (type === 'boolean') return 'boolean';
  if (['json', 'jsonb', 'ARRAY'].includes(type)) return 'json';
  if (['date', 'timestamp without time zone', 'timestamp with time zone'].includes(type))
    return 'date';
  if (type === 'bytea') return 'bytes';
  // pg returns bigint and numeric as strings; unknown types retain their textual representation.
  return 'string';
}

type Tables = Map<
  string,
  {
    columns: Map<string, { type: ColumnType; nullable: boolean; default?: true; generated?: true }>;
    primaryKey: string[];
  }
>;

function addColumn(tables: Tables, column: Column): void {
  let table = tables.get(column.table_name);
  if (!table) {
    table = { columns: new Map(), primaryKey: [] };
    tables.set(column.table_name, table);
  }
  // `GENERATED ALWAYS` identities and generated expressions cannot be set; defaults, serials and
  // `BY DEFAULT` identities can be omitted.
  const generated = column.is_generated === 'ALWAYS' || column.identity_generation === 'ALWAYS';
  const hasDefault = typeof column.column_default === 'string' || column.is_identity === 'YES';
  table.columns.set(column.column_name, {
    type: columnType(column.data_type),
    nullable: column.is_nullable === 'YES',
    ...(generated ? { generated: true as const } : hasDefault ? { default: true as const } : {}),
  });
}

/** Reads base tables, columns and primary keys of a PostgreSQL schema over an open connection. */
export async function readCatalog(
  client: Pick<Client, 'query'>,
  schema: string,
): Promise<DatabaseSchema> {
  const columns = await client.query<Column>(
    `SELECT c.table_name, c.column_name, c.data_type, c.is_nullable, c.column_default,
      c.is_identity, c.identity_generation, c.is_generated
    FROM information_schema.columns c JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = $1 AND c.table_schema NOT IN ('pg_catalog', 'information_schema')
      AND t.table_type = 'BASE TABLE' ORDER BY c.table_name, c.column_name`,
    [schema],
  );
  const keys = await client.query<Key>(
    `SELECT k.table_name, k.column_name
    FROM information_schema.table_constraints t JOIN information_schema.key_column_usage k
      ON k.constraint_catalog = t.constraint_catalog AND k.constraint_schema = t.constraint_schema
      AND k.constraint_name = t.constraint_name AND k.table_name = t.table_name
    WHERE t.table_schema = $1 AND t.table_schema NOT IN ('pg_catalog', 'information_schema')
      AND t.constraint_type = 'PRIMARY KEY' ORDER BY k.table_name, k.ordinal_position`,
    [schema],
  );
  const tables: Tables = new Map();
  for (const column of columns.rows) addColumn(tables, column);
  for (const key of keys.rows) tables.get(key.table_name)?.primaryKey.push(key.column_name);
  return Object.fromEntries(
    [...tables].map(([name, table]) => [
      name,
      {
        columns: Object.fromEntries(table.columns),
        primaryKey: table.primaryKey,
      },
    ]),
  );
}
