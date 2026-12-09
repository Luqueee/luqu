import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { generateWebModel } from '@luqu/codegen';
import { discoverWeb } from '../../src/project/web';

it('returns reviewable N1 evidence without writing or promoting it', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'luqu-discover-web-'));
  try {
    mkdirSync(join(cwd, 'app', 'users', '[id]'), { recursive: true });
    mkdirSync(join(cwd, 'node_modules', 'next'), { recursive: true });
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({ dependencies: { next: '15.5.9' } }));
    writeFileSync(
      join(cwd, 'node_modules', 'next', 'package.json'),
      JSON.stringify({ version: '15.5.9' }),
    );
    const source = join(cwd, 'app', 'users', '[id]', 'page.tsx');
    writeFileSync(source, 'export default function Page() { return null }');
    const result = await discoverWeb(cwd, new AbortController().signal);
    expect(result.level).toBe('N1');
    expect(result.routeEvidence).toEqual([
      {
        subject: '/users/:id',
        route: { pattern: '/users/:id', parameters: ['id'] },
        file: 'app/users/[id]/page.tsx',
        provenance: { kind: 'static', source: 'app/users/[id]/page.tsx' },
      },
    ]);
    const input = { version: 1, protocol: 'web', pages: [], routeEvidence: result.routeEvidence };
    const generated = generateWebModel({
      id: 'web.json',
      bytes: new TextEncoder().encode(JSON.stringify(input)),
    });
    const text = generated.files['web.ts'] ?? '';
    expect(text.split('export const facts')[0]).toContain('export const web = {}');
    expect(text).toContain('UNASSOCIATED_EVIDENCE');
    expect(readFileSync(source, 'utf8')).toBe('export default function Page() { return null }');
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
});
