import type ts from 'typescript';

export type { FastifySourceConfig, FastifySourceOptions } from '@luqu/discovery';

export interface FastifyRoute {
  readonly registration: ts.CallExpression;
  readonly options?: ts.ObjectLiteralExpression;
}
