import ts from 'typescript';
import type { JsonValue } from '../../../../protocols/contracts/json-schema';
type FastifyFail = (node: ts.Node, message: string) => never;

type Context = {
  readonly checker: ts.TypeChecker;
  readonly fail: FastifyFail;
  readonly active: Set<ts.Declaration>;
};

export function unwrap(node: ts.Expression): ts.Expression {
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node)
  )
    node = node.expression;
  return node;
}

function topLevelConst(
  declaration: ts.Declaration | undefined,
): declaration is ts.VariableDeclaration & { initializer: ts.Expression } {
  if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer)
    return false;
  const list = declaration.parent;
  return (
    ts.isVariableDeclarationList(list) &&
    !!(list.flags & ts.NodeFlags.Const) &&
    ts.isVariableStatement(list.parent) &&
    ts.isSourceFile(list.parent.parent)
  );
}

export function resolveExpression(node: ts.Expression, context: Context): ts.Expression {
  node = unwrap(node);
  if (!ts.isIdentifier(node)) return node;
  let symbol = ts.isShorthandPropertyAssignment(node.parent)
    ? context.checker.getShorthandAssignmentValueSymbol(node.parent)
    : context.checker.getSymbolAtLocation(node);
  if (symbol && symbol.flags & ts.SymbolFlags.Alias)
    symbol = context.checker.getAliasedSymbol(symbol);
  const declaration = symbol?.valueDeclaration;
  if (!topLevelConst(declaration)) return context.fail(node, 'Expected a top-level const literal');
  if (context.active.has(declaration)) return context.fail(node, 'Cyclic const reference');
  context.active.add(declaration);
  return declaration.initializer;
}

export function propertyName(property: ts.ObjectLiteralElementLike, fail: FastifyFail): string {
  if (!property.name || ts.isComputedPropertyName(property.name))
    return fail(property.name ?? property, 'Computed or unsupported key');
  if (
    ts.isIdentifier(property.name) ||
    ts.isStringLiteral(property.name) ||
    ts.isNumericLiteral(property.name)
  )
    return property.name.text;
  return fail(property.name, 'Unsupported property key');
}

export function properties(
  node: ts.ObjectLiteralExpression,
  fail: FastifyFail,
): readonly { readonly name: string; readonly value: ts.Expression; readonly node: ts.Node }[] {
  return node.properties.map((property) => {
    if (ts.isSpreadAssignment(property)) return fail(property, 'Spread is not supported');
    const name = propertyName(property, fail);
    if (ts.isPropertyAssignment(property))
      return { name, value: property.initializer, node: property.name };
    if (ts.isShorthandPropertyAssignment(property) && !property.objectAssignmentInitializer)
      return { name, value: property.name, node: property.name };
    return fail(property, 'Expected a literal property');
  });
}

function objectValue(node: ts.ObjectLiteralExpression, context: Context, depth: number): JsonValue {
  const result: Record<string, JsonValue> = {};
  for (const property of properties(node, context.fail)) {
    if (Object.hasOwn(result, property.name))
      context.fail(property.node, `Duplicate key ${property.name}`);
    if (property.name === '$id') context.fail(property.node, '$id is not supported');
    if (property.name === 'nullable') context.fail(property.node, 'nullable is not supported');
    const value = evaluate(property.value, context, depth + 1);
    if (property.name === '$ref' && (typeof value !== 'string' || !value.startsWith('#/')))
      context.fail(property.value, 'Only local #/ $ref is supported');
    Object.defineProperty(result, property.name, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return result;
}

function numberValue(node: ts.Expression, fail: FastifyFail): number | undefined {
  let value: number;
  if (ts.isNumericLiteral(node)) value = Number(node.text);
  else if (
    ts.isPrefixUnaryExpression(node) &&
    (node.operator === ts.SyntaxKind.MinusToken || node.operator === ts.SyntaxKind.PlusToken) &&
    ts.isNumericLiteral(node.operand)
  )
    value = Number(node.operand.text) * (node.operator === ts.SyntaxKind.MinusToken ? -1 : 1);
  else return undefined;
  if (!Number.isFinite(value)) return fail(node, 'Expected a finite number');
  return value;
}

function arrayValue(node: ts.ArrayLiteralExpression, context: Context, depth: number): JsonValue {
  return node.elements.map((element) => {
    if (ts.isSpreadElement(element) || ts.isOmittedExpression(element))
      return context.fail(element, 'Array spread or omission is not supported');
    return evaluate(element, context, depth + 1);
  });
}

function keywordValue(node: ts.Expression): boolean | null | undefined {
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  return undefined;
}

function evaluate(node: ts.Expression, context: Context, depth: number): JsonValue {
  if (depth > 64) return context.fail(node, 'Schema exceeds maximum depth');
  node = unwrap(node);
  if (ts.isIdentifier(node)) {
    const active = new Set(context.active);
    return evaluate(
      resolveExpression(node, { ...context, active }),
      { ...context, active },
      depth + 1,
    );
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  const number = numberValue(node, context.fail);
  if (number !== undefined) return number;
  const keyword = keywordValue(node);
  if (keyword !== undefined) return keyword;
  if (ts.isArrayLiteralExpression(node)) return arrayValue(node, context, depth);
  if (ts.isObjectLiteralExpression(node)) return objectValue(node, context, depth);
  return context.fail(
    node,
    'Expected a JSON literal (calls and template substitutions are not supported)',
  );
}

export function literal(
  node: ts.Expression,
  checker: ts.TypeChecker,
  fail: FastifyFail,
): JsonValue {
  return evaluate(node, { checker, fail, active: new Set() }, 0);
}

export function objectExpression(
  node: ts.Expression,
  checker: ts.TypeChecker,
  fail: FastifyFail,
): ts.ObjectLiteralExpression {
  const context: Context = { checker, fail, active: new Set() };
  for (let depth = 0; depth <= 64; depth++) {
    node = unwrap(node);
    if (ts.isObjectLiteralExpression(node)) return node;
    if (!ts.isIdentifier(node)) return fail(node, 'Expected an object literal');
    node = resolveExpression(node, context);
  }
  return fail(node, 'Schema exceeds maximum depth');
}
