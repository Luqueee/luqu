import type ts from 'typescript';
import type { JsonValue } from '@luqu/contracts';

export type { ExpressSourceConfig, ExpressSourceOptions } from '@luqu/discovery';

export interface ExpressProject {
  readonly root: string;
  readonly entry: ts.SourceFile;
  readonly files: readonly ts.SourceFile[];
  readonly checker: ts.TypeChecker;
}

export type ExpressHandler = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;

export interface ExpressRoute {
  readonly handler: ExpressHandler;
  readonly registration: ts.CallExpression;
  readonly jsonParser: boolean;
}

export interface ExpressSchema {
  readonly schema: JsonValue;
  readonly node: ts.Node;
}

export type ExpressResponse = ExpressSchema & { readonly status: number };

export interface ExpressWire {
  readonly body?: ExpressSchema;
  readonly query: readonly (ExpressSchema & {
    readonly name: string;
    readonly required: boolean;
    readonly array: boolean;
  })[];
  readonly responses: readonly ExpressResponse[];
}
