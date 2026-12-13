import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { readRouteSchema } from '../../../../../src/sources/frameworks/fastify/schema';

function read(source: string, imported = '') {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-fastify-schema-'));
  try {
    const entry = join(root, 'entry.ts');
    writeFileSync(entry, source);
    writeFileSync(join(root, 'shared.ts'), imported);
    const program = ts.createProgram([entry], {
      noLib: true,
      module: ts.ModuleKind.CommonJS,
      moduleResolution: ts.ModuleResolutionKind.Node10,
    });
    const file = program.getSourceFile(entry);
    if (!file) throw new Error('Missing source');
    let options: ts.ObjectLiteralExpression | undefined;
    function visit(node: ts.Node): void {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'post'
      ) {
        const arg = node.arguments[1];
        if (arg && ts.isObjectLiteralExpression(arg)) options = arg;
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
    return readRouteSchema(options, program.getTypeChecker(), (node, message) => {
      throw new Error(`${message} [${node.getText()}]`);
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

it('reads literal and imported schemas, aliases, documentation and sorted responses', () => {
  const result = read(
    `import { schema } from './shared'; app.post('/x', { schema }, handler);`,
    `const field = { type: 'string' } as const; export const schema = { query: { type: 'object', properties: { name: field } }, body: { type: 'object' }, response: { '201': field, 200: { $ref: '#/definitions/Foo' } }, tags: ['x'], summary: 'ok', description: 'test', deprecated: false } as const;`,
  );
  expect(result.querystring?.schema).toEqual({
    type: 'object',
    properties: { name: { type: 'string' } },
  });
  expect(result.body?.schema).toEqual({ type: 'object' });
  expect(result.responses.map((response) => response.status)).toEqual([200, 201]);
  expect(result.responses[0]?.schema).toEqual({ $ref: '#/definitions/Foo' });
});

it('reads inline schemas', () => {
  const result = read(
    `app.post('/x', { schema: { params: { type: 'object' }, headers: { type: 'object' }, querystring: { type: 'object' }, response: { 204: { type: 'null' } } } }, handler);`,
  );
  expect(result.params?.schema).toEqual({ type: 'object' });
  expect(result.headers?.schema).toEqual({ type: 'object' });
  expect(result.querystring?.schema).toEqual({ type: 'object' });
  expect(result.responses[0]?.status).toBe(204);
});

it.each([
  ['{ ...other }', 'Spread', '...other'],
  ['{ [key]: 1 }', 'Computed', '[key]'],
  ['make()', 'object literal', 'make()'],
  ['{ body: { type: `x${y}` } }', 'template', '`x${y}`'],
  ['value', 'const', 'value', 'let value = {};'],
  ['a', 'Cyclic', 'a', 'const a = b; const b = a;'],
  [
    '{ body: { type: ' + '['.repeat(70) + '0' + ']'.repeat(70) + ' } }',
    'depth',
    '['.repeat(6) + '0' + ']'.repeat(6),
  ],
  ["{ response: { '2xx': {} } }", 'status', "'2xx'"],
  ['{ response: { default: {} } }', 'status', 'default'],
  ["{ response: { 200: {}, '200': {} } }", 'Duplicate', "'200'"],
  ['{ response: { 199: {} } }', 'status', '199'],
  ['{ response: { 600: {} } }', 'status', '600'],
  ['{ query: {}, querystring: {} }', 'query', 'querystring'],
  ['{ security: [] }', 'security', 'security'],
  ["{ body: { $ref: 'external' } }", 'local', "'external'"],
  ['{ body: { nullable: true } }', 'nullable', 'nullable'],
  ['42', 'object literal', '42'],
])('rejects invalid schema %s', (schema, cause, offending, declaration = '') => {
  expect(() => read(`${declaration} app.post('/x', { schema: ${schema} }, handler);`)).toThrow(
    new RegExp(`${cause}.*\\[${offending.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]`, 'i'),
  );
});
