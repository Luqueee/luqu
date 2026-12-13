import type ts from 'typescript';

export class ExpressSourceError extends Error {
  override readonly name = 'ExpressSourceError';

  constructor(
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export function sourceError(code: string, node: ts.Node, message: string): ExpressSourceError {
  const file = node.getSourceFile();
  const at = file.getLineAndCharacterOfPosition(node.getStart(file));
  return new ExpressSourceError(
    code,
    `${file.fileName}:${at.line + 1}:${at.character + 1}: ${message}`,
  );
}
