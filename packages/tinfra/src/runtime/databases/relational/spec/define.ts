import { ConstraintViolation } from '../errors';
import type { RelationalConnection, RelationalDriver } from '../driver';
import type { RelationalDriverSpec } from './model';
import { countQuery, insertQuery, selectQuery } from './sql';

/**
 * Turns the spec of a technology into the driver the client uses.
 *
 * @typeParam Conn - The native connection of the technology.
 * @param spec - What the technology provides.
 * @returns A driver whose connections build statements from the dialect and close once.
 * @remarks A broken integrity rule fails with a {@link ConstraintViolation}; every other failure
 * keeps the message of the technology.
 */
export function defineRelationalDriver<Conn>(spec: RelationalDriverSpec<Conn>): RelationalDriver {
  return {
    async connect(outputs, options) {
      const native = await spec.connect(outputs, options);
      let closed = false;
      const guard = async <A>(table: string, operation: () => Promise<A>) => {
        try {
          return await operation();
        } catch (cause) {
          const info = spec.constraint?.(cause);
          throw info ? new ConstraintViolation(info.kind, table, info.column, cause) : cause;
        }
      };
      const run = (table: string, query: Parameters<typeof spec.query>[1]) =>
        guard(table, () => spec.query(native, query));
      const connection: RelationalConnection = {
        catalog: () => spec.catalog(native),
        select: (statement) => run(statement.table, selectQuery(spec.dialect, statement)),
        async count(statement) {
          const [row] = await run(statement.table, countQuery(spec.dialect, statement));
          const count = Number(Reflect.get(Object(row), 'count'));
          if (!Number.isInteger(count))
            throw new Error(`Count failed for table ${statement.table}`);
          return count;
        },
        async insert(statement) {
          const custom = spec.insert;
          if (custom) return guard(statement.table, () => custom(native, statement));
          return (await run(statement.table, insertQuery(spec.dialect, statement)))[0];
        },
        async [Symbol.asyncDispose]() {
          if (closed) return;
          closed = true;
          await spec.close(native);
        },
      };
      return connection;
    },
  };
}
