import { lstat, readdir } from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type {
  FrontendAdapter,
  WebDiscoveryAdapter,
  WebDiscoveryContext,
  WebDiscoveryDiagnostic,
  WebEvidence,
} from '@luqu/discovery';
import { detectVersion, executeWebAnalysis, exists } from './detection';
import { planStart } from './start-plan';

function pattern(parts: readonly string[]): { pattern: string; parameters: string[] } | undefined {
  const segments: string[] = [];
  const parameters: string[] = [];
  for (const part of parts) {
    if (/^\([a-zA-Z0-9_-]+\)$/.test(part)) continue;
    const dynamic = /^\[([a-zA-Z_][a-zA-Z0-9_]*)\]$/.exec(part);
    if (dynamic?.[1]) {
      if (parameters.includes(dynamic[1])) return undefined;
      parameters.push(dynamic[1]);
      segments.push(`:${dynamic[1]}`);
    } else if (/^[a-zA-Z0-9_-]+$/.test(part)) segments.push(part);
    else return undefined;
  }
  return { pattern: `/${segments.join('/')}`, parameters };
}

interface WalkState {
  readonly context: WebDiscoveryContext;
  readonly evidence: WebEvidence[];
  readonly diagnostics: WebDiscoveryDiagnostic[];
}

function emitPage(state: WalkState, file: string, parts: readonly string[]): void {
  const route = pattern(parts);
  if (!route) {
    state.diagnostics.push({
      code: 'UNSUPPORTED_SEGMENT',
      message: 'Unsupported App Router segment',
      source: file,
    });
    return;
  }
  state.evidence.push({
    kind: 'route',
    subject: route.pattern,
    value: { ...route, file },
    provenance: { kind: 'static', source: file },
  });
}

async function walkEntry(
  state: WalkState,
  entry: Dirent,
  directory: string,
  parts: readonly string[],
): Promise<void> {
  const child = join(directory, entry.name);
  const file = relative(state.context.cwd, child).split(sep).join('/');
  if (entry.isSymbolicLink()) {
    state.diagnostics.push({
      code: 'SYMLINK',
      message: 'Symbolic links are not analyzed',
      source: file,
    });
    return;
  }
  if (entry.isDirectory()) {
    if (entry.name.startsWith('_')) return;
    const next = [...parts, entry.name];
    if (!pattern(next))
      state.diagnostics.push({
        code: 'UNSUPPORTED_SEGMENT',
        message: 'Unsupported App Router segment',
        source: file,
      });
    else await walk(state, child, next);
    return;
  }
  if (/^page\.(?:js|jsx|ts|tsx)$/.test(entry.name)) return emitPage(state, file, parts);
  if (entry.name.startsWith('page.'))
    state.diagnostics.push({
      code: 'UNSUPPORTED_PAGE',
      message: 'Page file extension is not analyzed',
      source: file,
    });
}

async function walk(state: WalkState, directory: string, parts: readonly string[]): Promise<void> {
  state.context.signal.throwIfAborted();
  const stat = await lstat(directory);
  const source = relative(state.context.cwd, directory).split(sep).join('/');
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    state.diagnostics.push({
      code: 'UNSUPPORTED_DIRECTORY',
      message: 'Route directory is not a regular directory',
      source,
    });
    return;
  }
  for (const entry of (await readdir(directory, { withFileTypes: true })).toSorted((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    state.context.signal.throwIfAborted();
    await walkEntry(state, entry, directory, parts);
  }
}

async function discover(context: WebDiscoveryContext) {
  const evidence: WebEvidence[] = [];
  const diagnostics: WebDiscoveryDiagnostic[] = [];
  const roots = (
    await Promise.all(
      ['app', 'src/app'].map(async (root) => ({
        root,
        found: await exists(join(context.cwd, root)),
      })),
    )
  ).filter((item) => item.found);
  if (roots.length !== 1)
    diagnostics.push({
      code: roots.length ? 'AMBIGUOUS_ROOT' : 'MISSING_ROOT',
      message: 'Expected exactly one app or src/app route root',
    });
  else if (roots[0])
    await walk({ context, evidence, diagnostics }, join(context.cwd, roots[0].root), []);
  for (const name of [
    'next.config.js',
    'next.config.mjs',
    'next.config.cjs',
    'next.config.ts',
    'next.config.mts',
    'next.config.cts',
    'middleware.ts',
    'middleware.js',
    'src/middleware.ts',
    'src/middleware.js',
    'pages',
    'src/pages',
  ]) {
    if (await exists(join(context.cwd, name)))
      diagnostics.push({
        code: 'UNANALYZED_CONFIGURATION',
        message: 'Configuration or routing may change effective routes',
        source: name,
      });
  }
  return { evidence, diagnostics };
}

/** Static evidence for the verified Next.js App Router subset. */
export function nextAppRouter(): WebDiscoveryAdapter & FrontendAdapter {
  return {
    id: 'next-app-router',
    level: 'N1',
    planStart,
    detect: (context) =>
      executeWebAnalysis(context, (value) => detectVersion(value, 'next', '15.5.9')),
    discover: (context) => executeWebAnalysis(context, discover),
  };
}
