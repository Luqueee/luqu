import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { copyCaseFiles } from '../../src/runner/stage';

it('materializes regular .ts.txt templates and rejects ambiguous destinations', () => {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-case-test-'));
  try {
    const source = join(root, 'source');
    const target = join(root, 'target');
    mkdirSync(source);
    mkdirSync(target);
    writeFileSync(join(source, 'external.test.ts.txt'), 'test content');
    symlinkSync('/nonexistent', join(source, 'ignored.test.ts.txt'));
    copyCaseFiles(source, target);
    expect(readFileSync(join(target, 'external.test.ts'), 'utf8')).toBe('test content');
    writeFileSync(join(source, 'external.test.ts'), 'ambiguous');
    expect(() => copyCaseFiles(source, target)).toThrow('Duplicate staged case file');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
