import type {
  relationalClient,
  relationalSchemaSource,
  runRelationalDriverConformance,
  CountStatement,
  Insert,
  InsertStatement,
  RelationalConformanceCheck,
  RelationalConformanceOptions,
  RelationalConnection,
  RelationalDriver,
  SelectStatement,
} from '@luqu/runtime';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

export type DatabaseExports = [
  typeof relationalClient,
  typeof relationalSchemaSource,
  typeof runRelationalDriverConformance,
  RelationalConformanceCheck,
  RelationalConformanceOptions,
  RelationalConnection,
  RelationalDriver,
  CountStatement,
  SelectStatement,
  InsertStatement,
];

type Users = {
  readonly columns: {
    readonly id: { readonly type: 'number'; readonly nullable: false; readonly default: true };
    readonly name: { readonly type: 'string'; readonly nullable: false };
  };
  readonly primaryKey: readonly ['id'];
};
// A column with a database default is optional; one without is required.
export const insertShape: Same<
  Insert<Users>,
  { readonly name: string; readonly id?: number }
> = true;
