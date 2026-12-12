import type ts from 'typescript';

export type { FastifySourceOptions } from '../../core';
export class FastifySourceError extends Error {
  override readonly name = 'FastifySourceError';
  constructor(
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
export function sourceError(code: string, node: ts.Node, message: string): FastifySourceError {
  const file = node.getSourceFile();
  const at = file.getLineAndCharacterOfPosition(node.getStart(file));
  return new FastifySourceError(
    code,
    `${file.fileName}:${at.line + 1}:${at.character + 1}: ${message}`,
  );
}

export interface FastifyRoute {
  readonly registration: ts.CallExpression;
  readonly options?: ts.ObjectLiteralExpression;
}
