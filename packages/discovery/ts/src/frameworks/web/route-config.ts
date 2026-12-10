import ts from 'typescript';
import type {
  FrontendAdapter,
  WebDiscoveryAdapter,
  WebDiscoveryContext,
  WebDiscoveryDiagnostic,
  WebEvidence,
} from '@luqu/discovery';
import {
  detectVersion,
  executeWebAnalysis,
  exists,
  isRegularDirectory,
  projectFileDiagnostics,
  readOptional,
} from './detection';
import { callArguments, expression, type Helper } from './route-arguments';
import { planStart } from './start-plan';
const source = 'app/routes.ts';
interface State {
  readonly helpers: ReadonlyMap<string, Helper>;
  readonly evidence: WebEvidence[];
  readonly diagnostics: WebDiscoveryDiagnostic[];
  readonly file: ts.SourceFile;
}

function diagnostic(state: State, node: ts.Node, message: string): void {
  const line = state.file.getLineAndCharacterOfPosition(node.getStart(state.file)).line + 1;
  state.diagnostics.push({ code: 'UNSUPPORTED_ROUTE', message, source: `${source}:${line}` });
}

function segmentPath(
  prefix: string,
  value: string,
): { pattern: string; parameters: string[] } | undefined {
  if (value.startsWith('/') || value.endsWith('/') || value.includes('\\') || value.includes('//'))
    return undefined;
  const joined = [prefix, value].filter(Boolean).join('/');
  const parameters: string[] = [];
  for (const part of joined.split('/').filter(Boolean)) {
    const dynamic = /^:([a-zA-Z_][a-zA-Z0-9_]*)$/.exec(part);
    if (dynamic?.[1]) {
      if (parameters.includes(dynamic[1])) return undefined;
      parameters.push(dynamic[1]);
    } else if (!/^[a-zA-Z0-9_-]+$/.test(part)) return undefined;
  }
  return { pattern: `/${joined}`, parameters };
}

function entries(state: State, node: ts.Expression, prefix: string): void {
  const array = expression(node);
  if (!ts.isArrayLiteralExpression(array))
    return diagnostic(state, node, 'Route list must be a literal array');
  for (const entry of array.elements) {
    const spread = ts.isSpreadElement(entry);
    const call = spread ? entry.expression : entry;
    if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) {
      diagnostic(state, entry, 'Dynamic or unsupported route entry');
      continue;
    }
    const helper = state.helpers.get(call.expression.text);
    if (!helper || (helper === 'prefix') !== spread) {
      diagnostic(state, entry, 'Route helper is unsupported or prefix is not spread');
      continue;
    }
    analyze(state, call, helper, prefix);
  }
}

function isHelper(name: string): name is Helper {
  return ['route', 'index', 'layout', 'prefix'].includes(name);
}

function analyze(state: State, call: ts.CallExpression, helper: Helper, prefix: string): void {
  const parsed = callArguments(call, helper);
  if (!parsed)
    return diagnostic(
      state,
      call,
      'Route arguments must use supported literal paths, files and options',
    );
  const { path, file, children } = parsed;
  const route = segmentPath(prefix, path);
  if (!route) return diagnostic(state, call, 'Unsupported or ambiguous route path');
  if (children && !ts.isArrayLiteralExpression(expression(children)))
    return diagnostic(state, call, 'Route children must be a literal array');
  if (helper === 'route' || helper === 'index') {
    state.evidence.push({
      kind: 'route',
      subject: route.pattern,
      value: { ...route, file: `app/${file}` },
      provenance: { kind: 'static', source },
    });
  }
  if (children) entries(state, children, route.pattern.slice(1));
}

function helperBindings(statement: ts.Statement): ts.NamedImports | undefined {
  if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
    return undefined;
  if (
    statement.moduleSpecifier.text !== '@react-router/dev/routes' ||
    statement.importClause?.isTypeOnly
  )
    return undefined;
  const bindings = statement.importClause?.namedBindings;
  return bindings && ts.isNamedImports(bindings) ? bindings : undefined;
}

function importedHelpers(file: ts.SourceFile): Map<string, Helper> {
  const helpers = new Map<string, Helper>();
  for (const statement of file.statements) {
    const bindings = helperBindings(statement);
    if (!bindings) continue;
    for (const item of bindings.elements) {
      if (item.isTypeOnly) continue;
      const name = (item.propertyName ?? item.name).text;
      if (isHelper(name)) helpers.set(item.name.text, name);
    }
  }
  return helpers;
}

function analyzeConfig(text: string) {
  const evidence: WebEvidence[] = [];
  const diagnostics: WebDiscoveryDiagnostic[] = [];
  const transpiled = ts.transpileModule(text, {
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.ESNext },
  });
  if (transpiled.diagnostics?.some((item) => item.category === ts.DiagnosticCategory.Error)) {
    diagnostics.push({
      code: 'INVALID_ROUTES',
      message: 'Cannot parse route configuration',
      source,
    });
    return { evidence, diagnostics, valid: false };
  }
  const file = ts.createSourceFile(source, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const state: State = { file, evidence, diagnostics, helpers: importedHelpers(file) };
  const exports = file.statements
    .filter(ts.isExportAssignment)
    .filter((item) => !item.isExportEquals);
  if (exports.length !== 1 || !exports[0])
    diagnostics.push({
      code: 'AMBIGUOUS_ROUTES',
      message: 'Expected one default route configuration',
      source,
    });
  else entries(state, exports[0].expression, '');
  return { evidence, diagnostics, valid: true };
}

async function discover(context: WebDiscoveryContext) {
  if (!(await isRegularDirectory(context, 'app')))
    return {
      evidence: [],
      diagnostics: [
        {
          code: 'UNSUPPORTED_DIRECTORY',
          message: 'Expected a regular app directory',
          source: 'app',
        },
        ...projectFileDiagnostics(context.files),
      ],
    };
  const text = await readOptional(context, source);
  if (!text)
    return {
      evidence: [],
      diagnostics: [
        { code: 'MISSING_ROUTES', message: 'Expected a readable app/routes.ts', source },
        ...projectFileDiagnostics(context.files),
      ],
    };
  const { evidence, diagnostics, valid } = analyzeConfig(text);
  if (!valid)
    return { evidence, diagnostics: [...diagnostics, ...projectFileDiagnostics(context.files)] };
  for (const config of [
    'react-router.config.ts',
    'react-router.config.js',
    'react-router.config.mjs',
  ]) {
    if (await exists(context, config))
      diagnostics.push({
        code: 'UNANALYZED_CONFIGURATION',
        message: 'Framework configuration may change route roots or behavior',
        source: config,
      });
  }
  diagnostics.push(...projectFileDiagnostics(context.files));
  return { evidence, diagnostics };
}

/** Static evidence for the verified React Router Framework subset. */
export function reactRouterFramework(): WebDiscoveryAdapter & FrontendAdapter {
  return {
    id: 'react-router-framework',
    level: 'N1',
    planStart,
    detect: (context) =>
      executeWebAnalysis(context, (value) =>
        detectVersion(value, 'react-router', ['7.14.2', '8.4.0']),
      ),
    discover: (context) => executeWebAnalysis(context, discover),
  };
}
