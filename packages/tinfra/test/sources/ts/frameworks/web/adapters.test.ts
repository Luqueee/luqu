import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { ProjectFilesPort } from '../../../../../src/sources/core';
import { expect, it } from 'vitest';
import { resolveWebDiscovery } from '../../../../../src/sources/core';
import { nextAppRouter, reactRouterFramework } from '../../../../../src/sources/frameworks/web';

function project(packageName: string, version: string) {
  const cwd = mkdtempSync(join(tmpdir(), 'tinfra-web-routes-'));
  const put = (path: string, text: string) => {
    const target = join(cwd, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  };
  put('package.json', JSON.stringify({ dependencies: { [packageName]: version } }));
  put(`node_modules/${packageName}/package.json`, JSON.stringify({ name: packageName, version }));
  const options = { cwd, signal: new AbortController().signal, levelCap: 'N1' } as const;
  return { cwd, put, options, close: () => rmSync(cwd, { force: true, recursive: true }) };
}

it('discovers grouped and parameterized App Router pages, not API handlers', async () => {
  const p = project('next', '15.5.9');
  try {
    p.put('app/page.tsx', 'export default function Page() { return null }');
    p.put('app/(account)/users/[id]/page.tsx', 'export default function Page() { return null }');
    p.put('app/api/users/route.ts', 'export function GET() {}');
    const result = await resolveWebDiscovery([nextAppRouter()], p.options);
    expect(result.level).toBe('N1');
    expect(result.evidence.map((fact) => fact.subject).toSorted()).toEqual(['/', '/users/:id']);
    expect(result.evidence.find((fact) => fact.subject === '/users/:id')?.value).toEqual({
      pattern: '/users/:id',
      parameters: ['id'],
      file: 'app/(account)/users/[id]/page.tsx',
    });
    expect(result.fingerprints).toEqual([{ adapter: 'next-app-router', fingerprint: undefined }]);
    expect(result.diagnostics).toEqual([]);
  } finally {
    p.close();
  }
});

it('ignores private App Router directories and their nested subtrees', async () => {
  const p = project('next', '15.5.9');
  try {
    p.put('app/_private/page.tsx', 'export default 1');
    p.put('app/_private/[[...slug]]/page.tsx', 'export default 1');
    p.put('app/users/_private/nested/page.tsx', 'export default 1');
    p.put('app/(_group)/[_id]/page.tsx', 'export default 1');
    p.put('app/users/page.tsx', 'export default 1');
    p.put('app/users/[[...slug]]/page.tsx', 'export default 1');
    const result = await resolveWebDiscovery([nextAppRouter()], p.options);
    expect(result.evidence.map((fact) => fact.subject).toSorted()).toEqual(['/:_id', '/users']);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: 'UNSUPPORTED_SEGMENT',
        source: 'app/users/[[...slug]]',
      }),
    ]);
  } finally {
    p.close();
  }
});

it('reports unsupported Next segments, root ambiguity, config and symbolic links', async () => {
  const p = project('next', '15.5.9');
  try {
    p.put('app/[[...slug]]/page.tsx', 'export default 1');
    p.put('app/(first)/x/page.tsx', 'export default 1');
    p.put('app/(second)/x/page.tsx', 'export default 1');
    p.put('next.config.ts', 'export default { basePath: "/custom" }');
    symlinkSync(join(p.cwd, 'app/(first)'), join(p.cwd, 'app/link'));
    const result = await resolveWebDiscovery([nextAppRouter()], p.options);
    expect(result.diagnostics.map((item) => item.code)).toEqual(
      expect.arrayContaining(['UNSUPPORTED_SEGMENT', 'SYMLINK', 'UNANALYZED_CONFIGURATION']),
    );
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]?.evidence).toHaveLength(2);
    p.put('src/app/page.tsx', 'export default 1');
    const ambiguous = await resolveWebDiscovery([nextAppRouter()], p.options);
    expect(ambiguous.evidence).toEqual([]);
    expect(ambiguous.diagnostics.map((item) => item.code)).toContain('AMBIGUOUS_ROOT');
  } finally {
    p.close();
  }
});

it('discovers literal React Router helpers and nested route parameters', async () => {
  const p = project('react-router', '7.14.2');
  try {
    p.put(
      'app/routes.ts',
      `import { type RouteConfig, index, route as r, layout, prefix } from '@react-router/dev/routes';
      export default [index('home.tsx'), layout('shell.tsx', [
        prefix('users', [r(':id', 'user.tsx', [r('posts/:postId', 'post.tsx')])])
      ])] satisfies RouteConfig;`,
    );
    const result = await resolveWebDiscovery([reactRouterFramework()], p.options);
    expect(result.level).toBe('N1');
    expect(result.evidence.map((fact) => fact.subject)).toEqual(['/']);
    expect(result.diagnostics.map((item) => item.code)).toContain('UNSUPPORTED_ROUTE');
    p.put(
      'app/routes.ts',
      `import { type RouteConfig, index, route as r, layout, prefix } from '@react-router/dev/routes';
      export default [index('home.tsx'), layout('shell.tsx', [
        ...prefix('users', [r(':id', 'user.tsx', [r('posts/:postId', 'post.tsx')])])
      ])] satisfies RouteConfig;`,
    );
    const supported = await resolveWebDiscovery([reactRouterFramework()], p.options);
    expect(supported.evidence.map((fact) => fact.subject)).toEqual([
      '/',
      '/users/:id',
      '/users/:id/posts/:postId',
    ]);
    expect(supported.evidence[2]?.value).toEqual({
      pattern: '/users/:id/posts/:postId',
      parameters: ['id', 'postId'],
      file: 'app/post.tsx',
    });
    expect(supported.diagnostics).toEqual([]);
  } finally {
    p.close();
  }
});

it('diagnoses dynamic expressions, untrusted helpers, options and framework configuration', async () => {
  const p = project('react-router', '7.14.2');
  try {
    p.put('react-router.config.ts', 'export default { appDirectory: "custom" }');
    p.put(
      'app/routes.ts',
      `import { route, index } from '@react-router/dev/routes';
      const name = 'users';
      export default [route(name, 'x.tsx'), route('x?', 'x.tsx'),
        route('valid', 'x.tsx', { id: dynamic }), other('x', 'x.tsx'), ...extra,
        index('index.tsx')];`,
    );
    const result = await resolveWebDiscovery([reactRouterFramework()], p.options);
    expect(result.evidence.map((fact) => fact.subject)).toEqual(['/']);
    expect(result.diagnostics.filter((item) => item.code === 'UNSUPPORTED_ROUTE')).toHaveLength(5);
    expect(result.diagnostics.map((item) => item.code)).toContain('UNANALYZED_CONFIGURATION');
  } finally {
    p.close();
  }
});

it('supports verified React Router 8 options and nested literal routes without guessing', async () => {
  const p = project('react-router', '8.4.0');
  try {
    p.put(
      'app/routes.ts',
      `import { route, index, layout, prefix } from '@react-router/dev/routes';
      export default [
        index('home.tsx', { id: 'home' }),
        layout('shell.tsx', { id: 'shell' }, [
          route(':locale/dash', 'dash.tsx', { id: 'dash', index: false, caseSensitive: false }, [
            index('dashboard.tsx', { id: 'dashboard' }),
            ...prefix('users', [route(':id', 'user.tsx', [route('edit', 'edit.tsx')])]),
            ...dynamic.flatMap(value => [route(value, 'dynamic.tsx')]),
          ]),
        ]),
        route('bad', 'bad.tsx', { caseSensitive: true }),
        route('bad-index', 'bad.tsx', { index: true }),
        route('spread', 'bad.tsx', { ...options }),
        route('computed', 'bad.tsx', { [key]: 'id' }),
        route('unknown', 'bad.tsx', { extra: 'value' }),
        route('children', 'bad.tsx', { id: 'children' }, dynamic),
      ];`,
    );
    const result = await resolveWebDiscovery([reactRouterFramework()], p.options);
    expect(result.level).toBe('N1');
    expect(result.evidence.map((fact) => fact.subject)).toEqual([
      '/',
      '/:locale/dash',
      '/:locale/dash',
      '/:locale/dash/users/:id',
      '/:locale/dash/users/:id/edit',
    ]);
    expect(result.diagnostics.filter((item) => item.code === 'UNSUPPORTED_ROUTE')).toHaveLength(7);
    expect(result.diagnostics.every((item) => item.source?.startsWith('app/routes.ts:'))).toBe(
      true,
    );
  } finally {
    p.close();
  }
});

it('rejects other React Router versions', async () => {
  const p = project('react-router', '8.4.1');
  try {
    p.put(
      'app/routes.ts',
      `import { index } from '@react-router/dev/routes'; export default [index('home.tsx')];`,
    );
    const result = await resolveWebDiscovery([reactRouterFramework()], p.options);
    expect(result.level).toBeUndefined();
    expect(result.evidence).toEqual([]);
    expect(result.diagnostics.map((item) => item.code)).toContain('UNSUPPORTED_VERSION');
  } finally {
    p.close();
  }
});

it('does not claim unknown or uninstalled framework versions', async () => {
  const p = project('next', '15.5.8');
  try {
    p.put('app/page.tsx', 'export default 1');
    const result = await resolveWebDiscovery([nextAppRouter()], p.options);
    expect(result.level).toBeUndefined();
    expect(result.evidence).toEqual([]);
    expect(result.diagnostics.map((item) => item.code)).toContain('UNSUPPORTED_VERSION');
  } finally {
    p.close();
  }
});

it('discovers Next routes only from the bounded file list and reports omissions', async () => {
  const contents: Record<string, string> = {
    'package.json': JSON.stringify({ dependencies: { next: '15.5.9' } }),
    'node_modules/next/package.json': JSON.stringify({ name: 'next', version: '15.5.9' }),
  };
  const files: ProjectFilesPort = {
    paths: ['package.json', 'node_modules/next/package.json', 'app/page.tsx', 'app/[id]/page.tsx'],
    skipped: () => ['app/deep/page.tsx (maxDepth)'],
    read: async (path) => contents[path],
  };
  const result = await resolveWebDiscovery([nextAppRouter()], {
    cwd: '/nonexistent-bounded-project',
    files,
    signal: new AbortController().signal,
    levelCap: 'N1',
  });
  expect(result.evidence.map((fact) => fact.subject)).toEqual(['/', '/:id']);
  expect(result.diagnostics.map((item) => item.code)).toEqual([
    'PROJECT_FILE_SKIPPED',
    'INCOMPLETE_COVERAGE',
  ]);
});

it('discovers React Router routes through the same bounded file port', async () => {
  const contents: Record<string, string> = {
    'package.json': JSON.stringify({ dependencies: { 'react-router': '7.14.2' } }),
    'node_modules/react-router/package.json': JSON.stringify({
      name: 'react-router',
      version: '7.14.2',
    }),
    'app/routes.ts': `import { route } from '@react-router/dev/routes'; export default [route('users', 'users.tsx')];`,
  };
  const files: ProjectFilesPort = {
    paths: ['package.json', 'node_modules/react-router/package.json', 'app/routes.ts'],
    skipped: () => [],
    read: async (path) => contents[path],
  };
  const result = await resolveWebDiscovery([reactRouterFramework()], {
    cwd: '/nonexistent-bounded-project',
    files,
    signal: new AbortController().signal,
    levelCap: 'N1',
  });
  expect(result.evidence.map((fact) => fact.subject)).toEqual(['/users']);
  expect(result.diagnostics).toEqual([]);
});

it('does not infer an installed framework version from a declaration or skipped files', async () => {
  const files: ProjectFilesPort = {
    paths: ['package.json', 'app/page.tsx'],
    skipped: () => ['node_modules (excluded directory)'],
    read: async (path) =>
      path === 'package.json' ? JSON.stringify({ dependencies: { next: '15.5.9' } }) : undefined,
  };
  const result = await resolveWebDiscovery([nextAppRouter()], {
    cwd: '/nonexistent-bounded-project',
    files,
    signal: new AbortController().signal,
    levelCap: 'N1',
  });
  expect(result.level).toBeUndefined();
  expect(result.diagnostics.map((item) => item.code)).toEqual([
    'UNVERIFIED_VERSION',
    'PROJECT_FILE_SKIPPED',
    'INCOMPLETE_COVERAGE',
  ]);
  expect(result.diagnostics[0]?.message).toContain('installed version is unknown');
});
