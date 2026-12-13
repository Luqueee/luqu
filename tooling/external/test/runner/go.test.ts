import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { stageGoProxy } from '../../src/runner/go';

it('stages only checksum-locked module versions with Go path escaping', () => {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-go-test-'));
  try {
    const cache = join(root, 'cache');
    const entries = join(cache, 'cache/download/example.com/!module/@v');
    mkdirSync(entries, { recursive: true });
    for (const file of ['v1.0.0.mod', 'v1.0.0.zip', 'v1.0.0.info', 'v2.0.0.zip'])
      writeFileSync(join(entries, file), file);
    const sum = join(root, 'go.sum');
    writeFileSync(
      sum,
      'example.com/Module v1.0.0 h1:YWJjZA==\nexample.com/Module v1.0.0/go.mod h1:YWJjZA==\n',
    );
    stageGoProxy(cache, root, [sum]);
    const staged = join(root, 'go-proxy/example.com/!module/@v');
    expect(readFileSync(join(staged, 'v1.0.0.zip'), 'utf8')).toBe('v1.0.0.zip');
    expect(readFileSync(join(staged, 'v1.0.0.mod'), 'utf8')).toBe('v1.0.0.mod');
    expect(existsSync(join(staged, 'v2.0.0.zip'))).toBe(false);
    writeFileSync(sum, '../outside v1.0.0 h1:YWJjZA==\n');
    expect(() => stageGoProxy(cache, root, [sum])).toThrow('Invalid Go module');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
