import type { ConstraintInfo, ConstraintKind } from '../../../runtime/databases';

const kinds: Readonly<Record<string, ConstraintKind>> = {
  ER_DUP_ENTRY: 'unique',
  ER_NO_REFERENCED_ROW_2: 'foreignKey',
  ER_ROW_IS_REFERENCED_2: 'foreignKey',
  ER_BAD_NULL_ERROR: 'notNull',
  ER_CHECK_CONSTRAINT_VIOLATED: 'check',
};

/** A connection failure that never carries the URL or the credentials of the server. */
export const refused = () => new Error('MySQL client connection failed');

/** Recognizes the integrity errors of MySQL by their error code. */
export function constraint(error: unknown): ConstraintInfo | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const kind = kinds[String(Reflect.get(error, 'code'))];
  if (kind === undefined) return undefined;
  // Only a null violation names its column, in the message: "Column 'x' cannot be null".
  const message = String(Reflect.get(error, 'sqlMessage') ?? '');
  const column = kind === 'notNull' ? /Column '(.+)' cannot be null/.exec(message)?.[1] : undefined;
  return column === undefined ? { kind } : { kind, column };
}
