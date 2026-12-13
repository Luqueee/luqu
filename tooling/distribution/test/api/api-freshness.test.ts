import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { freshApiReports } from '../../src/api/api-freshness';

it('generates reports only after refreshing declarations', () => {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-api-fresh-'));
  try {
    mkdirSync(join(root, 'packages/example/dist'), { recursive: true });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ workspaces: ['packages/example'] }));
    writeFileSync(
      join(root, 'packages/example/package.json'),
      JSON.stringify({ name: 'example', exports: { '.': { types: './dist/index.d.ts' } } }),
    );
    const declaration = join(root, 'packages/example/dist/index.d.ts');
    writeFileSync(declaration, 'export declare const value: string;\n');
    const reports = freshApiReports(root, () =>
      writeFileSync(declaration, 'export declare const value: number;\n'),
    );
    expect(reports[0]?.content).toContain('value: number');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
