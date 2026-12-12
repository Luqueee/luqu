import { expect, it } from 'vitest';
import { runWorkspaceRuntimeConformance } from '../../../src/infrastructure/workspaces';
import type { WorkspaceRuntime } from '../../../src/infrastructure/workspaces';

function runtime(options: { sharedPort?: boolean; ignoresCancellation?: boolean }) {
  let next = 4000;
  const fake: WorkspaceRuntime<null> = {
    kind: 'fake',
    async connect() {
      return {
        async acquire(_spec, { signal }) {
          if (!options.ignoresCancellation) signal.throwIfAborted();
          const port = options.sharedPort ? 4000 : next++;
          return {
            failed: new Promise<never>(() => {}),
            ready: async () => ({ host: '127.0.0.1' as const, port }),
            release: async () => {},
          };
        },
        close: async () => {},
      };
    },
  };
  return fake;
}

async function failures(target: WorkspaceRuntime<null>): Promise<string[]> {
  const names: string[] = [];
  for (const check of runWorkspaceRuntimeConformance(target, { spec: null }))
    await check.run().catch(() => names.push(check.name));
  return names;
}

it('accepts a runtime that honors the contract', async () => {
  expect(await failures(runtime({}))).toEqual([]);
});

it('rejects concurrent workspaces that share an endpoint', async () => {
  expect(await failures(runtime({ sharedPort: true }))).toEqual([
    'gives concurrent workspaces of one connection distinct endpoints',
  ]);
});

it('rejects a runtime that starts workspaces after cancellation', async () => {
  expect(await failures(runtime({ ignoresCancellation: true }))).toEqual([
    'refuses to acquire once cancelled',
  ]);
});
