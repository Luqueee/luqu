import ts from 'typescript';

export type Guard = {
  readonly variable: string;
  readonly nonEmpty: boolean;
  readonly optional?: boolean;
  readonly array?: boolean;
};

function typeGuard(node: ts.Expression): string | undefined {
  if (
    !ts.isBinaryExpression(node) ||
    node.operatorToken.kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken
  )
    return undefined;
  if (
    ts.isTypeOfExpression(node.left) &&
    ts.isIdentifier(node.left.expression) &&
    ts.isStringLiteral(node.right) &&
    node.right.text === 'string'
  )
    return node.left.expression.text;
  return undefined;
}

function rejectsEmpty(node: ts.Expression, variable: string): boolean {
  return (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
    ts.isIdentifier(node.left) &&
    node.left.text === variable &&
    ts.isStringLiteral(node.right) &&
    node.right.text === ''
  );
}

function negatedCall(node: ts.Expression): ts.CallExpression | undefined {
  if (
    !ts.isPrefixUnaryExpression(node) ||
    node.operator !== ts.SyntaxKind.ExclamationToken ||
    !ts.isCallExpression(node.operand)
  )
    return undefined;
  return node.operand;
}

function memberCall(call: ts.CallExpression, receiver: string, method: string): boolean {
  return (
    ts.isPropertyAccessExpression(call.expression) &&
    ts.isIdentifier(call.expression.expression) &&
    call.expression.expression.text === receiver &&
    call.expression.name.text === method &&
    call.arguments.length === 1
  );
}

function arrayCall(node: ts.Expression, checker: ts.TypeChecker): string | undefined {
  const call = negatedCall(node);
  if (
    !call ||
    !memberCall(call, 'Array', 'isArray') ||
    !ts.isPropertyAccessExpression(call.expression)
  )
    return undefined;
  if (
    checker
      .getSymbolAtLocation(call.expression.expression)
      ?.declarations?.some((declaration) => !declaration.getSourceFile().isDeclarationFile)
  )
    return undefined;
  const argument = call.arguments[0];
  return argument && ts.isIdentifier(argument) ? argument.text : undefined;
}

function stringTest(test: ts.ConciseBody, parameter: ts.ParameterDeclaration): boolean {
  return (
    ts.isIdentifier(parameter.name) &&
    ts.isBinaryExpression(test) &&
    test.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
    ts.isTypeOfExpression(test.left) &&
    ts.isIdentifier(test.left.expression) &&
    test.left.expression.text === parameter.name.text &&
    ts.isStringLiteral(test.right) &&
    test.right.text === 'string'
  );
}

function stringCallback(callback: ts.ArrowFunction): boolean {
  if (callback.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword))
    return false;
  const parameter = callback.parameters[0];
  return (
    !!parameter &&
    !parameter.initializer &&
    !parameter.dotDotDotToken &&
    stringTest(callback.body, parameter)
  );
}

function stringElements(node: ts.Expression, variable: string): boolean {
  const call = negatedCall(node);
  if (!call || !memberCall(call, variable, 'every')) return false;
  const callback = call.arguments[0];
  if (!callback || !ts.isArrowFunction(callback) || callback.parameters.length !== 1) return false;
  return stringCallback(callback);
}

function optionalGuard(node: ts.BinaryExpression): Guard | undefined {
  const variable = typeGuard(node.right);
  const left = node.left;
  if (
    variable &&
    ts.isBinaryExpression(left) &&
    left.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken &&
    ts.isIdentifier(left.left) &&
    left.left.text === variable &&
    ts.isIdentifier(left.right) &&
    left.right.text === 'undefined'
  )
    return { variable, nonEmpty: false, optional: true };
  return undefined;
}

export function readGuard(node: ts.Expression, checker: ts.TypeChecker): Guard | undefined {
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
    const array = arrayCall(node.left, checker);
    if (array && stringElements(node.right, array))
      return { variable: array, nonEmpty: false, array: true };
    const variable = typeGuard(node.left);
    return variable && rejectsEmpty(node.right, variable)
      ? { variable, nonEmpty: true }
      : undefined;
  }
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
  )
    return optionalGuard(node);
  const variable = typeGuard(node);
  return variable ? { variable, nonEmpty: false } : undefined;
}
