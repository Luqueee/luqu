import type { ConstraintInfo, ConstraintKind } from '../../../runtime/databases';

const kinds: Readonly<Record<string, ConstraintKind>> = {
  '23505': 'unique',
  '23503': 'foreignKey',
  '23502': 'notNull',
  '23514': 'check',
};

/** A connection failure that never carries the URL or the credentials of the server. */
export const refused = () => new Error('Postgres client connection failed');

/** Recognizes the integrity errors of PostgreSQL by their SQLSTATE code. */
export function constraint(error: unknown): ConstraintInfo | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const kind = kinds[String(Reflect.get(error, 'code'))];
  if (kind === undefined) return undefined;
  const column: unknown = Reflect.get(error, 'column');
  return typeof column === 'string' ? { kind, column } : { kind };
}
