import ts from 'typescript';

export type Helper = 'route' | 'index' | 'layout' | 'prefix';

export function expression(node: ts.Expression): ts.Expression {
  while (
    ts.isSatisfiesExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isParenthesizedExpression(node)
  )
    node = node.expression;
  return node;
}

function literal(node: ts.Expression | undefined): string | undefined {
  return node && ts.isStringLiteral(node) ? node.text : undefined;
}

function validRouteFile(file: string | undefined): boolean {
  return (
    Boolean(file) &&
    !file?.startsWith('/') &&
    !file?.includes('\\') &&
    !file?.split('/').includes('..')
  );
}

function validOptionValue(name: string, value: ts.Expression, helper: Helper): boolean {
  if (name === 'id') return ts.isStringLiteral(expression(value));
  return (
    helper === 'route' &&
    (name === 'index' || name === 'caseSensitive') &&
    expression(value).kind === ts.SyntaxKind.FalseKeyword
  );
}

function validOptions(node: ts.Expression, helper: Helper): boolean {
  const options = expression(node);
  if (!ts.isObjectLiteralExpression(options)) return false;
  const seen = new Set<string>();
  for (const property of options.properties) {
    if (!ts.isPropertyAssignment(property)) return false;
    const name = property.name;
    if (!ts.isIdentifier(name) && !ts.isStringLiteral(name)) return false;
    if (seen.has(name.text) || !validOptionValue(name.text, property.initializer, helper))
      return false;
    seen.add(name.text);
  }
  return true;
}

function childrenArgument(args: ts.NodeArray<ts.Expression>, helper: Helper, first: number) {
  if (helper === 'prefix') return args.length === 2 ? { children: args[1] } : undefined;
  if (args.length > first + (helper === 'index' ? 1 : 2)) return undefined;
  const optionOrChildren = args[first];
  if (!optionOrChildren) return { children: undefined };
  if (helper !== 'index' && ts.isArrayLiteralExpression(expression(optionOrChildren)))
    return args.length === first + 1 ? { children: optionOrChildren } : undefined;
  if (!validOptions(optionOrChildren, helper)) return undefined;
  return { children: args[first + 1] };
}

export function callArguments(call: ts.CallExpression, helper: Helper) {
  const args = call.arguments;
  const hasPath = helper === 'route' || helper === 'prefix';
  const path = hasPath ? literal(args[0]) : '';
  const file = helper === 'prefix' ? undefined : literal(args[hasPath ? 1 : 0]);
  if (path === undefined || (helper !== 'prefix' && !validRouteFile(file))) return undefined;
  const children = childrenArgument(args, helper, helper === 'route' ? 2 : 1);
  return children && { path, file, ...children };
}
